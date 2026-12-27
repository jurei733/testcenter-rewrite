import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import {
  productionApiRoutes,
  type GetRuntimeConfigResponse,
  type GetRuntimeDiagnosticsResponse,
  type GetContentReleaseResponse
} from "@testcenter-rewrite-app/contracts";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import { createFileFirstSliceRepository } from "@testcenter-rewrite-app/file-store";
import { createSqliteFirstSliceRepository } from "@testcenter-rewrite-app/sqlite-store";
import { createPostgresFirstSliceStorage } from "@testcenter-rewrite-app/postgres-store";
import { createFirstSliceServices, type FirstSliceRepository } from "@testcenter-rewrite-app/application";
import type { ParticipantSession, TestRun } from "@testcenter-rewrite-app/domain";
import { createProductionApiServer } from "./index.js";
import { localDemoSourcePackage } from "./local-demo-bootstrap.js";
import { originalTestcenterCorpusRoot } from "./integration/fixtures/corpus.js";
import { createZipBase64 } from "./integration/fixtures/zip.js";
import { createIntegrationHttp } from "./integration/http.js";
import { checkRepresentativeBooklets } from "./integration/booklets/representative.js";
import { createIsolatedServer, closeServer } from "./integration/servers.js";
import { ISO_DATE_REGEX } from "./integration/fixtures/dates.js";
import {
  checkSysCheckIntake,
  checkHistoricalVariableIds,
  checkStrictVariableReferences,
  checkStrictSchemaIntake,
  checkSchemaIsolation,
  checkStrictCustomTexts
} from "./integration/imports/strict-xml.js";
import {
  checkWorkspaceFiles,
  checkCompetingCorrections,
  checkConcurrentCorrectionAndImport,
  checkConcurrentReplacementOutcomes,
  checkRetryImport
} from "./integration/imports/replacements.js";
import {
  checkVersionHistory,
  checkDeletionAuditCsv,
  checkRejectedVersionDeletion,
  checkReplacementTipDeletion,
  checkRetryIdentity
} from "./integration/imports/versions.js";
import {
  checkBatchDeletion,
  checkLooseFileDependency,
  checkBatchDependencyGraph,
  checkMetadataValidation
} from "./integration/imports/dependencies.js";
import {
  checkFallbackLabels,
  checkNativeJson,
  checkNestedJsonManifest,
  checkDelimitedReferences,
  checkOrganizationItems,
  checkKeyedManifests,
  checkDefaultOrganization
} from "./integration/imports/json.js";
import {
  checkJsonDependencies,
  checkKeyedDependencies,
  checkJsonBasePaths,
  checkJsonAssessmentSections
} from "./integration/imports/json-resources.js";
import {
  checkCurrentEndToEndFixtures,
  checkDuplicateFileIdentities,
  checkDuplicateRosterIdentities
} from "./integration/imports/identity.js";
import {
  checkAdaptiveZip,
  checkAdaptiveRoutes,
  checkAdaptiveRoutingRestrictions
} from "./integration/imports/adaptive.js";
import {
  checkOfficialBookletConfiguration,
  checkCurrentBookletConfiguration
} from "./integration/imports/booklet-config.js";
import { checkControllerPackage } from "./integration/imports/test-controller.js";
import { checkPasswordlessMonitor } from "./integration/imports/monitor.js";
import { checkSessionPackage } from "./integration/imports/sessions.js";
import { checkOfficialVeronaPlayers, checkIndependentPlayerFamilies } from "./integration/imports/players.js";
import {
  checkStarsGraph,
  checkSpeedtestGraph,
  checkDanDefinitionReferences,
  checkLooseDanGraph
} from "./integration/imports/system-tests.js";
import {
  checkAspectPlayer,
  checkAspectBooklets,
  checkLooseAspectMetadata
} from "./integration/imports/aspect.js";
import {
  checkRootSample,
  checkRosterDependencies,
  checkInvalidRosterJson
} from "./integration/imports/samples.js";
import { checkLooseDependencies } from "./integration/imports/loose-files.js";
import {
  checkXmlAliases,
  checkUnitAliases,
  checkXmlAssessmentSections,
  checkImsOrganizationItems,
  checkXmlDefaultOrganization,
  checkManifestMediaType
} from "./integration/imports/xml.js";
import {
  checkEncodedManifest,
  checkDeflatedManifest,
  checkReferencedZipContent,
  checkZipRuntimeStructure,
  checkManifestlessUriPaths,
  checkManifestlessRejection
} from "./integration/imports/manifest.js";
import {
  checkZipUnitDefinitions,
  checkUnitCrossFileReferences,
  checkSchemaDeclaredDependencies,
  checkIsolatedZipErrors
} from "./integration/imports/xml-references.js";
import {
  checkIncompleteCodingScheme,
  checkInvalidVeronaMetadata,
  checkSupportedVeronaMetadata,
  checkEvaMetadata,
  checkLottieMetadata,
  checkLoosePlayerResolution
} from "./integration/imports/player-metadata.js";
import {
  checkUploadedPlayerResources,
  checkMetadataFreePlayers
} from "./integration/imports/player-resources.js";
import {
  checkZipUriComposition,
  checkZipDependencyContent,
  checkInvalidZip,
  checkZipDirectoryIntegrity,
  checkUnreadableDeflate,
  checkDataDescriptors,
  checkZip64,
  checkZipComments
} from "./integration/imports/zip.js";
import {
  checkLegacyZipNames,
  checkUnicodePaths,
  checkOversizedManifest,
  checkXmlIntegrity,
  checkNestedResourcePaths,
  checkImsDependencies,
  checkXmlResourceAliases
} from "./integration/imports/zip-paths.js";
import {
  checkLargeParticipantProgress,
  checkReplacementAnswers,
  checkGroupResultDeletion
} from "./integration/results/answers.js";
import { checkAttachmentRequests } from "./integration/results/files.js";
import { checkCommandDelivery } from "./integration/results/monitor-commands.js";
import {
  checkParticipantEvents,
  checkMonitorEvents,
  checkMonitorRosterCounts,
  checkMonitorBookletDetails,
  checkParticipantSessionList,
  checkBulkCommands
} from "./integration/results/events.js";
import {
  checkAdaptiveCoding,
  checkSolverCoding,
  checkUniqueValues
} from "./integration/results/derivation.js";
import { checkDerivationMethods } from "./integration/results/derived-methods.js";
import { checkArrayRules, checkArraySelection } from "./integration/results/arrays.js";
import { checkRegexFragments, checkAliasesAndSubforms } from "./integration/results/expressions.js";
import { checkOfficialSystemChecks } from "./integration/results/system-check.js";
import {
  checkReleaseStatus,
  checkPublicSettings,
  checkScopedRootSettings,
  checkBrowserLists,
  checkUiRelease,
  checkPublicHttps,
  checkInvalidDeploymentUrls,
  checkSpeedTestSizes,
  checkParticipantTimeZone
} from "./integration/administration/public-settings.js";
import {
  checkChallengeBinding,
  checkAdminChallenges,
  checkRequiredChallenges,
  checkSecondCodeProof,
  checkDisabledChallenges
} from "./integration/administration/challenges.js";
import {
  checkDisabledBugReports,
  checkBugReportConfig,
  checkBugReportProvider
} from "./integration/administration/reports.js";
import { checkPasswordPolicy, checkBootstrapAndSessions } from "./integration/administration/sessions.js";
import {
  checkActingPassword,
  checkSignInCounters,
  checkDeleteAdmin,
  checkDeleteWorkspace
} from "./integration/administration/roles.js";
import {
  checkApplicationSettings,
  checkParticipantCustomTexts,
  checkProtectedCustomTexts
} from "./integration/administration/settings.js";
import { checkOperatorAccess } from "./integration/administration/operator.js";
import {
  checkJsonLimits,
  checkHttpTimeouts,
  checkProductionTransport,
  checkShutdownSettings,
  checkMetrics,
  checkShellEntryPoints
} from "./integration/administration/transport.js";
import { checkDemoBootstrap, checkCustomizedRoster } from "./integration/administration/demo.js";
import {
  checkActivationWithOpenRuns,
  checkActivationAfterTermination,
  checkWorkspaceList
} from "./integration/administration/activation.js";

let server: Awaited<ReturnType<typeof createProductionApiServer>>;

let baseUrl = "";

const integrationHttp = createIntegrationHttp(() => baseUrl);
const {
  requestJsonAt,
  requestJson,
  requestTextAt,
  requestText,
  issueMonitorCommandAndExecuteAt,
  issueMonitorCommandAndExecute
} = integrationHttp;

before(async () => {
  // Historical rewrite fixtures deliberately cover schema-less XML and IMS
  // manifests. Keep that extension explicit; strict Original gates create
  // their own original-19 runtime and cannot inherit this compatibility mode.
  const compatibilityRuntime = await createIsolatedServer({
    FIRST_SLICE_XML_SCHEMA_PROFILE: "legacy-compatibility"
  });
  server = compatibilityRuntime.server;
  baseUrl = compatibilityRuntime.baseUrl;
});

after(async () => {
  await closeServer(server);
});

test("protected compatibility intake rejects malformed SysCheck end tags without rejecting valid XML",
  () => checkSysCheckIntake(integrationHttp)
);

test("historical Unit variable IDs use XML Schema whitespace in direct and ZIP intake",
  t => checkHistoricalVariableIds(integrationHttp, t)
);

test("native public version and service status follow the running server", () => checkReleaseStatus(integrationHttp));

test("native public system config projects bootstrap settings and safe notice HTML",
  () => checkPublicSettings(integrationHttp)
);

test("native Root system config patches are scoped, authorized and atomic",
  t => checkScopedRootSettings(integrationHttp, t)
);

test("native system reads retain release-specific browser lists and public routes", checkBrowserLists);

test("native UI release is pinned by the serving process alone", checkUiRelease);

test("native public system config advertises the configured HTTPS mount through both aliases",
  () => checkPublicHttps(integrationHttp)
);

test("native public system config rejects invalid deployment URLs at startup", checkInvalidDeploymentUrls);

test("Original 19 strict VariablesRef keeps adaptive Booklet and Testtakers usable",
  () => checkStrictVariableReferences(integrationHttp)
);

test("Original 19 strict XSD intake validates imports and cannot be bypassed by contentStructure",
  () => checkStrictSchemaIntake(integrationHttp)
);

test("Original 19 schema policy is runtime-local and invalid/offline configuration fails before readiness",
  () => checkSchemaIsolation(integrationHttp)
);

test("Original CustomTexts survive strict HTTP import, participant delivery and durable reopen",
  () => checkStrictCustomTexts(integrationHttp)
);

test("participant access credentials rotate and revoke without changing sessions or saved answers", async () => {
  const storeKind = process.env.FIRST_SLICE_STORE ?? "memory";
  const directory = mkdtempSync(join(tmpdir(), "participant-access-credentials-"));
  const memoryRepository = createInMemoryFirstSliceRepository();
  let shutdown = async () => {};
  const openRepository = async (): Promise<FirstSliceRepository> => {
    if (storeKind === "file") return createFileFirstSliceRepository(join(directory, "store.json"));
    if (storeKind === "sqlite") return createSqliteFirstSliceRepository(join(directory, "store.sqlite"));
    if (storeKind === "postgres") {
      const storage = await createPostgresFirstSliceStorage(process.env.FIRST_SLICE_POSTGRES_URL!);
      shutdown = storage.shutdown;
      return storage.repository;
    }
    return memoryRepository;
  };
  let repository = await openRepository();
  const fixtureId = randomUUID();
  const tenantId = `credential-tenant-${fixtureId}`;
  const workspaceId = `credential-workspace-${fixtureId}`;
  const stamp = "2026-10-03T12:00:00.000Z";
  const deletion = {
    tenantKey: tenantId, tenantId, workspaceKey: workspaceId, workspaceId,
    auditEvent: { adminAuditEventId: randomUUID(), eventType: "workspace_deleted" as const,
      actorAdminUserId: null, subjectAdminUserId: null, occurredAt: stamp,
      summary: "Remove isolated credential test workspace", details: { workspaceId } }
  };
  const session: ParticipantSession = {
    participantSessionId: randomUUID(), tenantId, workspaceId, contentReleaseId: randomUUID(),
    loginKey: "credential-login", groupKey: "credential-group", executionMode: "run-hot-return",
    status: "launched", participantCode: null, validUntil: null, createdAt: stamp
  };
  assert.ok(typeof session.contentReleaseId === 'string');
  const run: TestRun = {
    testRunId: randomUUID(), participantSessionId: session.participantSessionId, tenantId, workspaceId,
    contentReleaseId: session.contentReleaseId, bookletKey: "credential-booklet", status: "running",
    currentUnitKey: "credential-unit", unitResponses: { "credential-unit": '{"value":"retained answer"}' },
    createdAt: stamp, updatedAt: stamp, completedAt: null
  };
  const invalid = (error: unknown) => typeof error === "object" && error !== null && "errorCode" in error && error.errorCode === "participant_session_invalid";
  const access = () => createFirstSliceServices({ repository }).participantAccess;
  try {
    await repository.saveTenant({ tenantId, tenantKey: tenantId, displayName: tenantId, status: "active", createdAt: stamp });
    await repository.saveWorkspace({ tenantKey: tenantId, workspaceKey: workspaceId,
      workspace: { workspaceId, tenantId, workspaceKey: workspaceId, displayName: workspaceId, status: "active", createdAt: stamp } });
    await repository.saveParticipantSession(session);
    await repository.saveTestRun(run);
    const storedRunBeforeAccess = structuredClone(await repository.getTestRunById(run.testRunId));
    assert.deepEqual(storedRunBeforeAccess?.unitResponses, run.unitResponses);
    assert.equal(await repository.revokeParticipantAccessCredential({ participantSessionId: session.participantSessionId, expectedTokenHash: "missing", updatedAt: stamp }), false);
    assert.equal(await repository.getParticipantAccessCredential(session.participantSessionId), null);
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: session.participantSessionId }), session);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: "wrong" }), invalid);
    await assert.rejects(access().authorize({ participantSessionId: randomUUID(), testRunId: run.testRunId, sessionToken: session.participantSessionId }), invalid);
    assert.equal(await access().revoke({ participantSessionId: session.participantSessionId, sessionToken: session.participantSessionId }), true);
    assert.equal((await repository.getParticipantAccessCredential(session.participantSessionId))?.tokenHash, null);
    await assert.rejects(access().authorize({ participantSessionId: session.participantSessionId, sessionToken: session.participantSessionId }), invalid);
    const token = await access().issueCredential({ participantSessionId: session.participantSessionId });
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const credential = await repository.getParticipantAccessCredential(session.participantSessionId);
    assert.equal(credential?.tokenHash, createHash("sha256").update(token).digest("hex"));
    assert.doesNotMatch(JSON.stringify(credential), new RegExp(token));
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: token }), session);
    const resourceToken = await access().issueResourceCredential({ testRunId: run.testRunId, sessionToken: token });
    const resourceAccess = { participantSessionId: session.participantSessionId, resourceToken };
    assert.deepEqual(await access().authorizeResource(resourceAccess), session);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: resourceToken }), invalid);
    const renewedToken = await access().issueCredential({ participantSessionId: session.participantSessionId });
    assert.notEqual(renewedToken, token);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: token }), invalid);
    await assert.rejects(access().authorizeResource(resourceAccess), invalid);
    assert.equal(await repository.revokeParticipantAccessCredential({ participantSessionId: session.participantSessionId, expectedTokenHash: credential!.tokenHash, updatedAt: stamp }), false);
    assert.equal(await repository.revokeParticipantAccessCredential({ participantSessionId: session.participantSessionId, expectedTokenHash: null, updatedAt: stamp }), false);
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: renewedToken }), session);
    assert.equal(await access().revoke({ participantSessionId: session.participantSessionId, sessionToken: renewedToken }), true);
    await shutdown();
    repository = await openRepository();
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: renewedToken }), invalid);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: session.participantSessionId }), invalid);
    const returnedToken = await access().issueCredential({ participantSessionId: session.participantSessionId });
    assert.notEqual(returnedToken, renewedToken);
    assert.deepEqual(await access().authorize({ testRunId: run.testRunId, sessionToken: returnedToken }), session);
    const returnedResourceToken = await access().issueResourceCredential({ testRunId: run.testRunId, sessionToken: returnedToken });
    const returnedResourceAccess = { participantSessionId: session.participantSessionId, resourceToken: returnedResourceToken };
    await shutdown();
    repository = await openRepository();
    assert.deepEqual(await access().authorizeResource(returnedResourceAccess), session);
    const otherSession = { ...session, participantSessionId: randomUUID(), loginKey: "other-credential-login" };
    const otherRun = { ...run, testRunId: randomUUID(), participantSessionId: otherSession.participantSessionId };
    await repository.saveParticipantSession(otherSession);
    await repository.saveTestRun(otherRun);
    await assert.rejects(access().authorize({ testRunId: otherRun.testRunId, sessionToken: returnedToken }), invalid);
    const otherToken = await access().issueCredential({ participantSessionId: otherSession.participantSessionId });
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: otherToken }), invalid);
    await assert.rejects(access().authorizeResource({ ...returnedResourceAccess, participantSessionId: otherSession.participantSessionId }), invalid);
    assert.deepEqual(await access().authorize({ testRunId: otherRun.testRunId, sessionToken: otherToken }), otherSession);
    await assert.rejects(access().revoke({ participantSessionId: session.participantSessionId, sessionToken: renewedToken }), invalid);
    assert.deepEqual(await repository.getParticipantSessionById(session.participantSessionId), session);
    assert.deepEqual(await repository.getTestRunById(run.testRunId), storedRunBeforeAccess);
    const expiredSession = { ...session, validUntil: "2000-01-01T00:00:00.000Z" };
    await repository.saveParticipantSession(expiredSession);
    await assert.rejects(access().authorize({ testRunId: run.testRunId, sessionToken: returnedToken }), { errorCode: "participant_access_expired" });
    await assert.rejects(access().issueCredential({ participantSessionId: session.participantSessionId }), { errorCode: "participant_access_expired" });
    await assert.rejects(access().authorizeResource(returnedResourceAccess), { errorCode: "participant_access_expired" });
    await repository.saveParticipantSession(session);
    await repository.deleteWorkspaceAggregate(deletion);
    assert.equal(await repository.getParticipantAccessCredential(session.participantSessionId), null);
    assert.equal(await repository.getParticipantAccessCredential(otherSession.participantSessionId), null);
  } finally {
    await repository.deleteWorkspaceAggregate(deletion);
    await shutdown();
  }
});

test("participant HTTP access binds every owner route and revokes tokens without deleting saved answers", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory", FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });
  const stamp = randomUUID();
  const tenantKey = `http-access-${stamp}`;
  const workspaceKey = `http-access-${stamp}`;
  const workspacePath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const setup = async (path: string, body: unknown) => {
    const result = await requestJsonAt<Record<string, any>>(isolated.baseUrl, path, { method: "POST", body });
    assert.ok(result.status >= 200 && result.status < 300, `${path}: ${result.status}`);
    return result.body;
  };
  const raw = (path: string, method = "GET", sessionToken?: string, body?: unknown) =>
    fetch(isolated.baseUrl + path, {
      method, headers: { "content-type": "application/json", ...(sessionToken ? { authorization: `Bearer ${sessionToken}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  const streamAbort = new AbortController();
  try {
    await setup("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey });
    await setup(`/api/v1/tenants/${tenantKey}/workspaces`, { workspaceKey, displayName: workspaceKey });
    const source = await setup(`${workspacePath}/source-packages`, {
      fileName: "participant-http-access.zip", mediaType: "application/zip",
      sourceDocument: createZipBase64([
        { fileName: "imsmanifest.xml", content: '<manifest xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"><resources><resource identifier="BOOKLET.ACCESS" href="Booklet.xml"/><resource identifier="UNIT.ACCESS" href="Unit.xml"/><resource identifier="Resource.txt" href="Resource.txt"/></resources></manifest>' },
        { fileName: "Booklet.xml", content: '<Booklet><Metadata><Id>BOOKLET.ACCESS</Id><Label>Access booklet</Label></Metadata><Units><Unit id="UNIT.ACCESS"/></Units></Booklet>' },
        { fileName: "Unit.xml", content: '<Unit><Metadata><Id>UNIT.ACCESS</Id><Label>Access unit</Label></Metadata><Definition><![CDATA[<p>Access prompt</p>]]></Definition></Unit>' },
        { fileName: "access.itcr.zip", content: Buffer.from(createZipBase64([
          { fileName: "Resource.txt", content: "resource bytes stay exact" }
        ]), "base64") }
      ])
    });
    const imported = await setup(`${workspacePath}/import-jobs`, { sourcePackageId: source.sourcePackage.sourcePackageId });
    assert.equal(imported.importJob.status, "completed", JSON.stringify(imported.importJob.diagnostics));
    await setup(`${workspacePath}/content-releases/${imported.stagedContentRelease.contentReleaseId}/activate`, {});
    await setup(`${workspacePath}/participant-roster`, {
      rosterText: ["owner-a", "owner-b"].map(loginKey => ({ loginKey, groupKey: "http-access", bookletKey: "BOOKLET.ACCESS", executionMode: "run-hot-return" }))
    });
    const actor = async (loginKey: string) => {
      const result = await requestJsonAt<{ sessionToken: string; participantSession: ParticipantSession }>(
        isolated.baseUrl, "/api/v1/participant/auth/sign-in", { method: "POST", body: { tenantKey, workspaceKey, loginKey } });
      assert.equal(result.status, 200);
      assert.equal(result.headers.get("cache-control"), "private, no-store");
      assert.match(result.body.sessionToken, /^[A-Za-z0-9_-]{43}$/);
      return result.body;
    };
    const owner = await actor("owner-a");
    const other = await actor("owner-b");
    const sessionId = owner.participantSession.participantSessionId;
    const sessionPath = `/api/v1/participant/sessions/${sessionId}`;
    const resumed = await raw(`${sessionPath}/resume`, "POST", owner.sessionToken, {});
    assert.equal(resumed.status, 200);
    const run = (await resumed.json()).testRun as TestRun;
    const runPath = `/api/v1/participant/test-runs/${run.testRunId}`;
    const state = await (await raw(`${sessionPath}/current-state`, "GET", owner.sessionToken)).json();
    const resourceBasePath = state.currentRunState.resourceBasePath as string;
    assert.match(resourceBasePath, /\/resources\/\.access\/r1\.[A-Za-z0-9_-]{43}$/);
    const resourceToken = resourceBasePath.split("/").at(-1)!;
    const resource = await raw(`${resourceBasePath}/access/Resource.txt`);
    assert.equal(resource.status, 200);
    assert.equal(resource.headers.get("cache-control"), "private, no-store");
    assert.equal(await resource.text(), "resource bytes stay exact");
    const encodedResource = await raw(`${resourceBasePath.replace("/.access/", "/%2eaccess/")}/access/Resource.txt`);
    assert.equal(encodedResource.status, 200);
    assert.equal(await encodedResource.text(), "resource bytes stay exact");
    const savedAnswer = '{"answer":"restore this exact value"}';
    const saved = await raw(`${runPath}/save-progress`, "POST", owner.sessionToken, {
      status: "running", responseUnitKey: "UNIT.ACCESS", unitResponse: savedAnswer, deliveryId: "http-access-save-1"
    });
    assert.equal(saved.status, 200);
    const beforeLogout = (await saved.json()).testRun as TestRun;
    const bootstrap = await setup("/api/v1/admin/auth/bootstrap", { username: `http-admin-${stamp}`, displayName: "HTTP access admin", password: "http-access-admin-password" });
    assert.ok(bootstrap.adminUser);
    const admin = await setup("/api/v1/admin/auth/sign-in", { username: `http-admin-${stamp}`, password: "http-access-admin-password" });
    const ownerRoutes: Array<[string, string, unknown?]> = [
      ["GET", `${sessionPath}/runtime-state`], ["GET", `${sessionPath}/current-state`],
      ["GET", `${sessionPath}/events`], ["GET", `${sessionPath}/exports/reviews.csv`],
      ["GET", `${sessionPath}/exports/reviews`],
      ["GET", `${sessionPath}/resources/access/Resource.txt`], ["POST", `${sessionPath}/resume`, {}],
      ["HEAD", `${sessionPath}/resources/access/Resource.txt`],
      ["DELETE", `${sessionPath}/access`],
      ["POST", "/api/v1/participant/starter:launch", { participantSessionId: sessionId }],
      ["POST", `${runPath}/save-progress`, { status: "running", unitResponse: "unauthorized" }],
      ["POST", `${runPath}/test-logs`, { logs: [] }], ["POST", `${runPath}/adaptive-states/state`, {}],
      ["GET", `${runPath}/reviews`], ["POST", `${runPath}/reviews`, {}],
      ["PATCH", `${runPath}/reviews/missing`, {}], ["DELETE", `${runPath}/reviews/missing`],
      ["POST", `${runPath}/testlets/missing/unlock`, {}], ["POST", `${runPath}/resume`, {}],
      ["POST", `${runPath}/return-to-starter`, {}], ["POST", `${runPath}/complete`, {}]
    ];
    for (const deniedToken of [undefined, other.sessionToken, admin.sessionToken, sessionId, resourceToken]) {
      for (const [method, path, body] of ownerRoutes) {
        const denied = await raw(path, method, deniedToken, body);
        assert.equal(denied.status, 401, `${method} ${path} must require the owner's participant credential`);
        if (method === "HEAD") assert.equal(await denied.text(), "");
        else assert.equal((await denied.json()).error, "participant_session_invalid");
      }
    }
    // An owner's token does not bypass the existing execution-mode boundary.
    const reviewDenied = await raw(`${runPath}/reviews`, "GET", owner.sessionToken);
    assert.equal(reviewDenied.status, 403);
    assert.equal((await reviewDenied.json()).error, "participant_review_not_allowed");
    const stream = await fetch(isolated.baseUrl + `${sessionPath}/events`, {
      headers: { authorization: `Bearer ${owner.sessionToken}` }, signal: streamAbort.signal
    });
    assert.equal(stream.status, 200);
    const reader = stream.body!.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /event: snapshot/);
    const logout = await raw(`${sessionPath}/access`, "DELETE", owner.sessionToken);
    assert.equal(logout.status, 205);
    assert.equal(await logout.text(), "");
    const streamClosed = await Promise.race([reader.read(), delay(3_000).then(() => ({ done: false }))]);
    assert.equal(streamClosed.done, true, "Revocation must also terminate an already open participant stream.");
    await reader.cancel();
    assert.equal((await raw(`${resourceBasePath}/access/Resource.txt`)).status, 401);
    for (const [method, path, body] of ownerRoutes) {
      assert.equal((await raw(path, method, owner.sessionToken, body)).status, 401);
    }
    const renewed = await actor("owner-a");
    assert.equal(renewed.participantSession.participantSessionId, sessionId);
    assert.notEqual(renewed.sessionToken, owner.sessionToken);
    const restored = await (await raw(`${sessionPath}/current-state`, "GET", renewed.sessionToken)).json();
    assert.equal(restored.currentRunState.testRun.testRunId, run.testRunId);
    assert.deepEqual(restored.currentRunState.testRun.unitResponses, beforeLogout.unitResponses);
    assert.equal(restored.currentRunState.testRun.unitResponses["UNIT.ACCESS"], savedAnswer);
    assert.equal((await raw(`${sessionPath}/access`, "DELETE", owner.sessionToken)).status, 401);
    assert.equal((await raw(`${sessionPath}/current-state`, "GET", renewed.sessionToken)).status, 200);
    assert.equal((await raw(`${resourceBasePath}/access/Resource.txt`)).status, 401);
    const renewedResource = await raw(`${restored.currentRunState.resourceBasePath}/access/Resource.txt`);
    assert.equal(renewedResource.status, 200);
    assert.equal(await renewedResource.text(), "resource bytes stay exact");
  } finally {
    streamAbort.abort();
    await closeServer(isolated.server);
  }
});

test("proof-of-work challenges bind credentials, expire, rotate, and reject replay", checkChallengeBinding);

test("admin proof of work composes with login rate limiting", () => checkAdminChallenges(integrationHttp));

test("participant proof of work cannot be bypassed by omitting a roster password",
  () => checkRequiredChallenges(integrationHttp)
);

test("canonical second-code proof permits participant sign-in and direct launch",
  () => checkSecondCodeProof(integrationHttp)
);

test("disabled proof-of-work mode preserves direct authentication contracts",
  () => checkDisabledChallenges(integrationHttp)
);

test("bug-report endpoints keep direct delivery disabled without server credentials", checkDisabledBugReports);

test("bug-report configuration exposes the target but keeps its token server-only", checkBugReportConfig);

test("bug-report provider transport through the public HTTP API", t => checkBugReportProvider(integrationHttp, t));

test("system-check speed-test endpoints transfer exact package sizes", () => checkSpeedTestSizes(integrationHttp));

test("system time exposes the configured participant timezone without caching",
  () => checkParticipantTimeZone(integrationHttp)
);

test("configured admin password policy is exposed and enforced on every password write",
  () => checkPasswordPolicy(integrationHttp)
);

test("admin bootstrap and bearer session lifecycle", () => checkBootstrapAndSessions(integrationHttp));

test("platform admin role changes require acting-password confirmation", () => checkActingPassword(integrationHttp));

type LoginSinkTestApi = {
  readonly baseUrl: string;
  readonly failureWindowMs: number;
  restart(): Promise<void>;
};

const testLoginSink = (
  title: string,
  sink: "admin" | "participant",
  environment: Record<string, string>,
  exercise: (api: LoginSinkTestApi) => Promise<void>
): void => {
  test(title, async () => {
    const requestedStore = process.env.FIRST_SLICE_STORE;
    const store = requestedStore === "file" || requestedStore === "sqlite" ||
      requestedStore === "postgres" ? requestedStore : "memory";
    const failureWindowMs = store === "postgres" ? 10_000 : 500;
    const scope = sink.toUpperCase();
    const config = {
      ...environment,
      FIRST_SLICE_STORE: store,
      [`FIRST_SLICE_${scope}_LOGIN_MAX_FAILURES`]: "2",
      [`FIRST_SLICE_${scope}_LOGIN_FAILURE_WINDOW_MS`]: String(failureWindowMs),
      ...(store === "file" ? {
        FIRST_SLICE_FILE: `${process.env.FIRST_SLICE_FILE ?? ".data/first-slice.json"}.${process.pid}.${sink}-login-sink`
      } : {}),
      ...(store === "sqlite" ? {
        FIRST_SLICE_SQLITE_FILE: `${process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"}.${process.pid}.${sink}-login-sink.sqlite`
      } : {})
    };

    if (store !== "postgres") {
      const api = await createIsolatedServer(config);
      try {
        await exercise({ baseUrl: api.baseUrl, failureWindowMs, restart: async () => {} });
      } finally {
        await closeServer(api.server);
      }
      return;
    }

    const connection = process.env.FIRST_SLICE_POSTGRES_URL;
    assert.ok(connection, "PostgreSQL login-sink tests require an owned test database.");
    const script = (file: string) => pathToFileURL(resolve("scripts", file)).href;
    const { withPostgresTestScope } = await import(script("postgres-test-scope.mjs"));
    const { stopNativeSmokeServer } = await import(script("native-monitor-smoke-io.mjs"));
    const { raceWithSmokeDeadline } = await import(script("smoke-deadline.mjs"));
    const module = new URL("./index.js", import.meta.url).href;
    const owner = script("native-monitor-smoke-io.mjs");

    await withPostgresTestScope(connection, async (scopedUrl: string) => {
      let child: ReturnType<typeof spawn> | undefined;
      let baseUrl = "";
      const stop = async () => {
        if (!child) return;
        const active = child;
        child = undefined;
        await stopNativeSmokeServer(active);
        assert.equal(active.exitCode, 0, "Owned login-sink API did not shut down cleanly.");
      };
      const start = async () => {
        const worker = spawn(process.execPath, ["--input-type=module", "-e", `
          import { createProductionApiServer } from ${JSON.stringify(module)};
          import { bindNativeSmokeServerOwner } from ${JSON.stringify(owner)};
          const api = await createProductionApiServer();
          bindNativeSmokeServerOwner(api);
          api.listen(0, "127.0.0.1", () => process.send({ port: api.address().port }));
        `], {
          stdio: ["ignore", "ignore", "inherit", "ipc"],
          env: {
            ...process.env,
            FIRST_SLICE_XML_SCHEMA_PROFILE: "legacy-compatibility",
            ...config,
            FIRST_SLICE_POSTGRES_URL: scopedUrl
          }
        });
        child = worker;
        const port: number = await raceWithSmokeDeadline(new Promise<number>((ready, reject) => {
          worker.once("message", message => {
            if (message && typeof message === "object" && "port" in message &&
                typeof message.port === "number" && Number.isInteger(message.port) && message.port > 0) {
              ready(message.port);
            } else {
              reject(new Error("Owned login-sink API reported an invalid port."));
            }
          });
          worker.once("error", reject);
          worker.once("exit", () => reject(new Error("Owned login-sink API exited before readiness.")));
        }), 20_000, () => { throw new Error("Owned login-sink API timed out."); });
        baseUrl = `http://127.0.0.1:${port}`;
        const runtime = await requestJsonAt<GetRuntimeDiagnosticsResponse>(baseUrl, "/diagnostics/runtime");
        assert.equal(runtime.status, 200);
        assert.equal(runtime.body.storage.kind, "postgres");
      };
      try {
        await start();
        await exercise({
          get baseUrl() { return baseUrl; },
          failureWindowMs,
          async restart() { await stop(); await start(); }
        });
      } finally {
        await stop();
      }
    });
  });
};

