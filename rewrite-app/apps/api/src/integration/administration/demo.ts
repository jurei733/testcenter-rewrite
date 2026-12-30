import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { createProductionApiServer } from "../../index.js";
import { readStoredZipTextEntries } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkDemoBootstrap(
  { requestJsonAt, requestTextAt }: Pick<IntegrationHttp, "requestJsonAt" | "requestTextAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true"
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        environment: { firstSliceBootstrapDemo: boolean };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.environment.firstSliceBootstrapDemo, true);

    const signIn = await requestJsonAt<{
      sessionToken: string;
      adminUser: { username: string };
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "demo-admin",
        password: "demo-admin-password"
      }
    });

    assert.equal(signIn.status, 200);
    assert.equal(signIn.body.adminUser.username, "demo-admin");
    assert.equal(signIn.body.roleAssignments[0]?.role, "platform_admin");

    const overview = await requestJsonAt<{
      workspaceOverview: {
        workspace: { workspaceKey: string };
        activeContentReleaseId: string | null;
        contentReleaseCount: number;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(overview.status, 200);
    assert.equal(overview.body.workspaceOverview.workspace.workspaceKey, "demo-workspace");
    assert.equal(typeof overview.body.workspaceOverview.activeContentReleaseId, "string");
    assert.ok(overview.body.workspaceOverview.contentReleaseCount >= 1);

    const rosterCsv = await fetch(
      `${isolated.baseUrl}/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/participant-roster.csv`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(rosterCsv.status, 200);
    assert.equal(
      rosterCsv.headers.get("content-type"),
      "text/csv; charset=utf-8"
    );
    const rosterCsvText = await rosterCsv.text();
    assert.match(
      rosterCsvText,
      /^tenantKey,workspaceKey,participantRosterEntryId,loginKey,executionMode,groupKey,groupLabel,bookletKey,displayName,passwordRequired,importedAt,validationWarningCodes,validationWarningMessages,bookletKeys,bookletStatePresets,bookletAssignments,validFrom,validTo,validForMinutes\n/
    );
    assert.match(
      rosterCsvText,
      /"demo-tenant","demo-workspace","[^"]+","student-demo","run-hot-return","group:student-demo","Demo Group","booklet:demo","Demo Student","false"/
    );

    const participantSignIn = await requestJsonAt<{
      participantSession: {
        participantSessionId: string;
        loginKey: string;
        groupKey: string;
      };
      participantRosterEntry: {
        displayName: string | null;
      } | null;
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        workspaceKey: "demo-workspace",
        loginKey: "student-demo"
      }
    });

    assert.equal(participantSignIn.status, 200);
    assert.equal(participantSignIn.body.participantSession.loginKey, "student-demo");
    assert.equal(
      participantSignIn.body.participantRosterEntry?.displayName,
      "Demo Student"
    );

    const resumed = await requestJsonAt<{
      testRun: {
        testRunId: string;
        status: string;
        bookletKey: string;
        currentUnitKey: string | null;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );

    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.testRun.status, "running");
    assert.equal(resumed.body.testRun.bookletKey, "booklet:demo");
    assert.equal(resumed.body.testRun.currentUnitKey, "unit-intro");

    const currentState = await requestJsonAt<{
      currentRunState: {
        scope: {
          tenantKey: string;
          workspaceKey: string;
        };
        participantRosterEntry: {
          displayName: string | null;
        } | null;
        currentUnit: {
          unitKey: string | null;
          displayLabel: string | null;
          description?: string | null;
          content?: string | null;
          player?: {
            playerKey: string;
            html: string;
          } | null;
          unitDefinition?: string | null;
          unitDefinitionType?: string | null;
        };
        bookletUnits: Array<{
          unitKey: string;
          displayLabel: string;
          content?: string;
        }>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/current-state`
    );

    assert.equal(currentState.status, 200);
    assert.deepEqual(currentState.body.currentRunState.scope, {
      tenantKey: "demo-tenant",
      workspaceKey: "demo-workspace"
    });
    assert.equal(
      currentState.body.currentRunState.participantRosterEntry?.displayName,
      "Demo Student"
    );
    assert.deepEqual(
      currentState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
      ["unit-intro", "unit-practice", "unit-finish"]
    );
    assert.equal(
      currentState.body.currentRunState.currentUnit.description,
      "Demo introduction task"
    );
    assert.equal(
      currentState.body.currentRunState.currentUnit.content,
      "Describe what you see in the demo introduction."
    );
    assert.equal(
      currentState.body.currentRunState.currentUnit.player?.playerKey,
      "testcenter-demo-player@1.0"
    );
    assert.match(
      currentState.body.currentRunState.currentUnit.player?.html ?? "",
      /Verona API 6 demo unit/
    );
    assert.match(
      currentState.body.currentRunState.currentUnit.unitDefinition ?? "",
      /Welcome to the interactive demo/
    );
    assert.equal(
      currentState.body.currentRunState.currentUnit.unitDefinitionType,
      "application/vnd.testcenter.demo+json"
    );
    assert.equal(
      currentState.body.currentRunState.bookletUnits[1]?.content,
      "Save a practice response."
    );

    const saved = await requestJsonAt<{
      testRun: {
        currentUnitKey: string | null;
        unitResponses: Record<string, string>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          deliveryId: "integration-demo-intro-save",
          currentUnitKey: "unit-intro",
          status: "running",
          unitResponse: "My first demo response",
          logs: [{
            unitKey: "unit-intro",
            originalUnitId: "UNIT.INTRO.ORIGINAL",
            entries: [{
              key: "PLAYER_EVENT",
              timeStamp: 1_700_000_000_000,
              content: "answer changed"
            }]
          }]
        }
      }
    );

    assert.equal(saved.status, 200);
    assert.equal(saved.body.testRun.currentUnitKey, "unit-intro");
    assert.equal(saved.body.testRun.unitResponses["unit-intro"], "My first demo response");

    const replayedSave = await requestJsonAt<{
      testRun: { unitResponses: Record<string, string> };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          deliveryId: "integration-demo-intro-save",
          currentUnitKey: "unit-intro",
          status: "running",
          unitResponse: "My first demo response",
          logs: [{
            unitKey: "unit-intro",
            originalUnitId: "UNIT.INTRO.ORIGINAL",
            entries: [{
              key: "PLAYER_EVENT",
              timeStamp: 1_700_000_000_000,
              content: "answer changed"
            }]
          }]
        }
      }
    );
    assert.equal(replayedSave.status, 200);
    assert.equal(
      replayedSave.body.testRun.unitResponses["unit-intro"],
      "My first demo response"
    );

    const runBeforeLogOnlySave = await requestJsonAt<{
      currentRunState: {
        testRun: {
          status: string;
          currentUnitKey: string | null;
          unitResponses: Record<string, string>;
          updatedAt: string;
        };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/current-state`
    );
    assert.equal(runBeforeLogOnlySave.status, 200);

    const savedLoadCompleteLog = await requestJsonAt<{ savedCount: number }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/test-logs`,
      {
        method: "POST",
        body: {
          deliveryId: "integration-demo-load-complete",
          logs: [{
            unitKey: null,
            originalUnitId: null,
            entries: [{
              key: "LOADCOMPLETE",
              timeStamp: 1_700_000_000_001,
              content: JSON.stringify({ browserName: "Chrome", loadTime: 42 })
            }]
          }]
        }
      }
    );
    assert.equal(savedLoadCompleteLog.status, 200);
    assert.equal(savedLoadCompleteLog.body.savedCount, 1);

    const replayedLoadCompleteLog = await requestJsonAt<{ savedCount: number }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/test-logs`,
      {
        method: "POST",
        body: {
          deliveryId: "integration-demo-load-complete",
          logs: [{
            unitKey: null,
            originalUnitId: null,
            entries: [{
              key: "LOADCOMPLETE",
              timeStamp: 1_700_000_000_001,
              content: JSON.stringify({ browserName: "Chrome", loadTime: 42 })
            }]
          }]
        }
      }
    );
    assert.equal(replayedLoadCompleteLog.status, 200);
    assert.equal(replayedLoadCompleteLog.body.savedCount, 1);

    const runAfterLogOnlySave = await requestJsonAt<{
      currentRunState: typeof runBeforeLogOnlySave.body.currentRunState;
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/current-state`
    );
    assert.equal(runAfterLogOnlySave.status, 200);
    assert.deepEqual(
      runAfterLogOnlySave.body.currentRunState.testRun,
      runBeforeLogOnlySave.body.currentRunState.testRun,
      "Saving test-wide logs must not mutate progress, responses, status, or timestamps."
    );

    const statusOnlySave = await requestJsonAt<{
      testRun: {
        currentUnitKey: string | null;
        status: string;
        unitResponses: Record<string, string>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          status: "paused"
        }
      }
    );

    assert.equal(statusOnlySave.status, 200);
    assert.equal(statusOnlySave.body.testRun.status, "paused");
    assert.equal(statusOnlySave.body.testRun.currentUnitKey, "unit-intro");
    assert.equal(
      statusOnlySave.body.testRun.unitResponses["unit-intro"],
      "My first demo response"
    );

    const sessionResumedRun = await requestJsonAt<{
      testRun: { status: string; currentUnitKey: string | null };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(sessionResumedRun.status, 200);
    assert.equal(sessionResumedRun.body.testRun.status, "running");
    assert.equal(sessionResumedRun.body.testRun.currentUnitKey, "unit-intro");

    const controllerLogsAfterSessionResume = await requestJsonAt<{
      items: Array<{ testLog: { logKey: string; logContent: string } }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs?testRunId=${resumed.body.testRun.testRunId}&logKey=CONTROLLER&limit=20`,
      { headers: { authorization: `Bearer ${signIn.body.sessionToken}` } }
    );
    assert.equal(controllerLogsAfterSessionResume.status, 200);
    assert.equal(
      controllerLogsAfterSessionResume.body.items.filter(
        item => item.testLog.logContent === "RUNNING"
      ).length,
      2,
      "Initial launch and session resume must both persist CONTROLLER=RUNNING."
    );
    assert.equal(
      controllerLogsAfterSessionResume.body.items.filter(
        item => item.testLog.logContent === "PAUSED"
      ).length,
      1
    );

    const movedToPractice = await requestJsonAt<{
      testRun: {
        currentUnitKey: string | null;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "unit-practice",
          status: "running"
        }
      }
    );

    assert.equal(movedToPractice.status, 200);
    assert.equal(movedToPractice.body.testRun.currentUnitKey, "unit-practice");

    const responseOnlySave = await requestJsonAt<{
      testRun: {
        currentUnitKey: string | null;
        unitResponses: Record<string, string>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          status: "running",
          unitResponse: "Practice response without repeated unit key"
        }
      }
    );

    assert.equal(responseOnlySave.status, 200);
    assert.equal(responseOnlySave.body.testRun.currentUnitKey, "unit-practice");
    assert.equal(
      responseOnlySave.body.testRun.unitResponses["unit-practice"],
      "Practice response without repeated unit key"
    );

    const concurrentResponses = {
      "unit-intro": "Concurrent intro response",
      "unit-practice": "Concurrent practice response"
    };
    const concurrentSaves = await Promise.all(
      Object.entries(concurrentResponses).map(([responseUnitKey, unitResponse]) =>
        requestJsonAt<{ testRun: { unitResponses: Record<string, string> } }>(
          isolated.baseUrl,
          `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
          {
            method: "POST",
            body: {
              deliveryId: `integration-concurrent-${responseUnitKey}`,
              responseUnitKey,
              status: "running",
              unitResponse
            }
          }
        )
      )
    );
    assert.deepEqual(
      concurrentSaves.map(response => response.status),
      Object.keys(concurrentResponses).map(() => 200)
    );
    const stateAfterConcurrentSaves = await requestJsonAt<{
      currentRunState: {
        testRun: { unitResponses: Record<string, string> };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/current-state`
    );
    assert.equal(stateAfterConcurrentSaves.status, 200);
    assert.deepEqual(
      Object.fromEntries(
        Object.keys(concurrentResponses).map(unitKey => [
          unitKey,
          stateAfterConcurrentSaves.body.currentRunState.testRun.unitResponses[
            unitKey
          ]
        ])
      ),
      concurrentResponses,
      "Concurrent saves for different Units must not overwrite each other."
    );
    for (const [responseUnitKey, unitResponse] of Object.entries({
      "unit-intro": "My first demo response",
      "unit-practice": "Practice response without repeated unit key"
    })) {
      const restoredResponse = await requestJsonAt<{
        testRun: { unitResponses: Record<string, string> };
      }>(
        isolated.baseUrl,
        `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
        {
          method: "POST",
          body: { responseUnitKey, status: "running", unitResponse }
        }
      );
      assert.equal(restoredResponse.status, 200);
    }

    const unknownUnitSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "unit-missing",
          status: "paused",
          unitResponse: "This should not be stored"
        }
      }
    );

    assert.equal(unknownUnitSave.status, 404);
    assert.equal(unknownUnitSave.body.error, "unit_not_found");

    const invalidStatusSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "unit-intro",
          status: "completed",
          unitResponse: "This should not be stored either"
        }
      }
    );

    assert.equal(invalidStatusSave.status, 400);
    assert.equal(invalidStatusSave.body.error, "test_run_progress_status_invalid");

    const invalidDeliveryIdSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          deliveryId: "invalid delivery id",
          status: "running"
        }
      }
    );
    assert.equal(invalidDeliveryIdSave.status, 400);
    assert.equal(
      invalidDeliveryIdSave.body.error,
      "participant_delivery_id_invalid"
    );

    const invalidCurrentUnitSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: 42,
          status: "paused",
          unitResponse: "This should not be stored either"
        }
      }
    );

    assert.equal(invalidCurrentUnitSave.status, 400);
    assert.equal(invalidCurrentUnitSave.body.error, "current_unit_key_invalid");

    const invalidUnitResponseSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          currentUnitKey: "unit-intro",
          status: "paused",
          unitResponse: { text: "This should not be stored either" }
        }
      }
    );

    assert.equal(invalidUnitResponseSave.status, 400);
    assert.equal(invalidUnitResponseSave.body.error, "unit_response_invalid");

    const invalidTestLogSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          status: "running",
          logs: [{
            unitKey: "unit-practice",
            entries: [{ key: "PLAYER_EVENT", timeStamp: -1 }]
          }]
        }
      }
    );
    assert.equal(invalidTestLogSave.status, 400);
    assert.equal(
      invalidTestLogSave.body.error,
      "participant_test_log_timestamp_invalid"
    );

    const malformedTestLogSave = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          status: "running",
          logs: { key: "not-an-array" }
        }
      }
    );
    assert.equal(malformedTestLogSave.status, 400);
    assert.equal(
      malformedTestLogSave.body.error,
      "participant_test_logs_invalid"
    );

    const invalidSaveTestRunId = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/test-runs/%20/save-progress",
      {
        method: "POST",
        body: {
          currentUnitKey: "unit-intro",
          status: "running",
          unitResponse: "This should not be stored either"
        }
      }
    );

    assert.equal(invalidSaveTestRunId.status, 400);
    assert.equal(invalidSaveTestRunId.body.error, "test_run_id_required");

    const invalidResumeTestRunId = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/test-runs/%20/resume",
      { method: "POST" }
    );

    assert.equal(invalidResumeTestRunId.status, 400);
    assert.equal(invalidResumeTestRunId.body.error, "test_run_id_required");

    const invalidCompleteTestRunId = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/test-runs/%20/complete",
      { method: "POST" }
    );

    assert.equal(invalidCompleteTestRunId.status, 400);
    assert.equal(invalidCompleteTestRunId.body.error, "test_run_id_required");

    const missingLaunchIdentity = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/starter:launch",
      {
        method: "POST",
        body: {}
      }
    );

    assert.equal(missingLaunchIdentity.status, 400);
    assert.equal(
      missingLaunchIdentity.body.error,
      "participant_login_key_required"
    );

    const invalidLaunchBooklet = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/starter:launch",
      {
        method: "POST",
        body: {
          participantSessionId:
            participantSignIn.body.participantSession.participantSessionId,
          bookletKey: { key: "booklet:demo" }
        }
      }
    );

    assert.equal(invalidLaunchBooklet.status, 400);
    assert.equal(invalidLaunchBooklet.body.error, "booklet_key_invalid");

    const stateAfterResponse = await requestJsonAt<{
      currentRunState: {
        scope: {
          tenantKey: string;
          workspaceKey: string;
        };
        testRun: { unitResponses: Record<string, string> };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${participantSignIn.body.participantSession.participantSessionId}/current-state`
    );

    assert.equal(stateAfterResponse.status, 200);
    assert.deepEqual(stateAfterResponse.body.currentRunState.scope, {
      tenantKey: "demo-tenant",
      workspaceKey: "demo-workspace"
    });
    assert.equal(
      stateAfterResponse.body.currentRunState.testRun.unitResponses["unit-intro"],
      "My first demo response"
    );
    assert.equal(
      stateAfterResponse.body.currentRunState.testRun.unitResponses[
        "unit-practice"
      ],
      "Practice response without repeated unit key"
    );

    const detailedResponses = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        groupKey: string;
        testRunId: string;
        bookletKey: string;
        unitKey: string;
        response: string;
        responseLength: number;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/responses/detailed",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(detailedResponses.status, 200);
    assert.deepEqual(detailedResponses.body.items.map(item => item.unitKey), [
      "unit-intro",
      "unit-practice"
    ]);
    const introResponse = detailedResponses.body.items.find(
      item => item.unitKey === "unit-intro"
    );
    const practiceResponse = detailedResponses.body.items.find(
      item => item.unitKey === "unit-practice"
    );
    assert.equal(introResponse?.loginKey, "student-demo");
    assert.equal(introResponse?.groupKey, "group:student-demo");
    assert.equal(introResponse?.bookletKey, "booklet:demo");
    assert.equal(introResponse?.response, "My first demo response");
    assert.equal(introResponse?.responseLength, 22);
    assert.equal(
      practiceResponse?.response,
      "Practice response without repeated unit key"
    );

    const filteredDetailedResponses = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        groupKey: string;
        bookletKey: string;
        testRunId: string;
        unitKey: string;
        status: string;
      }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/responses/detailed?loginKey=student-demo&groupKey=group%3Astudent-demo&bookletKey=booklet%3Ademo&participantSessionId=${participantSignIn.body.participantSession.participantSessionId}&testRunId=${resumed.body.testRun.testRunId}&unitKey=unit-intro&status=running&limit=1`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(filteredDetailedResponses.status, 200);
    assert.equal(filteredDetailedResponses.body.items.length, 1);
    assert.equal(filteredDetailedResponses.body.items[0]?.loginKey, "student-demo");
    assert.equal(filteredDetailedResponses.body.items[0]?.bookletKey, "booklet:demo");
    assert.equal(filteredDetailedResponses.body.items[0]?.unitKey, "unit-intro");
    assert.equal(filteredDetailedResponses.body.items[0]?.status, "running");

    const participantSessionsCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/participant-sessions.csv?loginKey=student-demo&groupKey=group%3Astudent-demo&limit=1",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(participantSessionsCsv.status, 200);
    assert.equal(participantSessionsCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      participantSessionsCsv.body,
      /^tenantKey,workspaceKey,participantSessionId,loginKey,groupKey,groupLabel,executionMode,sessionStatus,/
    );
    assert.match(
      participantSessionsCsv.body,
      new RegExp(
        `"demo-tenant","demo-workspace","${participantSignIn.body.participantSession.participantSessionId}","student-demo","group:student-demo","Demo Group","run-hot-return"`
      )
    );

    const invalidDetailedResponseStatus = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/responses/detailed?status=unknown",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(invalidDetailedResponseStatus.status, 400);
    assert.equal(
      invalidDetailedResponseStatus.body.error,
      "detailed_response_status_invalid"
    );

    const invalidDetailedResponseLimit = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/responses/detailed?limit=0",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(invalidDetailedResponseLimit.status, 400);
    assert.equal(
      invalidDetailedResponseLimit.body.error,
      "detailed_response_limit_invalid"
    );

    const studyMonitor = await requestJsonAt<{
      studyMonitorSummary: {
        participantSessionCount: number;
        testRunCount: number;
        runningCount: number;
        responseCount: number;
        reviewCount: number;
        bookletProgress: Array<{
          bookletKey: string;
          displayLabel: string;
          participantSessionCount: number;
          testRunCount: number;
          runningCount: number;
          responseCount: number;
          unitCount: number;
        }>;
        unitProgress: Array<{
          unitKey: string;
          expectedRunCount: number;
          responseCount: number;
          missingResponseCount: number;
          unexpectedResponseCount: number;
        }>;
        groups: Array<{
          groupKey: string;
          participantSessionCount: number;
          runningCount: number;
          responseCount: number;
          reviewCount: number;
        }>;
        attentionItems: Array<{
          subjectType: string;
          key: string;
          label: string;
          score: number;
          missingResponseCount: number;
          unexpectedResponseCount: number;
          notStartedCount: number;
          runningCount: number;
          pausedCount: number;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/summary",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitor.status, 200);
    assert.equal(studyMonitor.body.studyMonitorSummary.participantSessionCount, 1);
    assert.equal(studyMonitor.body.studyMonitorSummary.testRunCount, 1);
    assert.equal(studyMonitor.body.studyMonitorSummary.runningCount, 1);
    assert.equal(studyMonitor.body.studyMonitorSummary.responseCount, 2);
    assert.equal(studyMonitor.body.studyMonitorSummary.reviewCount, 0);
    assert.deepEqual(
      studyMonitor.body.studyMonitorSummary.bookletProgress.map(booklet => ({
        bookletKey: booklet.bookletKey,
        displayLabel: booklet.displayLabel,
        participantSessionCount: booklet.participantSessionCount,
        testRunCount: booklet.testRunCount,
        runningCount: booklet.runningCount,
        responseCount: booklet.responseCount,
        unitCount: booklet.unitCount
      })),
      [
        {
          bookletKey: "booklet:demo",
          displayLabel: "Demo Booklet",
          participantSessionCount: 1,
          testRunCount: 1,
          runningCount: 1,
          responseCount: 2,
          unitCount: 3
        }
      ]
    );
    assert.deepEqual(
      studyMonitor.body.studyMonitorSummary.unitProgress.map(unit => ({
        unitKey: unit.unitKey,
        expectedRunCount: unit.expectedRunCount,
        responseCount: unit.responseCount,
        missingResponseCount: unit.missingResponseCount,
        unexpectedResponseCount: unit.unexpectedResponseCount
      })),
      [
        {
          unitKey: "unit-finish",
          expectedRunCount: 1,
          responseCount: 0,
          missingResponseCount: 1,
          unexpectedResponseCount: 0
        },
        {
          unitKey: "unit-intro",
          expectedRunCount: 1,
          responseCount: 1,
          missingResponseCount: 0,
          unexpectedResponseCount: 0
        },
        {
          unitKey: "unit-practice",
          expectedRunCount: 1,
          responseCount: 1,
          missingResponseCount: 0,
          unexpectedResponseCount: 0
        }
      ]
    );
    assert.equal(
      studyMonitor.body.studyMonitorSummary.groups[0]?.groupKey,
      "group:student-demo"
    );
    assert.equal(
      studyMonitor.body.studyMonitorSummary.groups[0]?.participantSessionCount,
      1
    );
    assert.equal(studyMonitor.body.studyMonitorSummary.groups[0]?.reviewCount, 0);
    assert.deepEqual(
      studyMonitor.body.studyMonitorSummary.attentionItems.map(item => ({
        subjectType: item.subjectType,
        key: item.key,
        label: item.label,
        score: item.score,
        missingResponseCount: item.missingResponseCount,
        unexpectedResponseCount: item.unexpectedResponseCount,
        notStartedCount: item.notStartedCount,
        runningCount: item.runningCount,
        pausedCount: item.pausedCount
      })),
      [
        {
          subjectType: "unit",
          key: "unit-finish",
          label: "Finish",
          score: 100,
          missingResponseCount: 1,
          unexpectedResponseCount: 0,
          notStartedCount: 0,
          runningCount: 0,
          pausedCount: 0
        },
        {
          subjectType: "group",
          key: "group:student-demo",
          label: "Demo Group",
          score: 10,
          missingResponseCount: 0,
          unexpectedResponseCount: 0,
          notStartedCount: 0,
          runningCount: 1,
          pausedCount: 0
        },
        {
          subjectType: "booklet",
          key: "booklet:demo",
          label: "Demo Booklet",
          score: 10,
          missingResponseCount: 0,
          unexpectedResponseCount: 0,
          notStartedCount: 0,
          runningCount: 1,
          pausedCount: 0
        }
      ]
    );

    const participantMatrix = await requestJsonAt<{
      studyMonitorParticipantMatrix: {
        rows: Array<{
          loginKey: string;
          groupKey: string;
          displayName: string | null;
          bookletKey: string | null;
          testRunStatus: string;
          unitKey: string;
          unitLabel: string;
          answered: boolean;
          responseLength: number;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/participants",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(participantMatrix.status, 200);
    const introMatrixRow =
      participantMatrix.body.studyMonitorParticipantMatrix.rows.find(
        row => row.loginKey === "student-demo" && row.unitKey === "unit-intro"
      );
    assert.deepEqual(
      {
        groupKey: introMatrixRow?.groupKey,
        displayName: introMatrixRow?.displayName,
        testRunStatus: introMatrixRow?.testRunStatus,
        unitLabel: introMatrixRow?.unitLabel,
        answered: introMatrixRow?.answered
      },
      {
        groupKey: "group:student-demo",
        displayName: "Demo Student",
        testRunStatus: "running",
        unitLabel: "Introduction",
        answered: true
      }
    );
    assert.ok((introMatrixRow?.responseLength ?? 0) > 0);

    const bookletFilteredParticipantMatrix = await requestJsonAt<{
      studyMonitorParticipantMatrix: {
        rows: Array<{
          bookletKey: string | null;
          rosterBookletKey: string | null;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/participants?bookletKey=booklet%3Ademo&limit=10",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(bookletFilteredParticipantMatrix.status, 200);
    assert.ok(
      bookletFilteredParticipantMatrix.body.studyMonitorParticipantMatrix.rows.length > 0
    );
    assert.ok(
      bookletFilteredParticipantMatrix.body.studyMonitorParticipantMatrix.rows.every(
        row =>
          row.bookletKey === "booklet:demo" ||
          row.rosterBookletKey === "booklet:demo"
      )
    );

    const participantDetail = await requestJsonAt<{
      studyMonitorParticipant: {
        loginKey: string;
        groupKey: string | null;
        displayName: string | null;
        participantSessionCount: number;
        testRunCount: number;
        responseCount: number;
        unitRows: Array<{
          unitKey: string;
          answered: boolean;
          responseLength: number;
          testRunStatus: string;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/participants/student-demo",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(participantDetail.status, 200);
    const participantIntroRow =
      participantDetail.body.studyMonitorParticipant.unitRows.find(
        row => row.unitKey === "unit-intro"
      );
    assert.deepEqual(
      {
        loginKey: participantDetail.body.studyMonitorParticipant.loginKey,
        groupKey: participantDetail.body.studyMonitorParticipant.groupKey,
        displayName: participantDetail.body.studyMonitorParticipant.displayName,
        participantSessionCount:
          participantDetail.body.studyMonitorParticipant.participantSessionCount,
        testRunCount: participantDetail.body.studyMonitorParticipant.testRunCount,
        introAnswered: participantIntroRow?.answered,
        introStatus: participantIntroRow?.testRunStatus
      },
      {
        loginKey: "student-demo",
        groupKey: "group:student-demo",
        displayName: "Demo Student",
        participantSessionCount: 1,
        testRunCount: 1,
        introAnswered: true,
        introStatus: "running"
      }
    );
    assert.ok(participantDetail.body.studyMonitorParticipant.responseCount >= 1);
    assert.ok((participantIntroRow?.responseLength ?? 0) > 0);

    const studyMonitorCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/study-monitor.csv",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitorCsv.status, 200);
    assert.equal(studyMonitorCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      studyMonitorCsv.body,
      /^tenantKey,workspaceKey,section,key,label,groupKey,bookletKey,unitKey,loginKey,expectedParticipantCount,rosterEntryCount,participantSessionCount,testRunCount,notStartedCount,runningCount,pausedCount,completedCount,responseCount,reviewCount,unitCount,expectedRunCount,rosterExpectedCount,missingResponseCount,unexpectedResponseCount,completedRunCount,latestActivityAt,generatedAt\n/
    );
    assert.match(
      studyMonitorCsv.body,
      /"demo-tenant","demo-workspace","workspace","demo-workspace","demo-workspace monitor"/
    );
    assert.match(
      studyMonitorCsv.body,
      /"demo-tenant","demo-workspace","group","group:student-demo","Demo Group","group:student-demo"/
    );
    assert.match(
      studyMonitorCsv.body,
      /"demo-tenant","demo-workspace","booklet","booklet:demo","Demo Booklet","","booklet:demo"/
    );

    const studyMonitorParticipantMatrixCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/study-monitor-participants.csv",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitorParticipantMatrixCsv.status, 200);
    assert.equal(
      studyMonitorParticipantMatrixCsv.contentType,
      "text/csv; charset=utf-8"
    );
    assert.match(
      studyMonitorParticipantMatrixCsv.body,
      /^tenantKey,workspaceKey,generatedAt,loginKey,groupKey,groupLabel,displayName,rosterBookletKey,participantSessionId,participantSessionStatus,testRunId,testRunStatus,bookletKey,unitKey,unitLabel,expected,answered,responseLength,reviewCount,latestActivityAt\n/
    );
    assert.match(
      studyMonitorParticipantMatrixCsv.body,
      /"demo-tenant","demo-workspace","[^"]+","student-demo","group:student-demo","Demo Group","Demo Student","booklet:demo","[^"]+","launched","[^"]+","running","booklet:demo","unit-intro","Introduction","true","true","[^"]+","0","[^"]+"/
    );
    assert.match(
      studyMonitorParticipantMatrixCsv.body,
      /"demo-tenant","demo-workspace","[^"]+","student-demo","group:student-demo","Demo Group","Demo Student","booklet:demo","[^"]+","launched","[^"]+","running","booklet:demo","unit-finish","Finish","true","false","0","0","[^"]+"/
    );

    const studyMonitorRunCsv = await requestTextAt(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/study-monitor-runs/${resumed.body.testRun.testRunId}.csv`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitorRunCsv.status, 200);
    assert.equal(studyMonitorRunCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      studyMonitorRunCsv.body,
      /^tenantKey,workspaceKey,generatedAt,testRunId,participantSessionId,loginKey,groupKey,groupLabel,displayName,bookletKey,bookletLabel,testRunStatus,currentUnitKey,adaptiveStates,testletTimers,unitKey,unitLabel,expected,current,answered,responseLength,reviewCount,response\n/
    );
    assert.match(
      studyMonitorRunCsv.body,
      /"demo-tenant","demo-workspace","[^"]+","[^"]+","[^"]+","student-demo","group:student-demo","Demo Group","Demo Student","booklet:demo","Demo Booklet","running","unit-practice","\{\}","\[\]","unit-intro","Introduction","true","false","true","22","0","My first demo response"/
    );
    assert.match(
      studyMonitorRunCsv.body,
      /"demo-tenant","demo-workspace","[^"]+","[^"]+","[^"]+","student-demo","group:student-demo","Demo Group","Demo Student","booklet:demo","Demo Booklet","running","unit-practice","\{\}","\[\]","unit-practice","Practice","true","true","true","43","0","Practice response without repeated unit key"/
    );

    const filteredStudyMonitorParticipantMatrixCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/study-monitor-participants.csv?bookletKey=booklet%3Ademo&unitKey=unit-intro&limit=10",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(filteredStudyMonitorParticipantMatrixCsv.status, 200);
    assert.match(
      filteredStudyMonitorParticipantMatrixCsv.body,
      /^tenantKey,workspaceKey,generatedAt,loginKey,groupKey,groupLabel,displayName,rosterBookletKey,participantSessionId,participantSessionStatus,testRunId,testRunStatus,bookletKey,unitKey,unitLabel,expected,answered,responseLength,reviewCount,latestActivityAt\n/
    );
    assert.match(filteredStudyMonitorParticipantMatrixCsv.body, /booklet:demo/);
    assert.match(filteredStudyMonitorParticipantMatrixCsv.body, /unit-intro/);
    assert.equal(
      filteredStudyMonitorParticipantMatrixCsv.body.trim().split("\n").length,
      2
    );

    const openRunsCsv = await requestTextAt(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/open-runs.csv?loginKey=student-demo&groupKey=group%3Astudent-demo&bookletKey=booklet%3Ademo&participantSessionId=${participantSignIn.body.participantSession.participantSessionId}&testRunId=${resumed.body.testRun.testRunId}&unitKey=unit-practice&status=running&limit=1`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(openRunsCsv.status, 200);
    assert.equal(openRunsCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      openRunsCsv.body,
      /^tenantKey,workspaceKey,participantSessionId,testRunId,loginKey,groupKey,executionMode,bookletKey,bookletLabel,bookletSpecies,bookletError,bookletAssignmentKey,bookletStates,testState,status,locked,currentUnitKey,currentUnitLabel,currentBlockKey,currentBlockLabel,activeTestletTimer,updatedAt,rosterBookletKey,rosterDisplayName,currentUnitState\n/
    );
    assert.match(
      openRunsCsv.body,
      /"demo-tenant","demo-workspace","[^"]+","[^"]+","student-demo","group:student-demo","run-hot-return","booklet:demo","Demo Booklet","species: 0","","booklet:demo","\{\}","\{""CONTROLLER"":""RUNNING"",""CURRENT_UNIT_ID"":""unit-practice"",""CONNECTION"":""POLLING""\}","running","false","unit-practice","Practice","","","","[^"]+","booklet:demo","Demo Student"/
    );
    assert.equal(openRunsCsv.body.trim().split("\n").length, 2);
    assert.match(
      studyMonitorCsv.body,
      /"demo-tenant","demo-workspace","unit","unit-finish","Finish","","","unit-finish"/
    );

    const responseCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/responses.csv",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(responseCsv.status, 200);
    assert.equal(responseCsv.contentType, "text/csv; charset=utf-8");
    assert.match(responseCsv.body, /^tenantKey,workspaceKey,loginKey,groupKey,/);
    assert.match(
      responseCsv.body,
      /"demo-tenant","demo-workspace","student-demo","group:student-demo".*"unit-intro","My first demo response"/
    );

    const filteredResponseCsv = await requestTextAt(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/responses.csv?testRunId=${resumed.body.testRun.testRunId}&unitKey=unit-intro&limit=1`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(filteredResponseCsv.status, 200);
    assert.match(filteredResponseCsv.body, /"unit-intro","My first demo response"/);

    const createdReview = await requestJsonAt<{
      item: {
        review: {
          reviewId: string;
          reviewerId: string;
          category: string;
          comment: string;
          unitKey: string | null;
          originalUnitId: string | null;
          userAgent: string | null;
        };
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`,
          "user-agent": "integration-review-agent/1.0"
        },
        body: {
          participantSessionId:
            participantSignIn.body.participantSession.participantSessionId,
          testRunId: resumed.body.testRun.testRunId,
          unitKey: "unit-intro",
          reviewerId: "integration-reviewer",
          category: "quality-check",
          comment: "Initial integration review"
        }
      }
    );

    assert.equal(createdReview.status, 201);
    assert.equal(createdReview.body.item.review.reviewerId, "integration-reviewer");
    assert.equal(createdReview.body.item.review.unitKey, "unit-intro");
    assert.equal(createdReview.body.item.review.originalUnitId, "unit-intro");
    assert.equal(
      createdReview.body.item.review.userAgent,
      "integration-review-agent/1.0"
    );

    const unknownUnitReview = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          participantSessionId:
            participantSignIn.body.participantSession.participantSessionId,
          testRunId: resumed.body.testRun.testRunId,
          unitKey: "unit-missing",
          reviewerId: "integration-reviewer",
          category: "quality-check",
          comment: "Review should reject unknown unit"
        }
      }
    );

    assert.equal(unknownUnitReview.status, 404);
    assert.equal(unknownUnitReview.body.error, "unit_not_found");

    const unknownUnitReviewUpdate = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews/${createdReview.body.item.review.reviewId}`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          unitKey: "unit-missing"
        }
      }
    );

    assert.equal(unknownUnitReviewUpdate.status, 404);
    assert.equal(unknownUnitReviewUpdate.body.error, "unit_not_found");

    const updatedReview = await requestJsonAt<{
      item: {
        review: {
          reviewId: string;
          category: string;
          comment: string;
          originalUnitId: string | null;
          userAgent: string | null;
        };
      };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews/${createdReview.body.item.review.reviewId}`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          category: "final-check",
          comment: "Updated integration review"
        }
      }
    );

    assert.equal(updatedReview.status, 200);
    assert.equal(updatedReview.body.item.review.category, "final-check");
    assert.equal(updatedReview.body.item.review.comment, "Updated integration review");
    assert.equal(updatedReview.body.item.review.originalUnitId, "unit-intro");
    assert.equal(
      updatedReview.body.item.review.userAgent,
      "integration-review-agent/1.0"
    );

    const reviews = await requestJsonAt<{
      items: Array<{
        review: {
          reviewId: string;
          category: string;
          comment: string;
        };
        participantSession: { loginKey: string } | null;
        testRun: { bookletKey: string } | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(reviews.status, 200);
    assert.equal(reviews.body.items.length, 1);
    assert.equal(reviews.body.items[0]?.review.comment, "Updated integration review");
    assert.equal(reviews.body.items[0]?.participantSession?.loginKey, "student-demo");
    assert.equal(reviews.body.items[0]?.testRun?.bookletKey, "booklet:demo");

    const filteredReviews = await requestJsonAt<{
      items: Array<{
        review: {
          reviewerId: string;
          category: string;
          unitKey: string | null;
        };
        participantSession: { loginKey: string; groupKey: string } | null;
        testRun: { bookletKey: string } | null;
      }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews?loginKey=student-demo&groupKey=group%3Astudent-demo&bookletKey=booklet%3Ademo&participantSessionId=${participantSignIn.body.participantSession.participantSessionId}&testRunId=${resumed.body.testRun.testRunId}&unitKey=unit-intro&reviewerId=integration-reviewer&category=final-check&limit=1`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(filteredReviews.status, 200);
    assert.equal(filteredReviews.body.items.length, 1);
    assert.equal(filteredReviews.body.items[0]?.review.reviewerId, "integration-reviewer");
    assert.equal(filteredReviews.body.items[0]?.review.category, "final-check");
    assert.equal(filteredReviews.body.items[0]?.participantSession?.loginKey, "student-demo");
    assert.equal(filteredReviews.body.items[0]?.testRun?.bookletKey, "booklet:demo");

    const invalidReviewLimit = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews?limit=0",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(invalidReviewLimit.status, 400);
    assert.equal(invalidReviewLimit.body.error, "workspace_review_limit_invalid");

    const reviewedStudyMonitor = await requestJsonAt<{
      studyMonitorSummary: {
        reviewCount: number;
        groups: Array<{ groupKey: string; reviewCount: number }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/summary",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(reviewedStudyMonitor.status, 200);
    assert.equal(reviewedStudyMonitor.body.studyMonitorSummary.reviewCount, 1);
    assert.equal(
      reviewedStudyMonitor.body.studyMonitorSummary.groups[0]?.groupKey,
      "group:student-demo"
    );
    assert.equal(
      reviewedStudyMonitor.body.studyMonitorSummary.groups[0]?.reviewCount,
      1
    );

    const participantSessionDetail = await requestJsonAt<{
      participantSessionDetail: {
        responseCount: number;
        reviewCount: number;
        runSummaries: Array<{
          testRun: { testRunId: string; status: string };
          responseCount: number;
          reviewCount: number;
        }>;
        reviews: Array<{ reviewId: string; comment: string }>;
      };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-sessions/${participantSignIn.body.participantSession.participantSessionId}`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(participantSessionDetail.status, 200);
    assert.equal(participantSessionDetail.body.participantSessionDetail.responseCount, 2);
    assert.equal(participantSessionDetail.body.participantSessionDetail.reviewCount, 1);
    assert.equal(
      participantSessionDetail.body.participantSessionDetail.runSummaries[0]?.testRun
        .testRunId,
      resumed.body.testRun.testRunId
    );
    assert.equal(
      participantSessionDetail.body.participantSessionDetail.runSummaries[0]
        ?.responseCount,
      2
    );
    assert.equal(
      participantSessionDetail.body.participantSessionDetail.runSummaries[0]
        ?.reviewCount,
      1
    );
    assert.equal(
      participantSessionDetail.body.participantSessionDetail.reviews[0]?.comment,
      "Updated integration review"
    );

    const studyMonitorGroup = await requestJsonAt<{
      studyMonitorGroup: {
        groupKey: string;
        groupLabel: string;
        participantSessionCount: number;
        testRunCount: number;
        notStartedCount: number;
        runningCount: number;
        pausedCount: number;
        completedCount: number;
        responseCount: number;
        reviewCount: number;
        sessions: Array<{
          participantSession: { participantSessionId: string; loginKey: string };
          latestTestRun: { testRunId: string; status: string } | null;
          testRunCount: number;
          responseCount: number;
          reviewCount: number;
        }>;
        testRuns: Array<{
          testRun: { testRunId: string; status: string };
          responseCount: number;
          reviewCount: number;
        }>;
        unitProgress: Array<{
          unitKey: string;
          expectedRunCount: number;
          responseCount: number;
          missingResponseCount: number;
          unexpectedResponseCount: number;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/groups/group%3Astudent-demo",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitorGroup.status, 200);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.groupKey, "group:student-demo");
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.groupLabel, "Demo Group");
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.participantSessionCount, 1);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.testRunCount, 1);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.notStartedCount, 0);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.runningCount, 1);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.pausedCount, 0);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.completedCount, 0);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.responseCount, 2);
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.reviewCount, 1);
    assert.equal(
      studyMonitorGroup.body.studyMonitorGroup.sessions[0]?.participantSession.loginKey,
      "student-demo"
    );
    assert.equal(
      studyMonitorGroup.body.studyMonitorGroup.sessions[0]?.latestTestRun?.testRunId,
      resumed.body.testRun.testRunId
    );
    assert.equal(
      studyMonitorGroup.body.studyMonitorGroup.sessions[0]?.responseCount,
      2
    );
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.sessions[0]?.reviewCount, 1);
    assert.equal(
      studyMonitorGroup.body.studyMonitorGroup.testRuns[0]?.testRun.testRunId,
      resumed.body.testRun.testRunId
    );
    assert.equal(studyMonitorGroup.body.studyMonitorGroup.testRuns[0]?.reviewCount, 1);
    assert.deepEqual(
      studyMonitorGroup.body.studyMonitorGroup.unitProgress.map(unit => ({
        unitKey: unit.unitKey,
        expectedRunCount: unit.expectedRunCount,
        responseCount: unit.responseCount,
        missingResponseCount: unit.missingResponseCount,
        unexpectedResponseCount: unit.unexpectedResponseCount
      })),
      [
        {
          unitKey: "unit-finish",
          expectedRunCount: 1,
          responseCount: 0,
          missingResponseCount: 1,
          unexpectedResponseCount: 0
        },
        {
          unitKey: "unit-intro",
          expectedRunCount: 1,
          responseCount: 1,
          missingResponseCount: 0,
          unexpectedResponseCount: 0
        },
        {
          unitKey: "unit-practice",
          expectedRunCount: 1,
          responseCount: 1,
          missingResponseCount: 0,
          unexpectedResponseCount: 0
        }
      ]
    );

    const studyMonitorBooklet = await requestJsonAt<{
      studyMonitorBooklet: {
        bookletKey: string;
        displayLabel: string;
        participantSessionCount: number;
        testRunCount: number;
        runningCount: number;
        responseCount: number;
        reviewCount: number;
        unitCount: number;
        testRuns: Array<{
          testRun: { testRunId: string; status: string; bookletKey: string };
          participantSession: { loginKey: string; groupKey: string } | null;
          responseCount: number;
          reviewCount: number;
        }>;
        unitProgress: Array<{
          unitKey: string;
          expectedRunCount: number;
          responseCount: number;
          missingResponseCount: number;
          unexpectedResponseCount: number;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/booklets/booklet%3Ademo",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitorBooklet.status, 200);
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.bookletKey,
      "booklet:demo"
    );
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.displayLabel,
      "Demo Booklet"
    );
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.participantSessionCount,
      1
    );
    assert.equal(studyMonitorBooklet.body.studyMonitorBooklet.testRunCount, 1);
    assert.equal(studyMonitorBooklet.body.studyMonitorBooklet.runningCount, 1);
    assert.equal(studyMonitorBooklet.body.studyMonitorBooklet.responseCount, 2);
    assert.equal(studyMonitorBooklet.body.studyMonitorBooklet.reviewCount, 1);
    assert.equal(studyMonitorBooklet.body.studyMonitorBooklet.unitCount, 3);
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.testRuns[0]?.testRun.testRunId,
      resumed.body.testRun.testRunId
    );
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.testRuns[0]?.participantSession
        ?.loginKey,
      "student-demo"
    );
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.testRuns[0]?.responseCount,
      2
    );
    assert.equal(
      studyMonitorBooklet.body.studyMonitorBooklet.testRuns[0]?.reviewCount,
      1
    );
    assert.deepEqual(
      studyMonitorBooklet.body.studyMonitorBooklet.unitProgress.map(unit => ({
        unitKey: unit.unitKey,
        expectedRunCount: unit.expectedRunCount,
        responseCount: unit.responseCount,
        missingResponseCount: unit.missingResponseCount,
        unexpectedResponseCount: unit.unexpectedResponseCount
      })),
      [
        {
          unitKey: "unit-finish",
          expectedRunCount: 1,
          responseCount: 0,
          missingResponseCount: 1,
          unexpectedResponseCount: 0
        },
        {
          unitKey: "unit-intro",
          expectedRunCount: 1,
          responseCount: 1,
          missingResponseCount: 0,
          unexpectedResponseCount: 0
        },
        {
          unitKey: "unit-practice",
          expectedRunCount: 1,
          responseCount: 1,
          missingResponseCount: 0,
          unexpectedResponseCount: 0
        }
      ]
    );

    const missingStudyMonitorBooklet = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/booklets/booklet%3Amissing",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(missingStudyMonitorBooklet.status, 404);
    assert.equal(
      missingStudyMonitorBooklet.body.error,
      "study_monitor_booklet_not_found"
    );

    const studyMonitorUnit = await requestJsonAt<{
      studyMonitorUnit: {
        unitKey: string;
        displayLabel: string;
        expectedRunCount: number;
        responseCount: number;
        missingResponseCount: number;
        unexpectedResponseCount: number;
        completedRunCount: number;
        reviewCount: number;
        testRuns: Array<{
          testRun: { testRunId: string; status: string; bookletKey: string };
          participantSession: { loginKey: string; groupKey: string } | null;
          expected: boolean;
          answered: boolean;
          response: string | null;
          responseLength: number;
          reviewCount: number;
        }>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/units/unit-intro",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(studyMonitorUnit.status, 200);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.unitKey, "unit-intro");
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.displayLabel, "Introduction");
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.expectedRunCount, 1);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.responseCount, 1);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.missingResponseCount, 0);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.unexpectedResponseCount, 0);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.completedRunCount, 0);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.reviewCount, 1);
    assert.equal(
      studyMonitorUnit.body.studyMonitorUnit.testRuns[0]?.testRun.testRunId,
      resumed.body.testRun.testRunId
    );
    assert.equal(
      studyMonitorUnit.body.studyMonitorUnit.testRuns[0]?.participantSession?.loginKey,
      "student-demo"
    );
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.testRuns[0]?.expected, true);
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.testRuns[0]?.answered, true);
    assert.equal(
      studyMonitorUnit.body.studyMonitorUnit.testRuns[0]?.response,
      "My first demo response"
    );
    assert.equal(studyMonitorUnit.body.studyMonitorUnit.testRuns[0]?.reviewCount, 1);

    const missingStudyMonitorUnit = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/units/unit-missing",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(missingStudyMonitorUnit.status, 404);
    assert.equal(missingStudyMonitorUnit.body.error, "study_monitor_unit_not_found");

    const reviewCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/reviews.csv",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(reviewCsv.status, 200);
    assert.equal(reviewCsv.contentType, "text/csv; charset=utf-8");
    assert.match(reviewCsv.body, /^tenantKey,workspaceKey,reviewId,loginKey,/);
    assert.match(
      reviewCsv.body,
      /"demo-tenant","demo-workspace".*"student-demo","group:student-demo".*"unit-intro","unit-intro","","","integration-review-agent\/1\.0","integration-reviewer","0","final-check","final-check","Updated integration review"/
    );

    const filteredReviewCsv = await requestTextAt(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/reviews.csv?bookletKey=booklet%3Ademo&reviewerId=integration-reviewer&category=final-check&limit=1`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(filteredReviewCsv.status, 200);
    assert.match(
      filteredReviewCsv.body,
      /"unit-intro","unit-intro","","","integration-review-agent\/1\.0","integration-reviewer","0","final-check","final-check","Updated integration review"/
    );

    const deletedReview = await requestJsonAt<{ deletedReviewId: string }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews/${createdReview.body.item.review.reviewId}`,
      {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(deletedReview.status, 200);
    assert.equal(
      deletedReview.body.deletedReviewId,
      createdReview.body.item.review.reviewId
    );

    const participantTestLogs = await requestJsonAt<{
      items: Array<{
        testLog: {
          testRunId: string;
          unitKey: string | null;
          originalUnitId: string | null;
          logKey: string;
          logContent: string;
        };
        loginKey: string;
        groupKey: string;
        bookletKey: string;
      }>;
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs?loginKey=student-demo&testRunId=${resumed.body.testRun.testRunId}&limit=100`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(participantTestLogs.status, 200);
    assert.ok(participantTestLogs.body.items.length >= 8);
    assert.ok(
      participantTestLogs.body.items.some(item =>
        item.testLog.logKey === "CONTROLLER" &&
        item.testLog.logContent === "RUNNING" &&
        item.testLog.unitKey === null
      )
    );
    assert.equal(
      participantTestLogs.body.items.filter(item =>
        item.testLog.logKey === "PLAYER_EVENT" &&
        item.testLog.logContent === "answer changed" &&
        item.testLog.unitKey === "unit-intro"
      ).length,
      1,
      "Replaying one delivery must not duplicate participant Player logs."
    );
    assert.equal(
      participantTestLogs.body.items.filter(item =>
        item.testLog.logKey === "LOADCOMPLETE" &&
        item.testLog.unitKey === null &&
        item.testLog.originalUnitId === null
      ).length,
      1,
      "Replaying one delivery must not duplicate test-wide load logs."
    );
    assert.ok(
      participantTestLogs.body.items.some(item =>
        item.testLog.logKey === "PLAYER_EVENT" &&
        item.testLog.logContent === "answer changed" &&
        item.testLog.unitKey === "unit-intro" &&
        item.testLog.originalUnitId === "UNIT.INTRO.ORIGINAL" &&
        item.loginKey === "student-demo" &&
        item.groupKey === "group:student-demo" &&
        item.bookletKey === "booklet:demo"
      )
    );

    const invalidParticipantTestLogLimit = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs?limit=0",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(invalidParticipantTestLogLimit.status, 400);
    assert.equal(
      invalidParticipantTestLogLimit.body.error,
      "participant_test_log_limit_invalid"
    );

    const logCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/logs.csv?logKey=PLAYER_EVENT&unitKey=unit-intro",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(logCsv.status, 200);
    assert.equal(logCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      logCsv.body,
      /^"groupname";"loginname";"code";"bookletname";"unitname";"originalUnitId";"timestamp";"logentry"\n/
    );
    assert.match(
      logCsv.body,
      /"group:student-demo";"student-demo";"";"booklet:demo";"unit-intro";"UNIT.INTRO.ORIGINAL";"1700000000000";"PLAYER_EVENT = ""answer changed"""/
    );

    const activityCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/activity-events.csv",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(activityCsv.status, 200);
    assert.equal(activityCsv.contentType, "text/csv; charset=utf-8");
    assert.match(activityCsv.body, /^tenantKey,workspaceKey,activityEventId,eventType,/);
    assert.match(activityCsv.body, /"demo-tenant","demo-workspace",.*"participant_signed_in"/);
    assert.match(activityCsv.body, /"demo-tenant","demo-workspace",.*"test_run_progress_saved"/);
    assert.match(activityCsv.body, /"demo-tenant","demo-workspace",.*"review_created"/);
    assert.match(activityCsv.body, /"demo-tenant","demo-workspace",.*"review_deleted"/);

    const cleanupReview = await requestJsonAt<{
      item: { review: { reviewId: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          participantSessionId:
            participantSignIn.body.participantSession.participantSessionId,
          testRunId: resumed.body.testRun.testRunId,
          unitKey: "unit-intro",
          reviewerId: "cleanup-reviewer",
          category: "cleanup-check",
          comment: "Review removed by group deletion"
        }
      }
    );
    assert.equal(cleanupReview.status, 201);

    const groupResultsBeforeDeletion = await requestJsonAt<{
      items: Array<{
        groupKey: string;
        groupLabel: string;
        bookletsStarted: number;
        numUnitsMin: number;
        numUnitsMax: number;
        numUnitsTotal: number;
        numUnitsAvg: number;
        responseCount: number;
        reviewCount: number;
        testLogCount: number;
        lastChangeAt: string;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/results/groups",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(groupResultsBeforeDeletion.status, 200);
    assert.equal(groupResultsBeforeDeletion.body.items.length, 1);
    const groupResultBeforeDeletion = groupResultsBeforeDeletion.body.items[0];
    assert.ok(groupResultBeforeDeletion);
    assert.match(groupResultBeforeDeletion.lastChangeAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.deepEqual({
      ...groupResultBeforeDeletion,
      lastChangeAt: "checked-separately"
    }, {
      tenantKey: "demo-tenant",
      workspaceKey: "demo-workspace",
      groupKey: "group:student-demo",
      groupLabel: "Demo Group",
      bookletsStarted: 1,
      numUnitsMin: 2,
      numUnitsMax: 2,
      numUnitsTotal: 2,
      numUnitsAvg: 2,
      responseCount: 2,
      reviewCount: 1,
      testLogCount: participantTestLogs.body.items.length,
      lastChangeAt: "checked-separately"
    });

    const allResultArchiveResponse = await fetch(
      `${isolated.baseUrl}/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/original-results.zip`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(allResultArchiveResponse.status, 200);
    const allResultArchive = readStoredZipTextEntries(Buffer.from(await allResultArchiveResponse.arrayBuffer()));
    assert.deepEqual(JSON.parse(allResultArchive.get("manifest.json") ?? "{}").groupKeys, ["group:student-demo"]);

    const resultArchiveResponse = await fetch(
      `${isolated.baseUrl}/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/original-results.zip?groupKey=group%3Amissing&groupKey=group%3Astudent-demo`,
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(resultArchiveResponse.status, 200);
    assert.equal(resultArchiveResponse.headers.get("cache-control"), "private, no-store");
    assert.equal(
      resultArchiveResponse.headers.get("content-type"),
      "application/zip"
    );
    assert.match(
      resultArchiveResponse.headers.get("content-disposition") ?? "",
      /demo-workspace-original-results\.zip/
    );
    const resultArchiveEntries = readStoredZipTextEntries(
      Buffer.from(await resultArchiveResponse.arrayBuffer())
    );
    for (const name of ["responses.json", "logs.json", "reviews.json", "responses.csv", "logs.csv", "reviews.csv"]) {
      assert.equal(allResultArchive.get(name), resultArchiveEntries.get(name), `Unfiltered ${name} must cover all existing groups.`);
    }
    assert.deepEqual([...resultArchiveEntries.keys()], [
      "manifest.json",
      "responses.json",
      "responses.csv",
      "logs.json",
      "logs.csv",
      "reviews.json",
      "reviews.csv"
    ]);
    const resultArchiveManifest = JSON.parse(
      resultArchiveEntries.get("manifest.json") ?? "{}"
    ) as {
      format: string;
      version: number;
      groupKeys: string[];
      counts: { responses: number; logs: number; reviews: number };
    };
    assert.equal(resultArchiveManifest.format, "testcenter-original-result-archive");
    assert.equal(resultArchiveManifest.version, 1);
    assert.deepEqual(resultArchiveManifest.groupKeys, [
      "group:missing",
      "group:student-demo"
    ]);
    assert.equal(resultArchiveManifest.counts.responses, 2);
    assert.equal(resultArchiveManifest.counts.reviews, 1);
    assert.equal(
      resultArchiveManifest.counts.logs,
      participantTestLogs.body.items.length
    );
    const originalResponseRows = JSON.parse(
      resultArchiveEntries.get("responses.json") ?? "[]"
    ) as Array<{
      groupname: string;
      loginname: string;
      bookletname: string;
      unitname: string;
      originalUnitId: string;
      responses: Array<{ id: string; content: string; ts: number }>;
      laststate: string;
    }>;
    assert.ok(
      originalResponseRows.some(
        row =>
          row.groupname === "group:student-demo" &&
          row.loginname === "student-demo" &&
          row.bookletname === "booklet:demo" &&
          row.unitname === "unit-intro" &&
          row.originalUnitId === "unit-intro" &&
          row.responses.length > 0 &&
          Number.isFinite(row.responses[0]?.ts)
      )
    );
    assert.match(
      resultArchiveEntries.get("responses.csv") ?? "",
      /^\uFEFF"groupname";"loginname";"code";"bookletname";"unitname";"originalUnitId";"responses";"laststate"\n/
    );
    assert.match(
      resultArchiveEntries.get("logs.csv") ?? "",
      /^\uFEFF"groupname";"loginname";"code";"bookletname";"unitname";"originalUnitId";"timestamp";"logentry"\n/
    );
    const originalLogRows = JSON.parse(resultArchiveEntries.get("logs.json") ?? "[]") as Array<{ logentry: string }>;
    const structuredLog = originalLogRows.find(row => row.logentry.startsWith("LOADCOMPLETE : "));
    assert.ok(structuredLog, "The result archive must include the structured load-complete log.");
    assert.ok(structuredLog.logentry.includes('\\"browserName\\"'));
    assert.ok(
      (resultArchiveEntries.get("logs.csv") ?? "").includes(`"${structuredLog.logentry.replace(/"/g, '""')}"`),
      "Original 19 CSV must keep the exact JSON log string, including backslashes, in one quoted cell."
    );
    assert.match(
      resultArchiveEntries.get("reviews.csv") ?? "",
      /category_cleanup-check/
    );
    const originalReviewRows = JSON.parse(
      resultArchiveEntries.get("reviews.json") ?? "[]"
    ) as Array<Record<string, unknown>>;
    assert.equal(originalReviewRows[0]?.["category_cleanup-check"], true);
    assert.equal(originalReviewRows[0]?.entry, "Review removed by group deletion");
    assert.match(resultArchiveEntries.get("reviews.csv") ?? "", /;"TRUE";/);

    const selectedResponseCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/responses.csv?groupKey=group%3Amissing&groupKey=group%3Astudent-demo&limit=50000",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(selectedResponseCsv.status, 200);
    assert.match(selectedResponseCsv.body, /"group:student-demo"/);

    const selectedReviewCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/reviews.csv?groupKey=group%3Astudent-demo&groupKey=group%3Amissing&limit=50000",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(selectedReviewCsv.status, 200);
    assert.match(selectedReviewCsv.body, /"cleanup-check"/);

    const selectedLogCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/exports/logs.csv?groupKey=group%3Amissing&groupKey=group%3Astudent-demo",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(selectedLogCsv.status, 200);
    assert.match(selectedLogCsv.body, /"group:student-demo"/);

    const rejectedGroupDeletion = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/results/groups",
      {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          groupKeys: ["group:student-demo"],
          confirmation: "wrong-workspace"
        }
      }
    );
    assert.equal(rejectedGroupDeletion.status, 400);
    assert.equal(
      rejectedGroupDeletion.body.error,
      "group_result_delete_confirmation_mismatch"
    );

    const groupDeletion = await requestJsonAt<{
      deletion: {
        groupKeys: string[];
        deletedTestRunCount: number;
        deletedResponseCount: number;
        deletedReviewCount: number;
        deletedTestLogCount: number;
        affectedParticipantSessionIds: string[];
        deletedTestRunIds: string[];
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/results/groups",
      {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          groupKeys: ["group:student-demo", "group:missing", "group:student-demo"],
          confirmation: "demo-workspace"
        }
      }
    );

    assert.equal(groupDeletion.status, 200);
    assert.deepEqual(groupDeletion.body.deletion.groupKeys, [
      "group:missing",
      "group:student-demo"
    ]);
    assert.equal(groupDeletion.body.deletion.deletedTestRunCount, 1);
    assert.equal(groupDeletion.body.deletion.deletedResponseCount, 2);
    assert.equal(groupDeletion.body.deletion.deletedReviewCount, 1);
    assert.equal(
      groupDeletion.body.deletion.deletedTestLogCount,
      participantTestLogs.body.items.length
    );
    assert.deepEqual(groupDeletion.body.deletion.affectedParticipantSessionIds, [
      participantSignIn.body.participantSession.participantSessionId
    ]);
    assert.deepEqual(groupDeletion.body.deletion.deletedTestRunIds, [
      resumed.body.testRun.testRunId
    ]);

    const detailedResponsesAfterDeletion = await requestJsonAt<{
      items: unknown[];
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/responses/detailed",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(detailedResponsesAfterDeletion.status, 200);
    assert.deepEqual(detailedResponsesAfterDeletion.body.items, []);

    const reviewsAfterDeletion = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/reviews",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(reviewsAfterDeletion.status, 200);
    assert.deepEqual(reviewsAfterDeletion.body.items, []);

    const testLogsAfterDeletion = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/test-logs",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(testLogsAfterDeletion.status, 200);
    assert.deepEqual(testLogsAfterDeletion.body.items, []);

    const groupResultsAfterDeletion = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/results/groups",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(groupResultsAfterDeletion.status, 200);
    assert.deepEqual(groupResultsAfterDeletion.body.items, []);

    const lateDeletedRunProgress = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`,
      {
        method: "POST",
        body: {
          status: "running",
          currentUnitKey: "unit-intro",
          unitResponse: "A stale participant must not recreate deleted results."
        }
      }
    );
    assert.equal(lateDeletedRunProgress.status, 401);
    assert.equal(lateDeletedRunProgress.body.error, "participant_session_invalid");
    const groupResultsAfterLateProgress = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/results/groups",
      { headers: { authorization: `Bearer ${signIn.body.sessionToken}` } }
    );
    assert.equal(groupResultsAfterLateProgress.status, 200);
    assert.deepEqual(groupResultsAfterLateProgress.body.items, []);

    const groupMonitorAfterDeletion = await requestJsonAt<{
      studyMonitorGroup: {
        participantSessionCount: number;
        testRunCount: number;
        notStartedCount: number;
        responseCount: number;
        reviewCount: number;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/study-monitor/groups/group%3Astudent-demo",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(groupMonitorAfterDeletion.status, 200);
    assert.equal(
      groupMonitorAfterDeletion.body.studyMonitorGroup.participantSessionCount,
      1
    );
    assert.equal(groupMonitorAfterDeletion.body.studyMonitorGroup.testRunCount, 0);
    assert.equal(groupMonitorAfterDeletion.body.studyMonitorGroup.notStartedCount, 1);
    assert.equal(groupMonitorAfterDeletion.body.studyMonitorGroup.responseCount, 0);
    assert.equal(groupMonitorAfterDeletion.body.studyMonitorGroup.reviewCount, 0);

    const deletionActivity = await requestJsonAt<{
      items: Array<{
        activityEvent: {
          eventType: string;
          summary: string;
          details: {
            groupKeys?: string[];
            deletedTestRunCount?: number;
            deletedResponseCount?: number;
            deletedReviewCount?: number;
            deletedTestLogCount?: number;
            deletedAttachmentFileCount?: number;
          };
        };
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/activity-events?eventType=group_results_deleted&limit=1",
      {
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );

    assert.equal(deletionActivity.status, 200);
    assert.equal(
      deletionActivity.body.items[0]?.activityEvent.eventType,
      "group_results_deleted"
    );
    assert.match(
      deletionActivity.body.items[0]?.activityEvent.summary ?? "",
      /Deleted 1 test run/
    );
    assert.deepEqual(deletionActivity.body.items[0]?.activityEvent.details, {
      groupKeys: ["group:missing", "group:student-demo"],
      deletedTestRunCount: 1,
      deletedResponseCount: 2,
      deletedReviewCount: 1,
      deletedTestLogCount: participantTestLogs.body.items.length,
      deletedAttachmentFileCount: 0,
      affectedParticipantSessionIds: [
        participantSignIn.body.participantSession.participantSessionId
      ],
      deletedTestRunIds: [resumed.body.testRun.testRunId]
    });

    const legacyEmptyGroupDeletion = await requestJsonAt<{
      deletion: { groupKey: string; deletedTestRunCount: number };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/results/groups/group%3Amissing",
      {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        }
      }
    );
    assert.equal(legacyEmptyGroupDeletion.status, 200);
    assert.equal(legacyEmptyGroupDeletion.body.deletion.groupKey, "group:missing");
    assert.equal(legacyEmptyGroupDeletion.body.deletion.deletedTestRunCount, 0);

    const protectedRosterImport = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        passwordRequired: boolean;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${signIn.body.sessionToken}`
        },
        body: {
          rosterText: [
            "loginKey,groupKey,bookletKey,displayName,pw",
            "protected-demo,group:protected-demo,booklet:demo,Protected Demo,secret-demo"
          ].join("\n")
        }
      }
    );
    assert.equal(protectedRosterImport.status, 201);
    assert.equal(
      protectedRosterImport.body.items.find(
        item => item.loginKey === "protected-demo"
      )?.passwordRequired,
      true
    );

    const protectedSignInWithoutPassword = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "protected-demo"
      }
    });
    assert.equal(protectedSignInWithoutPassword.status, 401);
    assert.equal(
      protectedSignInWithoutPassword.body.error,
      "participant_password_invalid"
    );

    const protectedSignInWithWrongPassword = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "protected-demo",
        password: "wrong-secret"
      }
    });
    assert.equal(protectedSignInWithWrongPassword.status, 401);
    assert.equal(
      protectedSignInWithWrongPassword.body.error,
      "participant_password_invalid"
    );

    const protectedStarterLaunch = await requestJsonAt<{
      participantSession: {
        loginKey: string;
      };
      participantRosterEntry: {
        passwordRequired: boolean;
      } | null;
      testRun: {
        bookletKey: string;
      };
    }>(isolated.baseUrl, "/api/v1/participant/starter:launch", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "protected-demo",
        password: "secret-demo"
      }
    });
    assert.equal(protectedStarterLaunch.status, 200);
    assert.equal(
      protectedStarterLaunch.body.participantSession.loginKey,
      "protected-demo"
    );
    assert.equal(
      protectedStarterLaunch.body.participantRosterEntry?.passwordRequired,
      true
    );
    assert.equal(protectedStarterLaunch.body.testRun.bookletKey, "booklet:demo");
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkCustomizedRoster(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore = requestedStore === "sqlite" ? "sqlite" : "file";
  const storagePath = resolve(
    process.cwd(),
    ".data",
    `local-demo-bootstrap-restart-${process.pid}.${
      isolatedStore === "sqlite" ? "sqlite" : "json"
    }`
  );
  const storageFiles = isolatedStore === "sqlite"
    ? [
        storagePath,
        `${storagePath}-wal`,
        `${storagePath}-shm`,
        `${storagePath}-journal`
      ]
    : [storagePath];
  for (const storageFile of storageFiles) {
    rmSync(storageFile, { force: true });
  }
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    ...(isolatedStore === "sqlite"
      ? { FIRST_SLICE_SQLITE_FILE: storagePath }
      : { FIRST_SLICE_FILE: storagePath })
  };
  let activeServer: Awaited<ReturnType<typeof createProductionApiServer>> | null =
    null;

  const signInDemoAdmin = async (targetBaseUrl: string) => {
    const signIn = await requestJsonAt<{ sessionToken: string }>(
      targetBaseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "demo-admin",
          password: "demo-admin-password"
        }
      }
    );
    assert.equal(signIn.status, 200);
    return signIn.body.sessionToken;
  };

  try {
    const initial = await createIsolatedServer(isolatedEnvironment);
    activeServer = initial.server;
    const initialSessionToken = await signInDemoAdmin(initial.baseUrl);
    const initialHeaders = {
      authorization: `Bearer ${initialSessionToken}`
    };

    const customizedRoster = await requestJsonAt<{
      importedCount: number;
      updatedCount: number;
    }>(
      initial.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        headers: initialHeaders,
        body: {
          rosterText: [
            "loginKey,executionMode,groupKey,bookletKey,displayName",
            "student-demo,run-review,group:preserved,booklet:demo,Customized Demo Student",
            "additional-demo,run-hot-return,group:preserved,booklet:demo,Additional Demo Student"
          ].join("\n")
        }
      }
    );
    assert.equal(customizedRoster.status, 201);
    assert.deepEqual(
      {
        importedCount: customizedRoster.body.importedCount,
        updatedCount: customizedRoster.body.updatedCount
      },
      { importedCount: 1, updatedCount: 1 }
    );

    const operationalRoster = await requestJsonAt<{
      operationalLoginCandidates: Array<{
        loginKey: string;
        loginMode: string;
      }>;
    }>(
      initial.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        headers: initialHeaders,
        body: {
          rosterText:
            '<Testtakers><Group id="demo-operators"><Login mode="monitor-study" name="preserved-demo-monitor" /></Group></Testtakers>'
        }
      }
    );
    assert.equal(operationalRoster.status, 201);
    assert.deepEqual(
      operationalRoster.body.operationalLoginCandidates.map(candidate => ({
        loginKey: candidate.loginKey,
        loginMode: candidate.loginMode
      })),
      [
        {
          loginKey: "preserved-demo-monitor",
          loginMode: "monitor-study"
        }
      ]
    );

    const initialRosterActivity = await requestJsonAt<{
      items: Array<{ activityEvent: { activityEventId: string } }>;
    }>(
      initial.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/activity-events?eventType=participant_roster_imported&limit=20",
      { headers: initialHeaders }
    );
    assert.equal(initialRosterActivity.status, 200);
    assert.equal(initialRosterActivity.body.items.length, 3);
    const initialRosterActivityIds = initialRosterActivity.body.items.map(
      item => item.activityEvent.activityEventId
    );

    await closeServer(initial.server);
    activeServer = null;

    const restarted = await createIsolatedServer(isolatedEnvironment);
    activeServer = restarted.server;
    const restartedSessionToken = await signInDemoAdmin(restarted.baseUrl);
    const restartedHeaders = {
      authorization: `Bearer ${restartedSessionToken}`
    };
    const restartedRoster = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        executionMode: string;
        groupKey: string;
        displayName: string | null;
      }>;
      operationalLoginCandidates: Array<{
        loginKey: string;
        loginMode: string;
      }>;
    }>(
      restarted.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      { headers: restartedHeaders }
    );
    assert.equal(restartedRoster.status, 200);
    assert.deepEqual(
      restartedRoster.body.items
        .map(item => ({
          loginKey: item.loginKey,
          executionMode: item.executionMode,
          groupKey: item.groupKey,
          displayName: item.displayName
        }))
        .sort((left, right) => left.loginKey.localeCompare(right.loginKey)),
      [
        {
          loginKey: "additional-demo",
          executionMode: "run-hot-return",
          groupKey: "group:preserved",
          displayName: "Additional Demo Student"
        },
        {
          loginKey: "student-demo",
          executionMode: "run-review",
          groupKey: "group:preserved",
          displayName: "Customized Demo Student"
        }
      ]
    );
    assert.deepEqual(
      restartedRoster.body.operationalLoginCandidates.map(candidate => ({
        loginKey: candidate.loginKey,
        loginMode: candidate.loginMode
      })),
      [
        {
          loginKey: "preserved-demo-monitor",
          loginMode: "monitor-study"
        }
      ]
    );

    const restartedRosterActivity = await requestJsonAt<{
      items: Array<{ activityEvent: { activityEventId: string } }>;
    }>(
      restarted.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/activity-events?eventType=participant_roster_imported&limit=20",
      { headers: restartedHeaders }
    );
    assert.equal(restartedRosterActivity.status, 200);
    assert.deepEqual(
      restartedRosterActivity.body.items.map(
        item => item.activityEvent.activityEventId
      ),
      initialRosterActivityIds
    );
  } finally {
    if (activeServer) {
      await closeServer(activeServer);
    }
    for (const storageFile of storageFiles) {
      rmSync(storageFile, { force: true });
    }
  }
}
