import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import {
  productionApiRoutes,
  type ApiErrorResponse,
  type SubmitBugReportRequest,
  type SubmitBugReportResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp, JsonResponse } from "../http.js";
import type { TestContext } from "node:test";
import { createIsolatedServer, closeServer } from "../servers.js";
import { assertSecurityHeaders } from "../assertions.js";

export async function checkDisabledBugReports(): Promise<void> {
  const isolated = await createIsolatedServer({
    BUG_REPORT_GITHUB_REPOSITORY: "",
    BUG_REPORT_GITHUB_TOKEN: ""
  });
  try {
    const configResponse = await fetch(
      `${isolated.baseUrl}/api/v1/system/bug-report`
    );
    assert.equal(configResponse.status, 200);
    assertSecurityHeaders(configResponse);
    assert.deepEqual(await configResponse.json(), {
      enabled: false,
      target: null
    });

    const submitResponse = await fetch(
      `${isolated.baseUrl}/api/v1/system/bug-reports`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Runtime error",
          tag: "Runtime Error",
          report: "sanitized report"
        })
      }
    );
    assert.equal(submitResponse.status, 503);
    assert.deepEqual(await submitResponse.json(), {
      error: "bug_report_not_configured",
      message:
        "Direct bug-report submission is not configured. Download the report instead."
    });
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkBugReportConfig(): Promise<void> {
  const isolated = await createIsolatedServer({
    BUG_REPORT_GITHUB_REPOSITORY: "example/testcenter-reports",
    BUG_REPORT_GITHUB_TOKEN: "server-only-secret"
  });
  try {
    const configResponse = await fetch(
      `${isolated.baseUrl}/api/v1/system/bug-report`
    );
    assert.deepEqual(await configResponse.json(), {
      enabled: true,
      target: "example/testcenter-reports"
    });

    const runtimeConfigResponse = await fetch(
      `${isolated.baseUrl}/diagnostics/config`
    );
    const runtimeConfigText = await runtimeConfigResponse.text();
    assert.doesNotMatch(runtimeConfigText, /server-only-secret/);
    assert.match(
      runtimeConfigText,
      /"bugReportGithubTokenPresent":\s*true/
    );

    await fetch(`${isolated.baseUrl}/healthz?login=must-not-reach-logs`);
    const diagnosticsResponse = await fetch(
      `${isolated.baseUrl}/diagnostics/runtime`
    );
    const diagnosticsText = await diagnosticsResponse.text();
    assert.doesNotMatch(diagnosticsText, /must-not-reach-logs/);
    assert.match(diagnosticsText, /"path": "\/healthz"/);

    const invalidSubmitResponse = await fetch(
      `${isolated.baseUrl}/api/v1/system/bug-reports`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Runtime error\nInjected title",
          tag: "Runtime Error",
          report: "sanitized report"
        })
      }
    );
    assert.equal(invalidSubmitResponse.status, 400);
    assert.equal(
      (await invalidSubmitResponse.json() as { error: string }).error,
      "invalid_bug_report"
    );
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkBugReportProvider(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">,
  t: TestContext
): Promise<void> {
  const repository = "synthetic-owner/synthetic-f11";
  const token = "synthetic-f11-provider-token";
  const issuePath = `/repos/${repository}/issues`;
  const issueUrl = `https://github.com/${repository}/issues/123`;
  const routes = productionApiRoutes.system;
  const report = { title: "Player failed", tag: "Runtime Error", report: "Synthetic diagnostic" };
  const providerRequests: Array<{
    path: string | undefined;
    method: string | undefined;
    authorization: string | undefined;
    contentType: string | undefined;
    body: string;
  }> = [];
  const replyJson = (response: ServerResponse, status: number, body: string): void => {
    response.writeHead(status, { "content-type": "application/json" }).end(body);
  };
  const replyCreated = (response: ServerResponse): void => {
    replyJson(response, 201, JSON.stringify({ html_url: issueUrl }));
  };
  let reply = replyCreated;
  const provider = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", chunk => { body += chunk; });
    request.on("end", () => {
      providerRequests.push({
        path: request.url,
        method: request.method,
        authorization: request.headers.authorization,
        contentType: request.headers["content-type"],
        body
      });
      reply(response);
    });
  });
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  t.after(async () => {
    const closed = once(provider, "close");
    provider.close();
    provider.closeAllConnections();
    await closed;
  });
  const providerUrl = `http://127.0.0.1:${(provider.address() as AddressInfo).port}${issuePath}`;
  let isolated: Awaited<ReturnType<typeof createIsolatedServer>>;
  t.beforeEach(async () => {
    providerRequests.length = 0;
    reply = replyCreated;
    isolated = await createIsolatedServer({
      FIRST_SLICE_STORE: "memory",
      BUG_REPORT_GITHUB_REPOSITORY: repository,
      BUG_REPORT_GITHUB_TOKEN: token
    });
  });
  t.afterEach(async () => {
    provider.closeAllConnections();
    await closeServer(isolated.server);
  });

  const loopbackFetch = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    if (input === `https://api.github.com${issuePath}` && init?.method === "POST") {
      return loopbackFetch(providerUrl, { ...init, redirect: "error" });
    }
    if ((input === isolated.baseUrl + routes.getBugReportConfig && init?.method === "GET") ||
        (input === isolated.baseUrl + routes.submitBugReport && init?.method === "POST")) {
      return loopbackFetch(input, { ...init, redirect: "error", signal: AbortSignal.timeout(15_000) });
    }
    throw new Error("Outbound fetch refused by the bug-report fixture.");
  });
  const submit = <T>(body: SubmitBugReportRequest = report) =>
    requestJsonAt<T>(isolated.baseUrl, routes.submitBugReport, { method: "POST", body });
  const assertDeliveryFailure = (response: JsonResponse<ApiErrorResponse>): void => {
    assert.equal(response.status, 502);
    assert.deepEqual(response.body, {
      error: "bug_report_delivery_failed",
      message: "The bug report could not be delivered. Download it and contact support."
    });
    assert.equal(providerRequests.length, 1);
  };

  await t.test("returns 201 and delivers only redacted report fields to the provider", async () => {
    const config = await requestJsonAt(isolated.baseUrl, routes.getBugReportConfig);
    assert.equal(config.status, 200);
    assert.deepEqual(config.body, { enabled: true, target: repository });
    const result = await submit<SubmitBugReportResponse>({
      title: "Player failed token=synthetic-title-marker",
      tag: "Bearer synthetic-tag-marker",
      report: [
        report.report,
        "https://synthetic-user:synthetic-pass@example.test/unit?token=synthetic-query#synthetic-fragment",
        "Authorization: Bearer synthetic-header-marker",
        "cookie: session=synthetic-cookie-marker; second=synthetic-cookie-extra",
        "password=synthetic-password-marker",
        '"apiKey": "synthetic-key-marker"',
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.synthetic-signature"
      ].join("\n")
    });
    assert.equal(result.status, 201);
    assert.deepEqual(result.body, { success: true, message: "Bericht gesendet, vielen Dank!", issueUrl });
    assert.equal(providerRequests.length, 1);
    const [received] = providerRequests;
    assert.equal(received.path, issuePath);
    assert.equal(received.method, "POST");
    assert.equal(received.authorization, `Bearer ${token}`);
    assert.equal(received.contentType, "application/json");
    assert.deepEqual(JSON.parse(received.body), {
      title: "Player failed token=[REDACTED]",
      labels: ["Testcenter", "Bearer [REDACTED]"],
      body: [
        report.report,
        "https://example.test/unit",
        "Authorization: [REDACTED]",
        "cookie: [REDACTED]",
        "password=[REDACTED]",
        '"apiKey": [REDACTED]',
        "[REDACTED]"
      ].join("\n")
    });
  });

  await t.test("aborts a stalled provider response body around ten seconds", { timeout: 17_000 }, async t => {
    const providerConnectionClosed = new Promise<void>(resolve => {
      reply = response => {
        response.once("close", resolve);
        response.writeHead(201, { "content-type": "application/json" }).write("{");
      };
    });
    const startedAt = performance.now();
    assertDeliveryFailure(await submit<ApiErrorResponse>());
    const elapsed = Math.round(performance.now() - startedAt);
    assert.ok(elapsed >= 9_500 && elapsed < 14_000, `Provider deadline elapsed after ${elapsed} ms`);
    await Promise.race([
      providerConnectionClosed,
      delay(1_000, undefined, { ref: false }).then(() => assert.fail("Provider connection stayed open."))
    ]);
    t.diagnostic(`HTTP 502 after ${elapsed} ms, provider connection closed`);
  });

  for (const [name, status, payload] of [
    ["provider HTTP 503", 503, JSON.stringify({ html_url: issueUrl, message: "synthetic provider failure" })],
    ["invalid provider JSON", 201, "{bad JSON"],
    ["missing provider issue URL", 201, "{}"],
    ["invalid provider issue URL", 201, JSON.stringify({ html_url: "not-an-issue-url" })]
  ] as const) {
    await t.test(`returns a generic 502 for ${name}`, async () => {
      reply = response => replyJson(response, status, payload);
      assertDeliveryFailure(await submit<ApiErrorResponse>());
    });
  }

  await t.test("refuses all external fetches and provider redirects in the fixture", async () => {
    const externalUrl = "https://f11-egress.invalid/";
    await assert.rejects(fetch(externalUrl), /Outbound fetch refused/);
    reply = response => { response.writeHead(307, { location: externalUrl }).end(); };
    assertDeliveryFailure(await submit<ApiErrorResponse>());
  });

  await t.test("rate-limits the fourth submission before contacting the provider", async t => {
    for (let index = 0; index < 3; index += 1) {
      assert.equal((await submit<SubmitBugReportResponse>()).status, 201);
    }
    const response = await submit<ApiErrorResponse>();
    assert.equal(response.status, 429);
    assert.equal(response.body.error, "bug_report_rate_limited");
    assert.equal(providerRequests.length, 3);
    const retryAfter = Number(response.headers.get("retry-after"));
    assert.ok(Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 600);
    assert.deepEqual(response.body.details, { retryAfterSeconds: retryAfter });
    t.diagnostic(`HTTP 429 with Retry-After ${retryAfter}, ${providerRequests.length} provider POSTs`);
  });
}
