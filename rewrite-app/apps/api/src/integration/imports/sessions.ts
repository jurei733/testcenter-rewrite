import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkSessionPackage(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  type SessionManagementPackage = {
    booklets: Array<{
      fixture: string;
      encoding: "base64";
      sourcePath: string;
      bookletKey: string;
      unitKeys: string[];
    }>;
    units: Array<{
      fixture: string;
      encoding: "base64";
      sourcePath: string;
      unitKey: string;
    }>;
    player: {
      fixture: string;
      encoding: "brotli-base64";
      sourcePath: string;
      playerKey: string;
    };
    roster: {
      fixture: string;
      encoding: "base64";
      participantLoginKeys: string[];
    };
  };
  const corpus = JSON.parse(
    readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
  ) as { currentOriginalSessionManagementPackage: SessionManagementPackage };
  const expectation = corpus.currentOriginalSessionManagementPackage;
  assert.ok(expectation);

  const packageDocuments = [
    ...expectation.booklets.map(booklet => ({
      ...booklet,
      kind: "booklet" as const,
      content: Buffer.from(
        readFileSync(
          resolve(originalTestcenterCorpusRoot, booklet.fixture),
          "utf8"
        ).trim(),
        booklet.encoding
      ).toString("utf8")
    })),
    ...expectation.units.map(unit => ({
      ...unit,
      kind: "unit" as const,
      content: Buffer.from(
        readFileSync(
          resolve(originalTestcenterCorpusRoot, unit.fixture),
          "utf8"
        ).trim(),
        unit.encoding
      ).toString("utf8")
    }))
  ];
  const playerDocument = readBrotliBase64Fixture(
    resolve(originalTestcenterCorpusRoot, expectation.player.fixture)
  );
  const manifestResources = [
    ...expectation.booklets.map(
      booklet =>
        `<resource identifier="${booklet.bookletKey}" href="${booklet.sourcePath}" />`
    ),
    ...expectation.units.map(
      unit => `<resource identifier="${unit.unitKey}" href="${unit.sourcePath}" />`
    ),
    `<resource identifier="${expectation.player.playerKey}" href="${expectation.player.sourcePath}" />`
  ].join("\n");
  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
          <resources>${manifestResources}</resources>
        </manifest>
      `
    },
    ...packageDocuments.map(document => ({
      fileName: `export/${document.sourcePath}`,
      content: document.content
    })),
    {
      fileName: `export/${expectation.player.sourcePath}`,
      content: playerDocument
    }
  ]);

  const tenantKey = "integration-tenant-original-session-management";
  const workspaceKey = "integration-workspace-original-session-management";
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
      fileName: "original-session-management.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);

  const importResult = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.equal(
    importResult.body.importJob.status,
    "completed",
    JSON.stringify(importResult.body.importJob.diagnostics)
  );
  assert.deepEqual(importResult.body.importJob.diagnostics, []);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const release = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            bookletKey: string;
            unitEntries: Array<{
              unitKey: string;
              playerKey?: string;
              unitDefinition?: string;
            }>;
          }>;
          playerEntries?: Array<{ playerKey: string; html: string }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const runtimeSnapshot =
    release.body.contentReleaseDetail.contentRelease.runtimeSnapshot;
  assert.deepEqual(
    runtimeSnapshot.bookletEntries.map(booklet => ({
      bookletKey: booklet.bookletKey,
      unitKeys: booklet.unitEntries.map(unit => unit.unitKey)
    })),
    expectation.booklets.map(booklet => ({
      bookletKey: booklet.bookletKey,
      unitKeys: booklet.unitKeys
    }))
  );
  assert.ok(
    runtimeSnapshot.bookletEntries.every(booklet =>
      booklet.unitEntries.every(
        unit =>
          unit.playerKey === expectation.player.playerKey &&
          unit.unitDefinition?.includes("<fieldset>")
      )
    )
  );
  assert.deepEqual(runtimeSnapshot.playerEntries, [
    { playerKey: expectation.player.playerKey, html: playerDocument }
  ]);

  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: { activatedByActorId: "original-session-gate" } }
  );
  assert.equal(activation.status, 200);

  const rosterXml = Buffer.from(
    readFileSync(
      resolve(originalTestcenterCorpusRoot, expectation.roster.fixture),
      "utf8"
    ).trim(),
    expectation.roster.encoding
  ).toString("utf8");
  const rosterImport = await requestJson<{
    items: Array<{
      loginKey: string;
      executionMode?: string;
      passwordRequired: boolean;
      bookletKeys?: string[];
      validFrom: string | null;
      validTo: string | null;
      validForMinutes: number | null;
      validationWarnings: Array<{ code: string }>;
    }>;
    operationalLoginCandidates: unknown[];
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: { rosterText: rosterXml }
  });
  assert.equal(rosterImport.status, 201);
  assert.deepEqual(
    rosterImport.body.items.map(item => item.loginKey).sort(),
    [...expectation.roster.participantLoginKeys].sort()
  );
  assert.deepEqual(rosterImport.body.operationalLoginCandidates, []);
  assert.ok(
    rosterImport.body.items.every(item => item.validationWarnings.length === 0)
  );
  const rosterByLoginKey = new Map(
    rosterImport.body.items.map(item => [item.loginKey, item])
  );
  assert.equal(rosterByLoginKey.get("SM-1")?.passwordRequired, false);
  assert.equal(rosterByLoginKey.get("SM-2")?.passwordRequired, true);
  assert.deepEqual(rosterByLoginKey.get("SM-3")?.bookletKeys, [
    "Cy-Bklt_SM-1",
    "Cy-Bklt_SM-2"
  ]);
  assert.equal(rosterByLoginKey.get("SM-7")?.executionMode, "run-hot-return");
  assert.equal(rosterByLoginKey.get("SM-9")?.executionMode, "run-hot-restart");
  assert.equal(
    rosterByLoginKey.get("SM-10")?.validFrom,
    "2023-06-01T08:00:00.000Z"
  );
  assert.equal(
    rosterByLoginKey.get("SM-11")?.validTo,
    "2023-06-01T08:00:00.000Z"
  );
  assert.equal(rosterByLoginKey.get("SM-12")?.validForMinutes, 10);

  type SessionSignInResponse = {
    participantSession: {
      participantSessionId: string;
      executionMode?: string;
      participantCode?: string | null;
    };
    participantRosterEntry: {
      bookletAssignments: Array<{ bookletKey: string; accessCodes?: string[] }>;
    } | null;
    booklets: Array<{ sourceBookletKey: string }>;
  };
  const signIn = (
    loginKey: string,
    password?: string,
    participantCode?: string
  ) =>
    requestJson<SessionSignInResponse>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey,
        workspaceKey,
        loginKey,
        ...(password === undefined ? {} : { password }),
        ...(participantCode === undefined ? {} : { participantCode })
      }
    });

  const missingPassword = await signIn("SM-2");
  assert.equal(missingPassword.status, 401);
  assert.equal(
    (missingPassword.body as unknown as { error: string }).error,
    "participant_password_invalid"
  );
  const wrongPassword = await signIn("SM-2", "123");
  assert.equal(wrongPassword.status, 401);
  assert.equal(
    (wrongPassword.body as unknown as { error: string }).error,
    "participant_password_invalid"
  );
  const passwordSignIn = await signIn("SM-2", "101");
  assert.equal(passwordSignIn.status, 200);
  assert.equal(passwordSignIn.body.participantSession.executionMode, "run-demo");
  assert.deepEqual(
    passwordSignIn.body.booklets.map(booklet => booklet.sourceBookletKey),
    ["Cy-Bklt_SM-1"]
  );

  const passwordlessSignIn = await signIn("SM-1");
  assert.equal(passwordlessSignIn.status, 200);
  const multiBookletSignIn = await signIn("SM-3");
  assert.deepEqual(
    multiBookletSignIn.body.booklets.map(booklet => booklet.sourceBookletKey),
    ["Cy-Bklt_SM-1", "Cy-Bklt_SM-2"]
  );

  const missingCode = await signIn("SM-5", "102");
  assert.equal(missingCode.status, 409);
  assert.equal(
    (missingCode.body as unknown as { error: string }).error,
    "participant_code_required"
  );
  const invalidCode = await signIn("SM-5", "102", "wrong");
  assert.equal(invalidCode.status, 400);
  assert.equal(
    (invalidCode.body as unknown as { error: string }).error,
    "participant_code_invalid"
  );
  const codedSignIn = await signIn("SM-5", "102", "as_code01");
  assert.equal(codedSignIn.status, 200);
  assert.equal(codedSignIn.body.participantSession.participantCode, "as_code01");
  assert.equal(
    codedSignIn.body.participantRosterEntry?.bookletAssignments.some(
      assignment => "accessCodes" in assignment
    ),
    false
  );
  const passwordlessCodedSignIn = await signIn(
    "SM-6",
    undefined,
    "as_code02"
  );
  assert.equal(passwordlessCodedSignIn.status, 200);

  const resume = (participantSessionId: string) =>
    requestJson<{
      testRun: {
        testRunId: string;
        currentUnitKey: string | null;
        executionMode?: string;
        unitResponses: Record<string, string>;
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
      method: "POST",
      body: { bookletKey: "Cy-Bklt_SM-2" }
    });

  const hotReturnFirst = await signIn("SM-7", "201");
  const hotReturnRun = await resume(
    hotReturnFirst.body.participantSession.participantSessionId
  );
  assert.equal(hotReturnRun.body.testRun.currentUnitKey, "CY-Unit.Sample-101");
  assert.equal(hotReturnRun.body.testRun.executionMode, "run-hot-return");
  const savedHotReturn = await requestJson<{
    testRun: { unitResponses: Record<string, string> };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        currentUnitKey: "CY-Unit.Sample-101",
        unitResponse: "official hot-return response",
        status: "running"
      }
    }
  );
  assert.equal(
    savedHotReturn.body.testRun.unitResponses["CY-Unit.Sample-101"],
    "official hot-return response"
  );
  const hotReturnSecond = await signIn("SM-7", "201");
  assert.equal(
    hotReturnSecond.body.participantSession.participantSessionId,
    hotReturnFirst.body.participantSession.participantSessionId
  );
  const resumedHotReturn = await resume(
    hotReturnSecond.body.participantSession.participantSessionId
  );
  assert.equal(
    resumedHotReturn.body.testRun.testRunId,
    hotReturnRun.body.testRun.testRunId
  );
  assert.equal(
    resumedHotReturn.body.testRun.unitResponses["CY-Unit.Sample-101"],
    "official hot-return response"
  );

  const hotRestartFirst = await signIn("SM-9", "203");
  const hotRestartFirstRun = await resume(
    hotRestartFirst.body.participantSession.participantSessionId
  );
  const hotRestartSecond = await signIn("SM-9", "203");
  assert.notEqual(
    hotRestartSecond.body.participantSession.participantSessionId,
    hotRestartFirst.body.participantSession.participantSessionId
  );
  const hotRestartSecondRun = await resume(
    hotRestartSecond.body.participantSession.participantSessionId
  );
  assert.notEqual(
    hotRestartSecondRun.body.testRun.testRunId,
    hotRestartFirstRun.body.testRun.testRunId
  );
  assert.deepEqual(hotRestartSecondRun.body.testRun.unitResponses, {});
}