testLoginSink(
  "admin sign-in uses the original persistent login sink",
  "admin",
  {},
  async isolated => {
    const config = await requestJsonAt<{
      runtimeConfig: {
        adminLoginProtection: {
          maxFailures: number;
          failureWindowMs: number;
        };
        environment: {
          firstSliceAdminLoginMaxFailuresPresent: boolean;
          firstSliceAdminLoginFailureWindowMsPresent: boolean;
        };
      };
    }>(isolated.baseUrl, "/diagnostics/config");
    assert.deepEqual(config.body.runtimeConfig.adminLoginProtection, {
      maxFailures: 2,
      failureWindowMs: isolated.failureWindowMs
    });
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceAdminLoginMaxFailuresPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceAdminLoginFailureWindowMsPresent,
      true
    );

    const bootstrap = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/admin/auth/bootstrap",
      {
        method: "POST",
        body: {
          username: "sink.admin",
          password: "correct-admin-secret"
        }
      }
    );
    assert.equal(bootstrap.status, 201);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const rejected = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/admin/auth/sign-in",
        {
          method: "POST",
          body: {
            username: "sink.admin",
            password: "wrong-admin-secret"
          }
        }
      );
      assert.equal(rejected.status, 401);
      assert.equal(rejected.body.error, "admin_credentials_invalid");
    }

    await isolated.restart();

    const blockedCorrectLogin = await requestJsonAt<{
      error: string;
      details: { retryAfterSeconds: number; maxFailures: number };
    }>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "sink.admin",
        password: "correct-admin-secret"
      }
    });
    assert.equal(blockedCorrectLogin.status, 429);
    assert.equal(blockedCorrectLogin.body.error, "admin_login_rate_limited");
    assert.equal(blockedCorrectLogin.body.details.maxFailures, 2);
    assert.ok(blockedCorrectLogin.body.details.retryAfterSeconds >= 1);
    const retryAfter = blockedCorrectLogin.body.details.retryAfterSeconds;
    assert.equal(blockedCorrectLogin.headers.get("retry-after"), String(retryAfter));
    if (isolated.failureWindowMs === 500) assert.equal(retryAfter, 1);

    await delay(isolated.failureWindowMs === 500 ? 600 : retryAfter * 1_000 + 100);

    const recoveredLogin = await requestJsonAt<{
      sessionToken: string;
    }>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "sink.admin",
        password: "correct-admin-secret"
      }
    });
    assert.equal(recoveredLogin.status, 200);

    const auditEvents = await requestJsonAt<{
      items: Array<{ details: Record<string, unknown> }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events", {
      headers: {
        authorization: `Bearer ${recoveredLogin.body.sessionToken}`
      }
    });
    assert.equal(auditEvents.status, 200);
    assert.equal(
      auditEvents.body.items.some(
        item =>
          item.details["reason"] === "admin_login_rate_limited" &&
          item.details["failedAttempts"] === 2
      ),
      true
    );
  }
);

test("successful canonical admin sign-in clears only the earlier failures for that account", checkSignInCounters);

test("platform application settings are public, durable, validated, and audited",
  () => checkApplicationSettings(integrationHttp)
);

test("participant custom texts retain global-login-booklet precedence inputs",
  () => checkParticipantCustomTexts(integrationHttp)
);

for (const sourceKind of ["typed JSON", "manifest JSON", "Booklet XML", "SysCheck XML"] as const) {
  test(`content custom-text values survive ${sourceKind} intake and durable reopen`, async () => {
    const directory = mkdtempSync(join(tmpdir(), "content-text-values-"));
    const environment = {
      FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE || "memory",
      FIRST_SLICE_FILE: join(directory, "store.json"), FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
      FIRST_SLICE_BOOTSTRAP_DEMO: "false", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
      FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false"
    };
    let isolated = await createIsolatedServer(environment);
    const workspace = `/api/v1/tenants/content-text-${randomUUID()}/workspaces/owned`;
    const post = (path: string, body: unknown) => requestJsonAt<any>(isolated.baseUrl, path, { method: "POST", body });
    const reference = JSON.parse(readFileSync(resolve(originalTestcenterCorpusRoot, "current-content-text-reference.json"), "utf8"));
    assert.equal(reference.originalCommit, "eedae41840cbe90e5547c0211da818bdf620f5aa");
    for (const file of reference.files) assert.equal(createHash("sha256").update(file.source).digest("hex"), file.sha256);
    const customTexts = reference.values;
    assert.deepEqual(reference.nativeWitness.booklet.values, customTexts);
    assert.deepEqual(reference.nativeWitness.syscheck.values, customTexts);
    const xmlTexts = reference.customTextXml;
    const structure = { bookletEntries: [{ bookletKey: "OWN.TEXT", displayLabel: "Owned text", customTexts,
      unitEntries: [{ unitKey: "OWN.UNIT", displayLabel: "Owned unit", prompt: "Owned prompt" }] }],
      systemCheckEntries: [{ checkId: "OWN.CHECK", displayLabel: "Owned check", skipNetwork: true, customTexts, questions: [] }] };
    const xml = sourceKind === "Booklet XML"
      ? '<Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-booklet-xml/18.0"><Metadata><Id>OWN.TEXT</Id><Label>Owned text</Label></Metadata><CustomTexts>' + xmlTexts + '</CustomTexts><Units><Unit id="OWN.UNIT" label="Owned unit"/></Units></Booklet>'
      : '<SysCheck xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0"><Metadata><Id>OWN.CHECK</Id><Label>Owned check</Label></Metadata><Config skipnetwork="true">' + xmlTexts + '</Config></SysCheck>';
    try {
      assert.equal((await post("/api/v1/platform/tenants", { tenantKey: workspace.split("/")[4], displayName: "Owned text" })).status, 201);
      assert.equal((await post(workspace.substring(0, workspace.lastIndexOf("/")), { workspaceKey: "owned", displayName: "Owned text" })).status, 201);
      const config = await requestJsonAt<GetRuntimeConfigResponse>(isolated.baseUrl, productionApiRoutes.system.getRuntimeConfig);
      assert.equal(config.body.runtimeConfig.xmlSchema.validatedByXsd, true);
      if (sourceKind === "Booklet XML") {
        const player = JSON.parse(localDemoSourcePackage.sourceDocument!).playerEntries[0];
        assert.equal((await post(workspace + "/source-packages", { fileName: "Player.html", mediaType: "text/html", sourceDocument: player.html })).status, 201);
        const unit = await post(workspace + "/source-packages", { fileName: "Unit.xml", mediaType: "application/xml",
          sourceDocument: '<Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/unit-xml/17.6"><Metadata><Id>OWN.UNIT</Id><Label>Owned unit</Label></Metadata><Definition player="testcenter-demo-player@1.0">Owned prompt</Definition></Unit>' });
        assert.equal(unit.status, 201, JSON.stringify(unit.body));
      }
      const upload = await post(workspace + "/source-packages", {
        fileName: sourceKind.endsWith("XML") ? "owned.xml" : "owned.json",
        mediaType: sourceKind.endsWith("XML") ? "application/xml" : "application/json",
        ...(sourceKind === "typed JSON" ? { contentStructure: structure } :
          { sourceDocument: sourceKind === "manifest JSON" ? JSON.stringify(structure) : xml })
      });
      assert.equal(upload.status, 201, JSON.stringify(upload.body));
      const imported = await post(workspace + "/import-jobs", { sourcePackageId: upload.body.sourcePackage.sourcePackageId });
      assert.equal(imported.status, 201, JSON.stringify(imported.body));
      assert.equal(imported.body.importJob.status, "completed", JSON.stringify(imported.body.importJob));
      const release = imported.body.stagedContentRelease;
      const snapshotTexts = (snapshot: any) => sourceKind === "typed JSON"
        ? [snapshot.bookletEntries[0]?.customTexts, snapshot.systemCheckEntries[0]?.customTexts]
        : [snapshot.bookletEntries[0]?.customTexts];
      const assertTexts = async (snapshot?: any) => {
        if (sourceKind === "SysCheck XML") {
          const configurations = await requestJsonAt<any>(isolated.baseUrl, workspace + "/system-checks");
          assert.equal(configurations.status, 200);
          assert.deepEqual(configurations.body.items[0]?.customTexts, customTexts);
        } else {
          assert.ok(snapshot, JSON.stringify(imported.body.importJob));
          for (const values of snapshotTexts(snapshot)) assert.deepEqual(values, customTexts);
        }
      };
      await assertTexts(release?.runtimeSnapshot);
      if (sourceKind === "Booklet XML") {
        for (const [manifest, code] of [
          ['<manifest><resources></manifest>', "source_document_xml_malformed"],
          ['<!DOCTYPE manifest><manifest/>', "source_document_xml_doctype_unsupported"],
          ['<Other><manifest/></Other>', "testcenter_xml_root_invalid"],
          ['<Booklet><!-- <manifest> --><Metadata><Id>DECOY</Id><Label>Decoy</Label></Metadata><Units><Unit id="U" label="U"/></Units></Booklet>', "testcenter_xml_schema_reference_missing"]
        ] as const) {
          const rejectedSource = await post(workspace + "/source-packages", { fileName: `invalid-manifest-${randomUUID()}.zip`, mediaType: "application/zip",
            sourceDocument: "data:application/zip;base64," + createZipBase64([{ fileName: "imsmanifest.xml", content: manifest }]) });
          assert.equal(rejectedSource.status, 201);
          const rejected = await post(workspace + "/import-jobs", { sourcePackageId: rejectedSource.body.sourcePackage.sourcePackageId });
          assert.equal(rejected.status, 201);
          assert.equal(rejected.body.importJob.status, "failed");
          assert.equal(rejected.body.stagedContentRelease, null);
          assert.ok(rejected.body.importJob.diagnostics.some((item: { code: string }) => item.code === code), JSON.stringify(rejected.body.importJob));
        }
        const standalone = await post(workspace + "/source-packages", { fileName: "standalone.xml", mediaType: "application/xml", sourceDocument: '<manifest><resources/></manifest>' });
        const rejected = await post(workspace + "/import-jobs", { sourcePackageId: standalone.body.sourcePackage.sourcePackageId });
        assert.equal(rejected.body.importJob.status, "failed");
        assert.ok(rejected.body.importJob.diagnostics.some((item: { code: string }) => item.code === "testcenter_xml_root_invalid"));
      }
      if (environment.FIRST_SLICE_STORE !== "memory") {
        await closeServer(isolated.server); isolated = await createIsolatedServer(environment);
        const reopened = sourceKind === "SysCheck XML" ? null : await requestJsonAt<GetContentReleaseResponse>(isolated.baseUrl, workspace + "/content-releases/" + release.contentReleaseId);
        if (reopened) assert.equal(reopened.status, 200);
        await assertTexts(reopened?.body.contentReleaseDetail.contentRelease.runtimeSnapshot);
      }
    } finally { await closeServer(isolated.server); rmSync(directory, { recursive: true, force: true }); }
  });
}

test("attachment manager retains typed BaseVariable requests and enforces capture scope",
  () => checkAttachmentRequests(integrationHttp)
);

test("admin deletion removes roles and sessions while retaining audit evidence", () => checkDeleteAdmin(integrationHttp));

test("workspace aggregate deletion runs on the configured integration store",
  () => checkDeleteWorkspace(integrationHttp)
);

test("operator API enforces authenticated and scoped admin bearer roles", () => checkOperatorAccess(integrationHttp));

test("API rejects JSON request bodies above the configured limit", () => checkJsonLimits(integrationHttp));

test("participant progress accepts bounded GeoGebra-sized state without widening ordinary JSON commands",
  () => checkLargeParticipantProgress(integrationHttp)
);

test("HTTP server timeouts are configurable and exposed", () => checkHttpTimeouts(integrationHttp));

test("production transport and secret-file bootstrap stay configurable, idempotent, and redacted",
  () => checkProductionTransport(integrationHttp)
);

test("custom-text values remain exact through protected settings, account creation, update, sign-in and reopen",
  () => checkProtectedCustomTexts(integrationHttp)
);

test("runtime port and shutdown drain settings are validated and exposed", () => checkShutdownSettings(integrationHttp));

test("replacement answer deliveries retain stable logs exactly once on the configured integration store",
  () => checkReplacementAnswers(integrationHttp)
);

test("local demo bootstrap seeds a directly usable app state", () => checkDemoBootstrap(integrationHttp));

test("group result deletion retains other groups on the configured integration store",
  () => checkGroupResultDeletion(integrationHttp)
);

test("local demo bootstrap preserves customized roster state across durable restart",
  () => checkCustomizedRoster(integrationHttp)
);

test("received monitor commands pause, resume, and return a locked Run to the starter",
  () => checkCommandDelivery(integrationHttp)
);

test("participant event stream publishes session snapshots and monitor changes",
  () => checkParticipantEvents(integrationHttp)
);

test("monitor event stream publishes authenticated snapshots and run changes", () => checkMonitorEvents(integrationHttp));

test("workspace files are classified by original Testcenter type", () => checkWorkspaceFiles(integrationHttp));

test("competing source-package corrections keep one consistent import history",
  t => checkCompetingCorrections(integrationHttp, t)
);

test("ordinary imports and source-package corrections commit against the same draft", { timeout: 20_000 },
  t => checkConcurrentCorrectionAndImport(integrationHttp, t)
);

test("competing source-package corrections keep an immutable dependency and roster origin",
  () => checkConcurrentReplacementOutcomes(integrationHttp)
);

test("failed import can be retried on the same source package", () => checkRetryImport(integrationHttp));

test("source-package replacement preserves versions and deletion honors dependencies",
  () => checkVersionHistory(integrationHttp)
);

test("workspace activity HTTP and CSV keep physical deletion provenance private",
  () => checkDeletionAuditCsv(integrationHttp)
);

test("deleting a rejected replacement keeps its valid predecessor replaceable",
  () => checkRejectedVersionDeletion(integrationHttp)
);

test("deleting the tip of a replacement chain reopens only its direct predecessor",
  () => checkReplacementTipDeletion(integrationHttp)
);

test("source-package replacement and retry preserve workspace identity uniqueness",
  () => checkRetryIdentity(integrationHttp)
);

test("source-package batch deletion reports deleted, used, missing, and disallowed files",
  () => checkBatchDeletion(integrationHttp)
);

test("workspace dependency references block deleting a used loose source",
  () => checkLooseFileDependency(integrationHttp)
);

test("source-package batch deletion resolves selected dependency graphs safely",
  () => checkBatchDependencyGraph(integrationHttp)
);

test("source-package intake rejects invalid metadata before import", () => checkMetadataValidation(integrationHttp));

test("source document import normalizes fallback labels and duplicate entries",
  () => checkFallbackLabels(integrationHttp)
);

test("source document import accepts native JSON booklet and unit maps", () => checkNativeJson(integrationHttp));

test("source document import accepts nested testcenter package manifests",
  () => checkNestedJsonManifest(integrationHttp)
);

test("source document import accepts delimited JSON unit reference strings",
  () => checkDelimitedReferences(integrationHttp)
);

test("source document import resolves JSON organization item references", () => checkOrganizationItems(integrationHttp));

test("source document import resolves keyed JSON IMS manifest maps", () => checkKeyedManifests(integrationHttp));

test("source document import respects JSON default organization", () => checkDefaultOrganization(integrationHttp));

test("source document import resolves JSON resource dependencies", () => checkJsonDependencies(integrationHttp));

test("source document import resolves keyed JSON resource dependency maps",
  () => checkKeyedDependencies(integrationHttp)
);

test("source document import resolves JSON IMS base paths for resource dependencies",
  () => checkJsonBasePaths(integrationHttp)
);

test("source document import accepts JSON QTI assessment sections as booklets",
  () => checkJsonAssessmentSections(integrationHttp)
);

test("original Testcenter compatibility corpus imports representative booklets", async () => {
  await checkRepresentativeBooklets(integrationHttp, baseUrl);
});

test("original Testcenter compatibility corpus executes the current 18.0 E2E fixtures",
  () => checkCurrentEndToEndFixtures(integrationHttp)
);

test("original Testcenter compatibility corpus rejects duplicate file identities across files",
  () => checkDuplicateFileIdentities(integrationHttp)
);

test("original Testcenter compatibility corpus keeps Testtakers identities unique across tenant workspaces",
  () => checkDuplicateRosterIdentities(integrationHttp)
);

test("original Testcenter compatibility corpus executes adaptive ZIP dependencies",
  () => checkAdaptiveZip(integrationHttp)
);

test("original Testcenter compatibility corpus executes the current adaptive package and all official routes",
  () => checkAdaptiveRoutes(integrationHttp)
);

test("original Testcenter compatibility corpus composes current adaptive routing with runtime restrictions",
  () => checkAdaptiveRoutingRestrictions(integrationHttp)
);

test("original Testcenter compatibility corpus executes the complete official Booklet Config package",
  () => checkOfficialBookletConfiguration(integrationHttp)
);

test("original Testcenter compatibility corpus executes the current 56-account Booklet Config package",
  () => checkCurrentBookletConfiguration(integrationHttp)
);

test("original Testcenter compatibility corpus executes the current 18.0 Test Controller package",
  () => checkControllerPackage(integrationHttp)
);

test("original Testcenter compatibility corpus executes the current passwordless group monitoring package",
  () => checkPasswordlessMonitor(integrationHttp)
);

test("original Testcenter compatibility corpus executes the current 18.0 session management package",
  () => checkSessionPackage(integrationHttp)
);

test("original Testcenter compatibility corpus imports the official Verona 2 through 5 players",
  () => checkOfficialVeronaPlayers(integrationHttp)
);

test("original Testcenter compatibility corpus imports official independent player families",
  () => checkIndependentPlayerFamilies(integrationHttp)
);

test("original Testcenter compatibility corpus imports and starts the current STARS system-test graph",
  () => checkStarsGraph(integrationHttp)
);

test("original Testcenter compatibility corpus imports and starts the current Speedtest system-test graph",
  () => checkSpeedtestGraph(integrationHttp)
);

test("original Testcenter compatibility corpus imports the historical DAN DefinitionRef graph",
  () => checkDanDefinitionReferences(integrationHttp)
);

test("original Testcenter compatibility corpus assembles the loose historical DAN graph",
  () => checkLooseDanGraph(integrationHttp)
);

test("original Testcenter compatibility corpus imports the real Aspect player", () => checkAspectPlayer(integrationHttp));

test("original Testcenter compatibility corpus imports the current two-booklet Aspect package",
  () => checkAspectBooklets(integrationHttp)
);

test("original Testcenter compatibility corpus assembles complete loose Aspect metadata references",
  () => checkLooseAspectMetadata(integrationHttp)
);

test("original Testcenter compatibility corpus executes the current root sample package",
  () => checkRootSample(integrationHttp)
);

test("original Testcenter compatibility corpus resolves Testtakers booklet dependencies",
  () => checkRosterDependencies(integrationHttp)
);

test("Testtakers JSON imports reject malformed structures before workspace mutation",
  () => checkInvalidRosterJson(integrationHttp)
);

test("original Testcenter compatibility corpus assembles loose dependency files",
  () => checkLooseDependencies(integrationHttp)
);

test("source document import accepts testcenter-style XML aliases", () => checkXmlAliases(integrationHttp));

test("source document import preserves testcenter unit aliases", () => checkUnitAliases(integrationHttp));

test("source document import accepts QTI assessment sections as booklets",
  () => checkXmlAssessmentSections(integrationHttp)
);

test("source document import resolves IMS organization item references",
  () => checkImsOrganizationItems(integrationHttp)
);

test("source document import respects IMS default organization", () => checkXmlDefaultOrganization(integrationHttp));

test("source document import sniffs manifest text from package media types",
  () => checkManifestMediaType(integrationHttp)
);

test("source document import extracts encoded IMS manifest from base64 ZIP packages",
  () => checkEncodedManifest(integrationHttp)
);

test("source document import extracts IMS manifest from deflated base64 ZIP packages",
  () => checkDeflatedManifest(integrationHttp)
);

test("source document import enriches ZIP units with referenced file content",
  () => checkReferencedZipContent(integrationHttp)
);

test("source document import derives ZIP runtime structure from referenced booklet XML",
  () => checkZipRuntimeStructure(integrationHttp)
);

test("source document import resolves Unit URI paths in manifestless root ZIP archives",
  () => checkManifestlessUriPaths(integrationHttp)
);

test("source document import keeps arbitrary manifestless ZIPs rejected",
  () => checkManifestlessRejection(integrationHttp)
);

test("source document import resolves ZIP Testcenter unit definitions", () => checkZipUnitDefinitions(integrationHttp));

test("original Testcenter Unit cross-file references quarantine incomplete graphs",
  () => checkUnitCrossFileReferences(integrationHttp)
);

test("original Testcenter compatibility corpus requires schema-declared Booklet Unit dependencies",
  () => checkSchemaDeclaredDependencies(integrationHttp)
);

test("original Testcenter compatibility corpus isolates invalid ZIP members and dependent graphs",
  () => checkIsolatedZipErrors(integrationHttp)
);

