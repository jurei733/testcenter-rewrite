import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const connectionString = process.env.FIRST_SLICE_POSTGRES_URL;

const fail = message => {
  process.stderr.write(`${message}\n`);
  process.exit(1);
};

const redactConnectionString = input => {
  try {
    const url = new URL(input);
    if (url.username) {
      url.username = "REDACTED";
    }
    if (url.password) {
      url.password = "REDACTED";
    }
    return url.toString();
  } catch {
    return input.replace(/\/\/([^:@/]+)(?::[^@/]+)?@/, "//REDACTED:REDACTED@");
  }
};

const run = (label, args, env) =>
  new Promise((resolvePromise, reject) => {
    process.stdout.write(`${label}\n`);
    const child = spawn(process.execPath, args, {
      stdio: "inherit",
      env
    });

    const interrupt = () => child.kill("SIGINT");
    const terminate = () => child.kill("SIGTERM");
    process.once("SIGINT", interrupt);
    process.once("SIGTERM", terminate);

    const cleanup = () => {
      process.removeListener("SIGINT", interrupt);
      process.removeListener("SIGTERM", terminate);
    };
    child.once("error", error => {
      cleanup();
      reject(new Error(`${label} failed to start: ${error.message}`));
    });

    child.once("exit", code => {
      cleanup();
      if (code === 0) {
        resolvePromise(undefined);
        return;
      }
      reject(new Error(`${label} exited with code ${code ?? 1}`));
    });
  });

if (!connectionString) {
  if (process.env.CI === "true") {
    fail("FIRST_SLICE_POSTGRES_URL is required for Postgres UI smoke in CI.");
  }
  process.stdout.write(
    "Skipping Postgres UI smoke because FIRST_SLICE_POSTGRES_URL is not set.\n"
  );
  process.exit(0);
}

if (!/^postgres(?:ql)?:\/\//.test(connectionString)) {
  fail(
    "FIRST_SLICE_POSTGRES_URL must be a postgres:// or postgresql:// connection string."
  );
}

try {
  new URL(connectionString);
} catch (error) {
  fail(`FIRST_SLICE_POSTGRES_URL is not a valid URL: ${error.message}`);
}

const smokeEnv = {
  ...process.env,
  FIRST_SLICE_STORE: "postgres",
  FIRST_SLICE_POSTGRES_URL: connectionString,
  FIRST_SLICE_OPERATOR_AUTH_REQUIRED:
    process.env.FIRST_SLICE_OPERATOR_AUTH_REQUIRED ?? "true"
};
const journeys = [
  ["operator-auth", "./scripts/smoke-native-operator-auth.mjs"],
  ["workspace-files", "./scripts/smoke-original-workspace-files.mjs"],
  ["participant-monitor-review", "./scripts/smoke-native-review-readiness.mjs"]
];

process.stdout.write(
  `Running Postgres UI smoke against ${redactConnectionString(connectionString)}\n`
);

const outputDirectory = process.env.UI_SMOKE_ARTIFACT_DIR;
const failureDirectory = process.env.UI_SMOKE_FAILURE_ARTIFACT_DIR;
const scratch = outputDirectory ? undefined : await mkdtemp(join(tmpdir(), "owned-postgres-ui-"));
const artifacts = resolve(outputDirectory || scratch);
try {
  for (const [journey, script] of journeys) {
    const output = join(artifacts, journey);
    await mkdir(output, {recursive: true});
    try {
      await run(`Running protected Postgres UI smoke: ${journey}`, [script, "--postgres"],
        {...smokeEnv, UI_SMOKE_ARTIFACT_DIR: output});
    } catch (error) {
      const destination = failureDirectory && resolve(failureDirectory, journey);
      if (destination && destination !== output) {
        try {
          await mkdir(failureDirectory, {recursive: true});
          await cp(output, destination, {recursive: true});
        } catch (artifactError) {
          process.stderr.write(`Could not retain ${journey} diagnostics: ${artifactError.message}\n`);
        }
      }
      throw error;
    }
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
} finally {
  if (scratch) await rm(scratch, {recursive: true, force: true});
}
