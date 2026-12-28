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
import { createProductionApiServer } from "./index.js";
import { localDemoSourcePackage } from "./local-demo-bootstrap.js";
import { originalTestcenterCorpusRoot } from "./integration/fixtures/corpus.js";
import { createZipBase64 } from "./integration/fixtures/zip.js";
import { createIntegrationHttp } from "./integration/http.js";
import { checkRepresentativeBooklets } from "./integration/booklets/representative.js";
import { createIsolatedServer, closeServer } from "./integration/servers.js";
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
import {
  checkCredentialRotation,
  checkOwnerRoutes,
  checkTenantRequired,
  checkResumeOpenSession,
  checkClosedSession
} from "./integration/participant/access.js";
import {
  checkTestletCode,
  checkRootRestrictions,
  checkExpiredTimeLimit,
  checkLeaveLock
} from "./integration/participant/restrictions.js";
import { checkTimedTestletPause } from "./integration/participant/pause.js";
import { checkAdaptiveStates } from "./integration/participant/adaptive.js";
import {
  checkMeanOrder,
  checkValueComparison,
  checkStandardResponses
} from "./integration/participant/adaptive-values.js";
import {
  checkBookletConfiguration,
  checkStarterLock,
  checkNestedTimers,
  checkCompleteness
} from "./integration/participant/navigation.js";
import { checkExecutionModes } from "./integration/participant/modes.js";
import {
  checkOperationalRoster,
  checkCanonicalRosterJson,
  checkRosterLifecycle
} from "./integration/participant/roster.js";
import { checkRuntimeDefaults, checkBookletLaunch } from "./integration/participant/launch.js";
import {
  checkAccessWindows,
  checkLoginPasswordPolicy,
  checkEmptyRoster,
  checkConfigurationRejection,
  checkLoginCounterReset,
  checkReusableCodes
} from "./integration/participant/password.js";

let server: Awaited<ReturnType<typeof createProductionApiServer>>;

let baseUrl = "";

const integrationHttp = createIntegrationHttp(() => baseUrl);
const { requestJsonAt } = integrationHttp;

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

test("participant access credentials rotate and revoke without changing sessions or saved answers",
  checkCredentialRotation
);

test("participant HTTP access binds every owner route and revokes tokens without deleting saved answers",
  () => checkOwnerRoutes(integrationHttp)
);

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

test("original Testcenter code-gated testlets require a durable run unlock", () => checkTestletCode(integrationHttp));

test("original Testcenter root restrictions govern the complete booklet", () => checkRootRestrictions(integrationHttp));

test("original Testcenter timed testlets pause durably and close after expiry",
  () => checkTimedTestletPause(integrationHttp)
);

test("original Testcenter timed testlets enforce confirm and allowed leave policies",
  () => checkExpiredTimeLimit(integrationHttp)
);

test("original Testcenter leave locks persist for unit and testlet scopes", () => checkLeaveLock(integrationHttp));

test("original Testcenter adaptive states select and enforce visible testlets",
  () => checkAdaptiveStates(integrationHttp)
);

test("original Testcenter compatibility corpus preserves adaptive Mean evaluation order",
  () => checkMeanOrder(integrationHttp)
);

test("original Testcenter compatibility corpus preserves adaptive esoteric value comparisons",
  () => checkValueComparison(integrationHttp)
);

test("original Testcenter compatibility corpus limits adaptive responses to exact IQB-standard major 1",
  () => checkStandardResponses(integrationHttp)
);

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

test("original BookletConfig compiles into enforced participant navigation policy",
  () => checkBookletConfiguration(integrationHttp)
);

test("returning to the starter applies lock_test_on_termination before exposing starter state",
  () => checkStarterLock(integrationHttp)
);

test("original Testcenter compatibility corpus preserves nested timer, code, and completeness precedence",
  () => checkNestedTimers(integrationHttp)
);

test("original Testlet completeness restrictions override BookletConfig by dimension",
  () => checkCompleteness(integrationHttp)
);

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

test("participant sign-in requires tenant key for ambiguous workspace keys", () => checkTenantRequired(integrationHttp));

test("participant sign-in reuses an open session for the active release", () => checkResumeOpenSession(integrationHttp));

test("original Testcenter execution modes govern sessions, persistence, restrictions, and monitoring",
  () => checkExecutionModes(integrationHttp)
);

test("participant launch rejects closed sessions after completion", () => checkClosedSession(integrationHttp));

test("workspace participant roster accepts operational-only Testtakers as migration input",
  () => checkOperationalRoster(integrationHttp)
);

test("workspace participant roster imports current canonical Testtakers JSON",
  () => checkCanonicalRosterJson(integrationHttp)
);

test("workspace participant roster can be imported, updated, and listed", () => checkRosterLifecycle(integrationHttp));

test("participant runtime uses saved roster defaults for group and booklet", () => checkRuntimeDefaults(integrationHttp));

test("study monitor counts saved roster participants before sign-in", () => checkMonitorRosterCounts(integrationHttp));

test("protected monitor booklet details include every assigned booklet before a run exists and scope Unit counts to that booklet",
  () => checkMonitorBookletDetails(integrationHttp)
);

test("participant session launch can target a specific booklet", () => checkBookletLaunch(integrationHttp));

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

test("participant access windows enforce Original Testcenter timing semantics",
  () => checkAccessWindows(integrationHttp)
);

test("Original 19 login password policy guards existing logins and atomic Testtakers imports",
  () => checkLoginPasswordPolicy(integrationHttp)
);

test("Original 19 login password policy closes the empty-roster fallback in memory",
  () => checkEmptyRoster(integrationHttp)
);

test("Original 19 login password policy rejects invalid configuration before demo bootstrap",
  checkConfigurationRejection
);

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

test("Original 19 successful participant logins reset durable failure counters",
  () => checkLoginCounterReset(integrationHttp)
);

test("original Testcenter participant codes are case-insensitive and scope reusable sessions",
  () => checkReusableCodes(integrationHttp)
);

test("monitor bulk commands report per-run successes and failures", () => checkBulkCommands(integrationHttp));

test("original Testcenter compatibility corpus executes both official SysCheck configurations and compatible reports",
  () => checkOfficialSystemChecks(integrationHttp)
);