test("original Testcenter code-gated testlets require a durable run unlock", async () => {
  const tenantKey = "integration-tenant-testlet-code";
  const workspaceKey = "integration-workspace-testlet-code";
  const bookletKey = "BOOKLET.CODE-GATE";
  const entryTestletKey = "entry-block";
  const testletKey = "protected-block";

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
      fileName: "Booklet-code-gate.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Code Gate Booklet</Label></Metadata>
          <Units>
            <Testlet id="${entryTestletKey}" label="Entry Block">
              <Restrictions>
                <CodeToEnter code="Wolf">Enter the initial block code.</CodeToEnter>
              </Restrictions>
              <Unit id="UNIT.INTRO" label="Introduction" />
            </Testlet>
            <Testlet id="${testletKey}" label="Protected Block">
              <Restrictions>
                <CodeToEnter code="Hase">Enter the supervisor-provided block code.</CodeToEnter>
                <TimeMax minutes="1.5" leave="confirm" />
              </Restrictions>
              <Unit id="UNIT.PROTECTED" label="Protected Unit" />
            </Testlet>
            <Unit id="UNIT.FINISH" label="Finish" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            testletEntries?: Array<Record<string, unknown>>;
            unitEntries: Array<{ unitKey: string; testletPath?: string[] }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  const importedBooklet =
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0];
  assert.deepEqual(importedBooklet?.testletEntries, [
    {
      testletKey: entryTestletKey,
      displayLabel: "Entry Block",
      parentTestletKey: null,
      restrictions: {
        codeToEnter: {
          code: "Wolf",
          prompt: "Enter the initial block code."
        }
      }
    },
    {
      testletKey,
      displayLabel: "Protected Block",
      parentTestletKey: null,
      restrictions: {
        codeToEnter: {
          code: "Hase",
          prompt: "Enter the supervisor-provided block code."
        },
        timeMax: { minutes: 1.5, leave: "confirm" }
      }
    }
  ]);
  assert.deepEqual(
    importedBooklet?.unitEntries.map(unit => [unit.unitKey, unit.testletPath ?? []]),
    [
      ["UNIT.INTRO", [entryTestletKey]],
      ["UNIT.PROTECTED", [testletKey]],
      ["UNIT.FINISH", []]
    ]
  );
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "code-gate-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, null);

  const initialState = await requestJson<{
    currentRunState: {
      booklet: { testlets: Array<Record<string, unknown>> };
      navigation: {
        canGoNext: boolean;
        forwardDeniedReasons: string[];
        nextTestletGate: Record<string, unknown> | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(initialState.body.currentRunState.navigation.canGoNext, false);
  assert.deepEqual(initialState.body.currentRunState.navigation.nextTestletGate, {
    testletKey: entryTestletKey,
    displayLabel: "Entry Block",
    prompt: "Enter the initial block code.",
    visibleCode: null
  });
  assert.equal(
    JSON.stringify(initialState.body.currentRunState.booklet.testlets).includes(
      "Wolf"
    ),
    false
  );

  const blockedInitialJump = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(blockedInitialJump.status, 409);
  assert.equal(blockedInitialJump.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedInitialJump.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const entryUnlock = await requestJson<{
    testRun: { currentUnitKey: string | null; unlockedTestletKeys?: string[] };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/testlets/${entryTestletKey}/unlock`,
    { method: "POST", body: { code: "WOLF" } }
  );
  assert.equal(entryUnlock.status, 200);
  assert.equal(entryUnlock.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(entryUnlock.body.testRun.unlockedTestletKeys, [entryTestletKey]);

  const stateBeforeUnlock = await requestJson<{
    currentRunState: {
      booklet: { testlets: Array<Record<string, unknown>> };
      navigation: {
        canGoNext: boolean;
        forwardDeniedReasons: string[];
        nextTestletGate: Record<string, unknown> | null;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateBeforeUnlock.body.currentRunState.navigation.canGoNext, false);
  assert.deepEqual(
    stateBeforeUnlock.body.currentRunState.navigation.forwardDeniedReasons,
    ["testlet_code_required"]
  );
  assert.deepEqual(stateBeforeUnlock.body.currentRunState.navigation.nextTestletGate, {
    testletKey,
    displayLabel: "Protected Block",
    prompt: "Enter the supervisor-provided block code.",
    visibleCode: null
  });
  assert.equal(
    JSON.stringify(stateBeforeUnlock.body.currentRunState.booklet.testlets).includes(
      "Hase"
    ),
    false
  );

  const blockedNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(blockedNavigation.status, 409);
  assert.equal(blockedNavigation.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedNavigation.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const wrongCode = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${testRunId}/testlets/${testletKey}/unlock`,
    { method: "POST", body: { code: "wrong" } }
  );
  assert.equal(wrongCode.status, 403);
  assert.equal(wrongCode.body.error, "testlet_unlock_code_invalid");

  const unlocked = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/${testletKey}/unlock`, {
    method: "POST",
    body: { code: "hase" }
  });
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.deepEqual(unlocked.body.testRun.unlockedTestletKeys, [
    entryTestletKey,
    testletKey
  ]);

  const replayedUnlock = await requestJson<{
    testRun: { unlockedTestletKeys?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/${testletKey}/unlock`, {
    method: "POST",
    body: { code: "hAsE" }
  });
  assert.equal(replayedUnlock.status, 200);
  assert.deepEqual(replayedUnlock.body.testRun.unlockedTestletKeys, [
    entryTestletKey,
    testletKey
  ]);

  const codeUnlockLogs = await requestJson<{
    items: Array<{
      testLog: {
        unitKey: string | null;
        originalUnitId: string | null;
        logKey: string;
        logContent: string;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&logKey=TESTLETS_CLEARED_CODE&limit=100`
  );
  assert.equal(codeUnlockLogs.status, 200);
  assert.deepEqual(
    codeUnlockLogs.body.items.map(item => ({
      unitKey: item.testLog.unitKey,
      originalUnitId: item.testLog.originalUnitId,
      logKey: item.testLog.logKey,
      unlockedTestletKeys: JSON.parse(item.testLog.logContent) as string[]
    })),
    [
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "TESTLETS_CLEARED_CODE",
        unlockedTestletKeys: [entryTestletKey, testletKey]
      },
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "TESTLETS_CLEARED_CODE",
        unlockedTestletKeys: [entryTestletKey]
      }
    ]
  );

  const stateAfterUnlock = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null; testletPath: string[] };
      testRun: { unlockedTestletKeys?: string[] };
      navigation: { nextTestletGate: unknown };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    stateAfterUnlock.body.currentRunState.currentUnit.unitKey,
    "UNIT.PROTECTED"
  );
  assert.deepEqual(
    stateAfterUnlock.body.currentRunState.currentUnit.testletPath,
    [testletKey]
  );
  assert.deepEqual(stateAfterUnlock.body.currentRunState.testRun.unlockedTestletKeys, [
    entryTestletKey,
    testletKey
  ]);
  assert.equal(stateAfterUnlock.body.currentRunState.navigation.nextTestletGate, null);

  const monitorParticipant = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "monitor-code-override" }
  });
  const monitorRun = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/sessions/${monitorParticipant.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey } }
  );
  assert.equal(monitorRun.body.testRun.currentUnitKey, null);
  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      testRun: {
        currentUnitKey: string | null;
        unlockedTestletKeys?: string[];
        monitorNavigationUnlocked?: boolean;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${monitorRun.body.testRun.testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "unlock_navigation",
        actorId: "code-monitor"
      }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.commandType, "unlock_navigation");
  assert.equal(monitorUnlock.body.command.testRun.currentUnitKey, null);
  assert.equal(
    monitorUnlock.body.command.testRun.monitorNavigationUnlocked,
    true
  );
  assert.deepEqual(
    monitorUnlock.body.command.testRun.unlockedTestletKeys,
    [entryTestletKey, testletKey]
  );
  const monitorUnlockedEntry = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${monitorRun.body.testRun.testRunId}/save-progress`,
    {
      method: "POST",
      body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
    }
  );
  assert.equal(monitorUnlockedEntry.status, 200);
  assert.equal(
    monitorUnlockedEntry.body.testRun.currentUnitKey,
    "UNIT.PROTECTED"
  );
});

test("original Testcenter root restrictions govern the complete booklet", async () => {
  const tenantKey = "integration-tenant-root-restrictions";
  const workspaceKey = "integration-workspace-root-restrictions";
  const bookletKey = "BOOKLET.ROOT-RESTRICTIONS";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });
  for (const [unitId, unitLabel] of [
    ["UNIT.ROOT-1", "Root Unit One"],
    ["UNIT.ROOT-2", "Root Unit Two"]
  ] as const) {
    const unitSource = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: `${unitId}.xml`,
        mediaType: "application/xml",
        sourceDocument: `
          <Unit>
            <Metadata><Id>${unitId}</Id><Label>${unitLabel}</Label></Metadata>
            <Definition player="">${unitLabel} content</Definition>
          </Unit>
        `
      }
    });
    assert.equal(unitSource.status, 201);
  }
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "Booklet-root-restrictions.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
          xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Booklet.xsd">
          <Metadata><Id>${bookletKey}</Id><Label>Root Restricted Booklet</Label></Metadata>
          <Units>
            <Restrictions>
              <TimeMax minutes="1" leave="forbidden" />
              <DenyNavigationOnIncomplete response="ALWAYS" />
            </Restrictions>
            <Unit id="UNIT.ROOT-1" label="Root Unit One" />
            <Testlet id="inner-timed" label="Inner Timed Block">
              <Restrictions><TimeMax minutes="0.01" leave="allowed" /></Restrictions>
              <Unit id="UNIT.ROOT-2" label="Root Unit Two" />
            </Testlet>
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: {
      contentReleaseId: string;
      runtimeSnapshot: {
        bookletEntries: Array<{
          rootRestrictions?: {
            timeMax?: { minutes: number; leave: string };
            denyNavigationOnIncomplete?: { response?: string };
          };
        }>;
      };
    } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  assert.deepEqual(
    importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]
      ?.rootRestrictions,
    {
      timeMax: { minutes: 1, leave: "forbidden" },
      denyNavigationOnIncomplete: { response: "always" }
    }
  );
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "root-restrictions-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string; durationSeconds: number }>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, "UNIT.ROOT-1");
  assert.deepEqual(resume.body.testRun.testletTimers?.["[0]"], {
    ...resume.body.testRun.testletTimers?.["[0]"],
    testletKey: "[0]",
    status: "running",
    durationSeconds: 60,
    remainingSeconds: 60,
    endedAt: null
  });
  assert.equal(resume.body.testRun.testletTimers?.["inner-timed"], undefined);

  const blockedForward = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.ROOT-2", status: "running" }
  });
  assert.equal(blockedForward.status, 409);
  assert.deepEqual(blockedForward.body.details?.deniedReasons, [
    "response_incomplete"
  ]);
  const completeResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      presentationProgress: "complete",
      responseProgress: "complete"
    }
  });
  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.ROOT-1",
      status: "running",
      unitResponse: completeResponse
    }
  });
  const enteredSecondUnit = await requestJson<{
    testRun: { currentUnitKey: string | null; testletTimers?: Record<string, unknown> };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.ROOT-2", status: "running" }
  });
  assert.equal(enteredSecondUnit.status, 200);
  assert.equal(enteredSecondUnit.body.testRun.currentUnitKey, "UNIT.ROOT-2");
  assert.equal(enteredSecondUnit.body.testRun.testletTimers?.["inner-timed"], undefined);
  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.ROOT-2",
      status: "running",
      unitResponse: completeResponse
    }
  });
  const blockedCompletion = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/complete`, {
    method: "POST",
    body: {}
  });
  assert.equal(blockedCompletion.status, 409);
  assert.deepEqual(blockedCompletion.body.details?.deniedReasons, [
    "testlet_time_leave_forbidden"
  ]);

  const shortenedTimer = await issueMonitorCommandAndExecute<{
    command: { testRun: { testletTimers?: Record<string, {
      durationSeconds: number; status: string; expiresAt: string | null;
    }> } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "set_testlet_time",
        targetUnitKey: "UNIT.ROOT-2",
        remainingSeconds: 1,
        actorId: "root-timer-monitor"
      }
    }
  );
  assert.equal(shortenedTimer.status, 200);
  assert.equal(
    shortenedTimer.body.command.testRun.testletTimers?.["[0]"]?.durationSeconds,
    1
  );
  const rootTimer = shortenedTimer.body.command.testRun.testletTimers?.["[0]"];
  assert.equal(rootTimer?.status, "running");
  assert.ok(rootTimer?.expiresAt, "The active root timer must have an authoritative expiry");
  const expiresAtMs = Date.parse(rootTimer.expiresAt);
  assert.ok(Number.isFinite(expiresAtMs), "The root timer expiry must be a valid timestamp");
  // Services keep operation timestamps strictly monotonic. A fast in-memory
  // suite can temporarily put that clock ahead of the client's wall clock,
  // so the command's returned deadline, not a blind 1.1-second sleep, governs
  // when the same unchanged completion/expired-state assertions are valid.
  const untilExpiryMs = Math.max(0, expiresAtMs - Date.now());
  assert.ok(untilExpiryMs < 10_000, "A one-second timer must not acquire an unbounded future deadline");
  await delay(untilExpiryMs + 20);
  const stateAfterExpiry = await requestJson<{
    currentRunState: {
      testRun: {
        status: string;
        currentUnitKey: string | null;
        testletTimers?: Record<string, { status: string }>;
      };
      activeTestletTimer: unknown;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateAfterExpiry.body.currentRunState.testRun.status, "completed");
  assert.equal(stateAfterExpiry.body.currentRunState.testRun.currentUnitKey, null);
  assert.equal(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.["[0]"]?.status,
    "expired"
  );
  assert.equal(stateAfterExpiry.body.currentRunState.activeTestletTimer, null);
});

test("original Testcenter timed testlets pause durably and close after expiry", async () => {
  const tenantKey = "integration-tenant-testlet-timer";
  const workspaceKey = "integration-workspace-testlet-timer";
  const bookletKey = "BOOKLET.TIMER";
  const testletKey = "timed-block";
  const authoredTimerDurationSeconds = 6;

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
      fileName: "Booklet-timer.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Timer Booklet</Label></Metadata>
          <BookletConfig>
            <Config key="unit_show_time_left">ON</Config>
            <Config key="unit_time_left_warnings">1,0.5</Config>
          </BookletConfig>
          <Units>
            <Unit id="UNIT.INTRO" label="Introduction" />
            <Testlet id="${testletKey}" label="Timed Block">
              <Restrictions>
                <TimeMax minutes="0.1" leave="forbidden" />
              </Restrictions>
              <Unit id="UNIT.TIMED" label="Timed Unit" />
            </Testlet>
            <Unit id="UNIT.FINISH" label="Finish" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "timer-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, "UNIT.INTRO");

  const entered = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        {
          status: string;
          durationSeconds: number;
          remainingSeconds: number;
          startedAt: string;
          expiresAt: string | null;
        }
      >;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(entered.status, 200);
  assert.equal(entered.body.testRun.currentUnitKey, "UNIT.TIMED");
  assert.equal(entered.body.testRun.testletTimers?.[testletKey]?.status, "running");
  assert.equal(
    entered.body.testRun.testletTimers?.[testletKey]?.durationSeconds,
    authoredTimerDurationSeconds
  );
  assert.match(
    entered.body.testRun.testletTimers?.[testletKey]?.expiresAt ?? "",
    ISO_DATE_REGEX
  );

  const currentUnitResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      presentationProgress: "complete",
      responseProgress: "some"
    },
    playerState: {
      currentPage: "page-2",
      validPages: [
        { id: "page-1", label: "Introduction" },
        { id: "page-2", label: "Review" }
      ]
    }
  });
  const savedCurrentUnitState = await requestJson(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        responseUnitKey: "UNIT.TIMED",
        unitResponse: currentUnitResponse,
        status: "running"
      }
    }
  );
  assert.equal(savedCurrentUnitState.status, 200);

  const blockedLeave = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(blockedLeave.status, 409);
  assert.equal(blockedLeave.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedLeave.body.details?.deniedReasons, [
    "testlet_time_leave_forbidden"
  ]);

  const paused = await requestJson<{
    testRun: {
      status: string;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { status: "paused" }
  });
  assert.equal(paused.status, 200);
  assert.equal(paused.body.testRun.status, "paused");
  assert.equal(paused.body.testRun.testletTimers?.[testletKey]?.status, "paused");
  const pausedRemainingSeconds =
    paused.body.testRun.testletTimers?.[testletKey]?.remainingSeconds;
  assert.ok(
    typeof pausedRemainingSeconds === "number" &&
      pausedRemainingSeconds > 0 &&
      pausedRemainingSeconds <= authoredTimerDurationSeconds
  );
  assert.equal(paused.body.testRun.testletTimers?.[testletKey]?.expiresAt, null);

  const controllerErrorAt = Date.now() + 1_000;
  const monitorStateRequestStartedAt = Date.now();
  const savedMonitorTestState = await requestJson<{ savedCount: number }>(
    `/api/v1/participant/test-runs/${testRunId}/test-logs`,
    {
      method: "POST",
      body: {
        deliveryId: `monitor-test-state-error:${testRunId}`,
        logs: [
          {
            entries: [
              {
                key: "CONTROLLER",
                content: "ERROR",
                timeStamp: controllerErrorAt
              },
              {
                key: "CONTROLLER",
                content: "RUNNING",
                timeStamp: controllerErrorAt - 1
              },
              {
                key: "CONNECTION",
                content: "LOST",
                timeStamp: controllerErrorAt
              },
              {
                key: "UNBOUNDED_CLIENT_KEY",
                content: "must-not-project",
                timeStamp: controllerErrorAt
              }
            ]
          },
          {
            unitKey: "UNIT.TIMED",
            entries: [
              {
                key: "CONTROLLER",
                content: "RUNNING",
                timeStamp: controllerErrorAt + 10
              }
            ]
          }
        ]
      }
    }
  );
  assert.equal(savedMonitorTestState.status, 200);
  assert.equal(savedMonitorTestState.body.savedCount, 5);

  const openRunsWithTimer = await requestJson<{
    items: Array<{
      testRunId: string;
      bookletLabel: string;
      bookletSpecies: string | null;
      currentUnitKey: string | null;
      currentUnitLabel: string | null;
      currentUnitState: {
        presentationProgress: string | null;
        responseProgress: string | null;
        currentPageId: string | null;
        currentPageLabel: string | null;
        currentPageIndex: number | null;
        pageCount: number | null;
      } | null;
      currentBlockKey: string | null;
      currentBlockLabel: string | null;
      testState: Record<string, string>;
      updatedAt: string;
      blockNavigationTargets: Array<{
        blockKey: string;
        targetUnitKey: string;
        timeMaxMinutes: number | null;
        timer: {
          testletKey: string;
          status: string;
          remainingSeconds: number;
        } | null;
      }>;
      activeTestletTimer: {
        testletKey: string;
        displayLabel: string;
        status: string;
        durationSeconds: number;
        remainingSeconds: number;
        startedAt: string;
        expiresAt: string | null;
        updatedAt: string;
        endedAt: string | null;
        current: boolean;
        leave: string | null;
      } | null;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${testRunId}`
  );
  assert.equal(openRunsWithTimer.status, 200);
  assert.equal(
    openRunsWithTimer.body.items[0]?.testState.CONTROLLER,
    "ERROR",
    "The newest test-wide controller state must win over older and unit-scoped values."
  );
  assert.equal(openRunsWithTimer.body.items[0]?.testState.CONNECTION, "LOST");
  assert.deepEqual(openRunsWithTimer.body.items[0]?.currentUnitState, {
    presentationProgress: "complete",
    responseProgress: "some",
    currentPageId: "page-2",
    currentPageLabel: "Review",
    currentPageIndex: 1,
    pageCount: 2
  });
  assert.ok(
    Date.parse(openRunsWithTimer.body.items[0]?.updatedAt ?? "") >=
      monitorStateRequestStartedAt,
    "Monitor activity must advance when a test-wide state update is recorded."
  );
  assert.equal(
    openRunsWithTimer.body.items[0]?.testState.UNBOUNDED_CLIENT_KEY,
    undefined,
    "Arbitrary client log keys must not inflate the live monitor read model."
  );
  assert.deepEqual(
    {
      bookletLabel: openRunsWithTimer.body.items[0]?.bookletLabel,
      bookletSpecies: openRunsWithTimer.body.items[0]?.bookletSpecies,
      currentUnitKey: openRunsWithTimer.body.items[0]?.currentUnitKey,
      currentUnitLabel: openRunsWithTimer.body.items[0]?.currentUnitLabel,
      currentBlockKey: openRunsWithTimer.body.items[0]?.currentBlockKey,
      currentBlockLabel: openRunsWithTimer.body.items[0]?.currentBlockLabel
    },
    {
      bookletLabel: "Timer Booklet",
      bookletSpecies: "species: 1",
      currentUnitKey: "UNIT.TIMED",
      currentUnitLabel: "Timed Unit",
      currentBlockKey: testletKey,
      currentBlockLabel: "Timed Block"
    }
  );
  const monitorTimer = openRunsWithTimer.body.items[0]?.activeTestletTimer;
  assert.ok(monitorTimer);
  const timedNavigationTarget =
    openRunsWithTimer.body.items[0]?.blockNavigationTargets.find(
      target => target.targetUnitKey === "UNIT.TIMED"
    );
  assert.deepEqual(
    timedNavigationTarget
      ? {
          blockKey: timedNavigationTarget.blockKey,
          timeMaxMinutes: timedNavigationTarget.timeMaxMinutes,
          timerTestletKey: timedNavigationTarget.timer?.testletKey,
          timerStatus: timedNavigationTarget.timer?.status,
          timerRemainingSeconds:
            timedNavigationTarget.timer?.remainingSeconds
        }
      : null,
    {
      blockKey: testletKey,
      timeMaxMinutes: authoredTimerDurationSeconds / 60,
      timerTestletKey: testletKey,
      timerStatus: "paused",
      timerRemainingSeconds: pausedRemainingSeconds
    }
  );
  assert.deepEqual(
    {
      ...monitorTimer,
      updatedAt: "<timestamp>"
    },
    {
      testletKey,
      displayLabel: "Timed Block",
      status: "paused",
      durationSeconds: authoredTimerDurationSeconds,
      remainingSeconds: pausedRemainingSeconds,
      startedAt: entered.body.testRun.testletTimers?.[testletKey]?.startedAt,
      expiresAt: null,
      updatedAt: "<timestamp>",
      endedAt: null,
      current: true,
      leave: "forbidden"
    }
  );
  assert.match(monitorTimer.updatedAt, ISO_DATE_REGEX);

  const savedControllerRecovery = await requestJson<{ savedCount: number }>(
    `/api/v1/participant/test-runs/${testRunId}/test-logs`,
    {
      method: "POST",
      body: {
        deliveryId: `monitor-test-state-recovery:${testRunId}`,
        logs: [{
          entries: [{
            key: "CONTROLLER",
            content: "RUNNING",
            timeStamp: controllerErrorAt + 1
          }]
        }]
      }
    }
  );
  assert.equal(savedControllerRecovery.status, 200);
  assert.equal(savedControllerRecovery.body.savedCount, 1);
  const openRunsAfterControllerRecovery = await requestJson<{
    items: Array<{ testState: Record<string, string> }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${testRunId}`
  );
  assert.equal(
    openRunsAfterControllerRecovery.body.items[0]?.testState.CONTROLLER,
    "RUNNING"
  );

  const studyMonitorRunWithTimer = await requestJson<{
    studyMonitorRun: {
      testletTimers: Array<typeof monitorTimer>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${testRunId}`
  );
  assert.equal(studyMonitorRunWithTimer.status, 200);
  assert.deepEqual(
    studyMonitorRunWithTimer.body.studyMonitorRun.testletTimers,
    [monitorTimer]
  );

  const openRunsTimerCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/open-runs.csv?testRunId=${testRunId}`
  );
  assert.equal(openRunsTimerCsv.status, 200);
  assert.match(
    openRunsTimerCsv.body,
    /^tenantKey,workspaceKey,participantSessionId,testRunId,loginKey,groupKey,executionMode,bookletKey,bookletLabel,bookletSpecies,bookletError,bookletAssignmentKey,bookletStates,testState,status,locked,currentUnitKey,currentUnitLabel,currentBlockKey,currentBlockLabel,activeTestletTimer,updatedAt,rosterBookletKey,rosterDisplayName,currentUnitState\n/
  );
  assert.match(openRunsTimerCsv.body, /Timed Block/);
  assert.match(openRunsTimerCsv.body, /CONTROLLER.*RUNNING/);
  assert.match(openRunsTimerCsv.body, /presentationProgress.*complete/);

  const studyMonitorTimerCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/study-monitor-runs/${testRunId}.csv`
  );
  assert.equal(studyMonitorTimerCsv.status, 200);
  assert.match(
    studyMonitorTimerCsv.body,
    /^tenantKey,workspaceKey,generatedAt,testRunId,participantSessionId,loginKey,groupKey,groupLabel,displayName,bookletKey,bookletLabel,testRunStatus,currentUnitKey,adaptiveStates,testletTimers,unitKey,unitLabel,expected,current,answered,responseLength,reviewCount,response\n/
  );
  assert.match(studyMonitorTimerCsv.body, /Timed Block/);

  await delay(1_100);
  const stateWhilePaused = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null };
      activeTestletTimer: {
        status: string;
        remainingSeconds: number;
        showTimeLeft: boolean;
        warningMinutes: number[];
      } | null;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateWhilePaused.body.currentRunState.currentUnit.unitKey, "UNIT.TIMED");
  assert.deepEqual(stateWhilePaused.body.currentRunState.activeTestletTimer, {
    testletKey,
    displayLabel: "Timed Block",
    status: "paused",
    durationSeconds: authoredTimerDurationSeconds,
    remainingSeconds: pausedRemainingSeconds,
    startedAt: entered.body.testRun.testletTimers?.[testletKey]?.startedAt,
    expiresAt: null,
    leave: "forbidden",
    showTimeLeft: true,
    warningMinutes: [1, 0.5]
  });

  const resumed = await requestJson<{
    testRun: {
      status: string;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/resume`, {
    method: "POST",
    body: {}
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.status, "running");
  assert.equal(resumed.body.testRun.testletTimers?.[testletKey]?.status, "running");
  assert.match(
    resumed.body.testRun.testletTimers?.[testletKey]?.expiresAt ?? "",
    ISO_DATE_REGEX
  );
  const resumedRemainingSeconds =
    resumed.body.testRun.testletTimers?.[testletKey]?.remainingSeconds;
  assert.ok(
    typeof resumedRemainingSeconds === "number" && resumedRemainingSeconds > 0
  );

  await delay((resumedRemainingSeconds + 0.25) * 1_000);
  const stateAfterExpiry = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null };
      testRun: {
        testletTimers?: Record<
          string,
          { status: string; remainingSeconds: number; endedAt: string | null }
        >;
      };
      activeTestletTimer: unknown;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(stateAfterExpiry.status, 200);
  assert.equal(stateAfterExpiry.body.currentRunState.currentUnit.unitKey, "UNIT.FINISH");
  assert.equal(stateAfterExpiry.body.currentRunState.activeTestletTimer, null);
  assert.equal(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.[testletKey]?.status,
    "expired"
  );
  assert.equal(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.[testletKey]
      ?.remainingSeconds,
    0
  );
  assert.match(
    stateAfterExpiry.body.currentRunState.testRun.testletTimers?.[testletKey]
      ?.endedAt ?? "",
    ISO_DATE_REGEX
  );

  const blockedReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(blockedReentry.status, 409);
  assert.equal(blockedReentry.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedReentry.body.details?.deniedReasons, [
    "testlet_time_closed"
  ]);

  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: {
      testRun: {
        monitorNavigationUnlocked?: boolean;
        testletTimers?: Record<string, { status: string }>;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "unlock_navigation",
        actorId: "timer-monitor"
      }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.testRun.monitorNavigationUnlocked, true);
  assert.equal(
    monitorUnlock.body.command.testRun.testletTimers?.[testletKey]?.status,
    "expired"
  );
  const stillBlockedReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(stillBlockedReentry.status, 409);
  assert.deepEqual(stillBlockedReentry.body.details?.deniedReasons, [
    "testlet_time_closed"
  ]);

  const restoredTimer = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      previousStatus: string;
      testRun: {
        status: string;
        currentUnitKey: string | null;
        testletTimers?: Record<
          string,
          {
            status: string;
            durationSeconds: number;
            remainingSeconds: number;
            startedAt: string;
            expiresAt: string | null;
            updatedAt: string;
            endedAt: string | null;
          }
        >;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "set_testlet_time",
        targetUnitKey: "UNIT.TIMED",
        remainingSeconds: 1,
        actorId: "timer-monitor"
      }
    }
  );
  assert.equal(restoredTimer.status, 200);
  assert.equal(restoredTimer.body.command.commandType, "set_testlet_time");
  assert.equal(restoredTimer.body.command.previousStatus, "running");
  assert.equal(restoredTimer.body.command.testRun.status, "running");
  assert.equal(restoredTimer.body.command.testRun.currentUnitKey, "UNIT.FINISH");
  assert.deepEqual(restoredTimer.body.command.testRun.testletTimers?.[testletKey], {
    testletKey,
    status: "paused",
    durationSeconds: 1,
    remainingSeconds: 1,
    startedAt:
      restoredTimer.body.command.testRun.testletTimers?.[testletKey]?.startedAt,
    expiresAt: null,
    updatedAt:
      restoredTimer.body.command.testRun.testletTimers?.[testletKey]?.updatedAt,
    endedAt: null
  });
  const restoredReentry = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string; expiresAt: string | null }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.TIMED", status: "running" }
  });
  assert.equal(restoredReentry.status, 200);
  assert.equal(restoredReentry.body.testRun.currentUnitKey, "UNIT.TIMED");
  assert.equal(
    restoredReentry.body.testRun.testletTimers?.[testletKey]?.status,
    "running"
  );
  assert.match(
    restoredReentry.body.testRun.testletTimers?.[testletKey]?.expiresAt ?? "",
    ISO_DATE_REGEX
  );
  await delay(1_100);
  const stateAfterRestoredExpiry = await requestJson<{
    currentRunState: {
      currentUnit: { unitKey: string | null };
      testRun: { testletTimers?: Record<string, { status: string }> };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(
    stateAfterRestoredExpiry.body.currentRunState.currentUnit.unitKey,
    "UNIT.FINISH"
  );
  assert.equal(
    stateAfterRestoredExpiry.body.currentRunState.testRun.testletTimers?.[
      testletKey
    ]?.status,
    "expired"
  );

  const monitorReopenedTimer = await issueMonitorCommandAndExecute<{
    command: {
      testRun: {
        currentUnitKey: string | null;
        status: string;
        testletTimers?: Record<
          string,
          {
            status: string;
            durationSeconds: number;
            remainingSeconds: number;
            expiresAt: string | null;
          }
        >;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        targetUnitKey: "UNIT.TIMED",
        remainingSeconds: 10,
        actorId: "timer-monitor"
      }
    }
  );
  assert.equal(monitorReopenedTimer.status, 200);
  assert.equal(
    monitorReopenedTimer.body.command.testRun.currentUnitKey,
    "UNIT.TIMED"
  );
  assert.equal(monitorReopenedTimer.body.command.testRun.status, "running");
  assert.equal(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.status,
    "running"
  );
  assert.equal(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.durationSeconds,
    10
  );
  assert.equal(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.remainingSeconds,
    10
  );
  assert.match(
    monitorReopenedTimer.body.command.testRun.testletTimers?.[testletKey]
      ?.expiresAt ?? "",
    ISO_DATE_REGEX
  );

  const batchReopenedTimer = await issueMonitorCommandAndExecute<{
    succeededCount: number;
    failedCount: number;
    commands: Array<{
      testRun: {
        currentUnitKey: string | null;
        testletTimers?: Record<
          string,
          { status: string; durationSeconds: number; remainingSeconds: number }
        >;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        testRunIds: [testRunId],
        targetUnitKey: "UNIT.TIMED",
        remainingSeconds: 20,
        actorId: "timer-monitor-batch"
      }
    }
  );
  assert.equal(batchReopenedTimer.status, 200);
  assert.equal(batchReopenedTimer.body.succeededCount, 1);
  assert.equal(batchReopenedTimer.body.failedCount, 0);
  assert.equal(
    batchReopenedTimer.body.commands[0]?.testRun.currentUnitKey,
    "UNIT.TIMED"
  );
  const batchTimer =
    batchReopenedTimer.body.commands[0]?.testRun.testletTimers?.[testletKey];
  assert.deepEqual(
    batchTimer
      ? {
          status: batchTimer.status,
          durationSeconds: batchTimer.durationSeconds,
          remainingSeconds: batchTimer.remainingSeconds
        }
      : null,
    { status: "running", durationSeconds: 20, remainingSeconds: 20 }
  );

  const monitorActivity = await requestJson<{
    items: Array<{
      activityEvent: {
        eventType: string;
        details: {
          commandType?: string;
          targetUnitKey?: string | null;
          targetTestletKey?: string | null;
          previousTimerStatus?: string | null;
          previousRemainingSeconds?: number | null;
          remainingSeconds?: number | null;
          nextStatus?: string;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?limit=100`
  );
  const setTimeActivity = monitorActivity.body.items.find(
    item => item.activityEvent.details.commandType === "set_testlet_time"
  );
  const gotoRestorationActivity = monitorActivity.body.items.find(
    item =>
      item.activityEvent.details.commandType === "goto" &&
      item.activityEvent.eventType === "monitor_run_command_executed" &&
      item.activityEvent.details.remainingSeconds === 10
  );
  assert.ok(gotoRestorationActivity);
  assert.equal(
    gotoRestorationActivity.activityEvent.details.targetTestletKey,
    testletKey
  );
  assert.equal(
    gotoRestorationActivity.activityEvent.details.previousTimerStatus,
    "expired"
  );
  assert.ok(setTimeActivity);
  assert.deepEqual(
    {
      commandType: setTimeActivity.activityEvent.details.commandType,
      targetUnitKey: setTimeActivity.activityEvent.details.targetUnitKey,
      targetTestletKey: setTimeActivity.activityEvent.details.targetTestletKey,
      previousTimerStatus:
        setTimeActivity.activityEvent.details.previousTimerStatus,
      previousRemainingSeconds:
        setTimeActivity.activityEvent.details.previousRemainingSeconds,
      remainingSeconds: setTimeActivity.activityEvent.details.remainingSeconds,
      nextStatus: setTimeActivity.activityEvent.details.nextStatus
    },
    {
      commandType: "set_testlet_time",
      targetUnitKey: "UNIT.TIMED",
      targetTestletKey: testletKey,
      previousTimerStatus: "expired",
      previousRemainingSeconds: 0,
      remainingSeconds: 1,
      nextStatus: "running"
    }
  );

  const startedActivity = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=testlet_timer_started`
  );
  const expiredActivity = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=testlet_timer_expired`
  );
  assert.equal(startedActivity.body.items.length, 2);
  assert.equal(expiredActivity.body.items.length, 2);

  const timerStateLogs = await requestJson<{
    items: Array<{
      testLog: {
        unitKey: string | null;
        originalUnitId: string | null;
        logKey: string;
        logContent: string;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&logKey=TESTLETS_TIMELEFT&limit=100`
  );
  assert.equal(timerStateLogs.status, 200);
  assert.equal(timerStateLogs.body.items.length, 8);
  assert.equal(
    timerStateLogs.body.items.every(
      item =>
        item.testLog.unitKey === null &&
        item.testLog.originalUnitId === null &&
        item.testLog.logKey === "TESTLETS_TIMELEFT"
    ),
    true
  );
  const timerStateMinutes = timerStateLogs.body.items.map(item =>
    (JSON.parse(item.testLog.logContent) as Record<string, number>)[testletKey]
  );
  for (const expectedMinutes of [
    authoredTimerDurationSeconds / 60,
    0,
    1 / 60,
    10 / 60,
    20 / 60
  ]) {
    assert.ok(
      timerStateMinutes.includes(expectedMinutes),
      `Expected a TESTLETS_TIMELEFT snapshot with ${expectedMinutes} minutes.`
    );
  }
});

test("original Testcenter timed testlets enforce confirm and allowed leave policies", async () => {
  const tenantKey = "integration-tenant-testlet-time-leave";
  const workspaceKey = "integration-workspace-testlet-time-leave";
  const bookletKey = "BOOKLET.TIME-LEAVE";
  const confirmNavigationTestletKey = "confirm-navigation-block";
  const allowedTestletKey = "allowed-block";
  const confirmCompletionTestletKey = "confirm-completion-block";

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
      fileName: "Booklet-time-leave.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Time Leave Booklet</Label></Metadata>
          <Units>
            <Unit id="UNIT.INTRO" label="Introduction" />
            <Testlet id="${confirmNavigationTestletKey}" label="Confirm Navigation">
              <Restrictions>
                <TimeMax minutes="5" leave="confirm" />
              </Restrictions>
              <Unit id="UNIT.CONFIRM.NAVIGATION" label="Confirm Navigation Unit" />
            </Testlet>
            <Unit id="UNIT.BETWEEN" label="Between" />
            <Testlet id="${allowedTestletKey}" label="Allowed Leave">
              <Restrictions>
                <TimeMax minutes="5" leave="allowed" />
              </Restrictions>
              <Unit id="UNIT.ALLOWED" label="Allowed Unit" />
            </Testlet>
            <Testlet id="${confirmCompletionTestletKey}" label="Confirm Completion">
              <Restrictions>
                <TimeMax minutes="5" leave="confirm" />
              </Restrictions>
              <Unit id="UNIT.CONFIRM.COMPLETION" label="Confirm Completion Unit" />
            </Testlet>
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "time-leave-participant" }
  });
  const resume = await requestJson<{
    testRun: { testRunId: string };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey } }
  );
  const testRunId = resume.body.testRun.testRunId;

  const enterConfirmNavigation = await requestJson<{
    testRun: {
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.CONFIRM.NAVIGATION", status: "running" }
  });
  assert.equal(
    enterConfirmNavigation.body.testRun.testletTimers?.[
      confirmNavigationTestletKey
    ]?.status,
    "running"
  );

  const unconfirmedNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BETWEEN", status: "running" }
  });
  assert.equal(unconfirmedNavigation.status, 409);
  assert.equal(unconfirmedNavigation.body.error, "booklet_navigation_denied");
  assert.deepEqual(unconfirmedNavigation.body.details?.deniedReasons, [
    "testlet_time_leave_confirmation_required"
  ]);

  const confirmedNavigation = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.BETWEEN",
      status: "running",
      confirmTestletTimeLeave: true
    }
  });
  assert.equal(confirmedNavigation.body.testRun.currentUnitKey, "UNIT.BETWEEN");
  assert.equal(
    confirmedNavigation.body.testRun.testletTimers?.[
      confirmNavigationTestletKey
    ]?.status,
    "cancelled"
  );

  const blockedReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.CONFIRM.NAVIGATION", status: "running" }
  });
  assert.equal(blockedReentry.status, 409);
  assert.deepEqual(blockedReentry.body.details?.deniedReasons, [
    "testlet_time_closed"
  ]);

  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.ALLOWED", status: "running" }
  });
  const leftAllowedBlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.CONFIRM.COMPLETION", status: "running" }
  });
  assert.equal(
    leftAllowedBlock.body.testRun.testletTimers?.[allowedTestletKey]?.status,
    "cancelled"
  );
  assert.equal(
    leftAllowedBlock.body.testRun.testletTimers?.[
      confirmCompletionTestletKey
    ]?.status,
    "running"
  );

  const unconfirmedCompletion = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/complete`, {
    method: "POST",
    body: {}
  });
  assert.equal(unconfirmedCompletion.status, 409);
  assert.equal(unconfirmedCompletion.body.error, "booklet_completion_denied");
  assert.deepEqual(unconfirmedCompletion.body.details?.deniedReasons, [
    "testlet_time_leave_confirmation_required"
  ]);

  const confirmedCompletion = await requestJson<{
    testRun: {
      status: string;
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/complete`, {
    method: "POST",
    body: { confirmTestletTimeLeave: true }
  });
  assert.equal(confirmedCompletion.status, 200);
  assert.equal(confirmedCompletion.body.testRun.status, "completed");
  assert.equal(
    confirmedCompletion.body.testRun.testletTimers?.[
      confirmCompletionTestletKey
    ]?.status,
    "cancelled"
  );
});

test("original Testcenter leave locks persist for unit and testlet scopes", async () => {
  const tenantKey = "integration-tenant-testlet-leave-lock";
  const workspaceKey = "integration-workspace-testlet-leave-lock";
  const bookletKey = "BOOKLET.LEAVE-LOCK";
  const unitLockTestletKey = "unit-lock-block";
  const testletLockTestletKey = "testlet-lock-block";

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
      fileName: "Booklet-leave-lock.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Leave Lock Booklet</Label></Metadata>
          <Units>
            <Testlet id="${unitLockTestletKey}" label="Unit Lock Block">
              <Restrictions>
                <LockAfterLeaving confirm="true" scope="unit" />
              </Restrictions>
              <Unit id="UNIT.LOCK.1" label="Lock Unit One" />
              <Unit id="UNIT.LOCK.2" label="Lock Unit Two" />
            </Testlet>
            <Testlet id="${testletLockTestletKey}" label="Testlet Lock Block">
              <Restrictions>
                <LockAfterLeaving confirm="false" scope="testlet" />
              </Restrictions>
              <Unit id="UNIT.BLOCK.1" label="Block Unit One" />
              <Unit id="UNIT.BLOCK.2" label="Block Unit Two" />
            </Testlet>
            <Unit id="UNIT.FINISH" label="Finish" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "leave-lock-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resume.body.testRun.testRunId;
  assert.equal(resume.body.testRun.currentUnitKey, "UNIT.LOCK.1");

  const initialState = await requestJson<{
    currentRunState: {
      activeLeaveLock: {
        scope: string;
        confirm: boolean;
        unitKey: string;
      } | null;
      booklet: {
        testlets: Array<{
          testletKey: string;
          lockAfterLeaving: { scope: string; confirm: boolean } | null;
        }>;
      };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(initialState.body.currentRunState.activeLeaveLock, {
    testletKey: unitLockTestletKey,
    displayLabel: "Unit Lock Block",
    unitKey: "UNIT.LOCK.1",
    unitDisplayLabel: "Lock Unit One",
    scope: "unit",
    confirm: true
  });
  assert.deepEqual(
    initialState.body.currentRunState.booklet.testlets.map(testlet => [
      testlet.testletKey,
      testlet.lockAfterLeaving
    ]),
    [
      [unitLockTestletKey, { confirm: true, scope: "unit" }],
      [testletLockTestletKey, { confirm: false, scope: "testlet" }]
    ]
  );

  const unconfirmedUnitLeave = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.LOCK.2", status: "running" }
  });
  assert.equal(unconfirmedUnitLeave.status, 409);
  assert.deepEqual(unconfirmedUnitLeave.body.details?.deniedReasons, [
    "testlet_leave_confirmation_required"
  ]);

  const firstUnitLeave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.LOCK.2",
      status: "running",
      confirmTestletLeaveLock: true
    }
  });
  assert.equal(firstUnitLeave.body.testRun.currentUnitKey, "UNIT.LOCK.2");
  assert.deepEqual(firstUnitLeave.body.testRun.lockedUnitKeys, ["UNIT.LOCK.1"]);

  const blockedUnitReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.LOCK.1", status: "running" }
  });
  assert.equal(blockedUnitReentry.status, 409);
  assert.deepEqual(blockedUnitReentry.body.details?.deniedReasons, [
    "testlet_leave_locked"
  ]);

  await requestJson(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.BLOCK.1",
      status: "running",
      confirmTestletLeaveLock: true
    }
  });
  const withinTestlet = await requestJson<{
    testRun: { lockedTestletKeys?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BLOCK.2", status: "running" }
  });
  assert.deepEqual(withinTestlet.body.testRun.lockedTestletKeys, []);

  const leftTestlet = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      lockedTestletKeys?: string[];
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(leftTestlet.body.testRun.currentUnitKey, "UNIT.FINISH");
  assert.deepEqual(leftTestlet.body.testRun.lockedTestletKeys, [
    testletLockTestletKey
  ]);
  assert.deepEqual(leftTestlet.body.testRun.lockedUnitKeys, [
    "UNIT.LOCK.1",
    "UNIT.LOCK.2"
  ]);

  const participantLeaveLockLogs = await requestJson<{
    items: Array<{
      testLog: { logKey: string; logContent: string; unitKey: string | null };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&limit=100`
  );
  assert.deepEqual(
    new Set(
      participantLeaveLockLogs.body.items
        .filter(item => item.testLog.logKey === "UNITS_LOCKED_AFTER_LEAVE")
        .map(item => item.testLog.logContent)
    ),
    new Set(["[1]", "[1,2]"])
  );
  assert.deepEqual(
    participantLeaveLockLogs.body.items
      .filter(item => item.testLog.logKey === "TESTLETS_LOCKED_AFTER_LEAVE")
      .map(item => item.testLog.logContent),
    [`["${testletLockTestletKey}"]`]
  );
  assert.ok(
    participantLeaveLockLogs.body.items
      .filter(item =>
        item.testLog.logKey === "UNITS_LOCKED_AFTER_LEAVE" ||
        item.testLog.logKey === "TESTLETS_LOCKED_AFTER_LEAVE"
      )
      .every(item => item.testLog.unitKey === null)
  );

  const stateAfterReload = await requestJson<{
    currentRunState: {
      bookletUnits: Array<{ unitKey: string; isLocked: boolean }>;
      navigation: { previousUnitKey: string | null; canGoPrevious: boolean };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(
    stateAfterReload.body.currentRunState.bookletUnits.map(unit => [
      unit.unitKey,
      unit.isLocked
    ]),
    [
      ["UNIT.LOCK.1", true],
      ["UNIT.LOCK.2", true],
      ["UNIT.BLOCK.1", true],
      ["UNIT.BLOCK.2", true],
      ["UNIT.FINISH", false]
    ]
  );
  assert.equal(
    stateAfterReload.body.currentRunState.navigation.previousUnitKey,
    null
  );
  assert.equal(stateAfterReload.body.currentRunState.navigation.canGoPrevious, false);

  const blockedTestletReentry = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BLOCK.1", status: "running" }
  });
  assert.equal(blockedTestletReentry.status, 409);
  assert.deepEqual(blockedTestletReentry.body.details?.deniedReasons, [
    "testlet_leave_locked"
  ]);

  const monitorGoto = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      actorId: string | null;
      previousStatus: string;
      testRun: {
        status: string;
        currentUnitKey: string | null;
        lockedTestletKeys?: string[];
        lockedUnitKeys?: string[];
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        targetUnitKey: "UNIT.BLOCK.1",
        actorId: "leave-lock-monitor"
      }
    }
  );
  assert.equal(monitorGoto.status, 200);
  assert.equal(monitorGoto.body.command.commandType, "goto");
  assert.equal(monitorGoto.body.command.actorId, "leave-lock-monitor");
  assert.equal(monitorGoto.body.command.previousStatus, "running");
  assert.equal(monitorGoto.body.command.testRun.status, "running");
  assert.equal(
    monitorGoto.body.command.testRun.currentUnitKey,
    "UNIT.BLOCK.1"
  );
  assert.deepEqual(monitorGoto.body.command.testRun.lockedTestletKeys, []);
  assert.deepEqual(monitorGoto.body.command.testRun.lockedUnitKeys, [
    "UNIT.LOCK.1",
    "UNIT.LOCK.2"
  ]);
  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      testRun: {
        monitorNavigationUnlocked?: boolean;
        lockedTestletKeys?: string[];
        lockedUnitKeys?: string[];
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "unlock_navigation",
        actorId: "leave-lock-monitor"
      }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.commandType, "unlock_navigation");
  assert.equal(monitorUnlock.body.command.testRun.monitorNavigationUnlocked, true);
  assert.deepEqual(monitorUnlock.body.command.testRun.lockedTestletKeys, []);
  assert.deepEqual(monitorUnlock.body.command.testRun.lockedUnitKeys, []);
  const monitorUnlockedNavigation = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.BLOCK.2", status: "running" }
  });
  assert.equal(
    monitorUnlockedNavigation.body.testRun.currentUnitKey,
    "UNIT.BLOCK.2"
  );

  const completionSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "leave-lock-completion" }
  });
  const completionResume = await requestJson<{
    testRun: { testRunId: string };
  }>(
    `/api/v1/participant/sessions/${completionSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST", body: { bookletKey } }
  );
  const completionRunId = completionResume.body.testRun.testRunId;
  const unconfirmedCompletion = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${completionRunId}/complete`, {
    method: "POST",
    body: {}
  });
  assert.equal(unconfirmedCompletion.status, 409);
  assert.deepEqual(unconfirmedCompletion.body.details?.deniedReasons, [
    "testlet_leave_confirmation_required"
  ]);
  const confirmedCompletion = await requestJson<{
    testRun: { status: string; lockedUnitKeys?: string[] };
  }>(`/api/v1/participant/test-runs/${completionRunId}/complete`, {
    method: "POST",
    body: { confirmTestletLeaveLock: true }
  });
  assert.equal(confirmedCompletion.body.testRun.status, "completed");
  assert.deepEqual(confirmedCompletion.body.testRun.lockedUnitKeys, [
    "UNIT.LOCK.1"
  ]);

  const completionLeaveLockLogs = await requestJson<{
    items: Array<{ testLog: { logKey: string; logContent: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${completionRunId}&limit=100`
  );
  assert.ok(
    completionLeaveLockLogs.body.items.some(item =>
      item.testLog.logKey === "UNITS_LOCKED_AFTER_LEAVE" &&
      item.testLog.logContent === "[1]"
    )
  );

  const lockActivities = await requestJson<{
    items: Array<{ activityEvent: { eventType: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=testlet_leave_lock_activated`
  );
  assert.equal(lockActivities.body.items.length, 4);
});

