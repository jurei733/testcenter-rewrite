import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkRuntimeDefaults(
  { requestJson, requestText }: Pick<IntegrationHttp, "requestJson" | "requestText">
): Promise<void> {
  const tenantKey = "integration-tenant-roster-runtime";
  const workspaceKey = "integration-workspace-roster-runtime";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "roster-runtime.json",
      mediaType: "application/json",
      contentStructure: {
        bookletEntries: [
          {
            bookletKey: "booklet:alpha",
            displayLabel: "Alpha Booklet",
            unitEntries: [{ unitKey: "unit-alpha-1", displayLabel: "Alpha 1" }]
          },
          {
            bookletKey: "booklet:beta",
            displayLabel: "Beta Booklet",
            unitEntries: [{ unitKey: "unit-beta-1", displayLabel: "Beta 1" }]
          }
        ]
      }
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const validRosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      validationWarnings: Array<{ code: string; message: string }>;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "roster-runtime-student,group:roster-runtime,booklet:beta,Roster Runtime",
          "roster-runtime-invalid,group:roster-runtime,booklet:missing,Invalid Booklet"
        ].join("\n")
      }
    }
  );
  assert.deepEqual(
    validRosterImport.body.items.find(
      item => item.loginKey === "roster-runtime-student"
    )?.validationWarnings,
    []
  );
  assert.deepEqual(
    validRosterImport.body.items
      .find(item => item.loginKey === "roster-runtime-invalid")
      ?.validationWarnings.map(warning => warning.code),
    ["booklet_not_found_in_active_release"]
  );

  const rosterMonitorSummary = await requestJson<{
    studyMonitorSummary: {
      bookletProgress: Array<{
        bookletKey: string;
        displayLabel: string;
        rosterEntryCount: number;
        expectedParticipantCount: number;
        notStartedCount: number;
        unitCount: number;
      }>;
      unitProgress: Array<{
        unitKey: string;
        rosterExpectedCount: number;
        expectedRunCount: number;
        responseCount: number;
        missingResponseCount: number;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/summary`
  );
  const betaBookletProgress =
    rosterMonitorSummary.body.studyMonitorSummary.bookletProgress.find(
      booklet => booklet.bookletKey === "booklet:beta"
    );
  assert.equal(betaBookletProgress?.displayLabel, "Beta Booklet");
  assert.equal(betaBookletProgress?.rosterEntryCount, 1);
  assert.equal(betaBookletProgress?.expectedParticipantCount, 1);
  assert.equal(betaBookletProgress?.notStartedCount, 1);
  assert.equal(betaBookletProgress?.unitCount, 1);
  const betaUnitProgress =
    rosterMonitorSummary.body.studyMonitorSummary.unitProgress.find(
      unit => unit.unitKey === "unit-beta-1"
    );
  assert.equal(betaUnitProgress?.rosterExpectedCount, 1);
  assert.equal(betaUnitProgress?.expectedRunCount, 1);
  assert.equal(betaUnitProgress?.responseCount, 0);
  assert.equal(betaUnitProgress?.missingResponseCount, 1);

  const rosterUnitDetail = await requestJson<{
    studyMonitorUnit: {
      rosterExpectedCount: number;
      expectedRunCount: number;
      responseCount: number;
      missingResponseCount: number;
      rosterEntries: Array<{ loginKey: string; displayName: string | null }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/units/unit-beta-1`
  );
  assert.equal(rosterUnitDetail.status, 200);
  assert.equal(rosterUnitDetail.body.studyMonitorUnit.rosterExpectedCount, 1);
  assert.equal(rosterUnitDetail.body.studyMonitorUnit.expectedRunCount, 1);
  assert.equal(rosterUnitDetail.body.studyMonitorUnit.responseCount, 0);
  assert.equal(rosterUnitDetail.body.studyMonitorUnit.missingResponseCount, 1);
  assert.equal(
    rosterUnitDetail.body.studyMonitorUnit.rosterEntries[0]?.loginKey,
    "roster-runtime-student"
  );

  const signIn = await requestJson<{
    participantSession: {
      participantSessionId: string;
      loginKey: string;
      groupKey: string;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "roster-runtime-student"
    }
  });

  assert.equal(signIn.status, 200);
  assert.equal(signIn.body.participantSession.groupKey, "group:roster-runtime");

  const resumed = await requestJson<{
    testRun: {
      testRunId: string;
      bookletKey: string;
      currentUnitKey: string | null;
    };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    {
      method: "POST",
      body: {}
    }
  );

  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.bookletKey, "booklet:beta");
  assert.equal(resumed.body.testRun.currentUnitKey, "unit-beta-1");

  const rosterGroupDetailAfterResume = await requestJson<{
    studyMonitorGroup: {
      sessions: Array<{
        participantRosterEntry: { displayName: string | null } | null;
      }>;
      testRuns: Array<{
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/groups/group%3Aroster-runtime`
  );
  assert.equal(rosterGroupDetailAfterResume.status, 200);
  assert.equal(
    rosterGroupDetailAfterResume.body.studyMonitorGroup.sessions[0]
      ?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );
  assert.equal(
    rosterGroupDetailAfterResume.body.studyMonitorGroup.testRuns[0]
      ?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );

  const rosterBookletDetailAfterResume = await requestJson<{
    studyMonitorBooklet: {
      testRuns: Array<{
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/booklets/booklet%3Abeta`
  );
  assert.equal(rosterBookletDetailAfterResume.status, 200);
  assert.equal(
    rosterBookletDetailAfterResume.body.studyMonitorBooklet.testRuns[0]
      ?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );

  const rosterUnitDetailAfterResume = await requestJson<{
    studyMonitorUnit: {
      testRuns: Array<{
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/units/unit-beta-1`
  );
  assert.equal(rosterUnitDetailAfterResume.status, 200);
  assert.equal(
    rosterUnitDetailAfterResume.body.studyMonitorUnit.testRuns[0]
      ?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );

  const participantSessions = await requestJson<{
    items: Array<{
      participantSession: { participantSessionId: string; loginKey: string };
      participantRosterEntry: {
        loginKey: string;
        displayName: string | null;
        bookletKey: string | null;
      } | null;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions?loginKey=roster-runtime-student`
  );
  assert.equal(participantSessions.status, 200);
  assert.equal(participantSessions.body.items.length, 1);
  assert.equal(
    participantSessions.body.items[0]?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );
  assert.equal(
    participantSessions.body.items[0]?.participantRosterEntry?.bookletKey,
    "booklet:beta"
  );

  const participantSessionDetail = await requestJson<{
    participantSessionDetail: {
      participantRosterEntry: {
        loginKey: string;
        displayName: string | null;
        bookletKey: string | null;
      } | null;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions/${signIn.body.participantSession.participantSessionId}`
  );
  assert.equal(participantSessionDetail.status, 200);
  assert.equal(
    participantSessionDetail.body.participantSessionDetail.participantRosterEntry
      ?.displayName,
    "Roster Runtime"
  );

  const contentReleaseDetail = await requestJson<{
    contentReleaseDetail: {
      participantRosterEntries: Array<{
        loginKey: string;
        displayName: string | null;
        bookletKey: string | null;
      }>;
      participantSessions: Array<{ loginKey: string; participantSessionId: string }>;
      testRuns: Array<{ testRunId: string; participantSessionId: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}`
  );
  assert.equal(contentReleaseDetail.status, 200);
  assert.equal(
    contentReleaseDetail.body.contentReleaseDetail.participantRosterEntries.find(
      entry => entry.loginKey === "roster-runtime-student"
    )?.displayName,
    "Roster Runtime"
  );
  assert.equal(
    contentReleaseDetail.body.contentReleaseDetail.participantSessions[0]?.loginKey,
    "roster-runtime-student"
  );
  assert.equal(
    contentReleaseDetail.body.contentReleaseDetail.testRuns[0]?.testRunId,
    resumed.body.testRun.testRunId
  );

  const saved = await requestJson<{
    testRun: { unitResponses: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "unit-beta-1",
      status: "paused",
      unitResponse: "Roster response"
    }
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.testRun.unitResponses["unit-beta-1"], "Roster response");

  const detailedResponses = await requestJson<{
    items: Array<{
      participantRosterEntry: {
        loginKey: string;
        displayName: string | null;
        bookletKey: string | null;
      } | null;
      loginKey: string;
      unitKey: string;
      response: string;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/responses/detailed?loginKey=roster-runtime-student&bookletKey=booklet%3Abeta&testRunId=${resumed.body.testRun.testRunId}&unitKey=unit-beta-1&limit=1`
  );
  assert.equal(detailedResponses.status, 200);
  assert.equal(detailedResponses.body.items.length, 1);
  assert.equal(detailedResponses.body.items[0]?.response, "Roster response");
  assert.equal(
    detailedResponses.body.items[0]?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );

  const responseCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/responses.csv?loginKey=roster-runtime-student&bookletKey=booklet%3Abeta&testRunId=${resumed.body.testRun.testRunId}&unitKey=unit-beta-1&limit=1`
  );
  assert.equal(responseCsv.status, 200);
  assert.equal(responseCsv.contentType, "text/csv; charset=utf-8");
  assert.match(
    responseCsv.body,
    /^tenantKey,workspaceKey,loginKey,groupKey,participantSessionId,testRunId,bookletKey,unitKey,response,status,updatedAt,completedAt,participantDisplayName,rosterGroupKey,rosterBookletKey\n/
  );
  assert.match(
    responseCsv.body,
    /"Roster response".*"Roster Runtime","group:roster-runtime","booklet:beta"/
  );

  const createdReview = await requestJson<{
    item: {
      participantRosterEntry: {
        loginKey: string;
        displayName: string | null;
        bookletKey: string | null;
      } | null;
      review: { reviewId: string; category: string };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/reviews`, {
    method: "POST",
    body: {
      participantSessionId: signIn.body.participantSession.participantSessionId,
      testRunId: resumed.body.testRun.testRunId,
      unitKey: "unit-beta-1",
      reviewerId: "integration-reviewer",
      category: "roster-note",
      comment: "Roster review"
    }
  });
  assert.equal(createdReview.status, 201);
  assert.equal(
    createdReview.body.item.participantRosterEntry?.displayName,
    "Roster Runtime"
  );

  const reviews = await requestJson<{
    items: Array<{
      participantRosterEntry: {
        loginKey: string;
        displayName: string | null;
        bookletKey: string | null;
      } | null;
      review: { reviewId: string; category: string };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/reviews?loginKey=roster-runtime-student&bookletKey=booklet%3Abeta&testRunId=${resumed.body.testRun.testRunId}&category=roster-note&limit=1`
  );
  assert.equal(reviews.status, 200);
  assert.equal(reviews.body.items.length, 1);
  assert.equal(
    reviews.body.items[0]?.review.reviewId,
    createdReview.body.item.review.reviewId
  );
  assert.equal(
    reviews.body.items[0]?.participantRosterEntry?.displayName,
    "Roster Runtime"
  );

  const reviewCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/reviews.csv?loginKey=roster-runtime-student&bookletKey=booklet%3Abeta&testRunId=${resumed.body.testRun.testRunId}&category=roster-note&limit=1`
  );
  assert.equal(reviewCsv.status, 200);
  assert.equal(reviewCsv.contentType, "text/csv; charset=utf-8");
  assert.match(
    reviewCsv.body,
    /^tenantKey,workspaceKey,reviewId,loginKey,groupKey,participantSessionId,testRunId,bookletKey,unitKey,originalUnitId,page,pageLabel,userAgent,reviewerId,priority,categories,category,comment,createdAt,updatedAt,participantDisplayName,rosterGroupKey,rosterBookletKey\n/
  );
  assert.match(
    reviewCsv.body,
    /"Roster review".*"Roster Runtime","group:roster-runtime","booklet:beta"/
  );
}

export async function checkBookletLaunch(
  { requestJson, issueMonitorCommandAndExecute }: Pick<IntegrationHttp, "requestJson" | "issueMonitorCommandAndExecute">
): Promise<void> {
  const tenantKey = "integration-tenant-booklet-launch";
  const workspaceKey = "integration-workspace-booklet-launch";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "booklet-launch.json",
      mediaType: "application/json",
      contentStructure: {
        bookletEntries: [
          {
            bookletKey: "booklet:alpha",
            displayLabel: "Alpha Booklet",
            testletEntries: [{ testletKey: "shared-block", displayLabel: "Alpha timed block", parentTestletKey: null,
              restrictions: { timeMax: { minutes: 3, leave: "allowed" } } }],
            unitEntries: [{ unitKey: "unit-alpha-1", displayLabel: "Alpha 1", testletPath: ["shared-block"] },
              { unitKey: "unit-alpha-2", displayLabel: "Alpha untimed fallback" }]
          },
          {
            bookletKey: "booklet:beta",
            displayLabel: "Beta Booklet",
            testletEntries: [{ testletKey: "shared-block", displayLabel: "Beta timed block", parentTestletKey: null,
              restrictions: { timeMax: { minutes: 2, leave: "allowed" } } }],
            unitEntries: [
              { unitKey: "unit-beta-1", displayLabel: "Beta 1", testletPath: ["shared-block"] },
              { unitKey: "unit-beta-2", displayLabel: "Beta 2" }
            ]
          }
        ]
      }
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId
    }
  });

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  const multiBookletRoster = await requestJson<{
    items: Array<{
      loginKey: string;
      bookletKey: string | null;
      bookletKeys?: string[];
      validationWarnings: Array<{ code: string }>;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "<Testtakers>",
          "  <Group id=\"group:booklet-launch\">",
          "    <Login mode=\"run-hot-return\" name=\"booklet-launch-student\">",
          "      <Booklet>booklet:beta</Booklet>",
          "      <Booklet>booklet:alpha</Booklet>",
          "    </Login>",
          "    <Login mode=\"run-hot-return\" name=\"unknown-booklet-student\">",
          "      <Booklet>booklet:alpha</Booklet>",
          "    </Login>",
          "  </Group>",
          "  <Group id=\"group:booklet-launch-direct\">",
          "    <Login mode=\"run-hot-return\" name=\"direct-booklet-launch-student\">",
          "      <Booklet>booklet:beta</Booklet>",
          "    </Login>",
          "  </Group>",
          "</Testtakers>"
        ].join("\n")
      }
    }
  );
  const multiBookletEntry = multiBookletRoster.body.items.find(
    item => item.loginKey === "booklet-launch-student"
  );
  assert.equal(multiBookletEntry?.bookletKey, "booklet:beta");
  assert.deepEqual(multiBookletEntry?.bookletKeys, [
    "booklet:beta",
    "booklet:alpha"
  ]);
  assert.deepEqual(multiBookletEntry?.validationWarnings, []);

  const firstSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "booklet-launch-student",
      groupKey: "group:booklet-launch"
    }
  });

  const betaRun = await requestJson<{
    testRun: {
      testRunId: string;
      bookletKey: string;
      currentUnitKey: string | null;
      status: string;
    };
  }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    {
      method: "POST",
      body: { bookletKey: "booklet:beta" }
    }
  );

  assert.equal(betaRun.status, 200);
  assert.equal(betaRun.body.testRun.status, "running");
  assert.equal(betaRun.body.testRun.bookletKey, "booklet:beta");
  assert.equal(betaRun.body.testRun.currentUnitKey, "unit-beta-1");

  const pausedBetaRun = await requestJson<{
    testRun: { status: string };
  }>(`/api/v1/participant/test-runs/${betaRun.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: { status: "paused" }
  });
  assert.equal(pausedBetaRun.status, 200);
  assert.equal(pausedBetaRun.body.testRun.status, "paused");

  const resumedBetaRun = await requestJson<{
    testRun: { status: string; bookletKey: string };
  }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    {
      method: "POST",
      body: { bookletKey: "booklet:beta" }
    }
  );
  assert.equal(resumedBetaRun.status, 200);
  assert.equal(resumedBetaRun.body.testRun.status, "running");
  assert.equal(resumedBetaRun.body.testRun.bookletKey, "booklet:beta");

  const betaControllerLogs = await requestJson<{
    items: Array<{ testLog: { logContent: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${betaRun.body.testRun.testRunId}&logKey=CONTROLLER&limit=20`
  );
  assert.equal(betaControllerLogs.status, 200);
  assert.equal(
    betaControllerLogs.body.items.filter(
      item => item.testLog.logContent === "RUNNING"
    ).length,
    2
  );
  assert.equal(
    betaControllerLogs.body.items.filter(
      item => item.testLog.logContent === "PAUSED"
    ).length,
    1
  );

  const savedBeta = await requestJson<{ testRun: { unitResponses: Record<string, string> } }>(
    `/api/v1/participant/test-runs/${betaRun.body.testRun.testRunId}/save-progress`,
    { method: "POST", body: { status: "running", responseUnitKey: "unit-beta-1", unitResponse: "Exact beta: ä漢字  " } });
  assert.equal(savedBeta.status, 200);
  assert.deepEqual(savedBeta.body.testRun.unitResponses, { "unit-beta-1": "Exact beta: ä漢字  " });
  const returnedBeta = await requestJson<{ testRun: { status: string; testletTimers: Record<string, unknown> } }>(
    `/api/v1/participant/test-runs/${betaRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} });
  assert.equal(returnedBeta.status, 200);
  assert.equal(returnedBeta.body.testRun.status, "paused");
  const secondBookletAttempts = await Promise.all(Array.from({ length: 12 }, () => requestJson<{
    testRun: { testRunId: string; bookletKey: string; status: string; testletTimers: Record<string, { durationSeconds: number }> };
  }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    {
      method: "POST",
      body: { bookletKey: "booklet:alpha" }
    }
  )));
  assert.ok(secondBookletAttempts.every(response => response.status === 200), "Another unfinished Booklet cannot block the requested assignment.");
  const earlierAlphaRun = secondBookletAttempts[0]!.body.testRun;
  assert.equal(new Set(secondBookletAttempts.map(response => response.body.testRun.testRunId)).size, 1,
    "Simultaneous HTTP starts must reserve one exact assignment Run.");
  assert.notEqual(earlierAlphaRun.testRunId, betaRun.body.testRun.testRunId);
  assert.equal(earlierAlphaRun.testletTimers["shared-block"]?.durationSeconds, 180);
  assert.ok(secondBookletAttempts.every(response => JSON.stringify(response.body.testRun.testletTimers) === JSON.stringify(earlierAlphaRun.testletTimers)),
    "Losing simultaneous starts cannot reset the winner's initial timer.");
  const initialAlphaLogs = await requestJson<{ items: Array<{ testLog: { logContent: string } }> }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${earlierAlphaRun.testRunId}&logKey=CONTROLLER&limit=20`);
  assert.equal(initialAlphaLogs.body.items.filter(item => item.testLog.logContent === "RUNNING").length, 1,
    "Only the reservation winner may log a newly started Run.");
  const initialAlphaTimerLogs = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${earlierAlphaRun.testRunId}&logKey=TESTLETS_TIMELEFT&limit=20`);
  assert.equal(initialAlphaTimerLogs.body.items.length, 1, "Only the reservation winner may log the initial timer.");
  const savedAlpha = await requestJson(
    `/api/v1/participant/test-runs/${earlierAlphaRun.testRunId}/save-progress`,
    { method: "POST", body: { status: "running", responseUnitKey: "unit-alpha-1", unitResponse: "Independent alpha: β  " } });
  assert.equal(savedAlpha.status, 200);
  await requestJson(`/api/v1/participant/test-runs/${earlierAlphaRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} });
  const betaAgain = await requestJson<{ testRun: { testRunId: string; unitResponses: Record<string, string>; testletTimers: Record<string, unknown> } }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "booklet:beta" } });
  assert.equal(betaAgain.status, 200);
  assert.equal(betaAgain.body.testRun.testRunId, betaRun.body.testRun.testRunId);
  assert.deepEqual(betaAgain.body.testRun.unitResponses, { "unit-beta-1": "Exact beta: ä漢字  " });
  assert.deepEqual(betaAgain.body.testRun.testletTimers, returnedBeta.body.testRun.testletTimers,
    "The other Booklet's same-named timed block cannot replace or restart this timer.");
  const unassignedWhileOpen = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "booklet:unassigned" } });
  assert.equal(unassignedWhileOpen.status, 403);
  assert.equal(unassignedWhileOpen.body.error, "booklet_not_assigned");
  const alphaCommandPath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${earlierAlphaRun.testRunId}/commands`;
  assert.equal((await issueMonitorCommandAndExecute(alphaCommandPath, { method: "POST", body: { commandType: "pause" } })).status, 200);
  const monitorPausedAlpha = await requestJson<{ testRun: { status: string; pauseSource: string; unitResponses: Record<string, string> } }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "booklet:alpha" } });
  assert.equal(monitorPausedAlpha.status, 200);
  assert.equal(monitorPausedAlpha.body.testRun.status, "paused");
  assert.equal(monitorPausedAlpha.body.testRun.pauseSource, "monitor");
  assert.deepEqual(monitorPausedAlpha.body.testRun.unitResponses, { "unit-alpha-1": "Independent alpha: β  " });
  assert.equal((await issueMonitorCommandAndExecute(alphaCommandPath, { method: "POST", body: { commandType: "lock_test" } })).status, 200);
  const lockedAlphaEntry = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "booklet:alpha" } });
  assert.equal(lockedAlphaEntry.status, 423);
  assert.equal(lockedAlphaEntry.body.error, "test_run_locked");

  const completedBetaRun = await requestJson<{
    testRun: { status: string };
  }>(`/api/v1/participant/test-runs/${betaRun.body.testRun.testRunId}/complete`, {
    method: "POST"
  });
  assert.equal(completedBetaRun.status, 200);
  assert.equal(completedBetaRun.body.testRun.status, "completed");
  const blockedSiblingState = await requestJson<{ runtimeState: { participantSession: { status: string }; runtimeStatus: string; availableAction: string } }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/runtime-state`);
  assert.equal(blockedSiblingState.body.runtimeState.participantSession.status, "signed_in");
  assert.equal(blockedSiblingState.body.runtimeState.runtimeStatus, "locked");
  assert.equal(blockedSiblingState.body.runtimeState.availableAction, "none",
    "Completing another Booklet cannot make a locked sibling resumable.");
  assert.equal((await issueMonitorCommandAndExecute(alphaCommandPath, { method: "POST", body: { commandType: "unlock_test" } })).status, 200);
  assert.equal((await issueMonitorCommandAndExecute(alphaCommandPath, { method: "POST", body: { commandType: "resume" } })).status, 200);

  const betweenBooklets = await requestJson<{
    runtimeState: {
      participantSession: { status: string };
      runtimeStatus: string;
      availableAction: string;
      booklets: Array<{ bookletKey: string; status: string }>;
    };
  }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/runtime-state`
  );
  assert.equal(betweenBooklets.body.runtimeState.participantSession.status, "launched",
    "An executed remote Resume reactivates the parent after another Booklet ended.");
  assert.equal(betweenBooklets.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(betweenBooklets.body.runtimeState.availableAction, "resume");
  assert.deepEqual(
    betweenBooklets.body.runtimeState.booklets.map(booklet => ({
      bookletKey: booklet.bookletKey,
      status: booklet.status
    })),
    [
      { bookletKey: "booklet:beta", status: "completed" },
      { bookletKey: "booklet:alpha", status: "in_progress" }
    ]
  );

  const alphaRun = await requestJson<{
    testRun: { testRunId: string; bookletKey: string; status: string };
  }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    {
      method: "POST",
      body: { bookletKey: "booklet:alpha" }
    }
  );
  assert.equal(alphaRun.status, 200);
  assert.equal(alphaRun.body.testRun.bookletKey, "booklet:alpha");
  assert.equal(alphaRun.body.testRun.testRunId, earlierAlphaRun.testRunId);
  const completedAssignmentResume = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey: "booklet:beta" } });
  assert.equal(completedAssignmentResume.status, 409);
  assert.equal(completedAssignmentResume.body.error, "booklet_already_completed");

  const firstSessionStatePath = `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/current-state`;
  const selectedBetaState = await requestJson<{
    currentRunState: { testRun: { testRunId: string; bookletKey: string; status: string } };
  }>(`${firstSessionStatePath}?testRunId=${encodeURIComponent(betaRun.body.testRun.testRunId)}`);
  assert.equal(selectedBetaState.status, 200);
  assert.equal(selectedBetaState.body.currentRunState.testRun.testRunId, betaRun.body.testRun.testRunId,
    "An explicitly selected owned run must not be replaced by a newer Booklet.");
  assert.equal(selectedBetaState.body.currentRunState.testRun.bookletKey, "booklet:beta");
  assert.equal(selectedBetaState.body.currentRunState.testRun.status, "completed",
    "Reading an explicit completed run must not resume or reset it.");
  const selectedFinishedEvents = await requestJson<{ error: string }>(
    `${firstSessionStatePath.replace("/current-state", "/events")}?testRunId=${encodeURIComponent(betaRun.body.testRun.testRunId)}`
  );
  assert.equal(selectedFinishedEvents.status, 409, "A completed explicit run cannot silently stream another open run.");
  assert.equal(selectedFinishedEvents.body.error, "participant_connection_unavailable");
  const stillCurrentAlpha = await requestJson<{
    currentRunState: { testRun: { testRunId: string; status: string } };
  }>(firstSessionStatePath);
  assert.equal(stillCurrentAlpha.body.currentRunState.testRun.testRunId, alphaRun.body.testRun.testRunId);
  assert.equal(stillCurrentAlpha.body.currentRunState.testRun.status, "running");
  const missingSelectedRun = await requestJson<{ error: string }>(`${firstSessionStatePath}?testRunId=missing-owned-run`);
  assert.equal(missingSelectedRun.status, 404);
  assert.equal(missingSelectedRun.body.error, "test_run_not_found");
  const emptySelectedRun = await requestJson<{ error: string }>(`${firstSessionStatePath}?testRunId=`);
  assert.equal(emptySelectedRun.status, 400);
  assert.equal(emptySelectedRun.body.error, "test_run_id_required");

  await requestJson(
    `/api/v1/participant/test-runs/${alphaRun.body.testRun.testRunId}/complete`,
    { method: "POST" }
  );
  const afterAllBooklets = await requestJson<{
    runtimeState: {
      participantSession: { status: string };
      runtimeStatus: string;
      availableAction: string;
    };
  }>(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/runtime-state`
  );
  assert.equal(afterAllBooklets.body.runtimeState.participantSession.status, "closed");
  assert.equal(afterAllBooklets.body.runtimeState.runtimeStatus, "completed");
  assert.equal(afterAllBooklets.body.runtimeState.availableAction, "none");

  const directLaunch = await requestJson<{
    participantSession: {
      participantSessionId: string;
      loginKey: string;
      groupKey: string;
      status: string;
    };
    testRun: {
      testRunId: string;
      participantSessionId: string;
      bookletKey: string;
      currentUnitKey: string | null;
    };
  }>("/api/v1/participant/starter:launch", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "direct-booklet-launch-student",
      groupKey: "group:forged-client-value",
      bookletKey: "booklet:beta"
    }
  });

  assert.equal(directLaunch.status, 200);
  assert.equal(
    directLaunch.body.participantSession.loginKey,
    "direct-booklet-launch-student"
  );
  assert.equal(
    directLaunch.body.participantSession.groupKey,
    "group:booklet-launch-direct"
  );
  assert.equal(directLaunch.body.participantSession.status, "launched");
  assert.equal(
    directLaunch.body.testRun.participantSessionId,
    directLaunch.body.participantSession.participantSessionId
  );
  assert.equal(directLaunch.body.testRun.bookletKey, "booklet:beta");
  assert.equal(directLaunch.body.testRun.currentUnitKey, "unit-beta-1");

  const foreignSelectedRun = await requestJson<{ error: string }>(
    `${firstSessionStatePath}?testRunId=${encodeURIComponent(directLaunch.body.testRun.testRunId)}`
  );
  assert.equal(foreignSelectedRun.status, 404, "An authorized session cannot select another participant's run.");
  assert.equal(foreignSelectedRun.body.error, "test_run_not_found");
  const foreignSelectedEvents = await requestJson<{ error: string }>(
    `${firstSessionStatePath.replace("/current-state", "/events")}?testRunId=${encodeURIComponent(directLaunch.body.testRun.testRunId)}`
  );
  assert.equal(foreignSelectedEvents.status, 404);
  assert.equal(foreignSelectedEvents.body.error, "test_run_not_found");

  const secondSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "unknown-booklet-student",
      groupKey: "group:booklet-launch"
    }
  });

  const unknownBooklet = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${secondSignIn.body.participantSession.participantSessionId}/resume`,
    {
      method: "POST",
      body: { bookletKey: "booklet:missing" }
    }
  );

  assert.equal(unknownBooklet.status, 403);
  assert.equal(unknownBooklet.body.error, "booklet_not_assigned");
}
