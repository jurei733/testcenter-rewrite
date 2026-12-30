import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { productionApiRoutes, resolveRoutePath } from "@testcenter-rewrite-app/contracts";
import { participantCommandExecutionRoute } from "@testcenter-rewrite-app/contracts/participant-run-command";
import type { MonitorRunCommandResult, ParticipantSession, TestRun } from "@testcenter-rewrite-app/domain";
import { originalTestcenterCorpusRoot } from "./fixtures/corpus.js";

export type JsonResponse<T> = {
  status: number;
  body: T;
  headers: Headers;
};

// One client per integration suite. The server address is assigned by the existing before hook.
export function createIntegrationHttp(currentUrl: () => string) {
  // Test actors retain only credentials returned by their real login. Negative
  // authorization cases use raw fetch or an explicit Authorization override.
  const participantHttpTokens = new Map<string, string>();
  const participantHttpOwners = new Map<string, string>();
  const captureParticipantHttpActor = (rootUrl: string, path: string, payload: unknown): void => {
    if (!path.startsWith("/api/v1/participant/") || !payload || typeof payload !== "object") return;
    const response = payload as Record<string, any>;
    const state = response.currentRunState ?? response.runtimeState ?? response;
    const sessionId = state.participantSession?.participantSessionId;
    if (typeof sessionId === "string" && typeof response.sessionToken === "string") {
      participantHttpTokens.set(`${rootUrl}\n${sessionId}`, response.sessionToken);
    }
    const run = state.testRun;
    if (typeof run?.testRunId === "string" && typeof run.participantSessionId === "string") {
      participantHttpOwners.set(`${rootUrl}\n${run.testRunId}`, run.participantSessionId);
    }
  };
  const participantHttpHeaders = (rootUrl: string, path: string, body?: unknown): Record<string, string> => {
    const session = /^\/api\/v1\/participant\/sessions\/([^/]+)\//u.exec(path);
    const run = /^\/api\/v1\/participant\/test-runs\/([^/]+)\//u.exec(path);
    const sessionId = session ? decodeURIComponent(session[1]!) : run
      ? participantHttpOwners.get(`${rootUrl}\n${decodeURIComponent(run[1]!)}`)
      : path === "/api/v1/participant/starter:launch" && body && typeof body === "object"
        ? (body as { participantSessionId?: string }).participantSessionId : undefined;
    if (!sessionId) return {};
    const sessionToken = participantHttpTokens.get(`${rootUrl}\n${sessionId}`) ?? sessionId;
    return { authorization: `Bearer ${sessionToken}` };
  };

  const requestJsonAt = async <T>(
    rootUrl: string,
    path: string,
    init?: {
      method?: string;
      headers?: Record<string, string>;
      body?: unknown;
    }
  ): Promise<JsonResponse<T>> => {
    const response = await fetch(rootUrl + path, {
      method: init?.method ?? "GET",
      headers: {
        "content-type": "application/json",
        ...participantHttpHeaders(rootUrl, path, init?.body),
        ...(init?.headers ?? {})
      },
      body:
        init?.body === undefined ? undefined : JSON.stringify(init.body)
    });
    const text = await response.text();
    const payload = text ? JSON.parse(text) : null;
    if (response.ok) captureParticipantHttpActor(rootUrl, path, payload);
    return {
      status: response.status,
      body: payload as T,
      headers: response.headers
    };
  };

  const requestJson = async <T>(
    path: string,
    init?: {
      method?: string;
      headers?: Record<string, string>;
      body?: unknown;
    }
  ): Promise<JsonResponse<T>> => requestJsonAt<T>(currentUrl(), path, init);

  // Effect-oriented workflows explicitly deliver the issued intent through the
  // real participant ACK and application routes. Issuance-only behavior is covered
  // separately by participant-command-api.test.mjs.
  const issueMonitorCommandAndExecuteAt = async <T>(
    rootUrl: string, path: string, init?: Parameters<typeof requestJsonAt>[2]
  ): Promise<JsonResponse<T>> => {
    const issued = await requestJsonAt<{ command?: MonitorRunCommandResult; commands?: MonitorRunCommandResult[] }>(rootUrl, path, init);
    if (issued.status !== 200) return issued as unknown as JsonResponse<T>;
    for (const command of issued.body.commands ?? (issued.body.command ? [issued.body.command] : [])) {
      if (!["pause", "resume", "goto", "complete", "complete_and_lock"].includes(command.commandType)) continue;
      const sessionId = command.participantSession.participantSessionId;
      const testRunId = command.testRun.testRunId;
      const acknowledged = await requestJsonAt(rootUrl, resolveRoutePath(productionApiRoutes.participant.acknowledgeCommand, {
        participantSessionId: sessionId, commandId: command.commandId
      }), { method: "PATCH", body: { testRunId } });
      assert.equal(acknowledged.status, 200, "The real participant must receive the issued command.");
      const applied = await requestJsonAt<{ application: { testRun: TestRun; participantSession: ParticipantSession } }>(
        rootUrl, resolveRoutePath(participantCommandExecutionRoute, { participantSessionId: sessionId, commandId: command.commandId }),
        { method: "POST", body: { testRunId, controllerStatus: command.previousStatus === "paused" ? "PAUSED" : "RUNNING" } });
      assert.equal(applied.status, 200, "The received command must execute in its authorized Run.");
      command.testRun = applied.body.application.testRun;
      command.participantSession = applied.body.application.participantSession;
    }
    return issued as unknown as JsonResponse<T>;
  };
  const issueMonitorCommandAndExecute = <T>(path: string, init?: Parameters<typeof requestJsonAt>[2]): Promise<JsonResponse<T>> =>
    issueMonitorCommandAndExecuteAt<T>(currentUrl(), path, init);

  const completeRequiredAdminPasswordChangeAt = async (
    rootUrl: string,
    sessionToken: string,
    username: string,
    password: string
  ): Promise<string> => {
    const changedPassword = await requestJsonAt<{
      adminUser: { passwordChangeRequired: boolean };
      revokedAdminSessionIds: string[];
    }>(rootUrl, "/api/v1/admin/auth/password", {
      method: "POST",
      headers: { authorization: `Bearer ${sessionToken}` },
      body: { password }
    });
    assert.equal(changedPassword.status, 200);
    assert.equal(changedPassword.body.adminUser.passwordChangeRequired, false);
    assert.equal(changedPassword.body.revokedAdminSessionIds.length > 0, true);

    const signIn = await requestJsonAt<{
      adminUser: { passwordChangeRequired: boolean };
      sessionToken: string;
    }>(rootUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: { username, password }
    });
    assert.equal(signIn.status, 200);
    assert.equal(signIn.body.adminUser.passwordChangeRequired, false);
    return signIn.body.sessionToken;
  };

  const uploadMinimalOriginalUnitDependencies = async (
    tenantKey: string,
    workspaceKey: string,
    unitIds: readonly string[]
  ): Promise<void> => {
    for (const unitId of unitIds) {
      const upload = await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
        {
          method: "POST",
          body: {
            fileName: `compat-unit-${unitId.replaceAll(/[^a-zA-Z0-9.-]/g, "-")}.xml`,
            mediaType: "application/xml",
            sourceDocument: `<Unit><Metadata><Id>${unitId}</Id><Label>${unitId}</Label></Metadata><Definition player="">Compatibility fixture</Definition></Unit>`
          }
        }
      );
      assert.equal(upload.status, 201, unitId);
    }
  };

  const uploadOriginalAdaptiveUnitDependencies = async (
    tenantKey: string,
    workspaceKey: string,
    unitSourceDocument?: string
  ): Promise<void> => {
    for (const dependency of [
      {
        fileName: "Unit2.xml",
        mediaType: "application/xml",
        fixture: "units/Unit2.xml"
      },
      {
        fileName: "coding-scheme.vocs.json",
        mediaType: "application/json",
        fixture: "schemes/coding-scheme.vocs.json"
      },
      {
        fileName: "verona-player-simple-6.0.html",
        mediaType: "text/html",
        fixture: "players/verona-player-simple-6.0.html"
      }
    ]) {
      const upload = await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
        {
          method: "POST",
          body: {
            fileName: dependency.fileName,
            mediaType: dependency.mediaType,
            sourceDocument:
              dependency.fileName === "Unit2.xml" && unitSourceDocument
                ? unitSourceDocument
                : readFileSync(
                    resolve(originalTestcenterCorpusRoot, dependency.fixture),
                    "utf8"
                  )
          }
        }
      );
      assert.equal(upload.status, 201, dependency.fileName);
    }
  };

  const requestText = async (
    path: string,
    init?: {
      method?: string;
      headers?: Record<string, string>;
    }
  ): Promise<{ status: number; body: string; contentType: string | null; cacheControl: string | null }> => {
    const response = await fetch(currentUrl() + path, {
      method: init?.method ?? "GET",
      headers: { ...participantHttpHeaders(currentUrl(), path), ...(init?.headers ?? {}) }
    });
    return {
      status: response.status,
      body: await response.text(),
      contentType: response.headers.get("content-type"),
      cacheControl: response.headers.get("cache-control")
    };
  };

  const requestTextAt = async (
    rootUrl: string,
    path: string,
    init?: {
      method?: string;
      headers?: Record<string, string>;
    }
  ): Promise<{ status: number; body: string; contentType: string | null }> => {
    const response = await fetch(rootUrl + path, {
      method: init?.method ?? "GET",
      headers: { ...participantHttpHeaders(rootUrl, path), ...(init?.headers ?? {}) }
    });
    return {
      status: response.status,
      body: await response.text(),
      contentType: response.headers.get("content-type")
    };
  };

  return {
    get baseUrl() { return currentUrl(); },
    participantHttpHeaders,
    requestJsonAt,
    requestJson,
    requestTextAt,
    requestText,
    issueMonitorCommandAndExecuteAt,
    issueMonitorCommandAndExecute,
    completeRequiredAdminPasswordChangeAt,
    uploadMinimalOriginalUnitDependencies,
    uploadOriginalAdaptiveUnitDependencies
  };
}

export type IntegrationHttp = ReturnType<typeof createIntegrationHttp>;