test("original Testcenter adaptive states select and enforce visible testlets", async () => {
  const tenantKey = "integration-tenant-adaptive-testlets";
  const workspaceKey = "integration-workspace-adaptive-testlets";
  const bookletKey = "BOOKLET.ADAPTIVE";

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
      fileName: "Booklet-adaptive.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Booklet</Label></Metadata>
          <BookletConfig><Config key="unit_menu">FULL</Config></BookletConfig>
          <States>
            <State id="level" label="Difficulty">
              <Option id="professional" label="Professional">
                <If>
                  <Count>
                    <If><Value of="derived_var" from="decision-unit"/><Is greaterThan="150"/></If>
                    <If>
                      <Sum>
                        <Value of="var3" from="decision-unit"/>
                        <Value of="var4" from="decision-unit"/>
                        <Value of="var5" from="decision-unit"/>
                      </Sum>
                      <Is greaterThan="2"/>
                    </If>
                  </Count>
                  <Is greaterThan="0"/>
                </If>
              </Option>
              <Option id="advanced" label="Advanced">
                <If><Value of="derived_var" from="decision-unit"/><Is greaterThan="-1"/></If>
              </Option>
              <Option id="beginner" label="Beginner"/>
            </State>
            <State id="quality" label="Coding Quality">
              <Option id="gold" label="Gold">
                <If><Code of="coded" from="decision-unit"/><Is greaterThan="1"/></If>
                <If><Score of="coded" from="decision-unit"/><Is greaterThan="4"/></If>
                <If><Status of="coded" from="decision-unit"/><Is equal="CODING_COMPLETE"/></If>
              </Option>
              <Option id="basic" label="Basic"/>
            </State>
            <State id="numeric" label="Numeric Route">
              <Option id="high" label="High">
                <If>
                  <Mean>
                    <Value of="var3" from="decision-unit"/>
                    <Value of="var4" from="decision-unit"/>
                  </Mean>
                  <Is greaterThan="2"/>
                </If>
                <If>
                  <Median>
                    <Value of="var3" from="decision-unit"/>
                    <Value of="var4" from="decision-unit"/>
                    <Value of="var5" from="decision-unit"/>
                  </Median>
                  <Is greaterThan="2"/>
                </If>
              </Option>
              <Option id="low" label="Low"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="stage">
              <Testlet id="professional-block" label="Professional Block">
                <Restrictions><Show if="level" is="professional"/></Restrictions>
                <Unit id="UNIT.PROFESSIONAL" alias="professional-unit" label="Professional Unit"/>
              </Testlet>
              <Testlet id="advanced-block" label="Advanced Block">
                <Restrictions><Show if="level" is="advanced"/></Restrictions>
                <Unit id="UNIT.ADVANCED" alias="advanced-unit" label="Advanced Unit"/>
              </Testlet>
              <Testlet id="beginner-block" label="Beginner Block">
                <Restrictions><Show if="level" is="beginner"/></Restrictions>
                <Unit id="UNIT.BEGINNER" alias="beginner-unit" label="Beginner Unit"/>
              </Testlet>
            </Testlet>
            <Testlet id="quality-block" label="Quality Block">
              <Restrictions><Show if="quality" is="gold"/></Restrictions>
              <Unit id="UNIT.QUALITY" alias="quality-unit" label="Quality Unit"/>
            </Testlet>
            <Testlet id="numeric-block" label="Numeric Block">
              <Restrictions><Show if="numeric" is="high"/></Restrictions>
              <Unit id="UNIT.NUMERIC" alias="numeric-unit" label="Numeric Unit"/>
            </Testlet>
            <Unit id="UNIT.FINISH" alias="finish-unit" label="Finish Unit"/>
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const releaseDetail = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            stateEntries?: Array<{ stateKey: string; options: unknown[] }>;
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: { show?: { stateKey: string; optionKey: string } };
            }>;
          }>;
        };
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`);
  const importedBooklet =
    releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries[0];
  assert.deepEqual(
    importedBooklet?.stateEntries?.map(state => [state.stateKey, state.options.length]),
    [["level", 3], ["quality", 2], ["numeric", 2]]
  );
  assert.deepEqual(
    importedBooklet?.testletEntries
      ?.filter(testlet => testlet.restrictions?.show)
      .map(testlet => [testlet.testletKey, testlet.restrictions?.show]),
    [
      ["professional-block", { stateKey: "level", optionKey: "professional" }],
      ["advanced-block", { stateKey: "level", optionKey: "advanced" }],
      ["beginner-block", { stateKey: "level", optionKey: "beginner" }],
      ["quality-block", { stateKey: "quality", optionKey: "gold" }],
      ["numeric-block", { stateKey: "numeric", optionKey: "high" }]
    ]
  );

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.equal(resume.body.testRun.currentUnitKey, "decision-unit");
  // The original Testloader registers tracked variables as UNSET/null. Numeric
  // Value comparisons convert that null to zero, so 0 > -1 selects advanced.
  assert.deepEqual(resume.body.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  const testRunId = resume.body.testRun.testRunId;
  const readState = () => requestJson<{
    currentRunState: {
      testRun: { bookletStates: Record<string, string> };
      bookletUnits: Array<{ unitKey: string }>;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      navigation: { nextUnitKey: string | null; canGoNext: boolean };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);

  const initialState = await readState();
  assert.deepEqual(initialState.body.currentRunState.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(
    initialState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "advanced-unit", "finish-unit"]
  );
  assert.deepEqual(
    initialState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "advanced"], ["quality", "basic"], ["numeric", "low"]]
  );
  assert.equal(initialState.body.currentRunState.navigation.nextUnitKey, "advanced-unit");

  const hiddenJump = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "professional-unit", status: "running" }
  });
  assert.equal(hiddenJump.status, 409);
  assert.equal(hiddenJump.body.error, "booklet_navigation_denied");
  assert.deepEqual(hiddenJump.body.details?.deniedReasons, ["adaptive_unit_hidden"]);

  const hiddenMonitorGoto = await issueMonitorCommandAndExecute<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "goto",
        targetUnitKey: "professional-unit",
        actorId: "adaptive-monitor"
      }
    }
  );
  assert.equal(hiddenMonitorGoto.status, 409);
  assert.equal(hiddenMonitorGoto.body.error, "monitor_goto_target_unit_hidden");

  const adaptiveResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify([
          { id: "derived_var", status: "VALUE_CHANGED", value: 20 },
          { id: "var3", status: "VALUE_CHANGED", value: 3 },
          { id: "var4", status: "VALUE_CHANGED", value: 3 },
          { id: "var5", status: "VALUE_CHANGED", value: 3 },
          {
            id: "coded",
            status: "CODING_COMPLETE",
            value: "answer",
            code: 2,
            score: 5
          }
        ])
      }
    }
  });
  const savedDecision = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        deliveryId: "adaptive-decision-state",
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse: adaptiveResponse
      }
    }
  );
  assert.equal(savedDecision.status, 200);
  assert.deepEqual(savedDecision.body.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });
  const replayedDecision = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(
    `/api/v1/participant/test-runs/${testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        deliveryId: "adaptive-decision-state",
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse: adaptiveResponse
      }
    }
  );
  assert.equal(replayedDecision.status, 200);
  assert.deepEqual(replayedDecision.body.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });

  const bookletStateLogs = await requestJson<{
    items: Array<{
      testLog: {
        unitKey: string | null;
        originalUnitId: string | null;
        logKey: string;
        logContent: string;
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${testRunId}&logKey=BOOKLET_STATES&limit=100`
  );
  assert.equal(bookletStateLogs.status, 200);
  assert.deepEqual(
    bookletStateLogs.body.items.map(item => ({
      unitKey: item.testLog.unitKey,
      originalUnitId: item.testLog.originalUnitId,
      logKey: item.testLog.logKey,
      bookletStates: JSON.parse(item.testLog.logContent) as Record<string, string>
    })),
    [
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "BOOKLET_STATES",
        bookletStates: {
          level: "professional",
          quality: "gold",
          numeric: "high"
        }
      },
      {
        unitKey: null,
        originalUnitId: null,
        logKey: "BOOKLET_STATES",
        bookletStates: {
          level: "advanced",
          quality: "basic",
          numeric: "low"
        }
      }
    ]
  );

  const routedState = await readState();
  assert.deepEqual(routedState.body.currentRunState.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });
  assert.deepEqual(
    routedState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    [
      "decision-unit",
      "professional-unit",
      "quality-unit",
      "numeric-unit",
      "finish-unit"
    ]
  );
  assert.deepEqual(
    routedState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "professional"], ["quality", "gold"], ["numeric", "high"]]
  );
  assert.equal(routedState.body.currentRunState.navigation.nextUnitKey, "professional-unit");
  assert.equal(routedState.body.currentRunState.navigation.canGoNext, true);

  const hiddenFallbackJump = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "beginner-unit", status: "running" }
  });
  assert.equal(hiddenFallbackJump.status, 409);
  assert.deepEqual(hiddenFallbackJump.body.details?.deniedReasons, [
    "adaptive_unit_hidden"
  ]);
  const enteredRoute = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "professional-unit", status: "running" }
  });
  assert.equal(enteredRoute.status, 200);
  assert.equal(enteredRoute.body.testRun.currentUnitKey, "professional-unit");

  const monitorRun = await requestJson<{
    studyMonitorRun: {
      testRun: { bookletStates: Record<string, string> };
      expectedUnitCount: number;
      answeredExpectedUnitCount: number;
      missingExpectedUnitCount: number;
      unexpectedResponseCount: number;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      units: Array<{ unitKey: string; expected: boolean }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${testRunId}`
  );
  assert.equal(monitorRun.status, 200);
  assert.deepEqual(monitorRun.body.studyMonitorRun.testRun.bookletStates, {
    level: "professional",
    quality: "gold",
    numeric: "high"
  });
  assert.deepEqual(
    monitorRun.body.studyMonitorRun.units.map(unit => [unit.unitKey, unit.expected]),
    [
      ["decision-unit", true],
      ["professional-unit", true],
      ["quality-unit", true],
      ["numeric-unit", true],
      ["finish-unit", true]
    ]
  );
  assert.equal(monitorRun.body.studyMonitorRun.expectedUnitCount, 5);
  assert.equal(monitorRun.body.studyMonitorRun.answeredExpectedUnitCount, 1);
  assert.equal(monitorRun.body.studyMonitorRun.missingExpectedUnitCount, 4);
  assert.equal(monitorRun.body.studyMonitorRun.unexpectedResponseCount, 0);
  assert.deepEqual(
    monitorRun.body.studyMonitorRun.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "professional"], ["quality", "gold"], ["numeric", "high"]]
  );

  const monitorRunCsv = await requestTextAt(
    baseUrl,
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/study-monitor-runs/${testRunId}.csv`
  );
  assert.equal(monitorRunCsv.status, 200);
  assert.match(
    monitorRunCsv.body,
    /"adaptiveStates"|adaptiveStates/
  );
  assert.match(
    monitorRunCsv.body,
    /level.*professional.*quality.*gold.*numeric.*high/
  );

  const monitorParticipants = await requestJson<{
    studyMonitorParticipantMatrix: {
      rows: Array<{ loginKey: string; unitKey: string; expected: boolean }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/participants`
  );
  assert.deepEqual(
    monitorParticipants.body.studyMonitorParticipantMatrix.rows
      .filter(row => row.loginKey === "adaptive-participant")
      .map(row => [row.unitKey, row.expected]),
    [
      ["decision-unit", true],
      ["finish-unit", true],
      ["numeric-unit", true],
      ["professional-unit", true],
      ["quality-unit", true]
    ]
  );

  const monitorSummary = await requestJson<{
    studyMonitorSummary: {
      unitProgress: Array<{
        unitKey: string;
        expectedRunCount: number;
        missingResponseCount: number;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/summary`
  );
  assert.deepEqual(
    monitorSummary.body.studyMonitorSummary.unitProgress.map(unit => [
      unit.unitKey,
      unit.expectedRunCount,
      unit.missingResponseCount
    ]),
    [
      ["decision-unit", 1, 0],
      ["finish-unit", 1, 1],
      ["numeric-unit", 1, 1],
      ["professional-unit", 1, 1],
      ["quality-unit", 1, 1]
    ]
  );

  const hiddenMonitorUnit = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/units/beginner-unit`
  );
  assert.equal(hiddenMonitorUnit.status, 404);
  assert.equal(hiddenMonitorUnit.body.error, "study_monitor_unit_not_found");

  const presetRoster = await requestJson<{
    items: Array<{
      loginKey: string;
      bookletStatePresets?: Record<string, Record<string, string>>;
      bookletAssignments?: Array<{
        assignmentKey: string;
        bookletKey: string;
        statePreset: Record<string, string>;
      }>;
      validationWarnings: Array<{ code: string }>;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: [
        "<Testtakers>",
        "  <Group id=\"adaptive-preset-group\">",
        "    <Login mode=\"run-hot-return\" name=\"adaptive-preset-participant\">",
        `      <Booklet state="level:advanced;quality:basic;numeric:low">${bookletKey}</Booklet>`,
        "    </Login>",
        "    <Login mode=\"run-hot-return\" name=\"adaptive-variant-participant\">",
        `      <Booklet state="level:advanced;quality:basic;numeric:low">${bookletKey}</Booklet>`,
        `      <Booklet state="level:beginner;quality:basic;numeric:low">${bookletKey}</Booklet>`,
        "    </Login>",
        "  </Group>",
        "</Testtakers>"
      ].join("\n")
    }
  });
  const presetRosterEntry = presetRoster.body.items.find(
    item => item.loginKey === "adaptive-preset-participant"
  );
  assert.deepEqual(presetRosterEntry?.bookletStatePresets, {
    [bookletKey]: { level: "advanced", quality: "basic", numeric: "low" }
  });
  assert.deepEqual(presetRosterEntry?.validationWarnings, []);
  const variantRosterEntry = presetRoster.body.items.find(
    item => item.loginKey === "adaptive-variant-participant"
  );
  assert.deepEqual(
    variantRosterEntry?.bookletAssignments?.map(
      assignment => assignment.assignmentKey
    ),
    [
      `${bookletKey}#level:advanced;quality:basic;numeric:low`,
      `${bookletKey}#level:beginner;quality:basic;numeric:low`
    ]
  );

  const presetSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "adaptive-preset-participant"
    }
  });
  const presetSessionId = presetSignIn.body.participantSession.participantSessionId;
  const presetResume = await requestJson<{
    testRun: {
      testRunId: string;
      presetBookletStates?: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${presetSessionId}/resume`, {
    method: "POST",
    body: {}
  });
  assert.deepEqual(presetResume.body.testRun.presetBookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(presetResume.body.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  const presetRunId = presetResume.body.testRun.testRunId;

  const readPresetState = () => requestJson<{
    currentRunState: {
      testRun: { bookletStates: Record<string, string> };
      bookletUnits: Array<{ unitKey: string }>;
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
    };
  }>(`/api/v1/participant/sessions/${presetSessionId}/current-state`);
  const initialPresetState = await readPresetState();
  assert.deepEqual(
    initialPresetState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "advanced-unit", "finish-unit"]
  );
  assert.deepEqual(
    initialPresetState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "advanced"], ["quality", "basic"], ["numeric", "low"]]
  );

  await requestJson(`/api/v1/participant/test-runs/${presetRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse: adaptiveResponse
    }
  });
  const routedPresetState = await readPresetState();
  assert.deepEqual(routedPresetState.body.currentRunState.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(
    routedPresetState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "advanced-unit", "finish-unit"]
  );

  const presetMonitorRun = await requestJson<{
    studyMonitorRun: {
      testRun: { bookletStates: Record<string, string> };
      adaptiveStates: Array<{ stateKey: string; optionKey: string }>;
      expectedUnitCount: number;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${presetRunId}`
  );
  assert.equal(presetMonitorRun.body.studyMonitorRun.expectedUnitCount, 3);
  assert.deepEqual(presetMonitorRun.body.studyMonitorRun.testRun.bookletStates, {
    level: "advanced",
    quality: "basic",
    numeric: "low"
  });
  assert.deepEqual(
    presetMonitorRun.body.studyMonitorRun.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey
    ]),
    [["level", "advanced"], ["quality", "basic"], ["numeric", "low"]]
  );

  const variantSignIn = await requestJson<{
    participantSession: { participantSessionId: string };
    booklets: Array<{
      bookletKey: string;
      sourceBookletKey: string;
      statePreset: Record<string, string>;
      status: string;
    }>;
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-variant-participant" }
  });
  const variantSessionId =
    variantSignIn.body.participantSession.participantSessionId;
  assert.deepEqual(
    variantSignIn.body.booklets.map(booklet => [
      booklet.bookletKey,
      booklet.sourceBookletKey,
      booklet.status
    ]),
    [
      [`${bookletKey}#level:advanced;quality:basic;numeric:low`, bookletKey, "available"],
      [`${bookletKey}#level:beginner;quality:basic;numeric:low`, bookletKey, "available"]
    ]
  );

  const firstVariantAssignmentKey = variantSignIn.body.booklets[0]!.bookletKey;
  const firstVariantRun = await requestJson<{
    testRun: {
      testRunId: string;
      bookletKey: string;
      bookletAssignmentKey: string;
      presetBookletStates: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: firstVariantAssignmentKey }
  });
  assert.equal(firstVariantRun.body.testRun.bookletKey, bookletKey);
  assert.equal(
    firstVariantRun.body.testRun.bookletAssignmentKey,
    firstVariantAssignmentKey
  );
  assert.equal(firstVariantRun.body.testRun.presetBookletStates.level, "advanced");
  assert.equal(firstVariantRun.body.testRun.bookletStates.level, "advanced");
  const exactVariantAnswer = "Owned variant answer: ä/β, exact bytes retained";
  const savedVariant = await requestJson<{ testRun: { unitResponses: Record<string, string> } }>(
    `/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/save-progress`,
    { method: "POST", body: { currentUnitKey: "decision-unit", unitResponse: exactVariantAnswer, status: "running" } }
  );
  assert.equal(savedVariant.status, 200);
  const returnedVariant = await requestJson<{ testRun: { status: string } }>(
    `/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} }
  );
  assert.equal(returnedVariant.status, 200);
  assert.equal(returnedVariant.body.testRun.status, "paused");
  const resumedVariant = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      bookletAssignmentKey: string;
      unitResponses: Record<string, string>;
      presetBookletStates: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/resume`, {
    method: "POST", body: { bookletKey: firstVariantAssignmentKey }
  });
  assert.equal(resumedVariant.status, 200, "The same preset assignment must resume its exact existing run.");
  assert.equal(resumedVariant.body.testRun.testRunId, firstVariantRun.body.testRun.testRunId);
  assert.equal(resumedVariant.body.testRun.status, "running");
  assert.equal(resumedVariant.body.testRun.bookletAssignmentKey, firstVariantAssignmentKey);
  assert.deepEqual(resumedVariant.body.testRun.unitResponses, { "decision-unit": exactVariantAnswer });
  assert.deepEqual(resumedVariant.body.testRun.presetBookletStates, firstVariantRun.body.testRun.presetBookletStates);
  assert.deepEqual(resumedVariant.body.testRun.bookletStates, firstVariantRun.body.testRun.bookletStates);
  await requestJson(`/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} });
  const otherVariantWhileOpen = await requestJson<{ testRun: { testRunId: string; bookletAssignmentKey: string } }>(
    `/api/v1/participant/sessions/${variantSessionId}/resume`,
    { method: "POST", body: { bookletKey: variantSignIn.body.booklets[1]!.bookletKey } }
  );
  assert.equal(otherVariantWhileOpen.status, 200, "A safely left unfinished variant cannot block another assigned variant.");
  assert.notEqual(otherVariantWhileOpen.body.testRun.testRunId, firstVariantRun.body.testRun.testRunId);
  assert.equal(otherVariantWhileOpen.body.testRun.bookletAssignmentKey, variantSignIn.body.booklets[1]!.bookletKey);
  const exactOtherVariantAnswer = "Independent beginner bytes: 漢字/β  ";
  await requestJson(`/api/v1/participant/test-runs/${otherVariantWhileOpen.body.testRun.testRunId}/save-progress`,
    { method: "POST", body: { currentUnitKey: "decision-unit", unitResponse: exactOtherVariantAnswer, status: "running" } });
  await requestJson(`/api/v1/participant/test-runs/${otherVariantWhileOpen.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} });
  const switchedBack = await requestJson<{ testRun: { testRunId: string; unitResponses: Record<string, string> } }>(
    `/api/v1/participant/sessions/${variantSessionId}/resume`,
    { method: "POST", body: { bookletKey: firstVariantAssignmentKey } });
  assert.equal(switchedBack.status, 200);
  assert.equal(switchedBack.body.testRun.testRunId, firstVariantRun.body.testRun.testRunId);
  assert.deepEqual(switchedBack.body.testRun.unitResponses, { "decision-unit": exactVariantAnswer });
  await requestJson(
    `/api/v1/participant/test-runs/${firstVariantRun.body.testRun.testRunId}/complete`,
    { method: "POST", body: {} }
  );

  const variantRuntimeAfterFirst = await requestJson<{
    runtimeState: {
      runtimeStatus: string;
      booklets: Array<{ bookletKey: string; status: string }>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/runtime-state`);
  assert.equal(
    variantRuntimeAfterFirst.body.runtimeState.runtimeStatus,
    "in_progress"
  );
  assert.deepEqual(
    variantRuntimeAfterFirst.body.runtimeState.booklets.map(booklet => [
      booklet.bookletKey,
      booklet.status
    ]),
    [
      [firstVariantAssignmentKey, "completed"],
      [`${bookletKey}#level:beginner;quality:basic;numeric:low`, "in_progress"]
    ]
  );

  const secondVariantAssignmentKey =
    variantRuntimeAfterFirst.body.runtimeState.booklets[1]!.bookletKey;
  const secondVariantRun = await requestJson<{
    testRun: {
      testRunId: string;
      bookletAssignmentKey: string;
      presetBookletStates: Record<string, string>;
      bookletStates: Record<string, string>;
    };
  }>(`/api/v1/participant/sessions/${variantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey: secondVariantAssignmentKey }
  });
  assert.equal(
    secondVariantRun.body.testRun.bookletAssignmentKey,
    secondVariantAssignmentKey
  );
  assert.equal(secondVariantRun.body.testRun.presetBookletStates.level, "beginner");
  assert.equal(secondVariantRun.body.testRun.bookletStates.level, "beginner");
  assert.equal(secondVariantRun.body.testRun.testRunId, otherVariantWhileOpen.body.testRun.testRunId);
  const exactOtherVariantState = await requestJson<{ currentRunState: { testRun: { unitResponses: Record<string, string> } } }>(
    `/api/v1/participant/sessions/${variantSessionId}/current-state?testRunId=${secondVariantRun.body.testRun.testRunId}`);
  assert.deepEqual(exactOtherVariantState.body.currentRunState.testRun.unitResponses, { "decision-unit": exactOtherVariantAnswer });
  const variantOpenRuns = await requestJson<{
    items: Array<{
      testRunId: string;
      bookletKey: string;
      bookletAssignmentKey: string;
      bookletStates: Record<string, string>;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?loginKey=adaptive-variant-participant`
  );
  assert.equal(variantOpenRuns.status, 200);
  assert.equal(variantOpenRuns.body.items.length, 1);
  assert.equal(
    variantOpenRuns.body.items[0]?.testRunId,
    secondVariantRun.body.testRun.testRunId
  );
  assert.equal(variantOpenRuns.body.items[0]?.bookletKey, bookletKey);
  assert.equal(
    variantOpenRuns.body.items[0]?.bookletAssignmentKey,
    secondVariantAssignmentKey
  );
  assert.equal(variantOpenRuns.body.items[0]?.bookletStates.level, "beginner");

  const variantOpenRunsCsv = await requestTextAt(
    baseUrl,
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/open-runs.csv?loginKey=adaptive-variant-participant`
  );
  assert.equal(variantOpenRunsCsv.status, 200);
  assert.match(variantOpenRunsCsv.body, /bookletStates/);
  assert.match(
    variantOpenRunsCsv.body,
    /level.*beginner.*quality.*basic.*numeric.*low/
  );
});

test("original Testcenter compatibility corpus preserves adaptive Mean evaluation order", async () => {
  const tenantKey = "integration-tenant-adaptive-mean-order";
  const workspaceKey = "integration-workspace-adaptive-mean-order";
  const bookletKey = "BOOKLET.ADAPTIVE.MEAN-ORDER";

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
      fileName: "Booklet-adaptive-mean-order.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Mean Order</Label></Metadata>
          <States>
            <State id="mean-route" label="Mean route">
              <Option id="original" label="Original evaluation order">
                <If>
                  <Mean>
                    <Value of="first" from="decision-unit"/>
                    <Value of="second" from="decision-unit"/>
                    <Value of="third" from="decision-unit"/>
                  </Mean>
                  <Is equal="754.86914"/>
                </If>
              </Option>
              <Option id="sum-first" label="Sum-first evaluation order">
                <If>
                  <Mean>
                    <Value of="first" from="decision-unit"/>
                    <Value of="second" from="decision-unit"/>
                    <Value of="third" from="decision-unit"/>
                  </Mean>
                  <Is equal="754.869141"/>
                </If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.MEAN.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="original-block">
              <Restrictions><Show if="mean-route" is="original"/></Restrictions>
              <Unit id="UNIT.MEAN.ORIGINAL" alias="original-route" label="Original Route"/>
            </Testlet>
            <Testlet id="sum-first-block">
              <Restrictions><Show if="mean-route" is="sum-first"/></Restrictions>
              <Unit id="UNIT.MEAN.SUM-FIRST" alias="sum-first-route" label="Sum-first Route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="mean-route" is="pending"/></Restrictions>
              <Unit id="UNIT.MEAN.PENDING" alias="pending-route" label="Pending Route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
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
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-mean-order-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.deepEqual(resume.body.testRun.bookletStates, {
    "mean-route": "pending"
  });

  const unitResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify([
          { id: "first", status: "VALUE_CHANGED", value: 310.433898 },
          { id: "second", status: "VALUE_CHANGED", value: 979.473635 },
          { id: "third", status: "VALUE_CHANGED", value: 974.69989 }
        ])
      }
    }
  });
  const saved = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse
    }
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.testRun.bookletStates, {
    "mean-route": "original"
  });

  const currentState = await requestJson<{
    currentRunState: {
      bookletUnits: Array<{ unitKey: string }>;
      navigation: { nextUnitKey: string | null };
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.deepEqual(
    currentState.body.currentRunState.bookletUnits.map(unit => unit.unitKey),
    ["decision-unit", "original-route"]
  );
  assert.equal(
    currentState.body.currentRunState.navigation.nextUnitKey,
    "original-route"
  );
});

test("original Testcenter compatibility corpus preserves adaptive esoteric value comparisons", async () => {
  const tenantKey = "integration-tenant-adaptive-esoteric-values";
  const workspaceKey = "integration-workspace-adaptive-esoteric-values";
  const bookletKey = "BOOKLET.ADAPTIVE.ESOTERIC-VALUES";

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
      fileName: "Booklet-adaptive-esoteric-values.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Adaptive Esoteric Values</Label></Metadata>
          <States>
            <State id="valid-values" label="Valid values">
              <Option id="matched" label="Matched">
                <If><Value of="null-value" from="decision-unit"/><Is equal="null"/></If>
                <If><Value of="boolean-value" from="decision-unit"/><Is equal="false"/></If>
                <If><Value of="number-array" from="decision-unit"/><Is equal="[0,2,3]"/></If>
                <If><Value of="string-array" from="decision-unit"/><Is equal="[&quot;an&quot;,&quot;array&quot;,&quot;s&quot;,&quot;string&quot;,&quot;this&quot;]"/></If>
                <If>
                  <Sum><Value of="nan-source" from="decision-unit"/></Sum>
                  <Is equal="NaN"/>
                </If>
                <If>
                  <Sum><Value of="infinity-source" from="decision-unit"/></Sum>
                  <Is equal="Infinity"/>
                </If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="malformed-object" label="Malformed object">
              <Option id="empty" label="Incorrect empty-string coercion">
                <If><Value of="object-value" from="decision-unit"/><Is equal=""/></If>
              </Option>
              <Option id="preserved" label="Preserved"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.ESOTERIC.DECISION" alias="decision-unit" label="Decision Unit"/>
          </Units>
        </Booklet>
      `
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
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "adaptive-esoteric-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resume = await requestJson<{
    testRun: { testRunId: string; bookletStates: Record<string, string> };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resume.status, 200);
  assert.deepEqual(resume.body.testRun.bookletStates, {
    "valid-values": "pending",
    "malformed-object": "preserved"
  });

  const unitResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      presentationProgress: "complete",
      responseProgress: "complete",
      dataParts: {
        responses: JSON.stringify([
          { id: "null-value", status: "VALUE_CHANGED", value: null },
          { id: "boolean-value", status: "VALUE_CHANGED", value: false },
          { id: "number-array", status: "VALUE_CHANGED", value: [0, 2, 3] },
          {
            id: "string-array",
            status: "VALUE_CHANGED",
            value: ["this", "s", "an", "string", "array"]
          },
          { id: "nan-source", status: "VALUE_CHANGED", value: "not-a-number" },
          { id: "infinity-source", status: "VALUE_CHANGED", value: "Infinity" },
          {
            id: "object-value",
            status: "VALUE_CHANGED",
            value: { malformed: true }
          }
        ])
      }
    }
  });
  const saved = await requestJson<{
    testRun: { bookletStates: Record<string, string> };
  }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "decision-unit",
      status: "running",
      unitResponse
    }
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.testRun.bookletStates, {
    "valid-values": "matched",
    "malformed-object": "preserved"
  });

  const currentState = await requestJson<{
    currentRunState: {
      testRun: { bookletStates: Record<string, string> };
      adaptiveStates: Array<{
        stateKey: string;
        optionKey: string;
        automaticOptionKey: string;
      }>;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
  assert.equal(currentState.status, 200);
  assert.deepEqual(currentState.body.currentRunState.testRun.bookletStates, {
    "valid-values": "matched",
    "malformed-object": "preserved"
  });
  assert.deepEqual(
    currentState.body.currentRunState.adaptiveStates.map(state => [
      state.stateKey,
      state.optionKey,
      state.automaticOptionKey
    ]),
    [
      ["valid-values", "matched", "matched"],
      ["malformed-object", "preserved", "preserved"]
    ]
  );
});

