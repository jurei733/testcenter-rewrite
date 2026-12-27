import {readExpectedSchemaVersion} from './smoke-schema-version.mjs';
import { readImageBuild, verifyMigrations } from "./docker-runtime-observation.mjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const imageTag = process.env.DOCKER_IMAGE_TAG ?? "testcenter-rewrite-app:smoke";
const containerName =
  process.env.DOCKER_SMOKE_CONTAINER_NAME ??
  `rewrite-app-docker-smoke-${randomUUID()}`;
const run = (command, args, options = {}) =>
  new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
      env: options.env ?? process.env
    });
    let stdout = "";
    let stderr = "";
    if (options.capture) {
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", chunk => {
        stdout += chunk;
      });
      child.stderr.on("data", chunk => {
        stderr += chunk;
      });
    }
    child.once("error", reject);
    child.once("close", code => {
      if (code === 0) {
        resolvePromise(options.capture ? stdout.trim() : undefined);
        return;
      }
      reject(
        new Error(
          `${command} ${args.join(" ")} exited with code ${code ?? 1}${
            stderr ? `:\n${stderr}` : ""
          }`
        )
      );
    });
  });

const readExpectedSqliteSchemaVersion = () => readExpectedSchemaVersion(
  new URL("../packages/sqlite-store/src/index.ts", import.meta.url)
);

const fetchWithTimeout = url => fetch(url, { signal: AbortSignal.timeout(5_000) });

const pollJson = async url => {
  const deadline = Date.now() + 45_000;
  let lastError = null;

  while (Date.now() < deadline) {
    try {
      const response = await fetchWithTimeout(url);
      if (!response.ok) {
        throw new Error(`Unexpected status ${response.status} for ${url}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      await delay(1_000);
    }
  }

  throw lastError ?? new Error(`Timed out waiting for ${url}`);
};

const fetchText = async url => {
  const response = await fetchWithTimeout(url);
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Unexpected status ${response.status} for ${url}: ${body}`);
  }
  return { response, body };
};

const expectEqual = (label, actual, expected) => {
  if (actual !== expected) {
    throw new Error(
      `Expected ${label}=${expected} but got ${actual ?? "unknown"}.`
    );
  }
};

const expectHeader = (response, headerName, expectedValue) => {
  const actualValue = response.headers.get(headerName);
  if (actualValue !== expectedValue) {
    throw new Error(
      `Expected ${headerName}=${expectedValue} but got ${actualValue ?? "missing"}.`
    );
  }
};

const docker = (...args) => run("docker", args, { capture: true });
const expectedSchemaVersion = await readExpectedSqliteSchemaVersion();
const inspection = await docker("image", "inspect", "--format", "{{json .}}", imageTag);
const image = readImageBuild(JSON.parse(inspection), process.env);

const checkRuntime = async id => {
  const address = await docker("port", id, "4310/tcp");
  if (!/^127\.0\.0\.1:\d+$/.test(address)) throw new Error("Missing local Docker port.");
  const baseUrl = "http://" + address;
  const readiness = await pollJson(`${baseUrl}/readyz`);
  const manifest = await pollJson(`${baseUrl}/manifest`);
  const { response: appResponse, body: appHtml } = await fetchText(
    `${baseUrl}/app`
  );
  const apiContainerUser = await run(
    "docker",
    ["inspect", id, "--format", "{{.Config.User}}"],
    { capture: true }
  );

  expectEqual("readiness.status", readiness.status, "ready");
  expectEqual("readiness.storage.kind", readiness.storage?.kind, "sqlite");
  expectEqual(
    "readiness.storage.schemaVersion",
    readiness.storage?.schemaVersion,
    expectedSchemaVersion
  );
  expectEqual("manifest.phase", manifest.phase, "production-baseline");
  expectEqual("manifest.storage.kind", manifest.storage?.kind, "sqlite");
  expectEqual(
    "manifest.storage.schemaVersion",
    manifest.storage?.schemaVersion,
    expectedSchemaVersion
  );
  expectEqual("manifest.build.commitSha", manifest.build?.commitSha, image.commit);
  expectEqual("manifest.build.builtAt", manifest.build?.builtAt, image.timestamp);
  expectEqual("apiContainer.user", apiContainerUser, "node");

  const contentType = appResponse.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) {
    throw new Error(`Expected /app to serve HTML but got '${contentType}'.`);
  }
  expectHeader(appResponse, "x-content-type-options", "nosniff");
  expectHeader(appResponse, "referrer-policy", "no-referrer");
  expectHeader(appResponse, "x-frame-options", "SAMEORIGIN");
  expectHeader(
    appResponse,
    "permissions-policy",
    "camera=(self), geolocation=(), microphone=()"
  );
  if (!appHtml.includes("<app-root></app-root>")) {
    throw new Error("Expected /app HTML to contain the Angular root marker.");
  }

  const health = await pollJson(`${baseUrl}/healthz`);
  expectEqual("health.status", health.status, "ok");
  const release = await pollJson(`${baseUrl}/version`);
  const revision = /^[0-9a-f]{7,40}$/i.test(image.commit) ? " " + image.commit.slice(0, 12) : "";
  expectEqual("version", release.version, "Rewrite" + revision);

  // Compare the actual migration receipts, including their application times.
  // Empty storage initialized on every start could still report the same version.
  const history = await docker("exec", id, "node", "-e", `
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(process.env.FIRST_SLICE_SQLITE_FILE, { readOnly: true });
    const rows = db.prepare("SELECT version, name, applied_at FROM schema_migrations ORDER BY version").all();
    db.close();
    process.stdout.write(JSON.stringify(rows));
  `);
  verifyMigrations(JSON.parse(history), expectedSchemaVersion);
  return history;
};

// Pin the exact inspected image. Never delete a container found by name.
const id = await docker(
  "create", "--name", containerName, "-p", "127.0.0.1::4310",
  "-e", "PORT=4310", "-e", "FIRST_SLICE_STORE=sqlite",
  "-e", "FIRST_SLICE_SQLITE_FILE=/tmp/rewrite-app-smoke.sqlite",
  "-e", "FIRST_SLICE_OPERATOR_AUTH_REQUIRED=true", "-e", "FIRST_SLICE_BOOTSTRAP_DEMO=true",
  image.id, "sh", "-c",
  "npm run db:migrate:sqlite:built && exec node apps/api/dist/apps/api/src/index.js"
);
if (!/^[0-9a-f]{64}$/.test(id)) throw new Error("Could not resolve the Docker smoke container ID.");
try {
  console.log(`Starting Docker runtime smoke image=${imageTag} id=${image.id} container=${containerName}`);
  await docker("start", id);
  const history = await checkRuntime(id);
  console.log(`Docker image and manifest agree on build ${image.commit}`);
  await docker("restart", id);
  const restarted = await checkRuntime(id);
  if (restarted !== history) throw new Error("Docker restart changed the SQLite migration history.");
  console.log(`Docker restart retained schema=${expectedSchemaVersion} and its migration history`);
  console.log(`Docker runtime smoke passed for build ${image.commit} schema=${expectedSchemaVersion}`);
} catch (error) {
  await run("docker", ["logs", id]).catch(() => undefined);
  throw error;
} finally {
  await docker("rm", "-f", id);
}