test("original Testcenter compatibility corpus limits adaptive responses to exact IQB-standard major 1", async () => {
  const tenantKey = "integration-tenant-adaptive-iqb-standard-version";
  const workspaceKey = "integration-workspace-adaptive-iqb-standard-version";
  const bookletKey = "BOOKLET.ADAPTIVE.IQB-STANDARD-VERSION";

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
      fileName: "Booklet-adaptive-iqb-standard-version.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>${bookletKey}</Id>
            <Label>Adaptive IQB-standard Version</Label>
          </Metadata>
          <States>
            <State id="route" label="Response route">
              <Option id="answered" label="Answered">
                <If>
                  <Value of="answer" from="decision-unit"/>
                  <Is equal="route-me"/>
                </If>
              </Option>
              <Option id="pending" label="Pending"/>
            </State>
            <State id="status-route" label="Response status route">
              <Option id="unset" label="Unset">
                <If>
                  <Status of="answer" from="decision-unit"/>
                  <Is equal="UNSET"/>
                </If>
              </Option>
              <Option id="other" label="Other"/>
            </State>
          </States>
          <Units>
            <Unit id="UNIT.VERSION.DECISION" alias="decision-unit" label="Decision Unit"/>
            <Testlet id="answered-block">
              <Restrictions><Show if="route" is="answered"/></Restrictions>
              <Unit id="UNIT.VERSION.ANSWERED" alias="answered-route" label="Answered Route"/>
            </Testlet>
            <Testlet id="pending-block">
              <Restrictions><Show if="route" is="pending"/></Restrictions>
              <Unit id="UNIT.VERSION.PENDING" alias="pending-route" label="Pending Route"/>
            </Testlet>
          </Units>
        </Booklet>
      `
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
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const runVersion = async (
    loginKey: string,
    responseType: string,
    responseStatus = "VALUE_CHANGED"
  ) => {
    const signIn = await requestJson<{
      participantSession: { participantSessionId: string };
    }>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey }
    });
    assert.equal(signIn.status, 200);
    const participantSessionId = signIn.body.participantSession.participantSessionId;
    const resume = await requestJson<{
      testRun: { testRunId: string; bookletStates: Record<string, string> };
    }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
      method: "POST",
      body: { bookletKey }
    });
    assert.equal(resume.status, 200);
    assert.deepEqual(resume.body.testRun.bookletStates, {
      route: "pending",
      "status-route": "unset"
    });

    const unitResponse = JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: {
        unitStateDataType: responseType,
        presentationProgress: "complete",
        responseProgress: "complete",
        dataParts: {
          responses: JSON.stringify([
            { id: "answer", status: responseStatus, value: "route-me" }
          ])
        }
      }
    });
    const saved = await requestJson<{
      testRun: {
        bookletStates: Record<string, string>;
        unitResponses: Record<string, string>;
      };
    }>(`/api/v1/participant/test-runs/${resume.body.testRun.testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey: "decision-unit",
        status: "running",
        unitResponse
      }
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.testRun.unitResponses["decision-unit"], unitResponse);
    const currentState = await requestJson<{
      currentRunState: {
        bookletUnits: Array<{ unitKey: string }>;
        navigation: { nextUnitKey: string | null };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
    assert.equal(currentState.status, 200);
    return {
      bookletStates: saved.body.testRun.bookletStates,
      unitKeys: currentState.body.currentRunState.bookletUnits.map(
        unit => unit.unitKey
      ),
      nextUnitKey: currentState.body.currentRunState.navigation.nextUnitKey
    };
  };

  const versionTwo = await runVersion(
    "adaptive-iqb-standard-version-2",
    "iqb-standard@2.0"
  );
  assert.deepEqual(versionTwo, {
    bookletStates: { route: "pending", "status-route": "unset" },
    unitKeys: ["decision-unit", "pending-route"],
    nextUnitKey: "pending-route"
  });

  const uppercaseVersionOne = await runVersion(
    "adaptive-iqb-standard-version-uppercase",
    "IQB-STANDARD@1.1"
  );
  assert.deepEqual(uppercaseVersionOne, {
    bookletStates: { route: "pending", "status-route": "unset" },
    unitKeys: ["decision-unit", "pending-route"],
    nextUnitKey: "pending-route"
  });

  const emptyStatusVersionOne = await runVersion(
    "adaptive-iqb-standard-version-empty-status",
    "iqb-standard@1.1",
    ""
  );
  assert.deepEqual(emptyStatusVersionOne, {
    bookletStates: { route: "answered", "status-route": "other" },
    unitKeys: ["decision-unit", "answered-route"],
    nextUnitKey: "answered-route"
  });

  const versionOne = await runVersion(
    "adaptive-iqb-standard-version-1",
    "iqb-standard@1.1"
  );
  assert.deepEqual(versionOne, {
    bookletStates: { route: "answered", "status-route": "other" },
    unitKeys: ["decision-unit", "answered-route"],
    nextUnitKey: "answered-route"
  });
});

test("original coding schemes derive adaptive variables server-side", () => checkAdaptiveCoding(integrationHttp));

test("original Testcenter compatibility corpus executes official IQB solver coding",
  () => checkSolverCoding(integrationHttp)
);

test("original Testcenter compatibility corpus executes official IQB unique-value coding",
  () => checkUniqueValues(integrationHttp)
);

test("original Testcenter compatibility corpus executes the remaining official IQB derive core",
  () => checkDerivationMethods(integrationHttp)
);

test("original Testcenter compatibility corpus executes official IQB array rulesets",
  () => checkArrayRules(integrationHttp)
);

test("original Testcenter compatibility corpus executes official IQB array selection modes",
  () => checkArraySelection(integrationHttp)
);

test("original Testcenter compatibility corpus executes official IQB regex fragmenting",
  () => checkRegexFragments(integrationHttp)
);

test("original Testcenter compatibility corpus executes official IQB rule, derive, alias, and subform methods",
  () => checkAliasesAndSubforms(integrationHttp)
);

test("coding scheme references block incomplete or incompatible ZIP imports",
  () => checkIncompleteCodingScheme(integrationHttp)
);

test("bundled Verona player metadata blocks incompatible ZIP imports", () => checkInvalidVeronaMetadata(integrationHttp));

test("bundled Verona players accept supported metadata generations", () => checkSupportedVeronaMetadata(integrationHttp));

test("official EVA player imports historical HTML metadata as Verona API 2.1", () => checkEvaMetadata(integrationHttp));

test("official Lottie player imports its metadata 3.1 compatibility extensions with an explicit warning",
  () => checkLottieMetadata(integrationHttp)
);

test("loose assemblies resolve Verona players by module version instead of API version",
  () => checkLoosePlayerResolution(integrationHttp)
);

test("original Testcenter compatibility corpus retains separately uploaded Verona resources in workspace dependency snapshots",
  () => checkUploadedPlayerResources(integrationHttp)
);

test("metadata-free Verona players use an explicit legacy compatibility policy",
  () => checkMetadataFreePlayers(integrationHttp)
);

test("original BookletConfig compiles into enforced participant navigation policy", async () => {
  const tenantKey = "integration-tenant-booklet-policy";
  const workspaceKey = "integration-workspace-booklet-policy";
  const bookletKey = "BOOKLET.POLICY";
  const firstUnitKey = "UNIT.POLICY.1";
  const secondUnitKey = "UNIT.POLICY.2";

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
      fileName: "booklet-policy.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Policy Booklet</Label></Metadata>
          <BookletConfig>
            <Config key="force_presentation_complete">ALWAYS</Config>
            <Config key="force_response_complete">ON</Config>
            <Config key="browserBehaviour">preventNav</Config>
            <Config key="unit_menu">FULL</Config>
            <Config key="unit_navibuttons">FORWARD_ONLY</Config>
            <Config key="navbar_unit_label">LABEL</Config>
            <Config key="allow_player_to_terminate_test">LAST_UNIT</Config>
            <Config key="pagingMode">concat-scroll</Config>
            <Config key="logPolicy">debug</Config>
            <Config key="restore_current_page_on_return">ON</Config>
          </BookletConfig>
          <Units>
            <Unit id="${firstUnitKey}" label="Policy Unit One" />
            <Unit id="${secondUnitKey}" label="Policy Unit Two" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "policy-participant" }
  });
  assert.equal(signIn.status, 200);
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.currentUnitKey, firstUnitKey);
  const testRunId = resumed.body.testRun.testRunId;

  const unitResponse = (
    presentationProgress: "none" | "some" | "complete",
    responseProgress: "none" | "some" | "complete",
    currentPage: string,
    sharedParameters?: Array<{ key: string; value: string }>
  ): string =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: { presentationProgress, responseProgress },
      playerState: {
        currentPage,
        ...(sharedParameters ? { sharedParameters } : {})
      }
    });
  const save = (currentUnitKey: string, response?: string) =>
    requestJson<{
      testRun?: { currentUnitKey: string | null };
      error?: string;
      details?: { deniedReasons?: string[]; direction?: string };
    }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey,
        status: "running",
        ...(response !== undefined ? { unitResponse: response } : {})
      }
    });
  const currentState = () =>
    requestJson<{
      currentRunState: {
        testRun: {
          sharedParameters: Array<{ key: string; value: string }>;
        };
        booklet: {
          policy: {
            navigation: {
              requirePresentationComplete: string;
              requireResponseComplete: string;
              unitMenuEnabled: boolean;
              unitControls: string;
              unitLabel: string;
              unitListEnabled: boolean;
              playerEnd: string;
            };
            player: {
              pagingMode: string;
              logPolicy: string;
              restoreCurrentPageOnReturn: boolean;
              pageNavigation: {
                labelMode: string;
                controlsHidden: boolean;
              };
            };
          };
        };
        navigation: {
          canGoPrevious: boolean;
          canGoNext: boolean;
          canComplete: boolean;
          canPlayerEnd: boolean;
          backwardDeniedReasons: string[];
          forwardDeniedReasons: string[];
        };
        availableActions: string[];
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);

  assert.equal(
    (
      await save(
        firstUnitKey,
        unitResponse("some", "none", "page-2", [
          { key: "avatar", value: "blue" },
          { key: "language", value: "de" }
        ])
      )
    ).status,
    200
  );
  const blockedState = await currentState();
  assert.deepEqual(blockedState.body.currentRunState.booklet.policy.navigation, {
    requirePresentationComplete: "always",
    requireResponseComplete: "forward",
    browserNavigation: "prevent",
    unitMenuEnabled: true,
    unitControls: "forward_only",
    unitLabel: "label",
    unitListEnabled: false,
    backwardButton: "hidden",
    forwardButton: "hidden",
    playerEnd: "last_unit"
  });
  assert.deepEqual(blockedState.body.currentRunState.booklet.policy.player, {
    loadingMode: "lazy",
    logPolicy: "debug",
    pagingMode: "concat-scroll",
    restoreCurrentPageOnReturn: true,
    pageNavigation: { labelMode: "index", controlsHidden: false }
  });
  assert.deepEqual(blockedState.body.currentRunState.navigation.forwardDeniedReasons, [
    "presentation_incomplete",
    "response_incomplete"
  ]);
  assert.equal(blockedState.body.currentRunState.navigation.canGoNext, false);
  assert.equal(blockedState.body.currentRunState.navigation.canComplete, false);
  assert.equal(blockedState.body.currentRunState.availableActions.includes("complete"), false);
  assert.deepEqual(blockedState.body.currentRunState.testRun.sharedParameters, [
    { key: "avatar", value: "blue" },
    { key: "language", value: "de" }
  ]);

  const blockedForward = await save(secondUnitKey);
  assert.equal(blockedForward.status, 409);
  assert.equal(blockedForward.body.error, "booklet_navigation_denied");
  assert.equal(blockedForward.body.details?.direction, "forward");
  assert.deepEqual(blockedForward.body.details?.deniedReasons, [
    "presentation_incomplete",
    "response_incomplete"
  ]);
  const blockedCompletion = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${testRunId}/complete`,
    { method: "POST", body: {} }
  );
  assert.equal(blockedCompletion.status, 409);
  assert.equal(blockedCompletion.body.error, "booklet_completion_denied");

  assert.equal(
    (
      await save(
        firstUnitKey,
        unitResponse("complete", "complete", "page-3", [
          { key: "avatar", value: "green" },
          { key: "difficulty", value: "high" }
        ])
      )
    ).status,
    200
  );
  const readyFirstState = await currentState();
  assert.equal(readyFirstState.body.currentRunState.navigation.canGoNext, true);
  assert.equal(readyFirstState.body.currentRunState.navigation.canComplete, true);
  assert.equal(readyFirstState.body.currentRunState.navigation.canPlayerEnd, false);
  assert.deepEqual(readyFirstState.body.currentRunState.testRun.sharedParameters, [
    { key: "avatar", value: "green" },
    { key: "language", value: "de" },
    { key: "difficulty", value: "high" }
  ]);
  assert.equal((await save(secondUnitKey)).status, 200);
  const lateFirstResponse = unitResponse("complete", "complete", "page-4");
  const lateFirstSave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
    method: "POST",
    body: {
      responseUnitKey: firstUnitKey,
      status: "running",
      unitResponse: lateFirstResponse
    }
  });
  assert.equal(lateFirstSave.status, 200);
  assert.equal(lateFirstSave.body.testRun.currentUnitKey, secondUnitKey);
  // Original State::applyPatch retains fields absent from a later patch.
  // Updating the current page must preserve the previously reported parameters.
  assert.equal(
    lateFirstSave.body.testRun.unitResponses[firstUnitKey],
    unitResponse("complete", "complete", "page-4", [
      { key: "avatar", value: "green" },
      { key: "difficulty", value: "high" }
    ])
  );
  assert.equal(
    (await save(secondUnitKey, unitResponse("some", "none", "page-1"))).status,
    200
  );
  const blockedBackward = await save(firstUnitKey);
  assert.equal(blockedBackward.status, 409);
  assert.deepEqual(blockedBackward.body.details?.deniedReasons, [
    "presentation_incomplete"
  ]);
  assert.equal(blockedBackward.body.details?.direction, "backward");

  assert.equal(
    (await save(secondUnitKey, unitResponse("complete", "complete", "page-2"))).status,
    200
  );
  const readyLastState = await currentState();
  assert.equal(readyLastState.body.currentRunState.navigation.canPlayerEnd, true);
  const completed = await requestJson<{ testRun: { status: string } }>(
    `/api/v1/participant/test-runs/${testRunId}/complete`,
    { method: "POST", body: {} }
  );
  assert.equal(completed.status, 200);
  assert.equal(completed.body.testRun.status, "completed");
});

test("returning to the starter applies lock_test_on_termination before exposing starter state", async () => {
  const tenantKey = "integration-tenant-termination-lock";
  const workspaceKey = "integration-workspace-termination-lock";
  const bookletKey = "BOOKLET.TERMINATION.LOCK";
  const unitKey = "UNIT.TERMINATION.LOCK";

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
      fileName: "termination-lock.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Termination Lock</Label></Metadata>
          <BookletConfig>
            <Config key="lock_test_on_termination">ON</Config>
          </BookletConfig>
          <Units><Unit id="${unitKey}" label="Termination Unit" /></Units>
        </Booklet>
      `
    }
  });
  const imported = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  assert.equal(
    (
      await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
        { method: "POST", body: {} }
      )
    ).status,
    200
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "termination-lock-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  const testRunId = resumed.body.testRun.testRunId;

  const terminated = await requestJson<{
    testRun: {
      status: string;
      locked?: boolean;
      currentUnitKey: string | null;
      completedAt: string | null;
    };
    runtimeState: { runtimeStatus: string; availableAction: string };
  }>(`/api/v1/participant/test-runs/${testRunId}/return-to-starter`, {
    method: "POST",
    body: {}
  });
  assert.equal(terminated.status, 200);
  assert.equal(terminated.body.testRun.status, "paused");
  assert.equal(terminated.body.testRun.locked, true);
  assert.equal(terminated.body.testRun.currentUnitKey, unitKey);
  assert.equal(terminated.body.testRun.completedAt, null);
  assert.equal(terminated.body.runtimeState.runtimeStatus, "locked");
  assert.equal(terminated.body.runtimeState.availableAction, "none");

  const lockedRuntime = await requestJson<{
    runtimeState: { runtimeStatus: string; availableAction: string };
  }>(`/api/v1/participant/sessions/${participantSessionId}/runtime-state`);
  assert.equal(lockedRuntime.body.runtimeState.runtimeStatus, "locked");
  assert.equal(lockedRuntime.body.runtimeState.availableAction, "none");
  assert.equal(
    (
      await requestJson<{ error: string }>(
        `/api/v1/participant/test-runs/${testRunId}/resume`,
        { method: "POST" }
      )
    ).body.error,
    "test_run_locked"
  );

  const unlock = await issueMonitorCommandAndExecute<{
    command: { testRun: { locked?: boolean; status: string } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    { method: "POST", body: { commandType: "unlock_test" } }
  );
  assert.equal(unlock.status, 200);
  assert.equal(unlock.body.command.testRun.locked, false);
  assert.equal(unlock.body.command.testRun.status, "paused");

  const resumedAfterUnlock = await requestJson<{
    testRun: { status: string; locked?: boolean; currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${testRunId}/resume`, { method: "POST" });
  assert.equal(resumedAfterUnlock.status, 200);
  assert.equal(resumedAfterUnlock.body.testRun.status, "running");
  assert.equal(resumedAfterUnlock.body.testRun.locked, false);
  assert.equal(resumedAfterUnlock.body.testRun.currentUnitKey, unitKey);
});

test("original Testcenter compatibility corpus preserves nested timer, code, and completeness precedence", async () => {
  const tenantKey = "integration-tenant-nested-runtime";
  const workspaceKey = "integration-workspace-nested-runtime";
  const bookletKey = "BookletId";
  const fixture = readFileSync(
    resolve(
      originalTestcenterCorpusRoot,
      "booklets/TestBookletNestedRuntime.xml"
    ),
    "utf8"
  );
  // Byte-exact TestBookletXML from frontend/src/app/test-controller/test/test-data.ts
  // at the current Original revision 21796aa50a185f3d63709a56673dedc546626e78.
  assert.equal(
    createHash("sha256").update(fixture).digest("hex"),
    "60f8567bd9fd82f67c280d3d32547fb44d7d8c6020dcd7a5b671943a3df6fb5d"
  );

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
      fileName: "TestBookletNestedRuntime.xml",
      mediaType: "application/xml",
      sourceDocument: fixture
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "nested-runtime-participant" }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number }
      >;
    };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.currentUnitKey, "u1");
  assert.deepEqual(Object.keys(resumed.body.testRun.testletTimers ?? {}), ["[0]"]);
  assert.equal(resumed.body.testRun.testletTimers?.["[0]"]?.status, "running");
  assert.equal(
    resumed.body.testRun.testletTimers?.["[0]"]?.durationSeconds,
    600
  );
  const testRunId = resumed.body.testRun.testRunId;

  const response = (
    presentationProgress: "some" | "complete",
    responseProgress: "none" | "complete"
  ) =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: { presentationProgress, responseProgress },
      playerState: {}
    });
  const save = (currentUnitKey: string, unitResponse?: string) =>
    requestJson<{
      testRun?: {
        currentUnitKey: string | null;
        testletTimers?: Record<string, { status: string }>;
      };
      error?: string;
      details?: { deniedReasons?: string[] };
    }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey,
        status: "running",
        ...(unitResponse !== undefined ? { unitResponse } : {})
      }
    });

  const blockedByRootCompleteness = await save("u2");
  assert.equal(blockedByRootCompleteness.status, 409);
  assert.deepEqual(blockedByRootCompleteness.body.details?.deniedReasons, [
    "response_incomplete",
    "testlet_code_required"
  ]);
  assert.equal((await save("u1", response("some", "complete"))).status, 200);
  const blockedByOuterCode = await save("u2");
  assert.equal(blockedByOuterCode.status, 409);
  assert.deepEqual(blockedByOuterCode.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);

  const outerUnlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/t1/unlock`, {
    method: "POST",
    body: { code: "D" }
  });
  assert.equal(outerUnlock.status, 200);
  assert.equal(outerUnlock.body.testRun.currentUnitKey, "u2");
  assert.deepEqual(outerUnlock.body.testRun.unlockedTestletKeys, ["t1"]);
  assert.deepEqual(Object.keys(outerUnlock.body.testRun.testletTimers ?? {}), [
    "[0]"
  ]);

  assert.equal((await save("u2", response("some", "complete"))).status, 200);
  const blockedByInnerCode = await save("u3");
  assert.equal(blockedByInnerCode.status, 409);
  assert.deepEqual(blockedByInnerCode.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);
  const innerUnlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, { status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${testRunId}/testlets/t2/unlock`, {
    method: "POST",
    body: { code: "d" }
  });
  assert.equal(innerUnlock.status, 200);
  assert.equal(innerUnlock.body.testRun.currentUnitKey, "u3");
  assert.deepEqual(innerUnlock.body.testRun.unlockedTestletKeys, ["t1", "t2"]);
  assert.deepEqual(Object.keys(innerUnlock.body.testRun.testletTimers ?? {}), [
    "[0]"
  ]);

  assert.equal((await save("u3", response("some", "none"))).status, 200);
  const blockedByInnerPresentation = await save("u4");
  assert.equal(blockedByInnerPresentation.status, 409);
  assert.deepEqual(blockedByInnerPresentation.body.details?.deniedReasons, [
    "presentation_incomplete"
  ]);
  assert.equal((await save("u3", response("complete", "none"))).status, 200);
  assert.equal((await save("u4")).status, 200);

  assert.equal((await save("u4", response("some", "none"))).status, 200);
  const blockedByRestoredRootCompleteness = await save("u5");
  assert.equal(blockedByRestoredRootCompleteness.status, 409);
  assert.deepEqual(
    blockedByRestoredRootCompleteness.body.details?.deniedReasons,
    ["response_incomplete"]
  );
  assert.equal((await save("u4", response("some", "complete"))).status, 200);
  const enteredFinalUnit = await save("u5");
  assert.equal(enteredFinalUnit.status, 200);
  assert.equal(enteredFinalUnit.body.testRun?.currentUnitKey, "u5");
  assert.deepEqual(Object.keys(enteredFinalUnit.body.testRun?.testletTimers ?? {}), [
    "[0]"
  ]);
});

test("original Testlet completeness restrictions override BookletConfig by dimension", async () => {
  const tenantKey = "integration-tenant-testlet-completeness";
  const workspaceKey = "integration-workspace-testlet-completeness";
  const bookletKey = "BOOKLET.TESTLET-COMPLETENESS";
  const firstUnitKey = "UNIT.OVERRIDE.1";
  const secondUnitKey = "UNIT.OVERRIDE.2";
  const globalFirstUnitKey = "UNIT.GLOBAL.1";
  const globalSecondUnitKey = "UNIT.GLOBAL.2";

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
      fileName: "booklet-testlet-completeness.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>${bookletKey}</Id>
            <Label>Testlet Completeness Booklet</Label>
          </Metadata>
          <BookletConfig>
            <Config key="force_presentation_complete">ALWAYS</Config>
            <Config key="force_response_complete">ON</Config>
          </BookletConfig>
          <Units>
            <Testlet id="outer-override" label="Outer Override">
              <Restrictions>
                <DenyNavigationOnIncomplete presentation="OFF" />
              </Restrictions>
              <Testlet id="inner-override" label="Inner Override">
                <Restrictions>
                  <DenyNavigationOnIncomplete response="ALWAYS" />
                </Restrictions>
                <Unit id="${firstUnitKey}" label="Override One" />
                <Unit id="${secondUnitKey}" label="Override Two" />
              </Testlet>
            </Testlet>
            <Testlet id="global-fallback" label="Global Fallback">
              <Unit id="${globalFirstUnitKey}" label="Global One" />
              <Unit id="${globalSecondUnitKey}" label="Global Two" />
            </Testlet>
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  const contentReleaseId = importResult.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);

  const contentRelease = await requestJson<{
    contentReleaseDetail: {
      contentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{
            testletEntries?: Array<{
              testletKey: string;
              restrictions?: {
                denyNavigationOnIncomplete?: {
                  presentation?: string;
                  response?: string;
                };
              };
            }>;
          }>;
        };
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}`
  );
  assert.deepEqual(
    contentRelease.body.contentReleaseDetail.contentRelease.runtimeSnapshot
      .bookletEntries[0]?.testletEntries?.map(testlet => [
        testlet.testletKey,
        testlet.restrictions?.denyNavigationOnIncomplete ?? null
      ]),
    [
      ["outer-override", { presentation: "off" }],
      ["inner-override", { response: "always" }],
      ["global-fallback", null]
    ]
  );

  const activated = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${contentReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activated.status, 200);
  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "testlet-completeness-participant"
    }
  });
  const participantSessionId = signIn.body.participantSession.participantSessionId;
  const resumed = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
    method: "POST",
    body: { bookletKey }
  });
  assert.equal(resumed.body.testRun.currentUnitKey, firstUnitKey);
  const testRunId = resumed.body.testRun.testRunId;
  const response = (
    presentationProgress: "some" | "complete",
    responseProgress: "none" | "some" | "complete"
  ) =>
    JSON.stringify({
      kind: "verona_unit_state",
      version: 1,
      unitState: { presentationProgress, responseProgress },
      playerState: {}
    });
  const save = (currentUnitKey: string, unitResponse?: string) =>
    requestJson<{
      testRun?: { currentUnitKey: string | null };
      error?: string;
      details?: { direction?: string; deniedReasons?: string[] };
    }>(`/api/v1/participant/test-runs/${testRunId}/save-progress`, {
      method: "POST",
      body: {
        currentUnitKey,
        status: "running",
        ...(unitResponse !== undefined ? { unitResponse } : {})
      }
    });
  const currentState = () =>
    requestJson<{
      currentRunState: {
        navigation: {
          backwardDeniedReasons: string[];
          forwardDeniedReasons: string[];
        };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);

  assert.equal(
    (await save(firstUnitKey, response("some", "none"))).status,
    200
  );
  assert.deepEqual(
    (await currentState()).body.currentRunState.navigation.forwardDeniedReasons,
    ["response_incomplete"]
  );
  const blockedOverrideForward = await save(secondUnitKey);
  assert.equal(blockedOverrideForward.status, 409);
  assert.deepEqual(blockedOverrideForward.body.details?.deniedReasons, [
    "response_incomplete"
  ]);

  assert.equal(
    (await save(firstUnitKey, response("some", "complete"))).status,
    200
  );
  assert.equal((await save(secondUnitKey)).status, 200);
  assert.equal(
    (await save(secondUnitKey, response("some", "some"))).status,
    200
  );
  const blockedOverrideBackward = await save(firstUnitKey);
  assert.equal(blockedOverrideBackward.status, 409);
  assert.equal(blockedOverrideBackward.body.details?.direction, "backward");
  assert.deepEqual(blockedOverrideBackward.body.details?.deniedReasons, [
    "response_incomplete"
  ]);

  assert.equal(
    (await save(secondUnitKey, response("some", "complete"))).status,
    200
  );
  assert.equal((await save(globalFirstUnitKey)).status, 200);
  assert.equal(
    (await save(globalFirstUnitKey, response("some", "none"))).status,
    200
  );
  const globalState = await currentState();
  assert.deepEqual(
    globalState.body.currentRunState.navigation.forwardDeniedReasons,
    ["presentation_incomplete", "response_incomplete"]
  );
  assert.deepEqual(
    globalState.body.currentRunState.navigation.backwardDeniedReasons,
    ["presentation_incomplete"]
  );
  const blockedGlobalForward = await save(globalSecondUnitKey);
  assert.equal(blockedGlobalForward.status, 409);
  assert.deepEqual(blockedGlobalForward.body.details?.deniedReasons, [
    "presentation_incomplete",
    "response_incomplete"
  ]);
  const monitorUnlock = await issueMonitorCommandAndExecute<{
    command: { testRun: { monitorNavigationUnlocked?: boolean } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: { commandType: "unlock_navigation", actorId: "policy-monitor" }
    }
  );
  assert.equal(monitorUnlock.status, 200);
  assert.equal(monitorUnlock.body.command.testRun.monitorNavigationUnlocked, true);
  assert.equal((await save(globalSecondUnitKey)).status, 200);
  assert.equal(
    (await save(globalSecondUnitKey, response("some", "none"))).status,
    200
  );
  const monitorLock = await issueMonitorCommandAndExecute<{
    command: { testRun: { monitorNavigationUnlocked?: boolean } };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${testRunId}/commands`,
    {
      method: "POST",
      body: { commandType: "lock_navigation", actorId: "policy-monitor" }
    }
  );
  assert.equal(monitorLock.status, 200);
  assert.equal(monitorLock.body.command.testRun.monitorNavigationUnlocked, false);
  const blockedAfterMonitorLock = await save(globalFirstUnitKey);
  assert.equal(blockedAfterMonitorLock.status, 409);
  assert.deepEqual(blockedAfterMonitorLock.body.details?.deniedReasons, [
    "presentation_incomplete"
  ]);
});

test("source document import composes IMS URI paths for ZIP unit content", () => checkZipUriComposition(integrationHttp));

test("source document import enriches ZIP units from nested IMS dependency files",
  () => checkZipDependencyContent(integrationHttp)
);

test("source document import reports invalid ZIP source documents", () => checkInvalidZip(integrationHttp));

test("source document import rejects inconsistent ZIP directory metadata",
  () => checkZipDirectoryIntegrity(integrationHttp)
);

test("source document import reports unreadable deflated ZIP manifest entries",
  () => checkUnreadableDeflate(integrationHttp)
);

test("source document import accepts ZIP data descriptor entries", () => checkDataDescriptors(integrationHttp));

test("source document import accepts bounded single-disk ZIP64 packages", () => checkZip64(integrationHttp));

test("source document import accepts ZIP comments containing EOCD signatures", () => checkZipComments(integrationHttp));

test("source document import resolves legacy CP437 ZIP file names", () => checkLegacyZipNames(integrationHttp));

test("source document import resolves ZIP Unicode path extra fields", () => checkUnicodePaths(integrationHttp));

test("source document import bounds oversized deflated ZIP manifest entries",
  () => checkOversizedManifest(integrationHttp)
);

test("source document import rejects ZIP XML integrity failures", () => checkXmlIntegrity(integrationHttp));

test("source document import rejects unsafe nested resource paths", () => checkNestedResourcePaths(integrationHttp));

test("source document import resolves IMS resource dependencies", () => checkImsDependencies(integrationHttp));

test("source document import resolves XML resource dependency aliases", () => checkXmlResourceAliases(integrationHttp));

test("participant sign-in requires tenant key for ambiguous workspace keys", async () => {
  const workspaceKey = "integration-shared-workspace-key";
  const firstTenantKey = "integration-tenant-shared-workspace-a";
  const secondTenantKey = "integration-tenant-shared-workspace-b";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: firstTenantKey, displayName: firstTenantKey }
  });
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: secondTenantKey, displayName: secondTenantKey }
  });
  await requestJson(`/api/v1/tenants/${firstTenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: "Shared A" }
  });
  await requestJson(`/api/v1/tenants/${secondTenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: "Shared B" }
  });

  for (const tenantKey of [firstTenantKey, secondTenantKey]) {
    const roster = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
      {
        method: "POST",
        body: {
          rosterText: [
            {
              loginKey: "ambiguous-short-link-student",
              groupKey: "group:ambiguous-short-link"
            },
            ...(tenantKey === firstTenantKey
              ? [
                  {
                    loginKey: "unique-short-link-student",
                    groupKey: "group:unique-short-link"
                  }
                ]
              : [])
          ]
        }
      }
    );
    assert.equal(roster.status, 201);
  }

  const ambiguousShortLinkSignIn = await requestJson<{
    error: string;
    details: { matchingWorkspaceCount: number };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { loginKey: "ambiguous-short-link-student" }
  });
  assert.equal(ambiguousShortLinkSignIn.status, 409);
  assert.equal(
    ambiguousShortLinkSignIn.body.error,
    "participant_login_ambiguous"
  );
  assert.equal(
    ambiguousShortLinkSignIn.body.details.matchingWorkspaceCount,
    2
  );

  const uniqueShortLinkSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { loginKey: "unique-short-link-student" }
    }
  );
  assert.equal(uniqueShortLinkSignIn.status, 409);
  assert.equal(
    uniqueShortLinkSignIn.body.error,
    "workspace_has_no_active_content_release"
  );

  const ambiguousSignIn = await requestJson<{
    error: string;
    details: {
      workspaceKey: string;
      matchingWorkspaceCount: number;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "ambiguous-student"
    }
  });

  assert.equal(ambiguousSignIn.status, 409);
  assert.equal(ambiguousSignIn.body.error, "participant_workspace_ambiguous");
  assert.equal(ambiguousSignIn.body.details.workspaceKey, workspaceKey);
  assert.equal(ambiguousSignIn.body.details.matchingWorkspaceCount, 2);

  const tenantScopedSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        tenantKey: secondTenantKey,
        workspaceKey,
        loginKey: "ambiguous-student"
      }
    }
  );

  assert.equal(tenantScopedSignIn.status, 409);
  assert.equal(
    tenantScopedSignIn.body.error,
    "workspace_has_no_active_content_release"
  );
});

test("participant sign-in reuses an open session for the active release", async () => {
  const tenantKey = "integration-tenant-session-reentry";
  const workspaceKey = "integration-workspace-session-reentry";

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
      fileName: "reentry.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:reentry\" label=\"Reentry\"><unit key=\"unit-reentry\" label=\"Reentry Unit\" /></booklet></assessment>"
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

  const blankSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        workspaceKey,
        loginKey: "   "
      }
    }
  );

  assert.equal(blankSignIn.status, 400);
  assert.equal(blankSignIn.body.error, "participant_login_key_required");

  const shortLinkUnknownSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        workspaceKey: "   ",
        loginKey: "reentry-student"
      }
    }
  );

  assert.equal(shortLinkUnknownSignIn.status, 401);
  assert.equal(
    shortLinkUnknownSignIn.body.error,
    "participant_login_invalid"
  );

  const invalidTenantSignIn = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        tenantKey: 123,
        workspaceKey,
        loginKey: "reentry-student"
      }
    }
  );

  assert.equal(invalidTenantSignIn.status, 400);
  assert.equal(invalidTenantSignIn.body.error, "participant_tenant_key_invalid");

  const firstSignIn = await requestJson<{
    participantSession: {
      participantSessionId: string;
      tenantId: string;
      workspaceId: string;
      loginKey: string;
      groupKey: string;
      status: string;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey: ` ${tenantKey} `,
      workspaceKey: ` ${workspaceKey} `,
      loginKey: " reentry-student ",
      groupKey: " group:custom-reentry "
    }
  });
  const secondSignIn = await requestJson<{
    participantSession: { participantSessionId: string; status: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "reentry-student",
      groupKey: "group:custom-reentry"
    }
  });

  assert.equal(secondSignIn.status, 200);
  assert.ok(firstSignIn.body.participantSession.tenantId);
  assert.ok(firstSignIn.body.participantSession.workspaceId);
  assert.equal(firstSignIn.body.participantSession.loginKey, "reentry-student");
  assert.equal(firstSignIn.body.participantSession.groupKey, "group:custom-reentry");
  assert.equal(
    secondSignIn.body.participantSession.participantSessionId,
    firstSignIn.body.participantSession.participantSessionId
  );
  assert.equal(secondSignIn.body.participantSession.status, "signed_in");

  await requestJson(
    `/api/v1/participant/sessions/${firstSignIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );

  const thirdSignIn = await requestJson<{
    participantSession: { participantSessionId: string; status: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "reentry-student",
      groupKey: "group:custom-reentry"
    }
  });

  assert.equal(
    thirdSignIn.body.participantSession.participantSessionId,
    firstSignIn.body.participantSession.participantSessionId
  );
  assert.equal(thirdSignIn.body.participantSession.status, "launched");

  const participantSessions = await requestJson<{
    items: Array<{ participantSession: { loginKey: string; groupKey: string } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-sessions`
  );

  assert.equal(participantSessions.status, 200);
  const reentrySession = participantSessions.body.items.find(
    item => item.participantSession.loginKey === "reentry-student"
  )?.participantSession;
  assert.equal(reentrySession?.groupKey, "group:custom-reentry");
  assert.equal(
    participantSessions.body.items.filter(
      item => item.participantSession.loginKey === "reentry-student"
    ).length,
    1
  );
});

test("original Testcenter execution modes govern sessions, persistence, restrictions, and monitoring", async () => {
  const tenantKey = "integration-tenant-execution-modes";
  const workspaceKey = "integration-workspace-execution-modes";
  const bookletKey = "BOOKLET.EXECUTION-MODES";
  const protectedTestletKey = "protected-testlet";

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
      fileName: "Booklet-execution-modes.xml",
      mediaType: "application/xml",
      sourceDocument: `
        <Booklet>
          <Metadata>
            <Id>${bookletKey}</Id>
            <Label>Execution Modes</Label>
          </Metadata>
          <BookletConfig>
            <Config key="force_response_complete">ON</Config>
          </BookletConfig>
          <States>
            <State id="route" label="Adaptive Route">
              <Option id="alternate" label="Alternate">
                <If><Value of="decision" from="UNIT.INTRO"/><Is equal="alternate"/></If>
              </Option>
              <Option id="basic" label="Basic" />
            </State>
          </States>
          <Units>
            <Testlet id="intro-testlet" label="Introduction Testlet">
              <Restrictions>
                <LockAfterLeaving confirm="false" scope="unit" />
              </Restrictions>
              <Unit id="UNIT.INTRO" label="Introduction" />
            </Testlet>
            <Testlet id="${protectedTestletKey}" label="Protected Testlet">
              <Restrictions>
                <CodeToEnter code="Mode-Code">Supervisor code</CodeToEnter>
                <TimeMax minutes="5" leave="forbidden" />
              </Restrictions>
              <Unit id="UNIT.PROTECTED" label="Protected Unit" />
            </Testlet>
            <Testlet id="basic-route" label="Basic Route">
              <Restrictions><Show if="route" is="basic" /></Restrictions>
              <Unit id="UNIT.BASIC" alias="basic-unit" label="Basic Unit" />
            </Testlet>
            <Testlet id="alternate-route" label="Alternate Route">
              <Restrictions><Show if="route" is="alternate" /></Restrictions>
              <Unit id="UNIT.ALTERNATE" alias="alternate-unit" label="Alternate Unit" />
            </Testlet>
            <Unit id="UNIT.FINISH" label="Finish" />
          </Units>
        </Booklet>
      `
    }
  });
  const importResult = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
    { method: "POST", body: { activatedByActorId: "execution-mode-test" } }
  );

  const roster = await requestJson<{
    items: Array<{ loginKey: string; executionMode?: string }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: [
        "<Testtakers>",
        '  <Group id="execution-mode-group">',
        `    <Login mode="run-demo" name="mode-demo"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-hot-return" name="mode-hot-return"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-hot-restart" name="mode-hot-restart"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-review" name="mode-review"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-trial" name="mode-trial"><Booklet>${bookletKey}</Booklet></Login>`,
        `    <Login mode="run-simulation" name="mode-simulation"><Booklet>${bookletKey}</Booklet></Login>`,
        "  </Group>",
        "</Testtakers>"
      ].join("\n")
    }
  });
  assert.equal(roster.status, 201);
  assert.deepEqual(
    roster.body.items.map(item => [item.loginKey, item.executionMode]),
    [
      ["mode-demo", "run-demo"],
      ["mode-hot-restart", "run-hot-restart"],
      ["mode-hot-return", "run-hot-return"],
      ["mode-review", "run-review"],
      ["mode-simulation", "run-simulation"],
      ["mode-trial", "run-trial"]
    ]
  );

  const start = async (loginKey: string) => {
    const signIn = await requestJson<{
      participantSession: {
        participantSessionId: string;
        executionMode?: string;
      };
    }>("/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey }
    });
    assert.equal(signIn.status, 200);
    const participantSessionId =
      signIn.body.participantSession.participantSessionId;
    const resumed = await requestJson<{
      testRun: {
        testRunId: string;
        executionMode?: string;
        currentUnitKey: string | null;
        unlockedTestletKeys?: string[];
        testletTimers?: Record<string, unknown>;
        unitResponses: Record<string, string>;
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/resume`, {
      method: "POST"
    });
    assert.equal(resumed.status, 200);
    const state = await requestJson<{
      currentRunState: {
        availableActions: string[];
        executionMode: {
          mode: string;
          monitorable: boolean;
          saveResponses: boolean;
          forceTimeRestrictions: boolean;
          forceNaviRestrictions: boolean;
          showCode: boolean;
          showTimeLeft: boolean;
          showUnitMenu: boolean;
          receiveRemoteCommands: boolean;
        };
        booklet: {
          policy: {
            navigation: { unitMenuEnabled: boolean };
            timing: { showTimeLeft: boolean };
          };
        };
        adaptiveStates: Array<{
          stateKey: string;
          optionKey: string;
          automaticOptionKey: string;
          overrideOptionKey: string | null;
        }>;
        bookletUnits: Array<{ unitKey: string }>;
        navigation: {
          backwardDeniedReasons: string[];
          forwardDeniedReasons: string[];
          backwardAdvisoryReasons: string[];
          forwardAdvisoryReasons: string[];
          nextTestletGate: {
            testletKey: string;
            displayLabel: string;
            prompt: string;
            visibleCode: string | null;
          } | null;
        };
      };
    }>(`/api/v1/participant/sessions/${participantSessionId}/current-state`);
    assert.equal(state.status, 200);
    assert.equal(
      state.body.currentRunState.executionMode.mode,
      signIn.body.participantSession.executionMode
    );
    assert.equal(
      resumed.body.testRun.executionMode,
      signIn.body.participantSession.executionMode
    );
    return {
      participantSessionId,
      testRunId: resumed.body.testRun.testRunId,
      testRun: resumed.body.testRun,
      currentRunState: state.body.currentRunState
    };
  };

  const demo = await start("mode-demo");
  assert.deepEqual(demo.currentRunState.executionMode, {
    mode: "run-demo",
    label: "Nur Ansicht (Demo)",
    alwaysNewSession: true,
    monitorable: false,
    canReview: false,
    saveResponses: false,
    forceTimeRestrictions: false,
    forceNaviRestrictions: false,
    showCode: true,
    showTimeLeft: false,
    showUnitMenu: false,
    receiveRemoteCommands: false,
    canChangeStateOptions: true
  });
  assert.deepEqual(demo.testRun.unlockedTestletKeys, []);
  const secondDemoEntry = await start("mode-demo");
  assert.notEqual(secondDemoEntry.participantSessionId, demo.participantSessionId);
  assert.notEqual(secondDemoEntry.testRunId, demo.testRunId);
  assert.deepEqual(secondDemoEntry.testRun.unitResponses, {});
  assert.deepEqual(demo.testRun.testletTimers, {});
  assert.deepEqual(demo.currentRunState.navigation.forwardDeniedReasons, [
    "testlet_code_required"
  ]);
  assert.deepEqual(demo.currentRunState.navigation.forwardAdvisoryReasons, [
    "response_incomplete"
  ]);
  assert.deepEqual(demo.currentRunState.navigation.nextTestletGate, {
    testletKey: protectedTestletKey,
    displayLabel: "Protected Testlet",
    prompt: "Supervisor code",
    visibleCode: "Mode-Code"
  });
  assert.equal(
    demo.currentRunState.availableActions.includes("change_state_options"),
    true
  );
  const blockedDemoNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(blockedDemoNavigation.status, 409);
  assert.equal(blockedDemoNavigation.body.error, "booklet_navigation_denied");
  assert.deepEqual(blockedDemoNavigation.body.details?.deniedReasons, [
    "testlet_code_required"
  ]);
  const unlockedDemo = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedDemo.status, 200);
  assert.deepEqual(unlockedDemo.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  assert.equal(unlockedDemo.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  const demoTimedNavigation = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(demoTimedNavigation.status, 200);
  assert.equal(demoTimedNavigation.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.equal(
    demoTimedNavigation.body.testRun.testletTimers?.[protectedTestletKey]
      ?.status,
    "running"
  );
  assert.equal(
    demoTimedNavigation.body.testRun.testletTimers?.[protectedTestletKey]
      ?.durationSeconds,
    300
  );
  assert.ok(
    demoTimedNavigation.body.testRun.testletTimers?.[protectedTestletKey]
      ?.expiresAt
  );
  const demoTimedState = await requestJson<{
    currentRunState: {
      activeTestletTimer: { testletKey: string; status: string } | null;
      executionMode: { forceTimeRestrictions: boolean };
      navigation: { forwardAdvisoryReasons: string[] };
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.deepEqual(demoTimedState.body.currentRunState.activeTestletTimer, {
    ...demoTimedState.body.currentRunState.activeTestletTimer,
    testletKey: protectedTestletKey,
    status: "running"
  });
  assert.equal(
    demoTimedState.body.currentRunState.executionMode.forceTimeRestrictions,
    false
  );
  assert.deepEqual(
    demoTimedState.body.currentRunState.navigation.forwardAdvisoryReasons,
    ["response_incomplete", "testlet_time_leave_forbidden"]
  );
  const demoLeftTimedBlock = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        {
          status: string;
          remainingSeconds: number;
          expiresAt: string | null;
        }
      >;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.INTRO", status: "running" }
  });
  assert.equal(demoLeftTimedBlock.status, 200);
  assert.equal(demoLeftTimedBlock.body.testRun.currentUnitKey, "UNIT.INTRO");
  const interruptedDemoTimer =
    demoLeftTimedBlock.body.testRun.testletTimers?.[protectedTestletKey];
  assert.equal(interruptedDemoTimer?.status, "paused");
  assert.equal(interruptedDemoTimer?.expiresAt, null);
  assert.ok(
    Number.isInteger(interruptedDemoTimer?.remainingSeconds) &&
      (interruptedDemoTimer?.remainingSeconds ?? 0) > 0 &&
      (interruptedDemoTimer?.remainingSeconds ?? 0) <= 300
  );
  const resumedDemoTimer = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        {
          status: string;
          remainingSeconds: number;
          expiresAt: string | null;
        }
      >;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(resumedDemoTimer.status, 200);
  assert.equal(resumedDemoTimer.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.equal(
    resumedDemoTimer.body.testRun.testletTimers?.[protectedTestletKey]?.status,
    "running"
  );
  assert.ok(
    resumedDemoTimer.body.testRun.testletTimers?.[protectedTestletKey]?.expiresAt
  );
  assert.equal(
    resumedDemoTimer.body.testRun.testletTimers?.[protectedTestletKey]
      ?.remainingSeconds,
    interruptedDemoTimer?.remainingSeconds
  );
  const demoStarterReturn = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
    };
    runtimeState: {
      runtimeStatus: string;
      availableAction: string;
      booklets: Array<{ status: string }>;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/return-to-starter`, {
    method: "POST",
    body: {
      responseUnitKey: "UNIT.PROTECTED",
      unitResponse: "Ephemeral demo response",
      transientUnitResponses: {
        "UNIT.PROTECTED": "Ephemeral demo response"
      }
    }
  });
  assert.equal(demoStarterReturn.status, 200);
  assert.equal(demoStarterReturn.body.testRun.testRunId, demo.testRunId);
  assert.equal(demoStarterReturn.body.testRun.status, "running");
  assert.equal(demoStarterReturn.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(demoStarterReturn.body.testRun.unitResponses, {});
  assert.deepEqual(demoStarterReturn.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(demoStarterReturn.body.testRun.testletTimers, {});
  assert.equal(demoStarterReturn.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(demoStarterReturn.body.runtimeState.availableAction, "resume");
  assert.deepEqual(
    demoStarterReturn.body.runtimeState.booklets.map(booklet => booklet.status),
    ["in_progress"]
  );
  const demoUnlockAfterStarterReturn = await requestJson(
    `/api/v1/participant/test-runs/${demo.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(demoUnlockAfterStarterReturn.status, 200);
  assert.equal(demo.currentRunState.adaptiveStates[0]?.stateKey, "route");
  assert.equal(demo.currentRunState.adaptiveStates[0]?.optionKey, "basic");
  assert.equal(
    demo.currentRunState.adaptiveStates[0]?.automaticOptionKey,
    "basic"
  );
  assert.equal(demo.currentRunState.adaptiveStates[0]?.overrideOptionKey, null);
  const invalidDemoRoute = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/adaptive-states/route`,
    { method: "POST", body: { optionKey: "unknown" } }
  );
  assert.equal(invalidDemoRoute.status, 400);
  assert.equal(
    invalidDemoRoute.body.error,
    "participant_adaptive_state_option_invalid"
  );
  const selectedDemoRoute = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      bookletStateOverrides: Record<string, string>;
    };
  }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/adaptive-states/route`,
    { method: "POST", body: { optionKey: "alternate" } }
  );
  assert.equal(selectedDemoRoute.status, 200);
  assert.deepEqual(selectedDemoRoute.body.testRun.bookletStates, {
    route: "alternate"
  });
  assert.deepEqual(selectedDemoRoute.body.testRun.bookletStateOverrides, {
    route: "alternate"
  });
  const savedDemoProgress = await requestJson<{
    testRun: {
      bookletStates: Record<string, string>;
      bookletStateOverrides: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.INTRO",
      unitResponse: "automatic evaluation must not replace the override",
      status: "running"
    }
  });
  assert.deepEqual(savedDemoProgress.body.testRun.bookletStates, {
    route: "alternate"
  });
  assert.deepEqual(savedDemoProgress.body.testRun.bookletStateOverrides, {
    route: "alternate"
  });
  const selectedDemoState = await requestJson<{
    currentRunState: {
      adaptiveStates: Array<{
        optionKey: string;
        automaticOptionKey: string;
        overrideOptionKey: string | null;
      }>;
      bookletUnits: Array<{ unitKey: string }>;
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.equal(
    selectedDemoState.body.currentRunState.adaptiveStates[0]?.optionKey,
    "alternate"
  );
  assert.equal(
    selectedDemoState.body.currentRunState.adaptiveStates[0]?.automaticOptionKey,
    "basic"
  );
  assert.equal(
    selectedDemoState.body.currentRunState.adaptiveStates[0]?.overrideOptionKey,
    "alternate"
  );
  assert.equal(
    selectedDemoState.body.currentRunState.bookletUnits.some(
      unit => unit.unitKey === "alternate-unit"
    ),
    true
  );
  assert.equal(
    selectedDemoState.body.currentRunState.bookletUnits.some(
      unit => unit.unitKey === "basic-unit"
    ),
    false
  );
  const navigatedDemo = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      bookletStateOverrides: Record<string, string>;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "alternate-unit", status: "running" }
  });
  assert.equal(navigatedDemo.status, 200);
  assert.equal(navigatedDemo.body.testRun.currentUnitKey, "alternate-unit");
  const reopenedDemo = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStateOverrides: Record<string, string>;
      unitResponses: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/resume`, {
    method: "POST"
  });
  assert.equal(reopenedDemo.status, 200);
  assert.equal(reopenedDemo.body.testRun.testRunId, demo.testRunId);
  assert.equal(reopenedDemo.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(reopenedDemo.body.testRun.bookletStateOverrides, {
    route: "alternate"
  });
  assert.deepEqual(reopenedDemo.body.testRun.unitResponses, {});
  assert.deepEqual(reopenedDemo.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(reopenedDemo.body.testRun.testletTimers, {});
  const reopenedDemoState = await requestJson<{
    currentRunState: {
      navigation: {
        forwardDeniedReasons: string[];
        nextTestletGate: { visibleCode: string | null } | null;
      };
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.deepEqual(
    reopenedDemoState.body.currentRunState.navigation.forwardDeniedReasons,
    ["testlet_code_required"]
  );
  assert.equal(
    reopenedDemoState.body.currentRunState.navigation.nextTestletGate?.visibleCode,
    "Mode-Code"
  );
  const reopenedDemoUnlock = await requestJson(
    `/api/v1/participant/test-runs/${demo.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(reopenedDemoUnlock.status, 200);
  const demoAtFinish = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(demoAtFinish.status, 200);
  assert.equal(demoAtFinish.body.testRun.currentUnitKey, "UNIT.FINISH");
  const completedDemo = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      completedAt: string | null;
    };
  }>(`/api/v1/participant/test-runs/${demo.testRunId}/complete`, {
    method: "POST"
  });
  assert.equal(completedDemo.status, 200);
  assert.equal(completedDemo.body.testRun.testRunId, demo.testRunId);
  assert.equal(completedDemo.body.testRun.status, "completed");
  assert.equal(completedDemo.body.testRun.currentUnitKey, null);
  assert.deepEqual(completedDemo.body.testRun.unitResponses, {});
  assert.ok(completedDemo.body.testRun.completedAt);
  const demoAfterCompletion = await requestJson<{
    currentRunState: {
      participantSession: { status: string };
      testRun: {
        testRunId: string;
        status: string;
        currentUnitKey: string | null;
        completedAt: string | null;
        unitResponses: Record<string, string>;
        unlockedTestletKeys?: string[];
        testletTimers?: Record<string, unknown>;
        lockedTestletKeys?: string[];
        lockedUnitKeys?: string[];
      };
      booklets: Array<{ status: string }>;
      availableActions: string[];
    };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/current-state`);
  assert.equal(demoAfterCompletion.status, 200);
  assert.equal(demoAfterCompletion.body.currentRunState.participantSession.status, "launched");
  assert.equal(demoAfterCompletion.body.currentRunState.testRun.testRunId, demo.testRunId);
  assert.equal(demoAfterCompletion.body.currentRunState.testRun.status, "running");
  assert.equal(
    demoAfterCompletion.body.currentRunState.testRun.currentUnitKey,
    "UNIT.INTRO"
  );
  assert.equal(demoAfterCompletion.body.currentRunState.testRun.completedAt, null);
  assert.deepEqual(demoAfterCompletion.body.currentRunState.testRun.unitResponses, {});
  assert.deepEqual(
    demoAfterCompletion.body.currentRunState.testRun.unlockedTestletKeys,
    []
  );
  assert.deepEqual(demoAfterCompletion.body.currentRunState.testRun.testletTimers, {});
  assert.deepEqual(
    demoAfterCompletion.body.currentRunState.testRun.lockedTestletKeys,
    []
  );
  assert.deepEqual(demoAfterCompletion.body.currentRunState.testRun.lockedUnitKeys, []);
  assert.deepEqual(
    demoAfterCompletion.body.currentRunState.booklets.map(booklet => booklet.status),
    ["in_progress"]
  );
  assert.equal(
    demoAfterCompletion.body.currentRunState.availableActions.includes("save_progress"),
    true
  );
  const rerunDemo = await requestJson<{
    testRun: { testRunId: string; status: string; currentUnitKey: string | null };
  }>(`/api/v1/participant/sessions/${demo.participantSessionId}/resume`, {
    method: "POST"
  });
  assert.equal(rerunDemo.status, 200);
  assert.equal(rerunDemo.body.testRun.testRunId, demo.testRunId);
  assert.equal(rerunDemo.body.testRun.status, "running");
  assert.equal(rerunDemo.body.testRun.currentUnitKey, "UNIT.INTRO");

  const review = await start("mode-review");
  assert.equal(review.currentRunState.executionMode.saveResponses, false);
  assert.equal(review.currentRunState.executionMode.forceNaviRestrictions, false);
  assert.equal(review.currentRunState.executionMode.forceTimeRestrictions, false);
  assert.equal(review.currentRunState.executionMode.showCode, true);
  assert.equal(
    review.currentRunState.booklet.policy.navigation.unitMenuEnabled,
    true
  );
  assert.equal(review.currentRunState.booklet.policy.timing.showTimeLeft, true);
  assert.deepEqual(review.testRun.unlockedTestletKeys, []);
  assert.deepEqual(review.testRun.testletTimers, {});
  assert.deepEqual(review.currentRunState.navigation.forwardDeniedReasons, [
    "testlet_code_required"
  ]);
  assert.deepEqual(review.currentRunState.navigation.forwardAdvisoryReasons, [
    "response_incomplete"
  ]);
  assert.equal(
    review.currentRunState.navigation.nextTestletGate?.visibleCode,
    "Mode-Code"
  );
  const unlockedReview = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${review.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedReview.status, 200);
  assert.deepEqual(unlockedReview.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  assert.equal(review.currentRunState.availableActions.includes("review"), true);
  assert.equal(
    review.currentRunState.availableActions.includes("change_state_options"),
    true
  );
  const emptyParticipantReviewCsv = await requestText(
    `/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(emptyParticipantReviewCsv.status, 204);
  assert.equal(emptyParticipantReviewCsv.cacheControl, "private, no-store");
  assert.equal(emptyParticipantReviewCsv.body, "");
  const negotiatedReviewPath = `/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews`;
  const emptyReviewJson = await requestJson<unknown[]>(negotiatedReviewPath, {
    headers: { accept: "application/xml, APPLICATION/JSON; charset=utf-8, text/csv" }
  });
  assert.equal(emptyReviewJson.status, 200);
  assert.deepEqual(emptyReviewJson.body, []);
  const emptyReviewDefault = await requestText(negotiatedReviewPath, {
    headers: { accept: "text/html, */*;q=0.8" }
  });
  assert.equal(emptyReviewDefault.status, 204);
  assert.equal(emptyReviewDefault.cacheControl, "private, no-store");
  const emptyReviewJsonDownload = await requestText(negotiatedReviewPath, {
    headers: { accept: "application/json" }
  });
  assert.equal(emptyReviewJsonDownload.status, 200);
  assert.equal(emptyReviewJsonDownload.body.trim(), "[]");
  assert.equal(emptyReviewJsonDownload.cacheControl, "private, no-store");
  const invalidParticipantReviewPriority = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${review.testRunId}/reviews`,
    {
      method: "POST",
      body: { priority: 4, categories: ["tech"], comment: "Invalid priority" }
    }
  );
  assert.equal(invalidParticipantReviewPriority.status, 400);
  assert.equal(
    invalidParticipantReviewPriority.body.error,
    "review_priority_invalid"
  );
  const createdParticipantReview = await requestJson<{
    review: {
      reviewId: string;
      testRunId: string;
      participantSessionId: string;
      unitKey: string | null;
      originalUnitId: string | null;
      page: number | null;
      pageLabel: string | null;
      userAgent: string | null;
      reviewerId: string;
      category: string;
      categories: string[];
      priority: number;
      comment: string;
    };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`, {
    method: "POST",
    headers: { "user-agent": "participant-review-agent/1.0" },
    body: {
      unitKey: "basic-unit",
      page: 2,
      pageLabel: "Task 2b",
      reviewerId: "Mode Reviewer",
      categories: ["tech", "content"],
      priority: 1,
      comment: "Participant-authored review"
    }
  });
  assert.equal(createdParticipantReview.status, 201);
  assert.equal(createdParticipantReview.body.review.testRunId, review.testRunId);
  assert.equal(
    createdParticipantReview.body.review.participantSessionId,
    review.participantSessionId
  );
  assert.equal(createdParticipantReview.body.review.unitKey, "basic-unit");
  assert.equal(
    createdParticipantReview.body.review.originalUnitId,
    "UNIT.BASIC"
  );
  assert.equal(createdParticipantReview.body.review.page, 2);
  assert.equal(createdParticipantReview.body.review.pageLabel, "Task 2b");
  assert.equal(
    createdParticipantReview.body.review.userAgent,
    "participant-review-agent/1.0"
  );
  assert.equal(createdParticipantReview.body.review.category, "tech content");
  assert.deepEqual(createdParticipantReview.body.review.categories, [
    "tech",
    "content"
  ]);
  assert.equal(createdParticipantReview.body.review.priority, 1);
  const participantReviews = await requestJson<{
    items: Array<{
      reviewId: string;
      priority: number;
      categories: string[];
      page: number | null;
      pageLabel: string | null;
      originalUnitId: string | null;
      userAgent: string | null;
      comment: string;
    }>;
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`);
  assert.deepEqual(
    participantReviews.body.items.map(item => [
      item.reviewId,
      item.priority,
      item.categories,
      item.page,
      item.pageLabel,
      item.originalUnitId,
      item.userAgent,
      item.comment
    ]),
    [
      [
        createdParticipantReview.body.review.reviewId,
        1,
        ["tech", "content"],
        2,
        "Task 2b",
        "UNIT.BASIC",
        "participant-review-agent/1.0",
        "Participant-authored review"
      ]
    ]
  );
  const updatedParticipantReview = await requestJson<{
    review: {
      unitKey: string | null;
      page: number | null;
      pageLabel: string | null;
      originalUnitId: string | null;
      userAgent: string | null;
      category: string;
      categories: string[];
      priority: number;
      comment: string;
    };
  }>(
    `/api/v1/participant/test-runs/${review.testRunId}/reviews/${createdParticipantReview.body.review.reviewId}`,
    {
      method: "PATCH",
      body: {
        unitKey: null,
        categories: ["content", "design"],
        priority: 2,
        comment: "Updated participant-authored review"
      }
    }
  );
  assert.equal(updatedParticipantReview.status, 200);
  assert.equal(updatedParticipantReview.body.review.unitKey, null);
  assert.equal(updatedParticipantReview.body.review.page, null);
  assert.equal(updatedParticipantReview.body.review.pageLabel, null);
  assert.equal(
    updatedParticipantReview.body.review.originalUnitId,
    "UNIT.BASIC"
  );
  assert.equal(
    updatedParticipantReview.body.review.userAgent,
    "participant-review-agent/1.0"
  );
  assert.equal(updatedParticipantReview.body.review.category, "content design");
  assert.deepEqual(updatedParticipantReview.body.review.categories, [
    "content",
    "design"
  ]);
  assert.equal(updatedParticipantReview.body.review.priority, 2);
  assert.equal(
    updatedParticipantReview.body.review.comment,
    "Updated participant-authored review"
  );
  const deletedParticipantReview = await requestJson<{
    deletedReviewId: string;
  }>(
    `/api/v1/participant/test-runs/${review.testRunId}/reviews/${createdParticipantReview.body.review.reviewId}`,
    { method: "DELETE" }
  );
  assert.equal(deletedParticipantReview.status, 200);
  assert.equal(
    deletedParticipantReview.body.deletedReviewId,
    createdParticipantReview.body.review.reviewId
  );
  const deniedDemoReview = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${demo.testRunId}/reviews`,
    {
      method: "POST",
      body: { category: "general", comment: "Must be rejected" }
    }
  );
  assert.equal(deniedDemoReview.status, 403);
  assert.equal(deniedDemoReview.body.error, "participant_review_not_allowed");
  const deniedDemoReviewCsv = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${demo.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(deniedDemoReviewCsv.status, 403);
  assert.equal(deniedDemoReviewCsv.body.error, "participant_review_not_allowed");
  const reviewSave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      testletTimers?: Record<string, unknown>;
    };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.FINISH",
      unitResponse: "Review response must remain ephemeral",
      status: "running",
      logs: [
        {
          unitKey: "UNIT.INTRO",
          entries: [
            { key: "PLAYER_EVENT", timeStamp: 1_700_000_000_000, content: "review" }
          ]
        }
      ]
    }
  });
  assert.equal(reviewSave.status, 200);
  assert.equal(reviewSave.body.testRun.currentUnitKey, "UNIT.FINISH");
  assert.deepEqual(reviewSave.body.testRun.unitResponses, {});
  assert.equal(
    Object.keys(reviewSave.body.testRun.testletTimers ?? {}).includes(
      protectedTestletKey
    ),
    true
  );
  const retainedReview = await requestJson<{
    review: { reviewId: string };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`, {
    method: "POST",
    body: { category: "general", comment: "Retained across review re-entry" }
  });
  assert.equal(retainedReview.status, 201);
  const reopenedReview = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
    };
    runtimeState: { runtimeStatus: string; availableAction: string };
  }>(`/api/v1/participant/test-runs/${review.testRunId}/return-to-starter`, {
    method: "POST",
    body: {
      responseUnitKey: "UNIT.FINISH",
      unitResponse: "Review response must remain ephemeral",
      transientUnitResponses: {
        "UNIT.FINISH": "Review response must remain ephemeral"
      }
    }
  });
  assert.equal(reopenedReview.status, 200);
  assert.equal(reopenedReview.body.testRun.testRunId, review.testRunId);
  assert.equal(reopenedReview.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(reopenedReview.body.testRun.unitResponses, {});
  assert.deepEqual(reopenedReview.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(reopenedReview.body.testRun.testletTimers, {});
  assert.equal(reopenedReview.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(reopenedReview.body.runtimeState.availableAction, "resume");
  const reviewsAfterReentry = await requestJson<{
    items: Array<{ reviewId: string; comment: string }>;
  }>(`/api/v1/participant/test-runs/${review.testRunId}/reviews`);
  assert.deepEqual(
    reviewsAfterReentry.body.items.map(item => [item.reviewId, item.comment]),
    [[retainedReview.body.review.reviewId, "Retained across review re-entry"]]
  );
  const reviewLogs = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${review.testRunId}`
  );
  assert.deepEqual(reviewLogs.body.items, []);
  const reviewOpenRuns = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${review.testRunId}`
  );
  assert.deepEqual(reviewOpenRuns.body.items, []);
  const rejectedReviewCommand = await issueMonitorCommandAndExecute<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${review.testRunId}/commands`,
    { method: "POST", body: { commandType: "pause", actorId: "mode-monitor" } }
  );
  assert.equal(rejectedReviewCommand.status, 409);
  assert.equal(
    rejectedReviewCommand.body.error,
    "monitor_run_commands_disabled"
  );

  const trial = await start("mode-trial");
  assert.equal(trial.currentRunState.executionMode.monitorable, true);
  assert.equal(trial.currentRunState.executionMode.saveResponses, true);
  assert.equal(trial.currentRunState.executionMode.forceNaviRestrictions, false);
  assert.equal(trial.currentRunState.executionMode.forceTimeRestrictions, false);
  assert.equal(trial.currentRunState.executionMode.receiveRemoteCommands, false);
  assert.equal(trial.currentRunState.availableActions.includes("review"), true);
  assert.equal(
    trial.currentRunState.availableActions.includes("change_state_options"),
    true
  );
  assert.equal(
    trial.currentRunState.booklet.policy.navigation.unitMenuEnabled,
    true
  );
  assert.equal(trial.currentRunState.booklet.policy.timing.showTimeLeft, true);
  assert.deepEqual(trial.currentRunState.navigation.forwardDeniedReasons, [
    "testlet_code_required"
  ]);
  assert.deepEqual(trial.currentRunState.navigation.forwardAdvisoryReasons, [
    "response_incomplete"
  ]);
  assert.equal(
    trial.currentRunState.navigation.nextTestletGate?.visibleCode,
    "Mode-Code"
  );
  const unlockedTrial = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${trial.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedTrial.status, 200);
  assert.deepEqual(unlockedTrial.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  const trialSave = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      testletTimers?: Record<
        string,
        { status: string; durationSeconds: number }
      >;
    };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.PROTECTED",
      unitResponse: "Trial response is durable",
      status: "running"
    }
  });
  assert.equal(trialSave.status, 200);
  assert.equal(
    trialSave.body.testRun.unitResponses["UNIT.PROTECTED"],
    "Trial response is durable"
  );
  assert.equal(
    trialSave.body.testRun.testletTimers?.[protectedTestletKey]?.status,
    "running"
  );
  assert.equal(
    trialSave.body.testRun.testletTimers?.[protectedTestletKey]
      ?.durationSeconds,
    300
  );
  const interruptedTrialTimer = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  const pausedTrialTimer =
    interruptedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey];
  assert.equal(interruptedTrialTimer.body.testRun.currentUnitKey, "UNIT.FINISH");
  assert.equal(pausedTrialTimer?.status, "paused");
  assert.equal(pausedTrialTimer?.expiresAt, null);
  assert.ok((pausedTrialTimer?.remainingSeconds ?? 0) > 0);
  const resumedTrialTimer = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      testletTimers?: Record<
        string,
        { status: string; remainingSeconds: number; expiresAt: string | null }
      >;
    };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.PROTECTED", status: "running" }
  });
  assert.equal(resumedTrialTimer.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  assert.equal(
    resumedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey]?.status,
    "running"
  );
  assert.equal(
    resumedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey]
      ?.remainingSeconds,
    pausedTrialTimer?.remainingSeconds
  );
  assert.ok(
    resumedTrialTimer.body.testRun.testletTimers?.[protectedTestletKey]
      ?.expiresAt
  );
  const trialReview = await requestJson<{
    review: { reviewId: string; testRunId: string; reviewerId: string };
  }>(`/api/v1/participant/test-runs/${trial.testRunId}/reviews`, {
    method: "POST",
    body: {
      category: "general",
      comment: "Trial participant review"
    }
  });
  assert.equal(trialReview.status, 201);
  assert.equal(trialReview.body.review.testRunId, trial.testRunId);
  assert.equal(trialReview.body.review.reviewerId, "mode-trial");
  const reviewParticipantCsv = await requestText(
    `/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(reviewParticipantCsv.status, 200);
  assert.equal(reviewParticipantCsv.cacheControl, "private, no-store");
  assert.match(reviewParticipantCsv.contentType ?? "", /^text\/csv/);
  assert.match(reviewParticipantCsv.body, /^"groupname";"loginname";"code";/);
  assert.match(reviewParticipantCsv.body, /category_general/);
  assert.match(reviewParticipantCsv.body, /"mode-review"/);
  assert.match(reviewParticipantCsv.body, /"Retained across review re-entry"/);
  assert.doesNotMatch(reviewParticipantCsv.body, /"mode-trial"/);
  assert.doesNotMatch(reviewParticipantCsv.body, /"Trial participant review"/);
  const negotiatedReviewJson = await requestJson<Array<Record<string, unknown>>>(negotiatedReviewPath, {
    headers: { accept: "application/json; charset=utf-8, text/csv" }
  });
  assert.equal(negotiatedReviewJson.status, 200);
  assert.ok(negotiatedReviewJson.body.length > 0);
  assert.equal(negotiatedReviewJson.body.every(row => row.loginname === "mode-review"), true);
  assert.equal(negotiatedReviewJson.body.some(row => row.entry === "Retained across review re-entry"), true);
  assert.equal(negotiatedReviewJson.body.some(row => row.entry === "Trial participant review"), false);
  assert.equal(negotiatedReviewJson.body.every(row => typeof row.category_general === "boolean"), true);
  for (const accept of ["TEXT/CSV;charset=utf-8, application/json", "application/xml, text/csv", "*/*"]) {
    const negotiatedCsv = await requestText(negotiatedReviewPath, { headers: { accept } });
    assert.equal(negotiatedCsv.status, 200);
    assert.equal(negotiatedCsv.cacheControl, "private, no-store");
    assert.equal(negotiatedCsv.body, reviewParticipantCsv.body);
    assert.match(negotiatedCsv.contentType ?? "", /^text\/csv/);
  }
  const fixedCsv = await requestText(`/api/v1/participant/sessions/${review.participantSessionId}/exports/reviews.csv`, {
    headers: { accept: "application/json" }
  });
  assert.equal(fixedCsv.body, reviewParticipantCsv.body, "Explicit .csv downloads retain their existing contract.");
  const deniedDemoJson = await requestJson<{ error: string }>(
    `/api/v1/participant/sessions/${demo.participantSessionId}/exports/reviews`, {
      headers: { accept: "application/json" }
    }
  );
  assert.equal(deniedDemoJson.status, 403);
  assert.equal(deniedDemoJson.body.error, "participant_review_not_allowed");
  const trialParticipantCsv = await requestText(
    `/api/v1/participant/sessions/${trial.participantSessionId}/exports/reviews.csv`
  );
  assert.equal(trialParticipantCsv.status, 200);
  assert.match(trialParticipantCsv.body, /"mode-trial"/);
  assert.match(trialParticipantCsv.body, /"Trial participant review"/);
  assert.doesNotMatch(trialParticipantCsv.body, /"mode-review"/);
  assert.doesNotMatch(
    trialParticipantCsv.body,
    /"Retained across review re-entry"/
  );
  const trialOpenRuns = await requestJson<{
    items: Array<{ testRunId: string; executionMode: string }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs?testRunId=${trial.testRunId}`
  );
  assert.deepEqual(
    trialOpenRuns.body.items.map(item => [item.testRunId, item.executionMode]),
    [[trial.testRunId, "run-trial"]]
  );
  const rejectedTrialCommand = await issueMonitorCommandAndExecute<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${trial.testRunId}/commands`,
    { method: "POST", body: { commandType: "pause", actorId: "mode-monitor" } }
  );
  assert.equal(rejectedTrialCommand.status, 409);
  assert.equal(rejectedTrialCommand.body.error, "monitor_run_commands_disabled");

  const simulation = await start("mode-simulation");
  assert.equal(simulation.currentRunState.executionMode.saveResponses, false);
  assert.equal(simulation.currentRunState.executionMode.forceNaviRestrictions, true);
  assert.equal(simulation.currentRunState.executionMode.forceTimeRestrictions, true);
  assert.equal(simulation.currentRunState.executionMode.showCode, false);
  assert.deepEqual(simulation.testRun.unlockedTestletKeys, []);
  assert.equal(
    simulation.currentRunState.navigation.nextTestletGate?.visibleCode,
    null
  );
  const blockedSimulationNavigation = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(`/api/v1/participant/test-runs/${simulation.testRunId}/save-progress`, {
    method: "POST",
    body: { currentUnitKey: "UNIT.FINISH", status: "running" }
  });
  assert.equal(blockedSimulationNavigation.status, 409);
  assert.equal(
    blockedSimulationNavigation.body.error,
    "booklet_navigation_denied"
  );
  assert.deepEqual(blockedSimulationNavigation.body.details?.deniedReasons, [
    "response_incomplete",
    "testlet_code_required"
  ]);
  const unlockedSimulation = await requestJson<{
    testRun: { unlockedTestletKeys: string[]; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${simulation.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedSimulation.status, 200);
  assert.deepEqual(unlockedSimulation.body.testRun.unlockedTestletKeys, [
    protectedTestletKey
  ]);
  assert.equal(unlockedSimulation.body.testRun.currentUnitKey, "UNIT.INTRO");
  const transientSimulationResponse = JSON.stringify({
    kind: "verona_unit_state",
    version: 1,
    unitState: {
      unitStateDataType: "iqb-standard@1.0",
      dataParts: {
        responses: JSON.stringify([
          {
            id: "decision",
            status: "VALUE_CHANGED",
            value: "alternate"
          }
        ])
      },
      presentationProgress: "complete",
      responseProgress: "complete"
    }
  });
  const transientSimulationNavigation = await requestJson<{
    testRun: {
      currentUnitKey: string | null;
      unitResponses: Record<string, string>;
      bookletStates?: Record<string, string>;
      testletTimers?: Record<string, unknown>;
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/test-runs/${simulation.testRunId}/save-progress`, {
    method: "POST",
    body: {
      currentUnitKey: "UNIT.PROTECTED",
      responseUnitKey: "UNIT.INTRO",
      unitResponse: transientSimulationResponse,
      transientUnitResponses: {
        "UNIT.INTRO": transientSimulationResponse
      },
      status: "running"
    }
  });
  assert.equal(transientSimulationNavigation.status, 200);
  assert.equal(
    transientSimulationNavigation.body.testRun.currentUnitKey,
    "UNIT.PROTECTED"
  );
  assert.deepEqual(transientSimulationNavigation.body.testRun.unitResponses, {});
  assert.deepEqual(transientSimulationNavigation.body.testRun.bookletStates, {
    route: "alternate"
  });
  assert.equal(
    transientSimulationNavigation.body.testRun.testletTimers?.[
      protectedTestletKey
    ] != null,
    true
  );
  assert.deepEqual(
    transientSimulationNavigation.body.testRun.lockedUnitKeys,
    ["UNIT.INTRO"]
  );
  const simulationLogs = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/test-logs?testRunId=${simulation.testRunId}`
  );
  assert.deepEqual(simulationLogs.body.items, []);
  const reopenedSimulation = await requestJson<{
    testRun: {
      testRunId: string;
      currentUnitKey: string | null;
      bookletStates?: Record<string, string>;
      unlockedTestletKeys?: string[];
      testletTimers?: Record<string, unknown>;
      lockedTestletKeys?: string[];
      lockedUnitKeys?: string[];
    };
  }>(`/api/v1/participant/sessions/${simulation.participantSessionId}/resume`, {
    method: "POST"
  });
  assert.equal(reopenedSimulation.status, 200);
  assert.equal(reopenedSimulation.body.testRun.testRunId, simulation.testRunId);
  assert.equal(reopenedSimulation.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.deepEqual(reopenedSimulation.body.testRun.bookletStates, {
    route: "basic"
  });
  assert.deepEqual(reopenedSimulation.body.testRun.unlockedTestletKeys, []);
  assert.deepEqual(reopenedSimulation.body.testRun.testletTimers, {});
  assert.deepEqual(reopenedSimulation.body.testRun.lockedTestletKeys, []);
  assert.deepEqual(reopenedSimulation.body.testRun.lockedUnitKeys, []);

  const hotReturnFirst = await requestJson<{
    participantSession: { participantSessionId: string; executionMode?: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "mode-hot-return" }
  });
  const hotReturnSecond = await requestJson<typeof hotReturnFirst.body>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey: "mode-hot-return" }
    }
  );
  assert.equal(hotReturnFirst.body.participantSession.executionMode, "run-hot-return");
  assert.equal(
    hotReturnSecond.body.participantSession.participantSessionId,
    hotReturnFirst.body.participantSession.participantSessionId
  );

  const hotRestartFirst = await requestJson<{
    participantSession: { participantSessionId: string; executionMode?: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "mode-hot-restart" }
  });
  const hotRestartSecond = await requestJson<typeof hotRestartFirst.body>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: { tenantKey, workspaceKey, loginKey: "mode-hot-restart" }
    }
  );
  assert.equal(
    hotRestartFirst.body.participantSession.executionMode,
    "run-hot-restart"
  );
  assert.notEqual(
    hotRestartSecond.body.participantSession.participantSessionId,
    hotRestartFirst.body.participantSession.participantSessionId
  );

  const studyMonitorMatrix = await requestJson<{
    studyMonitorParticipantMatrix: { rows: Array<{ loginKey: string }> };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/participants`
  );
  assert.equal(studyMonitorMatrix.status, 200);
  assert.deepEqual(
    [
      ...new Set(
        studyMonitorMatrix.body.studyMonitorParticipantMatrix.rows.map(
          row => row.loginKey
        )
      )
    ].sort(),
    ["mode-hot-restart", "mode-hot-return", "mode-trial"]
  );

  const hiddenReviewParticipant = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/participants/mode-review`
  );
  assert.equal(hiddenReviewParticipant.status, 404);
  assert.equal(
    hiddenReviewParticipant.body.error,
    "study_monitor_participant_not_found"
  );

  const studyMonitorGroup = await requestJson<{
    studyMonitorGroup: {
      rosterEntries: Array<{ loginKey: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/groups/execution-mode-group`
  );
  assert.deepEqual(
    studyMonitorGroup.body.studyMonitorGroup.rosterEntries.map(
      rosterEntry => rosterEntry.loginKey
    ),
    ["mode-hot-restart", "mode-hot-return", "mode-trial"]
  );

  const studyMonitorBooklet = await requestJson<{
    studyMonitorBooklet: {
      rosterEntries: Array<{ loginKey: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/booklets/${bookletKey}`
  );
  assert.deepEqual(
    studyMonitorBooklet.body.studyMonitorBooklet.rosterEntries.map(
      rosterEntry => rosterEntry.loginKey
    ),
    ["mode-hot-restart", "mode-hot-return", "mode-trial"]
  );

  const studyMonitorUnit = await requestJson<{
    studyMonitorUnit: {
      rosterEntries: Array<{ loginKey: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/units/UNIT.INTRO`
  );
  assert.deepEqual(
    studyMonitorUnit.body.studyMonitorUnit.rosterEntries.map(
      rosterEntry => rosterEntry.loginKey
    ),
    ["mode-hot-restart", "mode-hot-return"]
  );

  const hiddenReviewRun = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${review.testRunId}`
  );
  assert.equal(hiddenReviewRun.status, 404);
  assert.equal(hiddenReviewRun.body.error, "study_monitor_run_not_found");
  const visibleTrialRun = await requestJson<{
    studyMonitorRun: {
      reviewCount: number;
      testRun: { testRunId: string; executionMode?: string };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/study-monitor/runs/${trial.testRunId}`
  );
  assert.equal(visibleTrialRun.status, 200);
  assert.equal(
    visibleTrialRun.body.studyMonitorRun.testRun.executionMode,
    "run-trial"
  );
  assert.equal(visibleTrialRun.body.studyMonitorRun.reviewCount, 1);

  const hotReturnRun = await requestJson<{
    testRun: { testRunId: string; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/sessions/${hotReturnFirst.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );
  const hotReturnStarter = await requestJson<{
    testRun: {
      testRunId: string;
      status: string;
      currentUnitKey: string | null;
      completedAt: string | null;
      lockedUnitKeys?: string[];
    };
    runtimeState: {
      runtimeStatus: string;
      availableAction: string;
      booklets: Array<{ status: string }>;
    };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} }
  );
  assert.equal(hotReturnStarter.status, 200);
  assert.equal(
    hotReturnStarter.body.testRun.testRunId,
    hotReturnRun.body.testRun.testRunId
  );
  assert.equal(hotReturnStarter.body.testRun.status, "paused");
  assert.equal(
    hotReturnStarter.body.testRun.currentUnitKey,
    hotReturnRun.body.testRun.currentUnitKey
  );
  assert.equal(hotReturnStarter.body.testRun.completedAt, null);
  assert.ok(hotReturnStarter.body.testRun.lockedUnitKeys?.includes("UNIT.INTRO"));
  assert.equal(hotReturnStarter.body.runtimeState.runtimeStatus, "in_progress");
  assert.equal(hotReturnStarter.body.runtimeState.availableAction, "resume");
  assert.deepEqual(
    hotReturnStarter.body.runtimeState.booklets.map(booklet => booklet.status),
    ["in_progress"]
  );
  const resumedHotReturn = await requestJson<{
    testRun: { testRunId: string; status: string; currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/resume`,
    { method: "POST", body: {} }
  );
  assert.equal(resumedHotReturn.status, 200);
  assert.equal(
    resumedHotReturn.body.testRun.testRunId,
    hotReturnRun.body.testRun.testRunId
  );
  assert.equal(resumedHotReturn.body.testRun.status, "running");
  assert.equal(
    resumedHotReturn.body.testRun.currentUnitKey,
    "UNIT.PROTECTED"
  );
  const unlockedHotReturn = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/testlets/${protectedTestletKey}/unlock`,
    { method: "POST", body: { code: "mode-code" } }
  );
  assert.equal(unlockedHotReturn.status, 200);
  // Returning to Starter left the introductory leave-once Unit locked.
  // Original's UnitActivateGuard resumes at the next accessible code-entry Unit;
  // unlocking that block must retain the resumed position.
  assert.equal(hotReturnRun.body.testRun.currentUnitKey, "UNIT.INTRO");
  assert.equal(unlockedHotReturn.body.testRun.currentUnitKey, resumedHotReturn.body.testRun.currentUnitKey);
  const hotReturnAtProtected = await requestJson<{
    testRun: { currentUnitKey: string | null };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/save-progress`,
    {
      method: "POST",
      body: {
        currentUnitKey: "UNIT.PROTECTED",
        responseUnitKey: "UNIT.INTRO",
        unitResponse: JSON.stringify({
          kind: "verona_unit_state",
          version: 1,
          unitState: {
            presentationProgress: "complete",
            responseProgress: "complete"
          }
        }),
        status: "running"
      }
    }
  );
  assert.equal(hotReturnAtProtected.status, 200);
  assert.equal(hotReturnAtProtected.body.testRun.currentUnitKey, "UNIT.PROTECTED");
  const blockedHotReturnStarter = await requestJson<{
    error: string;
    details?: { deniedReasons?: string[] };
  }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/return-to-starter`,
    { method: "POST", body: {} }
  );
  assert.equal(blockedHotReturnStarter.status, 409);
  assert.equal(
    blockedHotReturnStarter.body.error,
    "booklet_starter_return_denied"
  );
  assert.deepEqual(blockedHotReturnStarter.body.details?.deniedReasons, [
    "testlet_time_leave_forbidden"
  ]);
  const hotReturnState = await requestJson<{
    currentRunState: {
      availableActions: string[];
      currentUnit: { unitKey: string | null };
    };
  }>(
    `/api/v1/participant/sessions/${hotReturnFirst.body.participantSession.participantSessionId}/current-state`
  );
  assert.equal(
    hotReturnState.body.currentRunState.availableActions.includes(
      "change_state_options"
    ),
    false
  );
  assert.equal(
    hotReturnState.body.currentRunState.currentUnit.unitKey,
    "UNIT.PROTECTED"
  );
  const deniedHotStateChange = await requestJson<{ error: string }>(
    `/api/v1/participant/test-runs/${hotReturnRun.body.testRun.testRunId}/adaptive-states/route`,
    { method: "POST", body: { optionKey: "alternate" } }
  );
  assert.equal(deniedHotStateChange.status, 403);
  assert.equal(
    deniedHotStateChange.body.error,
    "participant_state_option_change_not_allowed"
  );
});

test("participant launch rejects closed sessions after completion", async () => {
  const tenantKey = "integration-tenant-closed-launch";
  const workspaceKey = "integration-workspace-closed-launch";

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
      fileName: "closed-launch.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:closed\" label=\"Closed\"><unit key=\"unit-closed\" label=\"Closed Unit\" /></booklet></assessment>"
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

  const signIn = await requestJson<{
    participantSession: { participantSessionId: string };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      workspaceKey,
      loginKey: "closed-launch-student"
    }
  });
  const resumed = await requestJson<{
    testRun: { testRunId: string; status: string };
  }>(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );

  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.testRun.status, "running");

  const completed = await requestJson<{
    testRun: { testRunId: string; status: string };
  }>(`/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/complete`, {
    method: "POST"
  });

  assert.equal(completed.status, 200);
  assert.equal(completed.body.testRun.status, "completed");

  const directLaunch = await requestJson<{ error: string }>(
    "/api/v1/participant/starter:launch",
    {
      method: "POST",
      body: {
        participantSessionId:
          signIn.body.participantSession.participantSessionId
      }
    }
  );

  assert.equal(directLaunch.status, 409);
  assert.equal(directLaunch.body.error, "participant_session_closed");
});

test("workspace participant roster accepts operational-only Testtakers as migration input", async () => {
  const tenantKey = "integration-tenant-operational-only-roster";
  const workspaceKey = "integration-workspace-operational-only-roster";
  const rosterText = [
    "<Testtakers>",
    "  <CustomTexts>",
    '    <CustomText key="gm_headline">Imported monitor headline</CustomText>',
    "  </CustomTexts>",
    "  <Profiles><GroupMonitor>",
    '    <Profile id="all" label="All sessions" view="small" />',
    "  </GroupMonitor></Profiles>",
    '  <Group id="operators" validFor="30">',
    '    <Login mode="monitor-study" name="study-migration" pw="source-study-secret">',
    '      <Profile id="all" />',
    "    </Login>",
    '    <Login mode="sys-check-login" name="system-check-migration" pw="source-system-secret" />',
    "  </Group>",
    "</Testtakers>"
  ].join("\n");

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const importResult = await requestJson<{
    importedCount: number;
    updatedCount: number;
    operationalLoginCandidates: Array<{
      loginKey: string;
      loginMode: string;
      groupKey: string | null;
      passwordRequired: boolean;
      profileIds: string[];
      monitorProfiles: Array<{ profileId: string; label: string }>;
      customTexts: Record<string, string>;
      validForMinutes: number | null;
    }>;
    items: unknown[];
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: { rosterText }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importedCount, 0);
  assert.equal(importResult.body.updatedCount, 0);
  assert.deepEqual(importResult.body.items, []);
  assert.deepEqual(
    importResult.body.operationalLoginCandidates.map(candidate => ({
      loginKey: candidate.loginKey,
      loginMode: candidate.loginMode,
      groupKey: candidate.groupKey,
      passwordRequired: candidate.passwordRequired,
      profileIds: candidate.profileIds,
      monitorProfileIds: candidate.monitorProfiles.map(
        profile => profile.profileId
      ),
      customTexts: candidate.customTexts,
      validForMinutes: candidate.validForMinutes
    })),
    [
      {
        loginKey: "study-migration",
        loginMode: "monitor-study",
        groupKey: "operators",
        passwordRequired: true,
        profileIds: ["all"],
        monitorProfileIds: ["all"],
        customTexts: { gm_headline: "Imported monitor headline" },
        validForMinutes: 30
      },
      {
        loginKey: "system-check-migration",
        loginMode: "sys-check-login",
        groupKey: "operators",
        passwordRequired: true,
        profileIds: [],
        monitorProfileIds: [],
        customTexts: { gm_headline: "Imported monitor headline" },
        validForMinutes: 30
      }
    ]
  );
  assert.equal(
    JSON.stringify(importResult.body).includes("source-study-secret"),
    false
  );
  assert.equal(
    JSON.stringify(importResult.body).includes("source-system-secret"),
    false
  );

  const savedRoster = await requestJson<{
    items: unknown[];
    operationalLoginCandidates: typeof importResult.body.operationalLoginCandidates;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`
  );
  assert.equal(savedRoster.status, 200);
  assert.deepEqual(savedRoster.body.items, []);
  assert.deepEqual(
    savedRoster.body.operationalLoginCandidates,
    importResult.body.operationalLoginCandidates
  );
  assert.equal(
    JSON.stringify(savedRoster.body).includes("source-study-secret"),
    false
  );
  assert.equal(
    JSON.stringify(savedRoster.body).includes("source-system-secret"),
    false
  );

  const activityEvents = await requestJson<{
    items: Array<{
      activityEvent: {
        summary: string;
        details: {
          importedCount: number;
          updatedCount: number;
          parsedCount: number;
          migrationOnly: boolean;
          operationalLoginCandidateCount: number;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=participant_roster_imported`
  );
  assert.equal(activityEvents.status, 200);
  assert.equal(activityEvents.body.items.length, 1);
  assert.match(
    activityEvents.body.items[0]!.activityEvent.summary,
    /Classified 2 operational login candidates/
  );
  assert.deepEqual(activityEvents.body.items[0]!.activityEvent.details, {
    importedCount: 0,
    updatedCount: 0,
    parsedCount: 0,
    migrationOnly: true,
    operationalLoginCandidateCount: 2
  });

  const participantOnlyImport = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "loginKey,groupKey,displayName",
          "replacement-participant,replacement-group,Replacement Participant"
        ].join("\n")
      }
    }
  );
  assert.equal(participantOnlyImport.status, 201);
  const replacedCandidateSet = await requestJson<{
    operationalLoginCandidates: unknown[];
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`
  );
  assert.equal(replacedCandidateSet.status, 200);
  assert.deepEqual(replacedCandidateSet.body.operationalLoginCandidates, []);
});

test("workspace participant roster imports current canonical Testtakers JSON", async () => {
  const tenantKey = "integration-tenant-current-testtakers-json";
  const workspaceKey = "integration-workspace-current-testtakers-json";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const importResult = await requestJson<{
    importedCount: number;
    updatedCount: number;
    items: Array<Record<string, unknown>>;
    operationalLoginCandidates: Array<Record<string, unknown>>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: {
        metadata: { description: "Current Testtakers JSON integration fixture" },
        customTexts: { login_subtitle: "Choose the current project" },
        profiles: {
          groupMonitor: [
            {
              id: "current-profile",
              label: "Current profile",
              view: "small",
              filters: [
                {
                  field: "groupName",
                  value: "current-group",
                  label: "Current group",
                  not: true
                }
              ]
            }
          ]
        },
        groups: [
          {
            id: "current-group",
            label: "Current Group",
            validFor: 45,
            logins: [
              {
                name: "current-json-student",
                pw: "current-student-secret",
                mode: "run-hot-return",
                booklets: [
                  {
                    id: "BOOKLET.CURRENT-1",
                    codes: "first second",
                    state: "language:de;layout:compact"
                  },
                  { id: "BOOKLET.CURRENT-2" }
                ],
                viewSettings: {
                  theme: "Sekundar",
                  codeInput: { type: "keypad-numbers", length: 3 }
                }
              },
              {
                name: "current-json-monitor",
                pw: "current-monitor-secret",
                mode: "monitor-group",
                profiles: [{ id: "current-profile" }],
                viewSettings: { monitorBookletVisibility: "collapsed" }
              }
            ]
          }
        ]
      }
    }
  });

  assert.equal(importResult.status, 201);
  assert.equal(importResult.body.importedCount, 1);
  assert.equal(importResult.body.updatedCount, 0);
  assert.deepEqual(importResult.body.items, [
    {
      ...importResult.body.items[0],
      loginKey: "current-json-student",
      executionMode: "run-hot-return",
      groupKey: "current-group",
      groupLabel: "Current Group",
      bookletKey: "BOOKLET.CURRENT-1",
      bookletKeys: ["BOOKLET.CURRENT-1", "BOOKLET.CURRENT-2"],
      bookletAssignments: [
        {
          assignmentKey: "BOOKLET.CURRENT-1#language:de;layout:compact",
          bookletKey: "BOOKLET.CURRENT-1",
          statePreset: { language: "de", layout: "compact" },
          accessCodes: ["first", "second"]
        },
        {
          assignmentKey: "BOOKLET.CURRENT-2",
          bookletKey: "BOOKLET.CURRENT-2",
          statePreset: {}
        }
      ],
      bookletStatePresets: {
        "BOOKLET.CURRENT-1": { language: "de", layout: "compact" }
      },
      passwordRequired: true,
      customTexts: { login_subtitle: "Choose the current project" },
      viewSettings: {
        theme: "Sekundar",
        codeInput: { type: "keypad-numbers", length: 3 }
      },
      validForMinutes: 45
    }
  ]);
  assert.deepEqual(importResult.body.operationalLoginCandidates, [
    {
      loginKey: "current-json-monitor",
      loginMode: "monitor-group",
      groupKey: "current-group",
      groupLabel: "Current Group",
      passwordRequired: true,
      profileIds: ["current-profile"],
      monitorProfiles: [
        {
          profileId: "current-profile",
          label: "Current profile",
          settings: {
            blockColumn: "show",
            unitColumn: "show",
            view: "small",
            groupColumn: "hide",
            bookletColumn: "show",
            bookletStatesColumns: "",
            autoselectNextBlock: "yes"
          },
          filters: [
            {
              target: "groupName",
              value: "current-group",
              subValue: null,
              label: "Current group",
              type: "equal",
              not: true
            }
          ],
          filtersEnabled: { pending: "no", locked: "no" }
        }
      ],
      monitorBookletVisibility: "collapsed",
      customTexts: { login_subtitle: "Choose the current project" },
      unresolvedProfileIds: [],
      validForMinutes: 45
    }
  ]);
  assert.equal(
    JSON.stringify(importResult.body).includes("current-student-secret"),
    false
  );
  assert.equal(
    JSON.stringify(importResult.body).includes("current-monitor-secret"),
    false
  );

  const savedRoster = await requestJson<typeof importResult.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`
  );
  assert.equal(savedRoster.status, 200);
  assert.deepEqual(savedRoster.body.items, importResult.body.items);
  assert.deepEqual(
    savedRoster.body.operationalLoginCandidates,
    importResult.body.operationalLoginCandidates
  );
});

test("workspace participant roster can be imported, updated, and listed", async () => {
  const tenantKey = "integration-tenant-roster";
  const workspaceKey = "integration-workspace-roster";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const initialImport = await requestJson<{
    importedCount: number;
    updatedCount: number;
    operationalLoginCandidates: Array<{
      loginKey: string;
      loginMode: string;
      groupKey: string | null;
      passwordRequired: boolean;
      profileIds: string[];
    }>;
    items: Array<{
      participantRosterEntryId: string;
      loginKey: string;
      groupKey: string;
      groupLabel?: string | null;
      bookletKey: string | null;
      bookletKeys?: string[];
      bookletStatePresets?: Record<string, Record<string, string>>;
      bookletAssignments?: Array<{
        assignmentKey: string;
        bookletKey: string;
        statePreset: Record<string, string>;
      }>;
      displayName: string | null;
      passwordRequired: boolean;
      customTexts?: Record<string, string>;
      validationWarnings: Array<{ code: string; message: string }>;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: [
        "loginKey,groupKey,groupLabel,bookletKey,displayName",
        "roster-a,group:alpha,Alpha Group,booklet:starter,Ada Alpha",
        "roster-b,,,booklet:starter,Ben Default",
        "# ignored comment"
      ].join("\n")
    }
  });

  assert.equal(initialImport.status, 201);
  assert.equal(initialImport.body.importedCount, 2);
  assert.equal(initialImport.body.updatedCount, 0);
  assert.deepEqual(initialImport.body.operationalLoginCandidates, []);
  assert.equal(initialImport.body.items.length, 2);
  assert.equal(initialImport.body.items[0]?.loginKey, "roster-a");
  assert.equal(initialImport.body.items[0]?.groupLabel, "Alpha Group");
  assert.equal(initialImport.body.items[0]?.passwordRequired, false);
  assert.equal(initialImport.body.items[1]?.groupKey, "group:roster-b");
  assert.equal(initialImport.body.items[1]?.displayName, "Ben Default");
  assert.deepEqual(
    initialImport.body.items[0]?.validationWarnings.map(warning => warning.code),
    ["active_content_release_missing"]
  );

  const aliasHeaderImport = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "login,booklet,group,name,pw",
          "roster-alias-a,booklet:alias-a,group:alias-a,Ada Alias,alias-secret",
          "roster-alias-b\tbooklet:alias-b\tgroup:alias-b\tBen Alias"
        ].join("\n")
      }
    }
  );

  assert.equal(aliasHeaderImport.status, 201);
  assert.equal(aliasHeaderImport.body.importedCount, 2);
  assert.equal(aliasHeaderImport.body.updatedCount, 0);
  const aliasRosterA = aliasHeaderImport.body.items.find(
    item => item.loginKey === "roster-alias-a"
  );
  assert.equal(aliasRosterA?.groupKey, "group:alias-a");
  assert.equal(aliasRosterA?.bookletKey, "booklet:alias-a");
  assert.equal(aliasRosterA?.displayName, "Ada Alias");
  assert.equal(aliasRosterA?.passwordRequired, true);
  const aliasRosterB = aliasHeaderImport.body.items.find(
    item => item.loginKey === "roster-alias-b"
  );
  assert.equal(aliasRosterB?.groupKey, "group:alias-b");
  assert.equal(aliasRosterB?.bookletKey, "booklet:alias-b");
  assert.equal(aliasRosterB?.displayName, "Ben Alias");

  const rosterAEntryId = initialImport.body.items[0]?.participantRosterEntryId;
  const updateImport = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: "roster-a;group:updated;booklet:updated;Ada Updated"
      }
    }
  );

  assert.equal(updateImport.status, 201);
  assert.equal(updateImport.body.importedCount, 0);
  assert.equal(updateImport.body.updatedCount, 1);
  assert.equal(updateImport.body.items.length, 4);
  const updatedRosterA = updateImport.body.items.find(
    item => item.loginKey === "roster-a"
  );
  assert.equal(updatedRosterA?.participantRosterEntryId, rosterAEntryId);
  assert.equal(updatedRosterA?.groupKey, "group:updated");
  assert.equal(updatedRosterA?.bookletKey, "booklet:updated");
  assert.equal(updatedRosterA?.displayName, "Ada Updated");
  assert.equal(updatedRosterA?.passwordRequired, false);
  assert.deepEqual(
    updatedRosterA?.validationWarnings.map(warning => warning.code),
    ["active_content_release_missing"]
  );

  const xmlImport = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "<Testtakers>",
          "  <Testtaker login=\"roster-c\" group=\"group:xml\" booklet=\"booklet:xml\" name=\"Cara XML\" />",
          "  <participant>",
          "    <login>roster-d</login>",
          "    <group id=\"group:child\" />",
          "    <booklet ref=\"booklet:child\" />",
          "    <firstName>Drew</firstName>",
          "    <lastName>Child</lastName>",
          "  </participant>",
          "  <Group id=\"group:nested\">",
          "    <Booklet id=\"booklet:nested\">",
          "      <Testtaker login=\"roster-e\" name=\"Eve Nested\" />",
          "    </Booklet>",
          "  </Group>",
          "</Testtakers>"
        ].join("\n")
      }
    }
  );

  assert.equal(xmlImport.status, 201);
  assert.equal(xmlImport.body.importedCount, 3);
  assert.equal(xmlImport.body.updatedCount, 0);
  const xmlRosterC = xmlImport.body.items.find(item => item.loginKey === "roster-c");
  assert.equal(xmlRosterC?.groupKey, "group:xml");
  assert.equal(xmlRosterC?.bookletKey, "booklet:xml");
  assert.equal(xmlRosterC?.displayName, "Cara XML");
  const xmlRosterD = xmlImport.body.items.find(item => item.loginKey === "roster-d");
  assert.equal(xmlRosterD?.groupKey, "group:child");
  assert.equal(xmlRosterD?.bookletKey, "booklet:child");
  assert.equal(xmlRosterD?.displayName, "Drew Child");
  const xmlRosterE = xmlImport.body.items.find(item => item.loginKey === "roster-e");
  assert.equal(xmlRosterE?.groupKey, "group:nested");
  assert.equal(xmlRosterE?.bookletKey, "booklet:nested");
  assert.equal(xmlRosterE?.displayName, "Eve Nested");

  const testcenterLoginImport = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: [
          "<Testtakers>",
          "  <CustomTexts><CustomText key=\"login_subtitle\">Project test selection</CustomText><CustomText key=\"login_testEndButtonLabel\">Submit project test</CustomText></CustomTexts>",
          "  <Group id=\"sample_group\" label=\"Primary Sample Group\">",
          "    <Login mode=\"run-hot-return\" name=\"test\" pw=\"user123\">",
          "      <Booklet codes=\"xxx yyy\">BOOKLET.SAMPLE-1</Booklet>",
          "      <Booklet state=\"level:professional;bonus:yes\">BOOKLET.SAMPLE-2</Booklet>",
          "    </Login>",
          "    <Login mode=\"monitor-group\" name=\"test-group-monitor\" pw=\"user123\" />",
          "  </Group>",
          "</Testtakers>"
        ].join("\n")
      }
    }
  );

  assert.equal(testcenterLoginImport.status, 201);
  assert.equal(testcenterLoginImport.body.importedCount, 1);
  assert.equal(testcenterLoginImport.body.updatedCount, 0);
  assert.deepEqual(testcenterLoginImport.body.operationalLoginCandidates, [
    {
      loginKey: "test-group-monitor",
      loginMode: "monitor-group",
      groupKey: "sample_group",
      groupLabel: "Primary Sample Group",
      passwordRequired: true,
      profileIds: [],
      monitorProfiles: [],
      monitorBookletVisibility: "visible",
      customTexts: {
        login_subtitle: "Project test selection",
        login_testEndButtonLabel: "Submit project test"
      },
      unresolvedProfileIds: []
    }
  ]);
  const testcenterLogin = testcenterLoginImport.body.items.find(
    item => item.loginKey === "test"
  );
  assert.equal(testcenterLogin?.groupKey, "sample_group");
  assert.equal(testcenterLogin?.groupLabel, "Primary Sample Group");
  assert.equal(testcenterLogin?.bookletKey, "BOOKLET.SAMPLE-1");
  assert.deepEqual(testcenterLogin?.bookletKeys, [
    "BOOKLET.SAMPLE-1",
    "BOOKLET.SAMPLE-2"
  ]);
  assert.deepEqual(testcenterLogin?.bookletStatePresets, {
    "BOOKLET.SAMPLE-2": {
      level: "professional",
      bonus: "yes"
    }
  });
  assert.deepEqual(
    testcenterLogin?.bookletAssignments?.map(assignment => assignment.assignmentKey),
    [
      "BOOKLET.SAMPLE-1",
      "BOOKLET.SAMPLE-2#level:professional;bonus:yes"
    ]
  );
  assert.equal(testcenterLogin?.displayName, null);
  assert.equal(testcenterLogin?.passwordRequired, true);
  assert.deepEqual(testcenterLogin?.customTexts, {
    login_subtitle: "Project test selection",
    login_testEndButtonLabel: "Submit project test"
  });
  const testcenterMonitorLogin = testcenterLoginImport.body.items.find(
    item => item.loginKey === "test-group-monitor"
  );
  assert.equal(testcenterMonitorLogin, undefined);

  const jsonImport = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: JSON.stringify({
          groups: [
            {
              groupKey: "group:json",
              groupLabel: "JSON Group",
              booklets: [
                {
                  bookletKey: "booklet:json",
                  participants: [
                    { loginKey: "roster-f", displayName: "Faye JSON" },
                    {
                      login: "roster-g",
                      booklet: { id: "booklet:json-override" },
                      firstName: "Gus",
                      lastName: "JSON"
                    }
                  ]
                }
              ]
            }
          ]
        })
      }
    }
  );

  assert.equal(jsonImport.status, 201);
  assert.equal(jsonImport.body.importedCount, 2);
  assert.equal(jsonImport.body.updatedCount, 0);
  const jsonRosterF = jsonImport.body.items.find(item => item.loginKey === "roster-f");
  assert.equal(jsonRosterF?.groupKey, "group:json");
  assert.equal(jsonRosterF?.groupLabel, "JSON Group");
  assert.equal(jsonRosterF?.bookletKey, "booklet:json");
  assert.equal(jsonRosterF?.displayName, "Faye JSON");
  const jsonRosterG = jsonImport.body.items.find(item => item.loginKey === "roster-g");
  assert.equal(jsonRosterG?.groupKey, "group:json");
  assert.equal(jsonRosterG?.groupLabel, "JSON Group");
  assert.equal(jsonRosterG?.bookletKey, "booklet:json-override");
  assert.equal(jsonRosterG?.displayName, "Gus JSON");

  const nativeJsonImport = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: {
          groups: [
            {
              id: "group:native-json",
              booklets: [
                {
                  id: "booklet:native-json",
                  participants: [
                    { loginKey: "roster-h", displayName: "Hana Native" },
                    {
                      username: "roster-i",
                      firstName: "Ivan",
                      lastName: "Native"
                    }
                  ]
                }
              ]
            }
          ]
        }
      }
    }
  );

  assert.equal(nativeJsonImport.status, 201);
  assert.equal(nativeJsonImport.body.importedCount, 2);
  assert.equal(nativeJsonImport.body.updatedCount, 0);
  const nativeJsonRosterH = nativeJsonImport.body.items.find(
    item => item.loginKey === "roster-h"
  );
  assert.equal(nativeJsonRosterH?.groupKey, "group:native-json");
  assert.equal(nativeJsonRosterH?.bookletKey, "booklet:native-json");
  assert.equal(nativeJsonRosterH?.displayName, "Hana Native");
  const nativeJsonRosterI = nativeJsonImport.body.items.find(
    item => item.loginKey === "roster-i"
  );
  assert.equal(nativeJsonRosterI?.groupKey, "group:native-json");
  assert.equal(nativeJsonRosterI?.bookletKey, "booklet:native-json");
  assert.equal(nativeJsonRosterI?.displayName, "Ivan Native");

  const invalidRosterImport = await requestJson<{
    error: string;
    message: string;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: true
      }
    }
  );

  assert.equal(invalidRosterImport.status, 400);
  assert.equal(
    invalidRosterImport.body.error,
    "participant_roster_request_invalid"
  );

  const listedRoster = await requestJson<typeof initialImport.body>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`
  );

  assert.equal(listedRoster.status, 200);
  assert.equal(listedRoster.body.items.length, 12);
  assert.deepEqual(
    listedRoster.body.items.find(item => item.loginKey === "test")?.customTexts,
    {
      login_subtitle: "Project test selection",
      login_testEndButtonLabel: "Submit project test"
    }
  );
  assert.deepEqual(
    listedRoster.body.items.map(item => item.loginKey),
    [
      "roster-a",
      "roster-alias-a",
      "roster-alias-b",
      "roster-b",
      "roster-c",
      "roster-d",
      "roster-e",
      "roster-f",
      "roster-g",
      "roster-h",
      "roster-i",
      "test"
    ]
  );

  const rosterCsv = await fetch(
    `${baseUrl}/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/participant-roster.csv`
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
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-a","run-hot-return","group:updated","group:updated","booklet:updated","Ada Updated","false","[^"]+","active_content_release_missing","Booklet assignment cannot be validated because the workspace has no active content release\."/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-alias-a","run-hot-return","group:alias-a","group:alias-a","booklet:alias-a","Ada Alias","true"/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-c","run-hot-return","group:xml","group:xml","booklet:xml","Cara XML"/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-e","run-hot-return","group:nested","group:nested","booklet:nested","Eve Nested"/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","test","run-hot-return","sample_group","Primary Sample Group","BOOKLET\.SAMPLE-1",""/
  );
  assert.doesNotMatch(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","test-group-monitor","sample_group","Primary Sample Group","",""/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-f","run-hot-return","group:json","JSON Group","booklet:json","Faye JSON"/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-g","run-hot-return","group:json","JSON Group","booklet:json-override","Gus JSON"/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-h","run-hot-return","group:native-json","group:native-json","booklet:native-json","Hana Native"/
  );
  assert.match(
    rosterCsvText,
    /"integration-tenant-roster","integration-workspace-roster","[^"]+","roster-i","run-hot-return","group:native-json","group:native-json","booklet:native-json","Ivan Native"/
  );

  const metricsResponse = await requestJson<{
    requestCountsByRoute: Record<string, number>;
  }>("/metrics");
  assert.equal(metricsResponse.status, 200);
  assert.ok(
    metricsResponse.body.requestCountsByRoute[
      "POST /api/v1/tenants/:tenantKey/workspaces/:workspaceKey/participant-roster"
    ] >= 1
  );
  assert.ok(
    metricsResponse.body.requestCountsByRoute[
      "GET /api/v1/tenants/:tenantKey/workspaces/:workspaceKey/participant-roster"
    ] >= 1
  );
  assert.ok(
    metricsResponse.body.requestCountsByRoute[
      "GET /api/v1/tenants/:tenantKey/workspaces/:workspaceKey/exports/participant-roster.csv"
    ] >= 1
  );

  const activityEvents = await requestJson<{
    items: Array<{ activityEvent: { eventType: string; details: unknown } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=participant_roster_imported`
  );
  assert.equal(activityEvents.status, 200);
  assert.equal(activityEvents.body.items.length, 7);
});

test("participant runtime uses saved roster defaults for group and booklet", async () => {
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
});

test("study monitor counts saved roster participants before sign-in", () => checkMonitorRosterCounts(integrationHttp));

test("protected monitor booklet details include every assigned booklet before a run exists and scope Unit counts to that booklet",
  () => checkMonitorBookletDetails(integrationHttp)
);

test("participant session launch can target a specific booklet", async () => {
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
});

test("activation guard returns blocking open-run details", () => checkActivationWithOpenRuns(integrationHttp));

test("activation guard remains after monitor termination and clears after participant completion",
  () => checkActivationAfterTermination(integrationHttp)
);

test("workspace lists omit inline content while detail and download retain exact bytes",
  () => checkWorkspaceList(integrationHttp)
);

test("workspace participant-session list shows latest run and active release",
  () => checkParticipantSessionList(integrationHttp)
);

test("metrics endpoint exposes runtime counters and request ids", () => checkMetrics(integrationHttp));

test("frontend shell exposes multi-view navigation and diagnostics entrypoints",
  () => checkShellEntryPoints(integrationHttp)
);

test("participant access windows enforce Original Testcenter timing semantics", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE ?? "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });

  try {
    const nowMs = Date.now();
    const future = new Date(nowMs + 60 * 60_000).toISOString();
    const past = new Date(nowMs - 60_000).toISOString();

    const rosterImport = await requestJsonAt<{
      items: Array<{
        loginKey: string;
        validFrom: string | null;
        validForMinutes: number | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: {
            participants: [
              {
                login: "scheduled-access",
                group: "group:access",
                booklet: "booklet:demo",
                validFrom: future
              },
              {
                login: "expired-access",
                group: "group:access",
                booklet: "booklet:demo",
                validTo: past
              },
              {
                login: "relative-access",
                group: "group:access",
                booklet: "booklet:demo",
                validForMinutes: 10
              }
            ]
          }
        }
      }
    );
    assert.equal(rosterImport.status, 201);
    assert.equal(
      rosterImport.body.items.find(item => item.loginKey === "scheduled-access")
        ?.validFrom,
      future
    );
    assert.equal(
      rosterImport.body.items.find(item => item.loginKey === "relative-access")
        ?.validForMinutes,
      10
    );

    const scheduledSignIn = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "scheduled-access"
        }
      }
    );
    assert.equal(scheduledSignIn.status, 401);
    assert.equal(scheduledSignIn.body.error, "participant_access_not_started");

    const expiredSignIn = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "expired-access"
        }
      }
    );
    assert.equal(expiredSignIn.status, 410);
    assert.equal(expiredSignIn.body.error, "participant_access_expired");

    const relativeSignIn = await requestJsonAt<{
      participantSession: {
        participantSessionId: string;
        createdAt: string;
        validUntil: string | null;
      };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "relative-access"
      }
    });
    assert.equal(relativeSignIn.status, 200);
    assert.equal(
      Date.parse(relativeSignIn.body.participantSession.validUntil ?? "") -
        Date.parse(relativeSignIn.body.participantSession.createdAt),
      10 * 60_000
    );

    const launched = await requestJsonAt<{
      testRun: { testRunId: string };
    }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${relativeSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(launched.status, 200);
    const completed = await issueMonitorCommandAndExecuteAt<{
      command: { testRun: { status: string } };
    }>(
      isolated.baseUrl,
      `/api/v1/tenants/demo-tenant/workspaces/demo-workspace/monitor/open-runs/${launched.body.testRun.testRunId}/commands`,
      {
        method: "POST",
        body: { commandType: "complete" }
      }
    );
    assert.equal(completed.status, 200);
    assert.equal(completed.body.command.testRun.status, "paused");

    const secondRelativeSignIn = await requestJsonAt<{
      participantSession: {
        participantSessionId: string;
        validUntil: string | null;
      };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "relative-access"
      }
    });
    assert.equal(secondRelativeSignIn.status, 200);
    assert.equal(
      secondRelativeSignIn.body.participantSession.participantSessionId,
      relativeSignIn.body.participantSession.participantSessionId
    );
    assert.equal(
      secondRelativeSignIn.body.participantSession.validUntil,
      relativeSignIn.body.participantSession.validUntil
    );

    const shortenedRoster = await requestJsonAt<{ updatedCount: number }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: {
            participants: [
              {
                login: "relative-access",
                group: "group:access",
                booklet: "booklet:demo",
                validTo: past,
                validForMinutes: 10
              }
            ]
          }
        }
      }
    );
    assert.equal(shortenedRoster.status, 201);
    assert.equal(shortenedRoster.body.updatedCount, 1);

    const blockedResume = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/participant/sessions/${secondRelativeSignIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST" }
    );
    assert.equal(blockedResume.status, 410);
    assert.equal(blockedResume.body.error, "participant_access_expired");
  } finally {
    await closeServer(isolated.server);
  }
});

test("Original 19 login password policy guards existing logins and atomic Testtakers imports", async () => {
  const store = process.env.FIRST_SLICE_STORE === "sqlite" ? "sqlite" : "file";
  const directory = mkdtempSync(join(tmpdir(), "testcenter-login-password-policy-"));
  const environment = {
    FIRST_SLICE_STORE: store,
    FIRST_SLICE_FILE: join(directory, "store.json"),
    FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    REQUIRE_LOGIN_PASSWORD: "false"
  };
  let isolated = await createIsolatedServer(environment);
  const scope = "/api/v1/tenants/demo-tenant/workspaces/demo-workspace";
  const credentials = {
    tenantKey: "demo-tenant", workspaceKey: "demo-workspace", loginKey: "student-demo"
  };
  try {
    const defaultLogin = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: credentials });
    assert.equal(defaultLogin.status, 200, "Default remains passwordless-compatible.");
    await closeServer(isolated.server);
    isolated = await createIsolatedServer({ ...environment,
      FIRST_SLICE_BOOTSTRAP_DEMO: "false", REQUIRE_LOGIN_PASSWORD: "true" });
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl, "/diagnostics/config");
    assert.equal(config.body.runtimeConfig.participantLoginProtection.requirePassword, true);

    for (const path of ["/api/v1/participant/auth/sign-in", "/api/v1/participant/starter:launch"]) {
      for (const password of [undefined, "invented-password"]) {
        const rejected = await requestJsonAt<{ error: string }>(isolated.baseUrl, path,
          { method: "POST", body: { ...credentials, password } });
        assert.equal(rejected.status, 401);
        assert.equal(rejected.body.error, "participant_password_invalid");
      }
    }

    const importRoster = (rosterText: string) => requestJsonAt<{
      error?: string; details?: { loginKeys: string[] };
      importedCount: number;
      operationalLoginCandidates: Array<{ loginKey: string; passwordRequired: boolean }>;
    }>(isolated.baseUrl, `${scope}/participant-roster`, { method: "POST", body: { rosterText } });
    const protectedRoster = await importRoster(
      "loginKey,groupKey,bookletKey,pw\npolicy-protected,policy-group,booklet:demo,correct-secret");
    assert.equal(protectedRoster.status, 201);
    const systemCheckException = await importRoster(
      '<Testtakers><Group id="checks"><Login mode="sys-check-login" name="passwordless-check" /></Group></Testtakers>');
    assert.equal(systemCheckException.status, 201);
    assert.deepEqual(systemCheckException.body.operationalLoginCandidates.map(candidate => ({
      loginKey: candidate.loginKey, passwordRequired: candidate.passwordRequired
    })), [{ loginKey: "passwordless-check", passwordRequired: false }]);
    const beforeInvalid = await requestJsonAt<unknown>(isolated.baseUrl, `${scope}/participant-roster`);
    const modes = ["run-demo", "run-review", "run-hot-return", "run-hot-restart",
      "run-trial", "run-simulation", "monitor-study", "monitor-group"];
    const invalidXml = `<Testtakers><Group id="policy-group">${modes.map((mode, index) =>
      `<Login mode="${mode}" name="passwordless-${index}"><Booklet>booklet:demo</Booklet></Login>`
    ).join("")}</Group></Testtakers>`;
    for (const rosterText of [
      invalidXml,
      "loginKey,groupKey,bookletKey,pw\npolicy-protected,policy-group,booklet:demo,replacement-secret\ninvalid-csv,policy-group,booklet:demo,",
      JSON.stringify([{ loginKey: "invalid-json", groupKey: "policy-group", bookletKey: "booklet:demo" }])
    ]) {
      const rejected = await importRoster(rosterText);
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.error, "participant_roster_password_required");
      assert.ok(rejected.body.details?.loginKeys.length);
      const afterInvalid = await requestJsonAt<unknown>(isolated.baseUrl, `${scope}/participant-roster`);
      assert.deepEqual(afterInvalid.body, beforeInvalid.body, "No partial roster/candidate writes.");
    }

    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(
      isolated.baseUrl, `${scope}/source-packages`, { method: "POST", body: {
        fileName: "password-policy.zip", mediaType: "application/zip",
        sourceDocument: `data:application/zip;base64,${createZipBase64([
          { fileName: "Testtakers.xml", content: invalidXml }
        ])}`,
        contentStructure: { bookletEntries: [{ bookletKey: "policy-booklet", displayLabel: "Policy",
          unitEntries: [{ unitKey: "policy-unit", displayLabel: "Policy Unit" }] }] }
      } });
    assert.equal(source.status, 201);
    const failedPackage = await requestJsonAt<{
      importJob: { status: string; diagnostics: Array<{ code: string; message: string }> };
      stagedContentRelease: unknown;
    }>(isolated.baseUrl, `${scope}/import-jobs`, { method: "POST",
      body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(failedPackage.body.importJob.status, "failed");
    assert.equal(failedPackage.body.stagedContentRelease, null);
    assert.ok(failedPackage.body.importJob.diagnostics.some(diagnostic =>
      diagnostic.code === "source_document_testtakers_import_failed" &&
      diagnostic.message.includes("participant_roster_password_required")),
      JSON.stringify(failedPackage.body.importJob.diagnostics));
    const afterPackage = await requestJsonAt<unknown>(isolated.baseUrl, `${scope}/participant-roster`);
    assert.deepEqual(afterPackage.body, beforeInvalid.body);

    const protectedCredentials = { ...credentials, loginKey: "policy-protected" };
    const invalidPassword = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: protectedCredentials });
    assert.equal(invalidPassword.status, 401);
    const allowed = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/participant/starter:launch", { method: "POST",
        body: { ...protectedCredentials, password: "correct-secret" } });
    assert.equal(allowed.status, 200, "Rejected import did not replace the stored password.");
    assert.equal(JSON.stringify(afterPackage.body).includes("correct-secret"), false);
    await closeServer(isolated.server);
    isolated = await createIsolatedServer({ ...environment, FIRST_SLICE_BOOTSTRAP_DEMO: "false" });
    const restoredDefault = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: credentials });
    assert.equal(restoredDefault.status, 200, "Switching policy never deletes existing logins/sessions.");
  } finally {
    await closeServer(isolated.server);
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Original 19 login password policy closes the empty-roster fallback in memory", async () => {
  const isolated = await createIsolatedServer({ FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    REQUIRE_LOGIN_PASSWORD: "true" });
  const tenantKey = "policy-tenant";
  const workspaceKey = "policy-workspace";
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  try {
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl, "/api/v1/platform/tenants",
      { method: "POST", body: { tenantKey, displayName: tenantKey } })).status, 201);
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl, `/api/v1/tenants/${tenantKey}/workspaces`,
      { method: "POST", body: { workspaceKey, displayName: workspaceKey } })).status, 201);
    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(
      isolated.baseUrl, `${scope}/source-packages`, { method: "POST", body: {
        fileName: "policy.json", mediaType: "application/json",
        contentStructure: { bookletEntries: [{ bookletKey: "policy-booklet", displayLabel: "Policy",
          unitEntries: [{ unitKey: "policy-unit", displayLabel: "Policy Unit" }] }] }
      } });
    assert.equal(source.status, 201);
    const imported = await requestJsonAt<{ stagedContentRelease: { contentReleaseId: string } }>(
      isolated.baseUrl, `${scope}/import-jobs`, { method: "POST",
        body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(imported.status, 201);
    const activated = await requestJsonAt<unknown>(isolated.baseUrl,
      `${scope}/content-releases/${imported.body.stagedContentRelease.contentReleaseId}/activate`,
      { method: "POST", body: { activatedByActorId: "policy-acceptance" } });
    assert.equal(activated.status, 200);
    const refused = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/starter:launch", { method: "POST",
        body: { tenantKey, workspaceKey, loginKey: "unregistered", password: "invented-password" } });
    assert.equal(refused.status, 401);
    assert.equal(refused.body.error, "participant_password_invalid");
    const sessions = await requestJsonAt<{ items: unknown[] }>(isolated.baseUrl,
      `${scope}/participant-sessions`);
    assert.deepEqual(sessions.body.items, [], "No session was created by the fallback.");
  } finally {
    await closeServer(isolated.server);
  }
});

test("Original 19 login password policy rejects invalid configuration before demo bootstrap", async () => {
  for (const environment of [
    { REQUIRE_LOGIN_PASSWORD: "perhaps", FIRST_SLICE_BOOTSTRAP_DEMO: "false" },
    { REQUIRE_LOGIN_PASSWORD: "true", FIRST_SLICE_BOOTSTRAP_DEMO: "true" }
  ]) {
    await assert.rejects(createIsolatedServer({ FIRST_SLICE_STORE: "memory", ...environment }),
      /REQUIRE_LOGIN_PASSWORD/);
  }
});

testLoginSink(
  "password-protected participant logins use a shared persistent login sink",
  "participant",
  { FIRST_SLICE_BOOTSTRAP_DEMO: "true", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false" },
  async isolated => {
    const config = await requestJsonAt<{
      runtimeConfig: {
        participantLoginProtection: {
          maxFailures: number;
          failureWindowMs: number;
        };
        environment: {
          firstSliceParticipantLoginMaxFailuresPresent: boolean;
          firstSliceParticipantLoginFailureWindowMsPresent: boolean;
        };
      };
    }>(isolated.baseUrl, "/diagnostics/config");
    assert.deepEqual(config.body.runtimeConfig.participantLoginProtection, {
      requirePassword: false,
      maxFailures: 2,
      failureWindowMs: isolated.failureWindowMs
    });
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceParticipantLoginMaxFailuresPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceParticipantLoginFailureWindowMsPresent,
      true
    );

    const rosterImport = await requestJsonAt<{ updatedCount: number }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: [
            "loginKey,groupKey,bookletKey,displayName,pw",
            "sink-protected,group:sink,booklet:demo,Sink Protected,correct-secret",
            "sink-other,group:sink,booklet:demo,Sink Other,other-secret"
          ].join("\n")
        }
      }
    );
    assert.equal(rosterImport.status, 201);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const unknownLogin = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/participant/auth/sign-in",
        {
          method: "POST",
          body: {
            tenantKey: "demo-tenant",
            workspaceKey: "demo-workspace",
            loginKey: "sink-unknown",
            password: "wrong-secret"
          }
        }
      );
      assert.equal(unknownLogin.status, 401);
      assert.equal(unknownLogin.body.error, "participant_login_invalid");
    }

    const firstFailure = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "sink-protected",
          password: "wrong-secret"
        }
      }
    );
    assert.equal(firstFailure.status, 401);
    assert.equal(firstFailure.body.error, "participant_password_invalid");

    const secondFailureThroughStarter = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/starter:launch",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "sink-protected",
          password: "still-wrong"
        }
      }
    );
    assert.equal(secondFailureThroughStarter.status, 401);
    assert.equal(
      secondFailureThroughStarter.body.error,
      "participant_password_invalid"
    );

    await isolated.restart();

    const blockedCorrectStarter = await requestJsonAt<{
      error: string;
      details: { retryAfterSeconds: number; maxFailures: number };
    }>(isolated.baseUrl, "/api/v1/participant/starter:launch", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "sink-protected",
        password: "correct-secret"
      }
    });
    assert.equal(blockedCorrectStarter.status, 429);
    assert.equal(
      blockedCorrectStarter.body.error,
      "participant_login_rate_limited"
    );
    assert.equal(blockedCorrectStarter.body.details.maxFailures, 2);
    assert.ok(blockedCorrectStarter.body.details.retryAfterSeconds >= 1);
    const retryAfter = blockedCorrectStarter.body.details.retryAfterSeconds;
    assert.equal(blockedCorrectStarter.headers.get("retry-after"), String(retryAfter));
    if (isolated.failureWindowMs === 500) assert.equal(retryAfter, 1);

    const unaffectedLogin = await requestJsonAt<{
      participantSession: { loginKey: string };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "sink-other",
        password: "other-secret"
      }
    });
    assert.equal(unaffectedLogin.status, 200);
    assert.equal(unaffectedLogin.body.participantSession.loginKey, "sink-other");

    await delay(isolated.failureWindowMs === 500 ? 600 : retryAfter * 1_000 + 100);

    const recoveredLogin = await requestJsonAt<{
      participantSession: { loginKey: string };
    }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
      method: "POST",
      body: {
        tenantKey: "demo-tenant",
        workspaceKey: "demo-workspace",
        loginKey: "sink-protected",
        password: "correct-secret"
      }
    });
    assert.equal(recoveredLogin.status, 200);
    assert.equal(recoveredLogin.body.participantSession.loginKey, "sink-protected");
  }
);

test("Original 19 successful participant logins reset durable failure counters", async () => {
  const isolatedStore = process.env.FIRST_SLICE_STORE ?? "memory";
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "participant-login-reset-"));
  const environment = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_FILE: join(temporaryDirectory, "store.json"),
    FIRST_SLICE_SQLITE_FILE: join(temporaryDirectory, "store.sqlite"),
    FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES: "4",
    FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS: "60000"
  };
  let isolated = await createIsolatedServer(environment);
  const tenantKey = `login-reset-${Date.now()}`;
  const workspaceKey = "login-reset-workspace";
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  try {
    // PostgreSQL uses the suite database. Keep this test's starter-created runs
    // outside the demo workspace used by later all-open-runs command gates.
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/platform/tenants", { method: "POST",
        body: { tenantKey, displayName: "Login Reset Acceptance" } })).status, 201);
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl,
      `/api/v1/tenants/${tenantKey}/workspaces`, { method: "POST",
        body: { workspaceKey, displayName: "Login Reset Acceptance" } })).status, 201);
    const source = await requestJsonAt<{ sourcePackage: { sourcePackageId: string } }>(
      isolated.baseUrl, `${scope}/source-packages`, { method: "POST", body: {
        fileName: "login-reset.json", mediaType: "application/json",
        contentStructure: { bookletEntries: [{ bookletKey: "reset-booklet", displayLabel: "Reset",
          unitEntries: [{ unitKey: "reset-unit", displayLabel: "Reset Unit" }] }] }
      } });
    assert.equal(source.status, 201);
    const importedContent = await requestJsonAt<{ stagedContentRelease: { contentReleaseId: string } }>(
      isolated.baseUrl, `${scope}/import-jobs`, { method: "POST",
        body: { sourcePackageId: source.body.sourcePackage.sourcePackageId } });
    assert.equal(importedContent.status, 201);
    assert.equal((await requestJsonAt<unknown>(isolated.baseUrl,
      `${scope}/content-releases/${importedContent.body.stagedContentRelease.contentReleaseId}/activate`,
      { method: "POST", body: { activatedByActorId: "login-reset-acceptance" } })).status, 200);
    const imported = await requestJsonAt<unknown>(isolated.baseUrl,
      `${scope}/participant-roster`, {
        method: "POST", body: { rosterText: [
          "loginKey,groupKey,bookletKey,displayName,pw,executionMode",
          "reset-reuse,reset-group,reset-booklet,Reuse,correct-secret,run-hot-return",
          "reset-fresh,reset-group,reset-booklet,Fresh,correct-secret,run-hot-restart",
          "reset-other,reset-group,reset-booklet,Other,other-secret,run-hot-return"
        ].join("\n") }
      });
    assert.equal(imported.status, 201);
    const signIn = (loginKey: string, password: string, starter = false) =>
      requestJsonAt<{ error?: string; participantSession?: { participantSessionId: string } }>(
        isolated.baseUrl,
        starter ? "/api/v1/participant/starter:launch" : "/api/v1/participant/auth/sign-in",
        { method: "POST", body: { tenantKey, workspaceKey,
          loginKey, password } });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      assert.equal((await signIn("reset-other", "wrong-secret")).status, 401);
    }
    for (const loginKey of ["reset-reuse", "reset-fresh"]) {
      // Both entry routes contribute to the same durable counter.
      assert.equal((await signIn(loginKey, "wrong-secret")).status, 401);
      assert.equal((await signIn(loginKey, "wrong-secret", true)).status, 401);
      const firstSuccess = await signIn(loginKey, "correct-secret");
      assert.equal(firstSuccess.status, 200);
      if (isolatedStore !== "memory") {
        await closeServer(isolated.server);
        isolated = await createIsolatedServer(environment);
      }
      // Three failures must still fit after success, also after durable restart.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        assert.equal((await signIn(loginKey, "wrong-secret", attempt === 1)).status, 401);
      }
      const secondSuccess = await signIn(loginKey, "correct-secret", true);
      assert.equal(secondSuccess.status, 200);
      if (loginKey === "reset-reuse") {
        assert.equal(secondSuccess.body.participantSession?.participantSessionId,
          firstSuccess.body.participantSession?.participantSessionId);
      } else {
        assert.notEqual(secondSuccess.body.participantSession?.participantSessionId,
          firstSuccess.body.participantSession?.participantSessionId);
      }
      // The reusable-session return path must reset too, not just session creation.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const refused = await signIn(loginKey, "wrong-secret");
        assert.equal(refused.status, 401);
        assert.equal(refused.body.error, "participant_password_invalid");
      }
      const blocked = await signIn(loginKey, "correct-secret");
      assert.equal(blocked.status, 429, "Success cannot bypass an active lockout.");
      assert.equal(blocked.body.error, "participant_login_rate_limited");
      const otherBlocked = await signIn("reset-other", "other-secret");
      assert.equal(otherBlocked.status, 429, "Reset must not clear another login's counter.");
    }
  } finally {
    await closeServer(isolated.server);
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test("original Testcenter participant codes are case-insensitive and scope reusable sessions", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE ?? "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false"
  });

  try {
    const rosterXml = [
      "<Testtakers>",
      "  <Group id=\"group:participant-code\">",
      "    <Login mode=\"run-hot-return\" name=\"participant-code-user\" pw=\"participant-secret\">",
      "      <Booklet codes=\"AlPhA\">booklet:demo</Booklet>",
      "      <Booklet codes=\"beta\">booklet:other</Booklet>",
      "      <Booklet>booklet:shared</Booklet>",
      "    </Login>",
      "  </Group>",
      "</Testtakers>"
    ].join("\n");
    const rosterImport = await requestJsonAt<{ updatedCount: number }>(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: rosterXml
        }
      }
    );
    assert.equal(rosterImport.status, 201);

    const wrongLoginCase = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: {
        tenantKey: "demo-tenant", workspaceKey: "demo-workspace",
        loginKey: "PARTICIPANT-CODE-USER", password: "participant-secret",
        participantCode: "alpha"
      } });
    assert.equal(wrongLoginCase.status, 401);
    assert.equal(wrongLoginCase.body.error, "participant_login_invalid");
    const wrongPasswordCase = await requestJsonAt<{ error: string }>(isolated.baseUrl,
      "/api/v1/participant/auth/sign-in", { method: "POST", body: {
        tenantKey: "demo-tenant", workspaceKey: "demo-workspace",
        loginKey: "participant-code-user", password: "PARTICIPANT-SECRET",
        participantCode: "alpha"
      } });
    assert.equal(wrongPasswordCase.status, 401);
    assert.equal(wrongPasswordCase.body.error, "participant_password_invalid");

    const missingPassword = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user"
        }
      }
    );
    assert.equal(missingPassword.status, 401);
    assert.equal(missingPassword.body.error, "participant_password_invalid");

    const missingCode = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user",
          password: "participant-secret"
        }
      }
    );
    assert.equal(missingCode.status, 409);
    assert.equal(missingCode.body.error, "participant_code_required");

    const invalidCode = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/participant/auth/sign-in",
      {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user",
          password: "participant-secret",
          participantCode: "wrong"
        }
      }
    );
    assert.equal(invalidCode.status, 400);
    assert.equal(invalidCode.body.error, "participant_code_invalid");

    const signInWithCode = async (participantCode: string) =>
      requestJsonAt<{
        participantSession: {
          participantSessionId: string;
          participantCode: string | null;
        };
        participantRosterEntry: {
          bookletAssignments: Array<{
            bookletKey: string;
            accessCodes?: string[];
          }>;
        } | null;
        booklets: Array<{ sourceBookletKey: string }>;
      }>(isolated.baseUrl, "/api/v1/participant/auth/sign-in", {
        method: "POST",
        body: {
          tenantKey: "demo-tenant",
          workspaceKey: "demo-workspace",
          loginKey: "participant-code-user",
          password: "participant-secret",
          participantCode
        }
      });

    const alpha = await signInWithCode("ALPHA");
    assert.equal(alpha.status, 200);
    assert.equal(alpha.body.participantSession.participantCode, "AlPhA");
    assert.deepEqual(
      alpha.body.booklets.map(booklet => booklet.sourceBookletKey),
      ["booklet:demo"]
    );
    assert.deepEqual(
      alpha.body.participantRosterEntry?.bookletAssignments.map(
        assignment => assignment.bookletKey
      ),
      ["booklet:demo", "booklet:shared"]
    );
    assert.equal(
      alpha.body.participantRosterEntry?.bookletAssignments.some(
        assignment => "accessCodes" in assignment
      ),
      false
    );

    const alphaReentry = await signInWithCode("alpha");
    assert.equal(alphaReentry.status, 200);
    assert.equal(
      alphaReentry.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId
    );
    assert.deepEqual(alphaReentry.body.booklets, alpha.body.booklets);
    assert.deepEqual(
      alphaReentry.body.participantRosterEntry,
      alpha.body.participantRosterEntry
    );

    const mixedReentry = await signInWithCode("  aLpHa  ");
    assert.equal(mixedReentry.status, 200);
    assert.equal(mixedReentry.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId);

    const beta = await signInWithCode("BeTa");
    assert.equal(beta.status, 200);
    assert.equal(beta.body.participantSession.participantCode, "beta");
    assert.deepEqual(
      beta.body.participantRosterEntry?.bookletAssignments.map(
        assignment => assignment.bookletKey
      ),
      ["booklet:other", "booklet:shared"]
    );
    assert.notEqual(
      beta.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId
    );
    const reimported = await requestJsonAt<unknown>(isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster", {
        method: "POST", body: { rosterText: rosterXml.replace("AlPhA", "ALPHA") }
      });
    assert.equal(reimported.status, 201);
    const legacyReentry = await signInWithCode("aLpHa");
    assert.equal(legacyReentry.status, 200);
    assert.equal(legacyReentry.body.participantSession.participantSessionId,
      alpha.body.participantSession.participantSessionId,
      "An older session with differently cased stored code must remain reusable.");
    assert.equal(legacyReentry.body.participantSession.participantCode, "AlPhA",
      "Re-entry does not rewrite the stored participant identity.");
    assert.deepEqual(legacyReentry.body.booklets, alpha.body.booklets);
  } finally {
    await closeServer(isolated.server);
  }
});

test("monitor bulk commands report per-run successes and failures", () => checkBulkCommands(integrationHttp));

test("original Testcenter compatibility corpus executes both official SysCheck configurations and compatible reports",
  () => checkOfficialSystemChecks(integrationHttp)
);
