import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import {
  adminPasswordPolicy,
  productionApiRoutes,
  resolveRoutePath,
  type ApiErrorResponse,
  type AdminSignInResponse,
  type BootstrapAdminUserResponse,
  type CreateAdminUserResponse,
  type CreateSourcePackageResponse,
  type GetApplicationSettingsResponse,
  type GetAdminCurrentSessionResponse,
  type GetRuntimeConfigResponse,
  type GetRuntimeDiagnosticsResponse,
  type GetSystemTimeResponse,
  type ListSourcePackagesResponse,
  type ListImportJobsResponse,
  type ListContentReleasesResponse,
  type ListParticipantSessionsResponse,
  type GetContentReleaseResponse,
  type GetSourcePackageResponse,
  type CreateProofOfWorkChallengeResponse,
  type ParticipantLaunchResponse,
  type ParticipantSignInResponse,
  type SubmitBugReportRequest,
  type SubmitBugReportResponse
} from "@testcenter-rewrite-app/contracts";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import { createFileFirstSliceRepository } from "@testcenter-rewrite-app/file-store";
import {
  createSqliteFirstSliceRepository,
  createSqliteFirstSliceStorage
} from "@testcenter-rewrite-app/sqlite-store";
import { createPostgresFirstSliceStorage } from "@testcenter-rewrite-app/postgres-store";
import { createFirstSliceServices, type FirstSliceRepository } from "@testcenter-rewrite-app/application";
import type { ParticipantSession, TestRun } from "@testcenter-rewrite-app/domain";
import { createProductionApiServer } from "./index.js";
import { ProofOfWorkManager } from "./proof-of-work.js";
import { localDemoSourcePackage } from "./local-demo-bootstrap.js";
import { applicationAssetPngBytes } from "./integration/fixtures/assets.js";
import { originalTestcenterCorpusRoot } from "./integration/fixtures/corpus.js";
import { createZipBase64, readStoredZipTextEntries } from "./integration/fixtures/zip.js";
import { createIntegrationHttp, type JsonResponse } from "./integration/http.js";
import { checkRepresentativeBooklets } from "./integration/booklets/representative.js";
import { createIsolatedServer, closeServer } from "./integration/servers.js";
import { assertPostgresLocationRedacted, assertSecurityHeaders } from "./integration/assertions.js";
import { solveProofOfWork } from "./integration/fixtures/challenge.js";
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

let server: Awaited<ReturnType<typeof createProductionApiServer>>;

let baseUrl = "";

const integrationHttp = createIntegrationHttp(() => baseUrl);
const {
  requestJsonAt,
  requestJson,
  requestTextAt,
  requestText,
  issueMonitorCommandAndExecuteAt,
  issueMonitorCommandAndExecute,
  completeRequiredAdminPasswordChangeAt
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

test("native public version and service status follow the running server", async () => {
  for (const enabled of [false, true]) {
    const isolated = await createIsolatedServer({
      FIRST_SLICE_STORE: "memory",
      FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
      FIRST_SLICE_BOOTSTRAP_DEMO: "false",
      FIRST_SLICE_NATIVE_WEBSOCKET_ENABLED: String(enabled),
      APP_BUILD_SHA: enabled ? "123456789abc123456789abc123456789abc1234" : ""
    });
    try {
      const config = await requestJsonAt<{version: string}>(isolated.baseUrl, "/system/config");
      assert.equal(config.status, 200);
      assert.equal(config.body.version, enabled ? "Rewrite 123456789abc" : "Rewrite");
      const routes: [string, Record<string, string>][] = [
        ["/version", {version: config.body.version}],
        ["/system/status", {broadcastingService: enabled ? "on" : "off", fileService: "off", cacheService: "off"}]
      ];
      for (const prefix of ["", "/api"]) {
        for (const [path, body] of routes) {
          const url = isolated.baseUrl + prefix + path;
          const response = await fetch(url);
          assert.equal(response.status, 200, prefix + path);
          assert.equal(response.headers.get("cache-control"), "no-store");
          assert.deepEqual(await response.json(), body);
          const head = await fetch(url, {method: "HEAD"});
          assert.equal(head.status, 200);
          assert.equal(await head.text(), "");
          const options = await fetch(url, {method: "OPTIONS"});
          assert.equal(options.status, 200);
          assert.equal(options.headers.get("allow"), "GET, HEAD, OPTIONS");
          const post = await fetch(url, {method: "POST"});
          assert.equal(post.status, 405);
          assert.equal(post.headers.get("allow"), "GET, HEAD, OPTIONS");
        }
      }
    } finally {
      await closeServer(isolated.server);
    }
  }
});

test("native public system config projects bootstrap settings and safe notice HTML", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: "",
    FIRST_SLICE_BOOTSTRAP_ADMIN_DISPLAY_NAME: "",
    FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE: "",
    FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL: "",
    FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH: "10",
    FIRST_SLICE_ADMIN_PASSWORD_PATTERN: ".*[0-9].*",
    FIRST_SLICE_PARTICIPANT_TIME_ZONE: "Europe/Berlin",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "participant,second_code",
    FIRST_SLICE_PROOF_OF_WORK_SECRET: "owned-bootstrap-config-proof-secret-1234567890",
    FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET: "",
    APP_BUILD_SHA: "123456789abc123456789abc123456789abc1234"
  });
  const get = (pathname: string, headers: Record<string, string> = {}) =>
    requestJsonAt<Record<string, unknown>>(isolated.baseUrl, pathname, { headers });
  try {
    const initial = await get("/system/config");
    assert.equal(initial.status, 200);
    assert.match(initial.headers.get("content-type") ?? "", /^application\/json/);
    assert.equal(initial.headers.get("cache-control"), "no-store");
    assert.deepEqual(Object.keys(initial.body).sort(), [
      "appConfig", "baseUrl", "broadcastingServiceUri", "bruteForceProtection", "customTexts",
      "fileServiceUri", "iqbStandardResponseTypeMax", "iqbStandardResponseTypeMin",
      "passwordMinLength", "passwordPattern", "supportedBrowsers", "veronaPlayerApiVersionMax",
      "veronaPlayerApiVersionMin", "version", "xmlSchemaVersions"
    ]);
    assert.equal(initial.body.baseUrl, isolated.baseUrl);
    assert.equal(initial.body.version, "Rewrite 123456789abc");
    assert.equal(initial.body.veronaPlayerApiVersionMin, 2);
    assert.equal(initial.body.veronaPlayerApiVersionMax, 6);
    assert.equal(initial.body.iqbStandardResponseTypeMin, 1);
    assert.equal(initial.body.iqbStandardResponseTypeMax, 1);
    assert.deepEqual(initial.body.bruteForceProtection, ["login", "person"]);
    assert.deepEqual(initial.body.customTexts, {});
    assert.deepEqual(initial.body.appConfig, {});
    assert.equal(initial.body.passwordMinLength, 10);
    assert.equal(initial.body.passwordPattern, ".*[0-9].*");
    assert.equal(initial.body.broadcastingServiceUri, "");
    assert.equal(initial.body.fileServiceUri, "");
    assert.deepEqual(initial.body.xmlSchemaVersions, {
      Booklet: { repo: "testcenter-booklet-xml", min: 18, max: 18 },
      Unit: { repo: "unit-xml", min: 17, max: 17 },
      Testtakers: { repo: "testcenter-testtaker-xml", min: 17, max: 18 },
      SysCheck: { repo: "testcenter-syscheck-xml", min: 18, max: 18 }
    });
    assert.ok(Array.isArray(initial.body.supportedBrowsers) && initial.body.supportedBrowsers.length > 0);
    const aliased = await get("/api/system/config", {
      AuthToken: "irrelevant-to-public-config",
      "x-forwarded-host": "untrusted.example",
      "x-forwarded-proto": "https",
      "x-forwarded-prefix": "/untrusted"
    });
    assert.deepEqual(aliased.body, { ...initial.body, baseUrl: isolated.baseUrl + "/api" });
    const head = await fetch(isolated.baseUrl + "/system/config", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("cache-control"), "no-store");
    assert.equal(await head.text(), "");
    const options = await fetch(isolated.baseUrl + "/system/config", { method: "OPTIONS" });
    assert.equal(options.status, 200);
    assert.equal(options.headers.get("allow"), "GET, HEAD, OPTIONS");
    assert.equal(await options.text(), "");
    const post = await fetch(isolated.baseUrl + "/system/config", { method: "POST" });
    assert.equal(post.status, 405);

    const credential = { username: "owned.config-admin", password: "OwnedConfig123!" };
    const bootstrap = await requestJsonAt(isolated.baseUrl, productionApiRoutes.admin.bootstrap, {
      method: "POST", body: credential
    });
    assert.equal(bootstrap.status, 201);
    const signIn = await requestJsonAt<AdminSignInResponse>(
      isolated.baseUrl, productionApiRoutes.admin.signIn, { method: "POST", body: credential }
    );
    assert.equal(signIn.status, 200);
    const unsafeNotice = '<p onclick="run()">Legal &amp; <strong>details</strong> ' +
      '<a href="mailto:privacy@example.test">contact</a> ' +
      '<a href="jav&#x61;script:run()">bad link</a><script>hidden script</script>' +
      '<svg onload="run()"><text>foreign</text></svg></p>';
    const update = await requestJsonAt<GetApplicationSettingsResponse>(
      isolated.baseUrl, productionApiRoutes.admin.patchOriginalApplicationSettings, {
        method: "PATCH",
        headers: { authorization: `Bearer ${signIn.body.sessionToken}` },
        body: {
          appTitle: "Owned display", themeName: "Sekundar", legalNoticeHtml: unsafeNotice,
          privacyNotice: "<p>Privacy</p>", accessibilityNotice: "<p>Access</p>",
          customTexts: {
            login_subtitle: "Owned public text", constructor: "Owned compatibility control",
            toString: "Owned inherited name"
          },
          globalWarningText: "Owned maintenance", globalWarningExpiresAt: "2050-06-12T17:00:00Z"
        }
      }
    );
    assert.equal(update.status, 200);
    assert.equal(update.body.applicationSettings.legalNoticeHtml, unsafeNotice);
    assert.equal(Object.getOwnPropertyDescriptor(update.body.applicationSettings.customTexts, "constructor")?.value,
      "Owned compatibility control");
    const current = await get("/system/config");
    assert.deepEqual(current.body.customTexts, { login_subtitle: "Owned public text" });
    assert.deepEqual(current.body.appConfig, {
      appTitle: "Owned display", themeName: "Sekundar", privacyNotice: "<p>Privacy</p>",
      accessibilityNotice: "<p>Access</p>", legalNoticeHtml:
        '<p>Legal &amp; <strong>details</strong> <a href="mailto:privacy@example.test">contact</a> <a>bad link</a></p>',
      globalWarningText: "Owned maintenance", globalWarningExpiredDay: "2050-06-12T00:00:00",
      globalWarningExpiredHour: "19"
    });
    assert.doesNotMatch(JSON.stringify(current.body), /currentKeyId|proof-secret|updatedByAdminUserId|assetAssignments/);
  } finally {
    await closeServer(isolated.server);
  }
});

test("native Root system config patches are scoped, authorized and atomic", async t => {
  let postgresUrl: URL | undefined;
  if (process.env.FIRST_SLICE_STORE === "postgres") {
    const connectionString = process.env.FIRST_SLICE_POSTGRES_URL!;
    const pool = new Pool({ connectionString });
    const schema = "owned_root_settings_" + randomUUID().replaceAll("-", "");
    t.after(async () => {
      try {
        await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      } finally {
        await pool.end();
      }
    });
    await pool.query(`CREATE SCHEMA "${schema}"`);
    postgresUrl = new URL(connectionString);
    postgresUrl.searchParams.set("options", "-c search_path=" + schema);
  }
  const isolated = await createIsolatedServer({
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: "",
    FIRST_SLICE_BOOTSTRAP_ADMIN_DISPLAY_NAME: "",
    FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE: "",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
    FIRST_SLICE_PARTICIPANT_TIME_ZONE: "Europe/Berlin",
    ...(process.env.FIRST_SLICE_STORE === "sqlite" ? { FIRST_SLICE_SQLITE_FILE: ":memory:" } : {}),
    ...(postgresUrl ? { FIRST_SLICE_POSTGRES_URL: postgresUrl.toString() } : {})
  });
  const { baseUrl } = isolated;
  const paths = ["/system/config/app", "/system/config/custom-texts"] as const;
  const send = (path: string, method: string, token?: string, body?: unknown) =>
    fetch(baseUrl + path, {
      method, headers: {
        ...(token ? {AuthToken: token} : {}),
        ...(body === undefined ? {} : {"content-type": "application/json"})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  const nativeLogin = async (name: string, password: string) => {
    const response = await send("/session/admin", "PUT", undefined, { name, password });
    assert.equal(response.status, 200);
    const session = await response.json() as { token: string; access: Record<string, string[]> };
    assert.ok(session.token);
    return session;
  };
  const settings = async () => {
    const result = await requestJsonAt<GetApplicationSettingsResponse>(
      baseUrl, productionApiRoutes.system.getApplicationSettings
    );
    assert.equal(result.status, 200);
    return result.body.applicationSettings;
  };
  const nativeSettings = async () => {
    const result = await requestJsonAt<{appConfig: Record<string, string>; customTexts: Record<string, string>}>(
      baseUrl, "/api/system/config"
    );
    assert.equal(result.status, 200);
    const { appConfig, customTexts } = result.body;
    return { appConfig, customTexts };
  };
  const expectEmptySuccess = async (pending: Promise<Response>) => {
    const response = await pending;
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/html; charset=UTF-8");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(await response.text(), "");
  };

  try {
    const name = "owned-native-settings-root";
    const password = "OwnedNativeSettings123!";
    const bootstrap = await requestJsonAt<{adminUser: {adminUserId: string}}>(baseUrl, productionApiRoutes.admin.bootstrap, {
      method: "POST", body: { username: name, password }
    });
    assert.equal(bootstrap.status, 201);
    const previousLogin = await nativeLogin(name, password);
    const root = await nativeLogin(name, password);
    assert.ok(Object.hasOwn(root.access, "superAdmin"));

    const workspace = await send("/workspace", "PUT", root.token, {name: "Owned settings workspace"});
    assert.equal(workspace.status, 201);
    const workspaceId = Number(await workspace.text());
    const other = { name: "owned-native-settings-admin", password: "OwnedWorkspace123!" };
    const user = await send("/user", "PUT", root.token, {n: other.name, p: other.password});
    assert.equal(user.status, 201);
    const userId = await user.text();
    const assignment = await send(`/user/${userId}/workspaces`, "PATCH", root.token, {
      ws: [{id: workspaceId, role: "RW"}]
    });
    assert.equal(assignment.status, 200);
    await assignment.text();
    const nonRoot = await nativeLogin(other.name, other.password);
    assert.deepEqual(nonRoot.access.workspaceAdmin, [String(workspaceId)]);
    assert.ok(!Object.hasOwn(nonRoot.access, "superAdmin"));

    const audit = async () => {
      const result = await requestJsonAt<{items: Array<{actorAdminUserId: string; eventType: string}>}>(
        baseUrl, productionApiRoutes.admin.listAuditEvents + "?eventType=application_settings_updated",
        {headers: {authorization: `Bearer ${root.token}`}}
      );
      assert.equal(result.status, 200);
      assert.ok(result.body.items.every(event => event.eventType === "application_settings_updated" &&
        event.actorAdminUserId === bootstrap.body.adminUser.adminUserId));
      return result.body.items.length;
    };

    const baseline = await settings();
    assert.equal(await audit(), 0);
    const app = {
      appTitle: "Owned native title", themeName: "Sekundar", legalNoticeHtml: "<p>Legal</p>",
      privacyNotice: "<p>Privacy</p>", accessibilityNotice: "<p>Access</p>", globalWarningText: "Notice",
      globalWarningExpiredDay: "2050-06-12", globalWarningExpiredHour: "19"
    };
    const projectedApp = {...app, globalWarningExpiredDay: "2050-06-12T00:00:00"};
    const texts = {login_subtitle: "Owned text", gm_headline: "Owned monitor", owned_extra: "Novel key"};

    for (const [index, path] of paths.entries()) {
      for (const prefix of ["", "/api"]) {
        const route = prefix + path;
        const body = index === 0 ? projectedApp : texts;
        for (const [token, expected] of [[undefined, 401], [nonRoot.token, 403], [previousLogin.token, 403]] as const) {
          const response = await send(route, "PATCH", token, body);
          assert.equal(response.status, expected);
          await response.text();
        }
        const wrongMethod = await send(route, "GET", root.token);
        assert.equal(wrongMethod.status, 405);
        assert.equal(wrongMethod.headers.get("allow"), "PATCH");
        await wrongMethod.text();
        for (const noOp of [undefined, {}, ["ignored"], null]) {
          await expectEmptySuccess(send(route, "PATCH", root.token, noOp));
        }
      }
    }
    assert.deepEqual(await settings(), baseline);
    assert.equal(await audit(), 0);

    await expectEmptySuccess(send(paths[0], "PATCH", root.token, app));
    assert.equal(await audit(), 1);
    assert.equal((await settings()).globalWarningExpiresAt, "2050-06-12T17:00:00.000Z");
    assert.deepEqual(await nativeSettings(), {appConfig: projectedApp, customTexts: {}});
    await expectEmptySuccess(send("/api" + paths[1], "PATCH", root.token, texts));
    assert.equal(await audit(), 2);
    assert.deepEqual(await nativeSettings(), {appConfig: projectedApp, customTexts: texts});

    for (const [path, payload] of [
      [paths[0], {appTitle: "Should not persist", themeName: "Unknown"}],
      [paths[0], {appTitle: "Should not persist", customTexts: {login_subtitle: "Wrong category"}}],
      [paths[0], {globalWarningText: "Should not persist", globalWarningExpiredDay: "2050-02-30"}],
      [paths[0], {globalWarningText: "Should not persist", globalWarningExpiredDay: "2050-02-30T00:00:00"}],
      [paths[0], {globalWarningText: "Should not persist", globalWarningExpiredDay: "2050-06-14T00:00:01"}],
      [paths[0], {globalWarningText: "Should not persist", globalWarningExpiredDay: "2050-06-14T00:00:00.000"}],
      [paths[0], {globalWarningText: "Should not persist", globalWarningExpiredDay: "2050-03-27T00:00:00", globalWarningExpiredHour: "02"}],
      [paths[0], {globalWarningText: "Should not persist", globalWarningExpiredDay: "2050-06-14T00:00:00", globalWarningExpiredHour: "24"}],
      [paths[1], {login_subtitle: "Should not persist", gm_headline: true}],
      [paths[1], {"bad key": null, gm_headline: "Should not persist"}]
    ] as const) {
      const previous = await settings();
      const response = await send(path, "PATCH", root.token, payload);
      assert.equal(response.status, 400);
      await response.text();
      assert.deepEqual(await settings(), previous);
      assert.equal(await audit(), 2);
    }

    // Both partial expiration patches use the latest stored pair under the settings write.
    await Promise.all([
      expectEmptySuccess(send("/api" + paths[0], "PATCH", root.token, {
        globalWarningExpiredDay: "2050-06-13T22:00:00.000Z"
      })),
      expectEmptySuccess(send(paths[0], "PATCH", root.token, {globalWarningExpiredHour: "21"})),
      expectEmptySuccess(send(paths[1], "PATCH", root.token, {login_subtitle: ""})),
      expectEmptySuccess(send("/api" + paths[1], "PATCH", root.token, {gm_headline: "Concurrent text"}))
    ]);
    assert.equal(await audit(), 6);
    assert.deepEqual(await nativeSettings(), {
      appConfig: {...app, globalWarningExpiredDay: "2050-06-14T00:00:00", globalWarningExpiredHour: "21"},
      customTexts: {...texts, login_subtitle: "", gm_headline: "Concurrent text"}
    });
    const updated = await settings();
    assert.equal(updated.globalWarningExpiresAt, "2050-06-14T19:00:00.000Z");
    assert.equal(updated.mainLogo, baseline.mainLogo);
    assert.equal(updated.introHtml, baseline.introHtml);
    assert.deepEqual(updated.assetAssignments, baseline.assetAssignments);

    await expectEmptySuccess(send(paths[0], "PATCH", root.token, {globalWarningExpiredDay: null}));
    assert.equal(await audit(), 7);
    assert.equal((await settings()).globalWarningExpiresAt, null);
    assert.deepEqual((await nativeSettings()).appConfig, {
      ...app, globalWarningExpiredDay: "", globalWarningExpiredHour: ""
    });

    await expectEmptySuccess(send(paths[0], "PATCH", root.token, {globalWarningExpiredDay: "2050-06-21T00:00:00"}));
    assert.equal((await settings()).globalWarningExpiresAt, "2050-06-20T22:00:00.000Z");

    // Berlin's repeated hour contains two instants with the same native projection.
    const setPreciseWarningExpiry = async (expiration: string) => {
      const update = await requestJsonAt(baseUrl, productionApiRoutes.admin.updateApplicationSettings, {
        method: "PATCH",
        headers: {authorization: `Bearer ${root.token}`},
        body: {...await settings(), globalWarningExpiresAt: expiration}
      });
      assert.equal(update.status, 200);
    };
    const exactExpiry = "2050-10-30T00:37:42.123Z";
    await setPreciseWarningExpiry(exactExpiry);
    const {appConfig: echoedApp} = await nativeSettings();
    assert.equal(echoedApp.globalWarningExpiredDay, "2050-10-30T00:00:00");
    assert.equal(echoedApp.globalWarningExpiredHour, "02");
    await expectEmptySuccess(send("/api" + paths[0], "PATCH", root.token, {...echoedApp, appTitle: "Native echo"}));
    const echoedSettings = await settings();
    assert.equal(echoedSettings.appTitle, "Native echo");
    assert.equal(echoedSettings.globalWarningExpiresAt, exactExpiry);
    await expectEmptySuccess(send(paths[0], "PATCH", root.token, {...echoedApp, globalWarningExpiredHour: "03"}));
    assert.equal((await settings()).globalWarningExpiresAt, "2050-10-30T02:00:00.000Z");
    assert.equal(await audit(), 11);

    for (const clearedHour of ["", null]) {
      await setPreciseWarningExpiry("2050-06-13T22:37:42.123Z");
      const {appConfig: midnightApp} = await nativeSettings();
      assert.equal(midnightApp.globalWarningExpiredDay, "2050-06-14T00:00:00");
      assert.equal(midnightApp.globalWarningExpiredHour, "00");
      await expectEmptySuccess(send(paths[0], "PATCH", root.token, {
        ...midnightApp,
        globalWarningExpiredHour: clearedHour
      }));
      assert.equal((await settings()).globalWarningExpiresAt, "2050-06-13T22:00:00.000Z");
    }
    assert.equal(await audit(), 15);

    const resetTexts = {gm_headline: null, login_subtitle: "Updated together"};
    for (const [token, expected] of [[undefined, 401], [nonRoot.token, 403], [previousLogin.token, 403]] as const) {
      const response = await send(paths[1], "PATCH", token, resetTexts);
      assert.equal(response.status, expected);
      await response.text();
    }
    assert.equal(await audit(), 15);
    await expectEmptySuccess(send("/api" + paths[1], "PATCH", root.token, resetTexts));
    const survivingTexts = {login_subtitle: "Updated together", owned_extra: "Novel key"};
    assert.deepEqual((await nativeSettings()).customTexts, survivingTexts);
    assert.deepEqual((await settings()).customTexts, survivingTexts);
    assert.equal(await audit(), 16);

    const versionedPatch = await requestJsonAt(baseUrl, productionApiRoutes.admin.patchOriginalApplicationSettings, {
      method: "PATCH",
      headers: {authorization: `Bearer ${root.token}`},
      body: {customTexts: {owned_extra: null}}
    });
    assert.equal(versionedPatch.status, 400);
    assert.deepEqual((await nativeSettings()).customTexts, survivingTexts);
    assert.equal(await audit(), 16);
  } finally {
    await closeServer(isolated.server);
  }
});

test("native system reads retain release-specific browser lists and public routes", async () => {
  for (const version of ["19.0", "19.2", ""]) {
    const isolated = await createIsolatedServer({
      FIRST_SLICE_STORE: "memory",
      FIRST_SLICE_BOOTSTRAP_DEMO: "false",
      FIRST_SLICE_ORIGINAL_UI_VERSION: version
    });
    try {
      for (const prefix of ["", "/api"]) {
        const read = async (path: string) => {
          const response = await fetch(isolated.baseUrl + prefix + path + "?version=19.2", {
            headers: { "X-Testcenter-Client-Version": "19.2+" }
          });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get("content-type"), "application/json");
          assert.equal(response.headers.get("cache-control"), "no-store");
          const bytes = await response.text();
          assert.ok(!bytes.includes("\n"));
          return JSON.parse(bytes);
        };
        const config = await read("/system/config");
        assert.deepEqual(config.supportedBrowsers, version === "19.0" ? [
          "chrome 154", "chrome 153", "edge 154", "edge 153", "firefox 157", "firefox 156", "firefox 140",
          "ios_saf 27.0", "ios_saf 26.6", "safari 27", "safari 26.6"
        ] : [
          "chrome 158", "chrome 157", "edge 158", "edge 157", "firefox 161", "firefox 160", "firefox 140",
          "ios_saf 27.2", "ios_saf 27.1", "safari 27.2", "safari 27.1"
        ]);
        const routes: string[] = await read("/list/routes");
        assert.equal(routes.length, version === "19.0" ? 93 : 94);
        assert.equal(routes.includes("[GET] /public/uploaded_assets/{name}"), version !== "19.0");
        assert.equal(routes.some(route => /clear-cache|flush-broadcasting-service/.test(route)), false);
        assert.equal((await read("/version")).version, config.version);
        assert.equal((await read("/system/status")).fileService, "off");
      }
    } finally {
      await closeServer(isolated.server);
    }
  }
});

test("native UI release is pinned by the serving process alone", async () => {
  for (const version of ["", "19.0", "19.2"]) {
    const isolated = await createIsolatedServer({
      FIRST_SLICE_STORE: "memory",
      FIRST_SLICE_BOOTSTRAP_DEMO: "false",
      FIRST_SLICE_ORIGINAL_UI_VERSION: version
    });
    try {
      for (const path of ["/app", "/app/native-start?version=19.2", "/app/group-monitor/OWNED.UI.GROUP/full"]) {
        const response = await fetch(isolated.baseUrl + path, { headers: { "X-Testcenter-Client-Version": "19.2+" } });
        assert.equal(response.status, 200);
        assert.match(response.headers.get("cache-control") ?? "", /no-cache/);
        const html = await response.text();
        const marks = html.match(/<meta name="testcenter-original-ui-version"[^>]*>/gu) ?? [];
        assert.deepEqual(marks, version ? [`<meta name="testcenter-original-ui-version" content="${version}">`] : []);
      }
    } finally {
      await closeServer(isolated.server);
    }
  }
  await assert.rejects(
    createIsolatedServer({ FIRST_SLICE_STORE: "memory", FIRST_SLICE_ORIGINAL_UI_VERSION: "19.1" }),
    /FIRST_SLICE_ORIGINAL_UI_VERSION/u
  );
});

test("native public system config advertises the configured HTTPS mount through both aliases", async () => {
  const advertisedUrl = "https://testcenter.example.test/lab/api";
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL: advertisedUrl + "/"
  });
  try {
    for (const pathname of ["/system/config", "/api/system/config"]) {
      const response = await requestJsonAt<{ baseUrl: string }>(isolated.baseUrl, pathname, {
        headers: {
          "forwarded": "host=another.example.test;proto=http",
          "x-forwarded-host": "another.example.test",
          "x-forwarded-proto": "http",
          "x-forwarded-prefix": "/another"
        }
      });
      assert.equal(response.status, 200);
      assert.equal(response.body.baseUrl, advertisedUrl);
    }
  } finally {
    await closeServer(isolated.server);
  }
});

test("native public system config rejects invalid deployment URLs at startup", async () => {
  for (const value of [
    "/lab/api", "ftp://testcenter.example.test/lab",
    "https://user:password@testcenter.example.test", "https://testcenter.example.test/api?mode=test",
    "https://testcenter.example.test/api#anchor", "https://@testcenter.example.test/api",
    "https:///testcenter.example.test/api", "https://127.1/lab/api",
    "http://192.000.002.010:4310/lab/api", "https://testcenter%2eexample.test/lab/api",
    "https://testcenter.example.test:/lab/api", " \t\n", " https://testcenter.example.test/lab/api\n",
    "https://testcenter.example.test/lab/%2e%2e/api",
    "https://testcenter.example.test/lab//api", "https://testcenter.example.test/lab%2fapi",
    "https://testcenter.example.test/lab/%61pi", "https://testcenter..example.test/lab/api"
  ]) {
    await assert.rejects(
      createIsolatedServer({ FIRST_SLICE_STORE: "memory", FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL: value }),
      /FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL must be an absolute HTTP\(S\) URL/u
    );
  }
});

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

test("proof-of-work challenges bind credentials, expire, rotate, and reject replay", async () => {
  const repository = createInMemoryFirstSliceRepository();
  let now = 1_000;
  const oldSecret = "proof-of-work-old-secret-1234567890";
  const currentSecret = "proof-of-work-current-secret-1234567890";
  const credentials = {
    username: "security.admin",
    password: "correct-secret"
  };
  const oldManager = new ProofOfWorkManager(
    repository,
    {
      enabledScopes: ["admin"],
      maxNumber: 64,
      ttlMs: 1_000,
      currentSecret: oldSecret,
      previousSecret: null
    },
    () => now
  );
  const rotatedChallenge = oldManager.createChallenge({
    scope: "admin",
    credentials
  });
  const rotatedSolution = solveProofOfWork(rotatedChallenge);
  const rotatedManager = new ProofOfWorkManager(
    repository,
    {
      enabledScopes: ["admin"],
      maxNumber: 64,
      ttlMs: 1_000,
      currentSecret,
      previousSecret: oldSecret
    },
    () => now
  );

  await assert.rejects(
    rotatedManager.verify(
      "admin",
      { ...credentials, password: "different-secret" },
      rotatedSolution
    ),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_invalid"
  );
  await rotatedManager.verify("admin", credentials, rotatedSolution);
  await assert.rejects(
    rotatedManager.verify("admin", credentials, rotatedSolution),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_replayed"
  );

  const expiringChallenge = rotatedManager.createChallenge({
    scope: "admin",
    credentials
  });
  now += 1_000;
  await assert.rejects(
    rotatedManager.verify(
      "admin",
      credentials,
      solveProofOfWork(expiringChallenge)
    ),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_expired"
  );

  const withoutPreviousKey = new ProofOfWorkManager(repository, {
    enabledScopes: ["admin"],
    maxNumber: 64,
    ttlMs: 1_000,
    currentSecret,
    previousSecret: null
  });
  const legacyChallenge = oldManager.createChallenge({
    scope: "admin",
    credentials
  });
  await assert.rejects(
    withoutPreviousKey.verify(
      "admin",
      credentials,
      solveProofOfWork(legacyChallenge)
    ),
    (error: unknown) =>
      !!error &&
      typeof error === "object" &&
      "errorCode" in error &&
      error.errorCode === "proof_of_work_invalid"
  );
});

test("admin proof of work composes with login rate limiting", async () => {
  const requestedStore = process.env.FIRST_SLICE_STORE;
  const isolatedStore =
    requestedStore === "file" ||
    requestedStore === "sqlite"
      ? requestedStore
      : "memory";
  const isolatedEnvironment: Record<string, string> = {
    FIRST_SLICE_STORE: isolatedStore,
    FIRST_SLICE_ADMIN_LOGIN_MAX_FAILURES: "3",
    FIRST_SLICE_ADMIN_LOGIN_FAILURE_WINDOW_MS: "1000",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "admin",
    FIRST_SLICE_PROOF_OF_WORK_SECRET:
      "integration-proof-of-work-secret-1234567890",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "64",
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "30000"
  };
  if (isolatedStore === "file") {
    isolatedEnvironment.FIRST_SLICE_FILE = `${
      process.env.FIRST_SLICE_FILE ?? ".data/first-slice.json"
    }.${process.pid}.proof-of-work`;
  }
  if (isolatedStore === "sqlite") {
    isolatedEnvironment.FIRST_SLICE_SQLITE_FILE = `${
      process.env.FIRST_SLICE_SQLITE_FILE ?? ".data/first-slice.sqlite"
    }.${process.pid}.proof-of-work.sqlite`;
  }
  const isolated = await createIsolatedServer(isolatedEnvironment);
  const credentials = {
    username: `protected.admin.${process.pid}.${Date.now()}`,
    password: "correct-admin-secret"
  };
  const createChallenge = async (password: string) => {
    const response = await requestJsonAt<CreateProofOfWorkChallengeResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.createProofOfWorkChallenge,
      {
        method: "POST",
        body: {
          scope: "admin",
          credentials: { username: credentials.username, password }
        }
      }
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return solveProofOfWork(response.body);
  };

  try {
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.getRuntimeConfig
    );
    assert.deepEqual(config.body.runtimeConfig.proofOfWork.enabledScopes, [
      "admin"
    ]);
    assert.equal(config.body.runtimeConfig.proofOfWork.maxNumber, 64);
    assert.equal(
      JSON.stringify(config.body).includes(
        "integration-proof-of-work-secret-1234567890"
      ),
      false
    );

    const bootstrap = await requestJsonAt(
      isolated.baseUrl,
      productionApiRoutes.admin.bootstrap,
      { method: "POST", body: credentials }
    );
    assert.equal(bootstrap.status, 201);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const missing = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        productionApiRoutes.admin.signIn,
        { method: "POST", body: credentials }
      );
      assert.equal(missing.status, 400);
      assert.equal(missing.body.error, "proof_of_work_required");
    }

    const emptyPasswordMissingProof = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { username: credentials.username, password: "" }
      }
    );
    assert.equal(emptyPasswordMissingProof.status, 400);
    assert.equal(
      emptyPasswordMissingProof.body.error,
      "proof_of_work_required"
    );

    const emptyPassword = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: {
          username: credentials.username,
          password: "",
          proofOfWork: { admin: await createChallenge("") }
        }
      }
    );
    assert.equal(emptyPassword.status, 401);
    assert.equal(emptyPassword.body.error, "admin_credentials_invalid");

    const wrongPassword = "wrong-admin-secret";
    const rejected = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: {
          username: credentials.username,
          password: wrongPassword,
          proofOfWork: { admin: await createChallenge(wrongPassword) }
        }
      }
    );
    assert.equal(rejected.status, 401);
    assert.equal(rejected.body.error, "admin_credentials_invalid");

    const solution = await createChallenge(credentials.password);
    const accepted = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { ...credentials, proofOfWork: { admin: solution } }
      }
    );
    assert.equal(accepted.status, 200);
    assert.ok(accepted.body.sessionToken);

    const replayed = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { ...credentials, proofOfWork: { admin: solution } }
      }
    );
    assert.equal(replayed.status, 409);
    assert.equal(replayed.body.error, "proof_of_work_replayed");
  } finally {
    await closeServer(isolated.server);
  }
});

test("participant proof of work cannot be bypassed by omitting a roster password", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES: "2",
    FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS: "30000",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "participant",
    FIRST_SLICE_PROOF_OF_WORK_SECRET:
      "participant-proof-of-work-secret-1234567890",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "64",
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "30000"
  });
  const credentials = {
    tenantKey: "demo-tenant",
    workspaceKey: "demo-workspace",
    loginKey: "proof-protected-participant",
    groupKey: "group:proof-protected"
  };
  const createChallenge = async (password: string | undefined) => {
    const response = await requestJsonAt<CreateProofOfWorkChallengeResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.createProofOfWorkChallenge,
      {
        method: "POST",
        body: {
          scope: "participant",
          credentials: { ...credentials, password }
        }
      }
    );
    assert.equal(response.status, 200);
    return solveProofOfWork(response.body);
  };

  try {
    const roster = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/demo-tenant/workspaces/demo-workspace/participant-roster",
      {
        method: "POST",
        body: {
          rosterText: [
            "loginKey,groupKey,bookletKey,pw",
            "proof-protected-participant,group:proof-protected,booklet:demo,correct-participant-secret"
          ].join("\n")
        }
      }
    );
    assert.equal(roster.status, 201);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const missingProof = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        productionApiRoutes.participant.signIn,
        { method: "POST", body: credentials }
      );
      assert.equal(missingProof.status, 400);
      assert.equal(missingProof.body.error, "proof_of_work_required");
    }

    const invalidPassword = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.participant.signIn,
      {
        method: "POST",
        body: {
          ...credentials,
          proofOfWork: {
            participant: await createChallenge(undefined)
          }
        }
      }
    );
    assert.equal(invalidPassword.status, 401);
    assert.equal(invalidPassword.body.error, "participant_password_invalid");

    const password = "correct-participant-secret";
    const accepted = await requestJsonAt<{
      participantSession: { loginKey: string };
    }>(isolated.baseUrl, productionApiRoutes.participant.signIn, {
      method: "POST",
      body: {
        ...credentials,
        password,
        proofOfWork: {
          participant: await createChallenge(password)
        }
      }
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.participantSession.loginKey, credentials.loginKey);
  } finally {
    await closeServer(isolated.server);
  }
});

test("canonical second-code proof permits participant sign-in and direct launch", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    REQUIRE_LOGIN_PASSWORD: "false",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "second_code",
    FIRST_SLICE_PROOF_OF_WORK_SECRET: "owned-canonical-second-code-proof-test-secret",
    FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "64",
    FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "30000"
  });
  const credentials = {
    tenantKey: "demo-tenant", workspaceKey: "demo-workspace",
    loginKey: "owned-second-code", groupKey: "group:owned-second-code", participantCode: "OwnedCode"
  };
  const bookletKey = "booklet:demo";
  const post = <T>(path: string, body: unknown, headers?: Record<string, string>) =>
    requestJsonAt<T>(isolated.baseUrl, path, { method: "POST", body, headers });

  try {
    const admin = await post<{ sessionToken: string }>(productionApiRoutes.admin.signIn, {
      username: "demo-admin", password: "demo-admin-password"
    });
    assert.equal(admin.status, 200);
    const rosterText = `<Testtakers>
      <Group id="${credentials.groupKey}">
        <Login name="${credentials.loginKey}" mode="run-hot-return">
          <Booklet codes="${credentials.participantCode}">${bookletKey}</Booklet>
        </Login>
      </Group>
    </Testtakers>`;
    const roster = await post<{ importedCount: number }>(
      `/api/v1/tenants/${credentials.tenantKey}/workspaces/${credentials.workspaceKey}/participant-roster`,
      { rosterText },
      { authorization: `Bearer ${admin.body.sessionToken}` }
    );
    assert.equal(roster.status, 201);
    assert.equal(roster.body.importedCount, 1);

    const createProof = async () => {
      const challenge = await post<CreateProofOfWorkChallengeResponse>(
        productionApiRoutes.system.createProofOfWorkChallenge, { scope: "second_code", credentials }
      );
      assert.equal(challenge.status, 200);
      return { second_code: solveProofOfWork(challenge.body) };
    };

    const missing = await post<{ error: string }>(productionApiRoutes.participant.signIn, credentials);
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, "proof_of_work_required");
    const signedIn = await post<ParticipantSignInResponse>(productionApiRoutes.participant.signIn, {
      ...credentials, proofOfWork: await createProof()
    });
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.body.participantSession.loginKey, credentials.loginKey);
    assert.equal(signedIn.body.participantSession.participantCode, credentials.participantCode);
    assert.deepEqual(signedIn.body.booklets.map(booklet => booklet.bookletKey), [bookletKey]);

    const launched = await post<ParticipantLaunchResponse>(productionApiRoutes.participant.launch, {
      ...credentials, bookletKey, proofOfWork: await createProof()
    });
    assert.equal(launched.status, 200);
    assert.equal(launched.body.participantSession.participantSessionId, signedIn.body.participantSession.participantSessionId);
    assert.equal(launched.body.testRun.bookletKey, bookletKey);
    assert.equal(launched.body.testRun.status, "running");
  } finally {
    await closeServer(isolated.server);
  }
});

test("disabled proof-of-work mode preserves direct authentication contracts", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
    FIRST_SLICE_PROOF_OF_WORK_SECRET: ""
  });
  const credentials = {
    username: `disabled.proof.${process.pid}.${Date.now()}`,
    password: "disabled-proof-admin-secret"
  };
  try {
    const bootstrap = await requestJsonAt(
      isolated.baseUrl,
      productionApiRoutes.admin.bootstrap,
      { method: "POST", body: credentials }
    );
    assert.equal(bootstrap.status, 201);
    const signIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      { method: "POST", body: credentials }
    );
    assert.equal(signIn.status, 200);
    assert.ok(signIn.body.sessionToken);

    const challenge = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.system.createProofOfWorkChallenge,
      {
        method: "POST",
        body: { scope: "admin", credentials }
      }
    );
    assert.equal(challenge.status, 409);
    assert.equal(challenge.body.error, "proof_of_work_scope_disabled");
  } finally {
    await closeServer(isolated.server);
  }
});

test("bug-report endpoints keep direct delivery disabled without server credentials", async () => {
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
});

test("bug-report configuration exposes the target but keeps its token server-only", async () => {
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
});

test("bug-report provider transport through the public HTTP API", async t => {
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
});

test("system-check speed-test endpoints transfer exact package sizes", async () => {
  const download = await fetch(`${baseUrl}/speed-test/random-package/4096`, {
    cache: "no-store"
  });
  assert.equal(download.status, 200);
  assertSecurityHeaders(download);
  assert.equal(download.headers.get("content-length"), "4096");
  assert.equal(download.headers.get("cache-control"), "no-store, no-transform");
  const payload = Buffer.from(await download.arrayBuffer());
  assert.equal(payload.byteLength, 4096);
  assert.ok(payload.equals(Buffer.from("a".repeat(4095) + "=")));

  for (const size of [16, 65536, 65537, 131074]) {
    const streamed = await fetch(`${baseUrl}/speed-test/random-package/${size}`);
    assert.equal(streamed.status, 200);
    assert.equal(streamed.headers.get("content-length"), String(size));
    const bytes = Buffer.from(await streamed.arrayBuffer());
    assert.ok(bytes.equals(Buffer.from("a".repeat(size - 1) + "=")), `IQB payload for ${size} bytes`);
  }

  const uploadBody = "u".repeat(8192);
  const upload = await fetch(`${baseUrl}/speed-test/random-package`, {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: uploadBody
  });
  assert.equal(upload.status, 200);
  assertSecurityHeaders(upload);
  const uploadPayload = await upload.json() as {
    requestTime: number;
    packageReceivedSize: number;
  };
  assert.equal(uploadPayload.packageReceivedSize, 8192);
  assert.equal(Number.isFinite(uploadPayload.requestTime), true);

  const invalidDownload = await requestJson<{ error: string }>(
    "/speed-test/random-package/15"
  );
  assert.equal(invalidDownload.status, 406);
  assert.equal(
    invalidDownload.body.error,
    "system_check_speed_test_size_unsupported"
  );
});

test("system time exposes the configured participant timezone without caching", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_PARTICIPANT_TIME_ZONE: "Pacific/Auckland"
  });
  try {
    const beforeRequest = Date.now();
    const response = await fetch(
      `${isolated.baseUrl}${productionApiRoutes.system.getTime}`
    );
    const afterRequest = Date.now();

    assert.equal(response.status, 200);
    assertSecurityHeaders(response);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const payload = await response.json() as GetSystemTimeResponse;
    assert.equal(payload.timezone, "Pacific/Auckland");
    assert.equal(payload.timestamp >= beforeRequest, true);
    assert.equal(payload.timestamp <= afterRequest, true);

    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.getRuntimeConfig
    );
    assert.equal(
      config.body.runtimeConfig.participantAccessTimeZone,
      "Pacific/Auckland"
    );
  } finally {
    await closeServer(isolated.server);
  }
});

test("configured admin password policy is exposed and enforced on every password write", async () => {
  const configuredPattern = "^(?=.*[A-Z])(?=.*\\d).+$";
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH: "12",
    FIRST_SLICE_ADMIN_PASSWORD_PATTERN: configuredPattern
  });
  try {
    const config = await requestJsonAt<GetRuntimeConfigResponse>(
      isolated.baseUrl,
      productionApiRoutes.system.getRuntimeConfig
    );
    assert.equal(config.status, 200);
    assert.deepEqual(config.body.runtimeConfig.adminPasswordPolicy, {
      minimumLength: 12,
      maximumLength: 60,
      pattern: configuredPattern
    });
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceAdminPasswordMinLengthPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceAdminPasswordPatternPresent,
      true
    );

    for (const [password, violation] of [
      ["Aa1short", "minimum_length"],
      ["lowercase-password-123", "pattern"]
    ] as const) {
      const rejected = await requestJsonAt<{
        error: string;
        details: { violation: string; pattern: string };
      }>(isolated.baseUrl, productionApiRoutes.admin.bootstrap, {
        method: "POST",
        body: { username: "policy.admin", password }
      });
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body.error, "admin_password_policy_violation");
      assert.equal(rejected.body.details.violation, violation);
      assert.equal(rejected.body.details.pattern, configuredPattern);
    }

    const bootstrapPassword = "PolicyAdmin123!";
    const bootstrap = await requestJsonAt<BootstrapAdminUserResponse>(
      isolated.baseUrl,
      productionApiRoutes.admin.bootstrap,
      {
        method: "POST",
        body: { username: "policy.admin", password: bootstrapPassword }
      }
    );
    assert.equal(bootstrap.status, 201);

    const signIn = await requestJsonAt<AdminSignInResponse>(
      isolated.baseUrl,
      productionApiRoutes.admin.signIn,
      {
        method: "POST",
        body: { username: "policy.admin", password: bootstrapPassword }
      }
    );
    assert.equal(signIn.status, 200);
    const authorization = `Bearer ${signIn.body.sessionToken}`;

    const rejectedCreate = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.createUser,
      {
        method: "POST",
        headers: { authorization },
        body: {
          username: "policy.target",
          password: "lowercase-password-123",
          roleAssignments: []
        }
      }
    );
    assert.equal(rejectedCreate.status, 400);
    assert.equal(rejectedCreate.body.error, "admin_password_policy_violation");

    const created = await requestJsonAt<CreateAdminUserResponse>(
      isolated.baseUrl,
      productionApiRoutes.admin.createUser,
      {
        method: "POST",
        headers: { authorization },
        body: {
          username: "policy.target",
          password: "PolicyTarget123!",
          roleAssignments: []
        }
      }
    );
    assert.equal(created.status, 201);

    const rejectedReset = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.resetPassword.replace(
        ":adminUserId",
        encodeURIComponent(created.body.adminUser.adminUserId)
      ),
      {
        method: "POST",
        headers: { authorization },
        body: { password: "lowercase-password-456" }
      }
    );
    assert.equal(rejectedReset.status, 400);
    assert.equal(rejectedReset.body.error, "admin_password_policy_violation");

    const rejectedOwnChange = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      productionApiRoutes.admin.changeOwnPassword,
      {
        method: "POST",
        headers: { authorization },
        body: {
          currentPassword: bootstrapPassword,
          password: "lowercase-password-789"
        }
      }
    );
    assert.equal(rejectedOwnChange.status, 400);
    assert.equal(
      rejectedOwnChange.body.error,
      "admin_password_policy_violation"
    );
  } finally {
    await closeServer(isolated.server);
  }
});

test("admin bootstrap and bearer session lifecycle", async () => {
  const maximumLengthAdminPassword = "r".repeat(
    adminPasswordPolicy.maximumLength
  );
  const overlongAdminPassword = "p".repeat(
    adminPasswordPolicy.maximumLength + 1
  );
  const rejectedOverlongBootstrap = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/bootstrap",
    {
      method: "POST",
      body: {
        username: "Overlong.Bootstrap",
        password: overlongAdminPassword
      }
    }
  );
  assert.equal(rejectedOverlongBootstrap.status, 400);
  assert.equal(
    rejectedOverlongBootstrap.body.error,
    "admin_password_policy_violation"
  );

  const bootstrap = await requestJson<{
    adminUser: {
      adminUserId: string;
      username: string;
      displayName: string;
      status: string;
      passwordHash?: string;
    };
    roleAssignments: Array<{
      roleAssignmentId: string;
      adminUserId: string;
      role: string;
      tenantId: string | null;
      workspaceId: string | null;
    }>;
  }>("/api/v1/admin/auth/bootstrap", {
    method: "POST",
    body: {
      username: "Integration.Admin",
      displayName: "Integration Admin",
      password: "integration-secret"
    }
  });

  assert.equal(bootstrap.status, 201);
  assert.equal(bootstrap.body.adminUser.username, "integration.admin");
  assert.equal(bootstrap.body.adminUser.displayName, "Integration Admin");
  assert.equal(bootstrap.body.adminUser.status, "active");
  assert.equal(bootstrap.body.adminUser.passwordHash, undefined);
  assert.equal(bootstrap.body.roleAssignments.length, 1);
  assert.equal(bootstrap.body.roleAssignments[0]?.role, "platform_admin");
  assert.equal(
    bootstrap.body.roleAssignments[0]?.adminUserId,
    bootstrap.body.adminUser.adminUserId
  );
  assert.equal(bootstrap.body.roleAssignments[0]?.tenantId, null);
  assert.equal(bootstrap.body.roleAssignments[0]?.workspaceId, null);

  const duplicateBootstrap = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/bootstrap",
    {
      method: "POST",
      body: {
        username: "Second.Admin",
        password: "integration-secret"
      }
    }
  );

  assert.equal(duplicateBootstrap.status, 409);
  assert.equal(duplicateBootstrap.body.error, "admin_bootstrap_already_completed");

  const rejectedSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "wrong-secret"
      }
    }
  );

  assert.equal(rejectedSignIn.status, 401);
  assert.equal(rejectedSignIn.body.error, "admin_credentials_invalid");

  const signIn = await requestJson<{
    adminUser: { adminUserId: string; username: string };
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
    roleAssignments: Array<{ role: string }>;
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });

  assert.equal(signIn.status, 200);
  assert.equal(signIn.body.adminUser.adminUserId, bootstrap.body.adminUser.adminUserId);
  assert.equal(typeof signIn.body.sessionToken, "string");
  assert.ok(signIn.body.sessionToken.length > 20);
  assert.equal(signIn.body.adminSession.token, undefined);
  assert.equal(signIn.body.adminSession.revokedAt, null);
  assert.equal(signIn.body.roleAssignments[0]?.role, "platform_admin");

  const missingSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session"
  );

  assert.equal(missingSession.status, 401);
  assert.equal(missingSession.body.error, "admin_session_missing");

  const currentSession = await requestJson<{
    adminUser: { adminUserId: string; username: string };
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
    roleAssignments: Array<{ role: string }>;
  }>("/api/v1/admin/auth/current-session", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(currentSession.status, 200);
  assert.equal(
    currentSession.body.adminSession.adminSessionId,
    signIn.body.adminSession.adminSessionId
  );
  assert.equal(currentSession.body.adminSession.token, undefined);
  assert.equal(currentSession.body.adminSession.revokedAt, null);
  assert.equal(currentSession.body.roleAssignments[0]?.role, "platform_admin");

  const missingSessionListSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions"
  );

  assert.equal(missingSessionListSession.status, 401);
  assert.equal(missingSessionListSession.body.error, "admin_session_missing");

  const adminSessions = await requestJson<{
    items: Array<{
      adminSession: {
        adminSessionId: string;
        adminUserId: string;
        token?: string;
        revokedAt: string | null;
      };
      adminUser: { adminUserId: string; username: string; passwordHash?: string };
      status: string;
    }>;
  }>("/api/v1/admin/auth/sessions?status=active&limit=1", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(adminSessions.status, 200);
  assert.equal(adminSessions.body.items.length, 1);
  assert.equal(
    adminSessions.body.items[0]?.adminSession.adminSessionId,
    signIn.body.adminSession.adminSessionId
  );
  assert.equal(adminSessions.body.items[0]?.adminSession.token, undefined);
  assert.equal(adminSessions.body.items[0]?.adminUser.passwordHash, undefined);
  assert.equal(adminSessions.body.items[0]?.status, "active");

  const secondSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });

  assert.equal(secondSignIn.status, 200);
  assert.notEqual(secondSignIn.body.sessionToken, signIn.body.sessionToken);

  const missingAdminSessionBatchSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions:revoke",
    {
      method: "POST",
      body: {
        adminSessionIds: [secondSignIn.body.adminSession.adminSessionId]
      }
    }
  );
  assert.equal(missingAdminSessionBatchSession.status, 401);
  assert.equal(missingAdminSessionBatchSession.body.error, "admin_session_missing");

  const invalidAdminSessionBatch = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions:revoke",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: { adminSessionIds: [] }
    }
  );
  assert.equal(invalidAdminSessionBatch.status, 400);
  assert.equal(invalidAdminSessionBatch.body.error, "admin_session_ids_invalid");

  const thirdSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  const fourthSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  assert.equal(thirdSignIn.status, 200);
  assert.equal(fourthSignIn.status, 200);

  const revokedSessionBatch = await requestJson<{
    requestedCount: number;
    adminSessions: Array<{ adminSessionId: string; token?: string }>;
    failures: Array<{
      adminSessionId: string;
      statusCode: number;
      error: string;
    }>;
  }>("/api/v1/admin/auth/sessions:revoke", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      adminSessionIds: [
        thirdSignIn.body.adminSession.adminSessionId,
        "missing-admin-session",
        signIn.body.adminSession.adminSessionId,
        thirdSignIn.body.adminSession.adminSessionId,
        fourthSignIn.body.adminSession.adminSessionId
      ]
    }
  });
  assert.equal(revokedSessionBatch.status, 200);
  assert.equal(revokedSessionBatch.body.requestedCount, 4);
  assert.deepEqual(
    revokedSessionBatch.body.adminSessions.map(session => session.adminSessionId),
    [
      thirdSignIn.body.adminSession.adminSessionId,
      fourthSignIn.body.adminSession.adminSessionId
    ]
  );
  assert.equal(
    revokedSessionBatch.body.adminSessions.every(session => session.token === undefined),
    true
  );
  assert.deepEqual(
    revokedSessionBatch.body.failures.map(failure => ({
      adminSessionId: failure.adminSessionId,
      statusCode: failure.statusCode,
      error: failure.error
    })),
    [
      {
        adminSessionId: "missing-admin-session",
        statusCode: 404,
        error: "admin_session_not_found"
      },
      {
        adminSessionId: signIn.body.adminSession.adminSessionId,
        statusCode: 409,
        error: "admin_self_session_revoke_forbidden"
      }
    ]
  );

  for (const revokedToken of [
    thirdSignIn.body.sessionToken,
    fourthSignIn.body.sessionToken
  ]) {
    const revokedBatchSessionCurrent = await requestJson<{ error: string }>(
      "/api/v1/admin/auth/current-session",
      { headers: { authorization: `Bearer ${revokedToken}` } }
    );
    assert.equal(revokedBatchSessionCurrent.status, 401);
    assert.equal(revokedBatchSessionCurrent.body.error, "admin_session_invalid");
  }

  const missingAdminSessionRevokeSession = await requestJson<{ error: string }>(
    `/api/v1/admin/auth/sessions/${secondSignIn.body.adminSession.adminSessionId}`,
    { method: "DELETE" }
  );

  assert.equal(missingAdminSessionRevokeSession.status, 401);
  assert.equal(missingAdminSessionRevokeSession.body.error, "admin_session_missing");

  const selfSessionRevoke = await requestJson<{ error: string }>(
    `/api/v1/admin/auth/sessions/${signIn.body.adminSession.adminSessionId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(selfSessionRevoke.status, 409);
  assert.equal(
    selfSessionRevoke.body.error,
    "admin_self_session_revoke_forbidden"
  );

  const revokedOtherSession = await requestJson<{
    adminSession: { adminSessionId: string; token?: string; revokedAt: string | null };
  }>(`/api/v1/admin/auth/sessions/${secondSignIn.body.adminSession.adminSessionId}`, {
    method: "DELETE",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(revokedOtherSession.status, 200);
  assert.equal(
    revokedOtherSession.body.adminSession.adminSessionId,
    secondSignIn.body.adminSession.adminSessionId
  );
  assert.equal(revokedOtherSession.body.adminSession.token, undefined);
  assert.equal(typeof revokedOtherSession.body.adminSession.revokedAt, "string");

  const revokedOtherSessionCurrent = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${secondSignIn.body.sessionToken}`
      }
    }
  );

  assert.equal(revokedOtherSessionCurrent.status, 401);
  assert.equal(revokedOtherSessionCurrent.body.error, "admin_session_invalid");

  const revokedAdminSessions = await requestJson<{
    items: Array<{ adminSession: { adminSessionId: string }; status: string }>;
  }>("/api/v1/admin/auth/sessions?status=revoked", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(revokedAdminSessions.status, 200);
  assert.equal(
    revokedAdminSessions.body.items.some(
      item =>
        item.adminSession.adminSessionId ===
          secondSignIn.body.adminSession.adminSessionId &&
        item.status === "revoked"
    ),
    true
  );

  const adminSessionsCsvResponse = await fetch(
    `${baseUrl}/api/v1/admin/auth/sessions.csv?status=revoked`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`,
        accept: "text/csv"
      }
    }
  );
  const adminSessionsCsvBody = await adminSessionsCsvResponse.text();

  assert.equal(adminSessionsCsvResponse.status, 200);
  assertSecurityHeaders(adminSessionsCsvResponse);
  assert.match(
    adminSessionsCsvResponse.headers.get("content-type") ?? "",
    /text\/csv/
  );
  assert.match(
    adminSessionsCsvResponse.headers.get("content-disposition") ?? "",
    /admin-sessions\.csv/
  );
  assert.match(
    adminSessionsCsvBody,
    /^"adminSessionId","adminUserId","username","displayName","userStatus","sessionStatus","createdAt","expiresAt","revokedAt"/
  );
  assert.match(adminSessionsCsvBody, /"revoked"/);
  assert.equal(adminSessionsCsvBody.includes(secondSignIn.body.sessionToken), false);

  const missingAdminSessionsCsvSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions.csv"
  );

  assert.equal(missingAdminSessionsCsvSession.status, 401);
  assert.equal(missingAdminSessionsCsvSession.body.error, "admin_session_missing");

  const missingAdminSessionRevokeTarget = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions/missing-session",
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(missingAdminSessionRevokeTarget.status, 404);
  assert.equal(
    missingAdminSessionRevokeTarget.body.error,
    "admin_session_not_found"
  );

  const invalidAdminSessionStatus = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions?status=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminSessionStatus.status, 400);
  assert.equal(
    invalidAdminSessionStatus.body.error,
    "admin_session_status_invalid"
  );

  const invalidAdminSessionLimit = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sessions?limit=0",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminSessionLimit.status, 400);
  assert.equal(invalidAdminSessionLimit.body.error, "admin_session_limit_invalid");

  const missingDirectorySession = await requestJson<{ error: string }>(
    "/api/v1/admin/users"
  );

  assert.equal(missingDirectorySession.status, 401);
  assert.equal(missingDirectorySession.body.error, "admin_session_missing");

  const missingAuditSession = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events"
  );

  assert.equal(missingAuditSession.status, 401);
  assert.equal(missingAuditSession.body.error, "admin_session_missing");

  const adminUsers = await requestJson<{
    items: Array<{
      adminUser: { adminUserId: string; username: string; passwordHash?: string };
      roleAssignments: Array<{ roleAssignmentId: string; role: string }>;
    }>;
  }>("/api/v1/admin/users", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(adminUsers.status, 200);
  assert.equal(adminUsers.body.items.length, 1);
  assert.equal(
    adminUsers.body.items[0]?.adminUser.adminUserId,
    bootstrap.body.adminUser.adminUserId
  );
  assert.equal(adminUsers.body.items[0]?.adminUser.username, "integration.admin");
  assert.equal(adminUsers.body.items[0]?.adminUser.passwordHash, undefined);
  assert.equal(
    adminUsers.body.items[0]?.roleAssignments[0]?.role,
    "platform_admin"
  );

  const selfRevokePlatformRole = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${bootstrap.body.adminUser.adminUserId}/role-assignments/${adminUsers.body.items[0]?.roleAssignments[0]?.roleAssignmentId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(selfRevokePlatformRole.status, 409);
  assert.equal(
    selfRevokePlatformRole.body.error,
    "admin_self_revoke_platform_role_forbidden"
  );

  const adminTenantKey = "admin-directory-tenant";
  const adminWorkspaceKey = "admin-directory-workspace";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey: adminTenantKey, displayName: "Admin Directory Tenant" }
  });
  await requestJson(`/api/v1/tenants/${adminTenantKey}/workspaces`, {
    method: "POST",
    body: {
      workspaceKey: adminWorkspaceKey,
      displayName: "Admin Directory Workspace"
    }
  });

  const listedTenants = await requestJson<{
    items: Array<{ tenantKey: string; displayName: string }>;
  }>("/api/v1/platform/tenants");

  assert.equal(listedTenants.status, 200);
  assert.equal(
    listedTenants.body.items.some(
      tenant =>
        tenant.tenantKey === adminTenantKey &&
        tenant.displayName === "Admin Directory Tenant"
    ),
    true
  );

  const listedWorkspaces = await requestJson<{
    items: Array<{ workspaceKey: string; displayName: string }>;
  }>(`/api/v1/tenants/${adminTenantKey}/workspaces`);

  assert.equal(listedWorkspaces.status, 200);
  assert.equal(listedWorkspaces.body.items.length, 1);
  assert.equal(listedWorkspaces.body.items[0]?.workspaceKey, adminWorkspaceKey);
  assert.equal(
    listedWorkspaces.body.items[0]?.displayName,
    "Admin Directory Workspace"
  );

  const rejectedOverlongAdminUser = await requestJson<{ error: string }>(
    "/api/v1/admin/users",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        username: "overlong.workspace.admin",
        password: overlongAdminPassword,
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: adminTenantKey,
            workspaceKey: adminWorkspaceKey
          }
        ]
      }
    }
  );
  assert.equal(rejectedOverlongAdminUser.status, 400);
  assert.equal(
    rejectedOverlongAdminUser.body.error,
    "admin_password_policy_violation"
  );

  const createdAdminUser = await requestJson<{
    adminUser: {
      adminUserId: string;
      username: string;
      displayName: string;
      status: string;
      passwordHash?: string;
    };
    roleAssignments: Array<{
      roleAssignmentId: string;
      role: string;
      accessMode: string;
      tenantId: string | null;
      workspaceId: string | null;
    }>;
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "Workspace.Admin",
      displayName: "Workspace Admin",
      password: "workspace-secret",
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(createdAdminUser.status, 201);
  assert.equal(createdAdminUser.body.adminUser.username, "workspace.admin");
  assert.equal(createdAdminUser.body.adminUser.displayName, "Workspace Admin");
  assert.equal(createdAdminUser.body.adminUser.status, "active");
  assert.equal(createdAdminUser.body.adminUser.passwordHash, undefined);
  assert.equal(createdAdminUser.body.roleAssignments.length, 1);
  assert.equal(createdAdminUser.body.roleAssignments[0]?.role, "workspace_admin");
  assert.equal(createdAdminUser.body.roleAssignments[0]?.accessMode, "read_write");
  assert.equal(typeof createdAdminUser.body.roleAssignments[0]?.tenantId, "string");
  assert.equal(
    typeof createdAdminUser.body.roleAssignments[0]?.workspaceId,
    "string"
  );

  const invalidAdminAccessWindow = await requestJson<{ error: string }>(
    "/api/v1/admin/users",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        username: "invalid.access.window",
        password: "invalid-access-window-secret",
        validFrom: "2999-01-02T00:00:00.000Z",
        validTo: "2999-01-01T00:00:00.000Z",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: adminTenantKey,
            workspaceKey: adminWorkspaceKey
          }
        ]
      }
    }
  );

  assert.equal(invalidAdminAccessWindow.status, 400);
  assert.equal(
    invalidAdminAccessWindow.body.error,
    "admin_access_window_invalid"
  );

  const invalidAdminAccessWindowUpdate = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        validFrom: "2999-01-02T00:00:00.000Z",
        validTo: "2999-01-01T00:00:00.000Z"
      }
    }
  );
  assert.equal(invalidAdminAccessWindowUpdate.status, 400);
  assert.equal(
    invalidAdminAccessWindowUpdate.body.error,
    "admin_access_window_invalid"
  );

  const invalidAdminCustomTextsUpdate = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        customTexts: {
          "invalid key": "This key must be rejected."
        }
      }
    }
  );
  assert.equal(invalidAdminCustomTextsUpdate.status, 400);
  assert.equal(
    invalidAdminCustomTextsUpdate.body.error,
    "admin_custom_texts_invalid"
  );

  const futureAccessAdmin = await requestJson<{
    adminUser: {
      adminUserId: string;
      validFrom: string | null;
      firstSignedInAt: string | null;
    };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "future.access.admin",
      password: "future-access-secret",
      validFrom: "2999-01-01T00:00:00.000Z",
      customTexts: {
        gm_selection_text_scheduled: "Monitor available from $date"
      },
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(futureAccessAdmin.status, 201);
  assert.equal(
    futureAccessAdmin.body.adminUser.validFrom,
    "2999-01-01T00:00:00.000Z"
  );
  assert.equal(futureAccessAdmin.body.adminUser.firstSignedInAt, null);
  const futureAccessWrongPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "future.access.admin",
        password: "wrong-future-access-secret"
      }
    }
  );
  assert.equal(futureAccessWrongPassword.status, 401);
  assert.equal(
    futureAccessWrongPassword.body.error,
    "admin_credentials_invalid"
  );
  const futureAccessSignIn = await requestJson<{
    error: string;
    details: {
      accessStatus: string;
      accessAt: string;
      customTexts: Record<string, string>;
    };
  }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "future.access.admin",
        password: "future-access-secret"
      }
    }
  );
  assert.equal(futureAccessSignIn.status, 403);
  assert.equal(futureAccessSignIn.body.error, "admin_access_not_started");
  assert.equal(futureAccessSignIn.body.details.accessStatus, "scheduled");
  assert.equal(
    futureAccessSignIn.body.details.accessAt,
    "2999-01-01T00:00:00.000Z"
  );
  assert.equal(
    futureAccessSignIn.body.details.customTexts.gm_selection_text_scheduled,
    "Monitor available from $date"
  );

  const expiredAccessAdmin = await requestJson<{
    adminUser: {
      adminUserId: string;
      validTo: string | null;
      firstSignedInAt: string | null;
    };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "expired.access.admin",
      password: "expired-access-secret",
      validTo: "2000-01-01T00:00:00.000Z",
      customTexts: {
        gm_selection_text_expired: "Monitor expired at %date"
      },
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(expiredAccessAdmin.status, 201);
  assert.equal(
    expiredAccessAdmin.body.adminUser.validTo,
    "2000-01-01T00:00:00.000Z"
  );
  const expiredAccessWrongPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "expired.access.admin",
        password: "wrong-expired-access-secret"
      }
    }
  );
  assert.equal(expiredAccessWrongPassword.status, 401);
  assert.equal(
    expiredAccessWrongPassword.body.error,
    "admin_credentials_invalid"
  );
  const expiredAccessSignIn = await requestJson<{
    error: string;
    details: {
      accessStatus: string;
      accessAt: string;
      customTexts: Record<string, string>;
    };
  }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "expired.access.admin",
        password: "expired-access-secret"
      }
    }
  );
  assert.equal(expiredAccessSignIn.status, 410);
  assert.equal(expiredAccessSignIn.body.error, "admin_access_expired");
  assert.equal(expiredAccessSignIn.body.details.accessStatus, "expired");
  assert.equal(
    expiredAccessSignIn.body.details.accessAt,
    "2000-01-01T00:00:00.000Z"
  );
  assert.equal(
    expiredAccessSignIn.body.details.customTexts.gm_selection_text_expired,
    "Monitor expired at %date"
  );

  const scheduledPasswordHandoffAdmins = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string; username: string } }>;
  }>("/api/v1/admin/users?accessStatus=scheduled&passwordChangeRequired=true", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });
  assert.equal(scheduledPasswordHandoffAdmins.status, 200);
  assert.deepEqual(
    scheduledPasswordHandoffAdmins.body.items.map(
      item => item.adminUser.adminUserId
    ),
    [futureAccessAdmin.body.adminUser.adminUserId]
  );

  const expiredPasswordHandoffAdmins = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string; username: string } }>;
  }>("/api/v1/admin/users?accessStatus=expired&passwordChangeRequired=true", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });
  assert.equal(expiredPasswordHandoffAdmins.status, 200);
  assert.deepEqual(
    expiredPasswordHandoffAdmins.body.items.map(
      item => item.adminUser.adminUserId
    ),
    [expiredAccessAdmin.body.adminUser.adminUserId]
  );

  const availableCompletedHandoffs = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string; username: string } }>;
  }>("/api/v1/admin/users?accessStatus=available&passwordChangeRequired=false", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });
  assert.equal(availableCompletedHandoffs.status, 200);
  assert.deepEqual(
    availableCompletedHandoffs.body.items.map(
      item => item.adminUser.adminUserId
    ),
    [bootstrap.body.adminUser.adminUserId]
  );

  const firstLoginWindowValidTo = new Date(
    Date.now() + 10 * 60_000
  ).toISOString();
  const firstLoginWindowAdmin = await requestJson<{
    adminUser: {
      validTo: string | null;
      validForMinutes: number | null;
      firstSignedInAt: string | null;
    };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      username: "first.login.window.admin",
      password: "first-login-window-secret",
      validTo: firstLoginWindowValidTo,
      validForMinutes: 45,
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey: adminTenantKey,
          workspaceKey: adminWorkspaceKey
        }
      ]
    }
  });

  assert.equal(firstLoginWindowAdmin.status, 201);
  assert.equal(
    firstLoginWindowAdmin.body.adminUser.validTo,
    firstLoginWindowValidTo
  );
  assert.equal(firstLoginWindowAdmin.body.adminUser.validForMinutes, 45);
  assert.equal(firstLoginWindowAdmin.body.adminUser.firstSignedInAt, null);
  const firstLoginWindowSignIn = await requestJson<{
    adminUser: { validForMinutes: number; firstSignedInAt: string };
    adminSession: { createdAt: string; expiresAt: string };
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "first.login.window.admin",
      password: "first-login-window-secret"
    }
  });

  assert.equal(firstLoginWindowSignIn.status, 200);
  assert.equal(firstLoginWindowSignIn.body.adminUser.validForMinutes, 45);
  assert.ok(firstLoginWindowSignIn.body.adminUser.firstSignedInAt);
  assert.equal(
    firstLoginWindowSignIn.body.adminUser.firstSignedInAt,
    firstLoginWindowSignIn.body.adminSession.createdAt
  );
  assert.equal(
    Date.parse(firstLoginWindowSignIn.body.adminSession.expiresAt),
    Date.parse(firstLoginWindowValidTo)
  );
  assert.ok(firstLoginWindowSignIn.body.sessionToken.length > 20);

  const duplicateRoleAssignment = await requestJson<{
    roleAssignments: Array<{ role: string; accessMode: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        role: "workspace_admin",
        accessMode: "RO",
        tenantKey: adminTenantKey,
        workspaceKey: adminWorkspaceKey
      }
    }
  );

  assert.equal(duplicateRoleAssignment.status, 200);
  assert.equal(
    duplicateRoleAssignment.body.roleAssignments.filter(
      roleAssignment => roleAssignment.role === "workspace_admin"
    ).length,
    1
  );
  assert.equal(
    duplicateRoleAssignment.body.roleAssignments.find(
      roleAssignment => roleAssignment.role === "workspace_admin"
    )?.accessMode,
    "read_only"
  );

  const restoredWriteRoleAssignment = await requestJson<{
    roleAssignments: Array<{ role: string; accessMode: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        role: "workspace_admin",
        accessMode: "RW",
        tenantKey: adminTenantKey,
        workspaceKey: adminWorkspaceKey
      }
    }
  );
  assert.equal(
    restoredWriteRoleAssignment.body.roleAssignments.find(
      roleAssignment => roleAssignment.role === "workspace_admin"
    )?.accessMode,
    "read_write"
  );

  const assignedTenantRole = await requestJson<{
    roleAssignments: Array<{ roleAssignmentId: string; role: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: {
        role: "tenant_admin",
        tenantKey: adminTenantKey
      }
    }
  );

  assert.equal(assignedTenantRole.status, 200);
  const tenantRoleAssignmentId = assignedTenantRole.body.roleAssignments.find(
    roleAssignment => roleAssignment.role === "tenant_admin"
  )?.roleAssignmentId;
  assert.ok(
    tenantRoleAssignmentId,
    "Expected tenant admin role assignment to be created."
  );
  assert.equal(
    assignedTenantRole.body.roleAssignments.filter(
      roleAssignment => roleAssignment.role === "tenant_admin"
    ).length,
    1
  );

  const revokedTenantRole = await requestJson<{
    roleAssignments: Array<{ roleAssignmentId: string; role: string }>;
  }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments/${tenantRoleAssignmentId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(revokedTenantRole.status, 200);
  assert.equal(
    revokedTenantRole.body.roleAssignments.some(
      roleAssignment => roleAssignment.role === "tenant_admin"
    ),
    false
  );
  assert.equal(
    revokedTenantRole.body.roleAssignments.some(
      roleAssignment => roleAssignment.role === "workspace_admin"
    ),
    true
  );

  const missingTenantRoleRevoke = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/role-assignments/${tenantRoleAssignmentId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(missingTenantRoleRevoke.status, 404);
  assert.equal(
    missingTenantRoleRevoke.body.error,
    "admin_role_assignment_not_found"
  );

  const rejectedOverlongReset = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/password`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: { password: overlongAdminPassword }
    }
  );
  assert.equal(rejectedOverlongReset.status, 400);
  assert.equal(
    rejectedOverlongReset.body.error,
    "admin_password_policy_violation"
  );

  const resetPassword = await requestJson<{
    adminUser: {
      adminUserId: string;
      username: string;
      passwordChangeRequired: boolean;
      passwordHash?: string;
    };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}/password`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: { password: maximumLengthAdminPassword }
  });

  assert.equal(resetPassword.status, 200);
  assert.equal(
    resetPassword.body.adminUser.adminUserId,
    createdAdminUser.body.adminUser.adminUserId
  );
  assert.equal(resetPassword.body.adminUser.passwordHash, undefined);
  assert.equal(resetPassword.body.adminUser.passwordChangeRequired, true);

  const oldPasswordSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: "workspace-secret"
      }
    }
  );

  assert.equal(oldPasswordSignIn.status, 401);
  assert.equal(oldPasswordSignIn.body.error, "admin_credentials_invalid");

  const resetPasswordSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { passwordChangeRequired: boolean };
  }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: maximumLengthAdminPassword
      }
    }
  );

  assert.equal(resetPasswordSignIn.status, 200);
  assert.ok(resetPasswordSignIn.body.sessionToken.length > 20);
  assert.equal(resetPasswordSignIn.body.adminUser.passwordChangeRequired, true);

  const blockedPasswordChangeRequiredDirectory = await requestJson<{
    error: string;
  }>("/api/v1/admin/users", {
    headers: {
      authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
    }
  });
  assert.equal(blockedPasswordChangeRequiredDirectory.status, 403);
  assert.equal(
    blockedPasswordChangeRequiredDirectory.body.error,
    "admin_password_change_required"
  );

  const rejectedOverlongOwnPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/password",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
      },
      body: { password: overlongAdminPassword }
    }
  );
  assert.equal(rejectedOverlongOwnPassword.status, 400);
  assert.equal(
    rejectedOverlongOwnPassword.body.error,
    "admin_password_policy_violation"
  );

  const stillBlockedAfterRejectedPassword = await requestJson<{
    error: string;
  }>("/api/v1/admin/users", {
    headers: {
      authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
    }
  });
  assert.equal(stillBlockedAfterRejectedPassword.status, 403);
  assert.equal(
    stillBlockedAfterRejectedPassword.body.error,
    "admin_password_change_required"
  );

  const changedOwnPassword = await requestJson<{
    adminUser: { passwordChangeRequired: boolean };
    revokedAdminSessionIds: string[];
  }>("/api/v1/admin/auth/password", {
    method: "POST",
    headers: {
      authorization: `Bearer ${resetPasswordSignIn.body.sessionToken}`
    },
    body: { password: "workspace-secret-final" }
  });
  assert.equal(changedOwnPassword.status, 200);
  assert.equal(changedOwnPassword.body.adminUser.passwordChangeRequired, false);
  assert.equal(
    changedOwnPassword.body.revokedAdminSessionIds.includes(
      resetPasswordSignIn.body.adminSession.adminSessionId
    ),
    true
  );

  const changedPasswordSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { passwordChangeRequired: boolean };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "workspace.admin",
      password: "workspace-secret-final"
    }
  });
  assert.equal(changedPasswordSignIn.status, 200);
  assert.equal(changedPasswordSignIn.body.adminUser.passwordChangeRequired, false);

  for (const currentPassword of [undefined, "workspace-secret-wrong"]) {
    const rejectedVoluntaryPasswordChange = await requestJson<{ error: string }>(
      "/api/v1/admin/auth/password",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${changedPasswordSignIn.body.sessionToken}`
        },
        body: {
          ...(currentPassword === undefined ? {} : { currentPassword }),
          password: "workspace-secret-voluntary"
        }
      }
    );
    assert.equal(rejectedVoluntaryPasswordChange.status, 403);
    assert.equal(
      rejectedVoluntaryPasswordChange.body.error,
      "admin_current_password_invalid"
    );
  }

  const voluntaryPasswordChange = await requestJson<{
    adminUser: { passwordChangeRequired: boolean };
    revokedAdminSessionIds: string[];
  }>("/api/v1/admin/auth/password", {
    method: "POST",
    headers: {
      authorization: `Bearer ${changedPasswordSignIn.body.sessionToken}`
    },
    body: {
      currentPassword: "workspace-secret-final",
      password: "workspace-secret-voluntary"
    }
  });
  assert.equal(voluntaryPasswordChange.status, 200);
  assert.equal(voluntaryPasswordChange.body.adminUser.passwordChangeRequired, false);
  assert.equal(
    voluntaryPasswordChange.body.revokedAdminSessionIds.includes(
      changedPasswordSignIn.body.adminSession.adminSessionId
    ),
    true
  );

  const rejectedPreviousVoluntaryPassword = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: "workspace-secret-final"
      }
    }
  );
  assert.equal(rejectedPreviousVoluntaryPassword.status, 401);
  assert.equal(
    rejectedPreviousVoluntaryPassword.body.error,
    "admin_credentials_invalid"
  );

  const voluntaryPasswordSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { passwordChangeRequired: boolean };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "workspace.admin",
      password: "workspace-secret-voluntary"
    }
  });
  assert.equal(voluntaryPasswordSignIn.status, 200);
  assert.equal(voluntaryPasswordSignIn.body.adminUser.passwordChangeRequired, false);

  const scheduledAdminUser = await requestJson<{
    adminUser: {
      validFrom: string | null;
      validTo: string | null;
      validForMinutes: number | null;
    };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      validFrom: "2999-01-01T00:00:00.000Z",
      validForMinutes: 45
    }
  });
  assert.equal(scheduledAdminUser.status, 200);
  assert.equal(
    scheduledAdminUser.body.adminUser.validFrom,
    "2999-01-01T00:00:00.000Z"
  );
  assert.equal(scheduledAdminUser.body.adminUser.validTo, null);
  assert.equal(scheduledAdminUser.body.adminUser.validForMinutes, 45);

  const scheduledAdminCurrentSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${changedPasswordSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(scheduledAdminCurrentSession.status, 401);
  assert.equal(scheduledAdminCurrentSession.body.error, "admin_session_invalid");

  const restoredAdminAccessWindow = await requestJson<{
    adminUser: {
      validFrom: string | null;
      validTo: string | null;
      validForMinutes: number | null;
    };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      validFrom: null,
      validTo: null,
      validForMinutes: null
    }
  });
  assert.equal(restoredAdminAccessWindow.status, 200);
  assert.equal(restoredAdminAccessWindow.body.adminUser.validFrom, null);
  assert.equal(restoredAdminAccessWindow.body.adminUser.validTo, null);
  assert.equal(restoredAdminAccessWindow.body.adminUser.validForMinutes, null);

  const updatedAdminCustomTexts = await requestJson<{
    adminUser: { customTexts: Record<string, string> };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      customTexts: {
        gm_headline: "Updated workspace headline",
        gm_control_pause: "Hold workspace tests",
        empty_value: "   "
      }
    }
  });
  assert.equal(updatedAdminCustomTexts.status, 200);
  assert.deepEqual(updatedAdminCustomTexts.body.adminUser.customTexts, {
    gm_headline: "Updated workspace headline",
    gm_control_pause: "Hold workspace tests",
    empty_value: "   "
  });

  const accessWindowRestoredSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
    adminUser: { customTexts: Record<string, string> };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "workspace.admin",
      password: "workspace-secret-voluntary"
    }
  });
  assert.equal(accessWindowRestoredSignIn.status, 200);
  assert.deepEqual(accessWindowRestoredSignIn.body.adminUser.customTexts, {
    gm_headline: "Updated workspace headline",
    gm_control_pause: "Hold workspace tests",
    empty_value: "   "
  });

  const selfDisable = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${bootstrap.body.adminUser.adminUserId}`,
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      },
      body: { status: "disabled" }
    }
  );

  assert.equal(selfDisable.status, 409);
  assert.equal(selfDisable.body.error, "admin_self_disable_forbidden");

  const disabledAdminUser = await requestJson<{
    adminUser: { displayName: string; status: string };
  }>(`/api/v1/admin/users/${createdAdminUser.body.adminUser.adminUserId}`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    },
    body: {
      displayName: "Disabled Workspace Admin",
      status: "disabled"
    }
  });

  assert.equal(disabledAdminUser.status, 200);
  assert.equal(
    disabledAdminUser.body.adminUser.displayName,
    "Disabled Workspace Admin"
  );
  assert.equal(disabledAdminUser.body.adminUser.status, "disabled");

  const disabledAdminCurrentSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${accessWindowRestoredSignIn.body.sessionToken}`
      }
    }
  );

  assert.equal(disabledAdminCurrentSession.status, 401);
  assert.equal(disabledAdminCurrentSession.body.error, "admin_session_invalid");

  const disabledAdminRevokedSessions = await requestJson<{
    items: Array<{ adminSession: { adminSessionId: string }; status: string }>;
  }>("/api/v1/admin/auth/sessions?status=revoked", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(disabledAdminRevokedSessions.status, 200);
  assert.equal(
    disabledAdminRevokedSessions.body.items.some(
      item =>
        item.adminSession.adminSessionId ===
          accessWindowRestoredSignIn.body.adminSession.adminSessionId &&
        item.status === "revoked"
    ),
    true
  );

  const disabledSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "workspace.admin",
        password: "workspace-secret-voluntary"
      }
    }
  );

  assert.equal(disabledSignIn.status, 401);
  assert.equal(disabledSignIn.body.error, "admin_credentials_invalid");

  const filteredDisabledWorkspaceAdmins = await requestJson<{
    items: Array<{
      adminUser: { adminUserId: string; username: string; status: string };
      roleAssignments: Array<{ role: string }>;
    }>;
  }>(
    `/api/v1/admin/users?username=workspace&status=disabled&role=workspace_admin&tenantKey=${adminTenantKey}&workspaceKey=${adminWorkspaceKey}&limit=1`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(filteredDisabledWorkspaceAdmins.status, 200);
  assert.equal(filteredDisabledWorkspaceAdmins.body.items.length, 1);
  assert.equal(
    filteredDisabledWorkspaceAdmins.body.items[0]?.adminUser.adminUserId,
    createdAdminUser.body.adminUser.adminUserId
  );
  assert.equal(
    filteredDisabledWorkspaceAdmins.body.items[0]?.adminUser.status,
    "disabled"
  );
  assert.equal(
    filteredDisabledWorkspaceAdmins.body.items[0]?.roleAssignments[0]?.role,
    "workspace_admin"
  );

  const adminUsersCsvResponse = await fetch(
    `${baseUrl}/api/v1/admin/users.csv?username=workspace&status=disabled&accessStatus=available&passwordChangeRequired=false&role=workspace_admin&tenantKey=${adminTenantKey}&workspaceKey=${adminWorkspaceKey}&limit=1`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`,
        accept: "text/csv"
      }
    }
  );
  const adminUsersCsvBody = await adminUsersCsvResponse.text();

  assert.equal(adminUsersCsvResponse.status, 200);
  assertSecurityHeaders(adminUsersCsvResponse);
  assert.match(
    adminUsersCsvResponse.headers.get("content-type") ?? "",
    /text\/csv/
  );
  assert.match(
    adminUsersCsvResponse.headers.get("content-disposition") ?? "",
    /admin-users\.csv/
  );
  assert.match(
    adminUsersCsvBody,
    /^"adminUserId","username","displayName","status","passwordChangeRequired","validFrom","validTo","validForMinutes","firstSignedInAt","createdAt","roleAssignments"/
  );
  assert.match(adminUsersCsvBody, /"workspace\.admin"/);
  assert.match(adminUsersCsvBody, /"disabled"/);
  assert.match(adminUsersCsvBody, /workspace_admin/);
  assert.equal(adminUsersCsvBody.includes("workspace-secret"), false);

  const missingAdminUsersCsvSession = await requestJson<{ error: string }>(
    "/api/v1/admin/users.csv"
  );

  assert.equal(missingAdminUsersCsvSession.status, 401);
  assert.equal(missingAdminUsersCsvSession.body.error, "admin_session_missing");

  const invalidAdminUserStatus = await requestJson<{ error: string }>(
    "/api/v1/admin/users?status=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminUserStatus.status, 400);
  assert.equal(invalidAdminUserStatus.body.error, "admin_user_status_invalid");

  const invalidAdminAccessStatus = await requestJson<{ error: string }>(
    "/api/v1/admin/users?accessStatus=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );
  assert.equal(invalidAdminAccessStatus.status, 400);
  assert.equal(
    invalidAdminAccessStatus.body.error,
    "admin_access_status_invalid"
  );

  const invalidAdminPasswordChangeFilter = await requestJson<{ error: string }>(
    "/api/v1/admin/users?passwordChangeRequired=maybe",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );
  assert.equal(invalidAdminPasswordChangeFilter.status, 400);
  assert.equal(
    invalidAdminPasswordChangeFilter.body.error,
    "admin_password_change_required_filter_invalid"
  );

  const invalidAdminRole = await requestJson<{ error: string }>(
    "/api/v1/admin/users?role=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminRole.status, 400);
  assert.equal(invalidAdminRole.body.error, "admin_role_invalid");

  const invalidAdminUserLimit = await requestJson<{ error: string }>(
    "/api/v1/admin/users?limit=0",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAdminUserLimit.status, 400);
  assert.equal(invalidAdminUserLimit.body.error, "admin_user_limit_invalid");

  const adminAuditEvents = await requestJson<{
    items: Array<{
      eventType: string;
      actorAdminUserId: string | null;
      subjectAdminUserId: string | null;
      summary: string;
      details: Record<string, unknown>;
    }>;
  }>("/api/v1/admin/audit-events", {
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(adminAuditEvents.status, 200);
  const adminAuditEventTypes = new Set(
    adminAuditEvents.body.items.map(item => item.eventType)
  );
  assert.equal(adminAuditEventTypes.has("admin_user_bootstrapped"), true);
  assert.equal(adminAuditEventTypes.has("admin_sign_in_failed"), true);
  assert.equal(adminAuditEventTypes.has("admin_sign_in_succeeded"), true);
  assert.equal(adminAuditEventTypes.has("admin_session_revoked"), true);
  assert.equal(adminAuditEventTypes.has("admin_user_created"), true);
  assert.equal(adminAuditEventTypes.has("admin_role_assigned"), true);
  assert.equal(adminAuditEventTypes.has("admin_role_revoked"), true);
  assert.equal(adminAuditEventTypes.has("admin_password_reset"), true);
  assert.equal(adminAuditEventTypes.has("admin_password_changed"), true);
  assert.equal(adminAuditEventTypes.has("admin_user_updated"), true);
  assert.deepEqual(
    adminAuditEvents.body.items
      .filter(
        item =>
          item.eventType === "admin_session_revoked" &&
          [
            thirdSignIn.body.adminSession.adminSessionId,
            fourthSignIn.body.adminSession.adminSessionId
          ].includes(String(item.details["targetAdminSessionId"]))
      )
      .map(item => String(item.details["targetAdminSessionId"]))
      .sort(),
    [
      thirdSignIn.body.adminSession.adminSessionId,
      fourthSignIn.body.adminSession.adminSessionId
    ].sort()
  );
  assert.equal(
    adminAuditEvents.body.items.some(
      item =>
        item.eventType === "admin_user_updated" &&
        item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
        item.summary.includes("workspace.admin") &&
        item.details["revokedSessionCount"] === 1 &&
        Array.isArray(item.details["revokedSessionIds"]) &&
        item.details["revokedSessionIds"].includes(
          accessWindowRestoredSignIn.body.adminSession.adminSessionId
        )
    ),
    true
  );
  const adminCustomTextsUpdateAuditEvent = adminAuditEvents.body.items.find(
    item =>
      item.eventType === "admin_user_updated" &&
      item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
      item.details["previousCustomTextCount"] === 0 &&
      item.details["nextCustomTextCount"] === 3 &&
      Array.isArray(item.details["changedCustomTextKeys"]) &&
      item.details["changedCustomTextKeys"].length === 3
  );
  assert.ok(adminCustomTextsUpdateAuditEvent);
  assert.deepEqual(
    [
      ...(adminCustomTextsUpdateAuditEvent.details[
        "changedCustomTextKeys"
      ] as string[])
    ].sort(),
    ["empty_value", "gm_control_pause", "gm_headline"]
  );
  assert.equal(
    JSON.stringify(adminCustomTextsUpdateAuditEvent.details).includes(
      "Updated workspace headline"
    ),
    false
  );
  assert.equal(
    JSON.stringify(adminCustomTextsUpdateAuditEvent.details).includes(
      "Hold workspace tests"
    ),
    false
  );
  assert.equal(
    adminAuditEvents.body.items.some(
      item =>
        item.eventType === "admin_user_updated" &&
        item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
        item.details["previousValidFrom"] === null &&
        item.details["nextValidFrom"] === "2999-01-01T00:00:00.000Z" &&
        item.details["nextValidForMinutes"] === 45 &&
        item.details["revokedSessionCount"] === 1 &&
        Array.isArray(item.details["revokedSessionIds"]) &&
        item.details["revokedSessionIds"].includes(
          voluntaryPasswordSignIn.body.adminSession.adminSessionId
        )
    ),
    true
  );
  assert.equal(
    adminAuditEvents.body.items.some(
      item =>
        item.eventType === "admin_sign_in_failed" &&
        item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId &&
        item.details["username"] === "workspace.admin" &&
        item.details["reason"] === "admin_user_not_active"
    ),
    true
  );
  assert.equal(JSON.stringify(adminAuditEvents.body).includes("workspace-secret"), false);

  const subjectAuditEvents = await requestJson<{
    items: Array<{ subjectAdminUserId: string | null }>;
  }>(
    `/api/v1/admin/audit-events?subjectAdminUserId=${createdAdminUser.body.adminUser.adminUserId}`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(subjectAuditEvents.status, 200);
  assert.equal(subjectAuditEvents.body.items.length > 0, true);
  assert.equal(
    subjectAuditEvents.body.items.every(
      item => item.subjectAdminUserId === createdAdminUser.body.adminUser.adminUserId
    ),
    true
  );

  const limitedAuditEvents = await requestJson<{ items: unknown[] }>(
    "/api/v1/admin/audit-events?limit=1",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(limitedAuditEvents.status, 200);
  assert.equal(limitedAuditEvents.body.items.length, 1);

  const auditCsvResponse = await fetch(
    `${baseUrl}/api/v1/admin/audit-events.csv?eventType=admin_user_updated&subjectAdminUserId=${createdAdminUser.body.adminUser.adminUserId}&limit=1`,
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`,
        accept: "text/csv"
      }
    }
  );
  const auditCsvBody = await auditCsvResponse.text();

  assert.equal(auditCsvResponse.status, 200);
  assertSecurityHeaders(auditCsvResponse);
  assert.match(
    auditCsvResponse.headers.get("content-type") ?? "",
    /text\/csv/
  );
  assert.match(
    auditCsvResponse.headers.get("content-disposition") ?? "",
    /admin-audit-events\.csv/
  );
  assert.match(
    auditCsvBody,
    /^"adminAuditEventId","eventType","occurredAt","actorAdminUserId","subjectAdminUserId","summary","details"/
  );
  assert.match(auditCsvBody, /"admin_user_updated"/);
  assert.match(auditCsvBody, new RegExp(createdAdminUser.body.adminUser.adminUserId));
  assert.equal(auditCsvBody.includes("workspace-secret"), false);

  const missingAuditCsvSession = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events.csv"
  );

  assert.equal(missingAuditCsvSession.status, 401);
  assert.equal(missingAuditCsvSession.body.error, "admin_session_missing");

  const invalidAuditEventType = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events?eventType=unsupported",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAuditEventType.status, 400);
  assert.equal(
    invalidAuditEventType.body.error,
    "admin_audit_event_type_invalid"
  );

  const invalidAuditLimit = await requestJson<{ error: string }>(
    "/api/v1/admin/audit-events?limit=0",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(invalidAuditLimit.status, 400);
  assert.equal(invalidAuditLimit.body.error, "admin_audit_limit_invalid");

  const signOut = await requestJson<{
    adminSession: { adminSessionId: string; revokedAt: string | null };
  }>("/api/v1/admin/auth/sign-out", {
    method: "POST",
    headers: {
      authorization: `Bearer ${signIn.body.sessionToken}`
    }
  });

  assert.equal(signOut.status, 200);
  assert.equal(signOut.body.adminSession.adminSessionId, signIn.body.adminSession.adminSessionId);
  assert.equal(typeof signOut.body.adminSession.revokedAt, "string");

  const revokedSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: {
        authorization: `Bearer ${signIn.body.sessionToken}`
      }
    }
  );

  assert.equal(revokedSession.status, 401);
  assert.equal(revokedSession.body.error, "admin_session_invalid");
});

test("platform admin role changes require acting-password confirmation", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory"
  });
  const actingPassword = "platform-step-up-secret";

  try {
    const bootstrap = await requestJsonAt<{
      adminUser: { adminUserId: string };
    }>(isolated.baseUrl, "/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "platform.step.up.admin",
        password: actingPassword
      }
    });
    assert.equal(bootstrap.status, 201);

    const signIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "platform.step.up.admin",
          password: actingPassword
        }
      }
    );
    assert.equal(signIn.status, 200);
    const adminHeaders = {
      authorization: `Bearer ${signIn.body.sessionToken}`
    };

    const missingCreateConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "platform.create.missing",
          password: "platform-create-secret",
          roleAssignments: [{ role: "platform_admin" }]
        }
      }
    );
    assert.equal(missingCreateConfirmation.status, 400);
    assert.equal(
      missingCreateConfirmation.body.error,
      "admin_password_confirmation_required"
    );

    const invalidCreateConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "platform.create.invalid",
          password: "platform-create-secret",
          confirmationPassword: "wrong-platform-password",
          roleAssignments: [{ role: "platform_admin" }]
        }
      }
    );
    assert.equal(invalidCreateConfirmation.status, 403);
    assert.equal(
      invalidCreateConfirmation.body.error,
      "admin_password_confirmation_invalid"
    );

    const createdPlatformAdmin = await requestJsonAt<{
      adminUser: { adminUserId: string };
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "platform.create.confirmed",
        password: "platform-create-secret",
        confirmationPassword: actingPassword,
        roleAssignments: [{ role: "platform_admin" }]
      }
    });
    assert.equal(createdPlatformAdmin.status, 201);
    assert.equal(createdPlatformAdmin.body.roleAssignments[0]?.role, "platform_admin");

    const unassignedTarget = await requestJsonAt<{
      adminUser: { adminUserId: string };
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "platform.assignment.target",
        password: "platform-target-secret"
      }
    });
    assert.equal(unassignedTarget.status, 201);
    const targetPath = `/api/v1/admin/users/${unassignedTarget.body.adminUser.adminUserId}/role-assignments`;

    const missingAssignConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      targetPath,
      {
        method: "POST",
        headers: adminHeaders,
        body: { role: "platform_admin" }
      }
    );
    assert.equal(missingAssignConfirmation.status, 400);
    assert.equal(
      missingAssignConfirmation.body.error,
      "admin_password_confirmation_required"
    );

    const invalidAssignConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      targetPath,
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          role: "platform_admin",
          confirmationPassword: "wrong-platform-password"
        }
      }
    );
    assert.equal(invalidAssignConfirmation.status, 403);
    assert.equal(
      invalidAssignConfirmation.body.error,
      "admin_password_confirmation_invalid"
    );

    const assignedPlatformRole = await requestJsonAt<{
      roleAssignments: Array<{ role: string; roleAssignmentId: string }>;
    }>(isolated.baseUrl, targetPath, {
      method: "POST",
      headers: adminHeaders,
      body: {
        role: "platform_admin",
        confirmationPassword: actingPassword
      }
    });
    assert.equal(assignedPlatformRole.status, 200);
    const platformRoleAssignmentId = assignedPlatformRole.body.roleAssignments.find(
      roleAssignment => roleAssignment.role === "platform_admin"
    )?.roleAssignmentId;
    assert.ok(platformRoleAssignmentId);

    const revokePath = `${targetPath}/${platformRoleAssignmentId}`;
    const missingRevokeConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      revokePath,
      {
        method: "DELETE",
        headers: adminHeaders
      }
    );
    assert.equal(missingRevokeConfirmation.status, 400);
    assert.equal(
      missingRevokeConfirmation.body.error,
      "admin_password_confirmation_required"
    );

    const invalidRevokeConfirmation = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      revokePath,
      {
        method: "DELETE",
        headers: adminHeaders,
        body: { confirmationPassword: "wrong-platform-password" }
      }
    );
    assert.equal(invalidRevokeConfirmation.status, 403);
    assert.equal(
      invalidRevokeConfirmation.body.error,
      "admin_password_confirmation_invalid"
    );

    const revokedPlatformRole = await requestJsonAt<{
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, revokePath, {
      method: "DELETE",
      headers: adminHeaders,
      body: { confirmationPassword: actingPassword }
    });
    assert.equal(revokedPlatformRole.status, 200);
    assert.equal(
      revokedPlatformRole.body.roleAssignments.some(
        roleAssignment => roleAssignment.role === "platform_admin"
      ),
      false
    );

    const directory = await requestJsonAt<{
      items: Array<{
        adminUser: { username: string };
        roleAssignments: Array<{ role: string }>;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", { headers: adminHeaders });
    assert.equal(directory.status, 200);
    assert.equal(
      directory.body.items.some(
        item =>
          item.adminUser.username === "platform.create.missing" ||
          item.adminUser.username === "platform.create.invalid"
      ),
      false
    );

    const audit = await requestJsonAt<{
      items: Array<{ details: Record<string, unknown> }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events", {
      headers: adminHeaders
    });
    assert.equal(audit.status, 200);
    assert.equal(
      audit.body.items.filter(
        item => item.details["platformRoleStepUpConfirmed"] === true
      ).length >= 3,
      true
    );
    assert.equal(JSON.stringify(audit.body).includes(actingPassword), false);
    assert.equal(
      JSON.stringify(audit.body).includes("wrong-platform-password"),
      false
    );
  } finally {
    await closeServer(isolated.server);
  }
});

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

test("successful canonical admin sign-in clears only the earlier failures for that account", async () => {
  const credentials = { username: "reset.admin", password: "correct-admin-secret" };
  const alternateSpelling = { ...credentials, username: " RESET.ADMIN " };
  const other = { username: "other.admin", password: "other-admin-secret" };
  const wrongPassword = "incorrect-admin-secret";
  const timestamp = "2026-12-11T12:00:00.000Z";
  const check = async (repository: FirstSliceRepository) => {
    let newerFailurePending = false;
    const services = createFirstSliceServices({
      now: () => timestamp,
      adminLoginMaxFailures: 2,
      adminLoginFailureWindowMs: 60_000,
      repository: {
        ...repository,
        async saveAdminSession(session, earlierLoginAttempt) {
          if (newerFailurePending) {
            newerFailurePending = false;
            assert.ok(earlierLoginAttempt);
            assert.equal(earlierLoginAttempt.username, credentials.username);
            await repository.recordAdminLoginFailure({
              username: credentials.username,
              attemptedAt: earlierLoginAttempt.updatedAt,
              expiresAt: earlierLoginAttempt.expiresAt
            });
          }
          await repository.saveAdminSession(session, earlierLoginAttempt);
        }
      }
    });
    const { adminAuth, adminDirectory } = services;
    await adminAuth.bootstrapAdminUser(credentials);
    const first = await adminAuth.signIn(credentials);
    await adminDirectory.createAdminUser({ ...other, sessionToken: first.adminSession.token });
    const fail = (username: string) => assert.rejects(
      adminAuth.signIn({ username, password: wrongPassword }),
      { errorCode: "admin_credentials_invalid" }
    );
    await fail(other.username);
    const otherAttempt = await repository.getAdminLoginAttempt(other.username);
    assert.equal(otherAttempt?.failedAttempts, 1);

    for (let cycle = 0; cycle < 3; cycle += 1) {
      await fail(credentials.username);
      assert.equal((await repository.getAdminLoginAttempt(credentials.username))?.failedAttempts, 1);
      const signedIn = await adminAuth.signIn(alternateSpelling);
      assert.equal(signedIn.adminUser.adminUserId, first.adminUser.adminUserId);
      assert.equal(await repository.getAdminLoginAttempt(credentials.username), null);
      assert.deepEqual(await repository.getAdminLoginAttempt(other.username), otherAttempt);
    }
    assert.equal((await repository.getAdminSessionByToken(first.adminSession.token))?.revokedAt, null);

    await fail(other.username);
    await assert.rejects(adminAuth.signIn(other), { errorCode: "admin_login_rate_limited" });

    await fail(credentials.username);
    const previousAttempt = await repository.getAdminLoginAttempt(credentials.username);
    assert.ok(previousAttempt);
    if (kind === "sqlite" || kind === "postgres") {
      const conflictingSession = { ...first.adminSession, adminSessionId: randomUUID() };
      await assert.rejects(repository.saveAdminSession(conflictingSession, previousAttempt));
      assert.deepEqual(await repository.getAdminLoginAttempt(credentials.username), previousAttempt);
      assert.deepEqual(await repository.getAdminSessionByToken(first.adminSession.token), first.adminSession);
    }
    newerFailurePending = true;
    await adminAuth.signIn(credentials);
    assert.equal(newerFailurePending, false);
    const currentAttempt = await repository.getAdminLoginAttempt(credentials.username);
    assert.equal(currentAttempt?.failedAttempts, 2);
    assert.equal(currentAttempt?.updatedAt, previousAttempt.updatedAt);
    assert.equal(currentAttempt?.expiresAt, previousAttempt.expiresAt);
    await assert.rejects(adminAuth.signIn(alternateSpelling), { errorCode: "admin_login_rate_limited" });
    assert.deepEqual(await repository.getAdminLoginAttempt(credentials.username), currentAttempt);
  };

  const kind = process.env.FIRST_SLICE_STORE;
  if (kind === "postgres") {
    assert.ok(process.env.FIRST_SLICE_POSTGRES_URL, "PostgreSQL login-sink tests require an owned test database.");
    const script = pathToFileURL(resolve("scripts", "postgres-test-scope.mjs")).href;
    const { withPostgresTestScope } = await import(script);
    await withPostgresTestScope(process.env.FIRST_SLICE_POSTGRES_URL, async (url: string) => {
      const store = await createPostgresFirstSliceStorage(url);
      try {
        await check(store.repository);
      } finally {
        await store.shutdown();
      }
    });
  } else {
    const directory = mkdtempSync(join(tmpdir(), "canonical-admin-login-reset-"));
    const sqlite = kind === "sqlite" ? createSqliteFirstSliceStorage(join(directory, "store.sqlite")) : undefined;
    try {
      await check(sqlite?.repository ?? (kind === "file"
        ? createFileFirstSliceRepository(join(directory, "store.json"))
        : createInMemoryFirstSliceRepository()));
    } finally {
      await sqlite?.shutdown();
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

test("platform application settings are public, durable, validated, and audited", async () => {
  const defaultSettings = await requestJson<{
    applicationSettings: {
      appTitle: string;
      mainLogo: string;
      themeName: string;
      introHtml: string;
      legalNoticeHtml: string;
      privacyNotice: string;
      accessibilityNotice: string;
      customTexts: Record<string, string>;
      assetAssignments: Record<string, string>;
      globalWarningText: string | null;
      globalWarningExpiresAt: string | null;
      updatedAt: string | null;
      updatedByAdminUserId: string | null;
    };
  }>("/api/v1/system/application-settings");
  assert.equal(defaultSettings.status, 200);
  assert.deepEqual(defaultSettings.body.applicationSettings, {
    appTitle: "IQB-Testcenter",
    mainLogo: "app-icon.svg",
    themeName: "Primar",
    introHtml: "",
    legalNoticeHtml: "",
    privacyNotice: "",
    accessibilityNotice: "",
    customTexts: {},
    assetAssignments: {},
    globalWarningText: null,
    globalWarningExpiresAt: null,
    updatedAt: null,
    updatedByAdminUserId: null
  });

  const missingSession = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      body: { appTitle: "Configured Testcenter" }
    }
  );
  assert.equal(missingSession.status, 401);
  assert.equal(missingSession.body.error, "admin_session_missing");

  let signIn = await requestJson<{
    adminUser: { adminUserId: string };
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  if (signIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    });
    assert.equal(bootstrap.status, 201);
    signIn = await requestJson<{
      adminUser: { adminUserId: string };
      sessionToken: string;
    }>("/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "integration-secret"
      }
    });
    assert.equal(signIn.status, 200);

    const tenant = await requestJson("/api/v1/platform/tenants", {
      method: "POST",
      headers: { authorization: `Bearer ${signIn.body.sessionToken}` },
      body: {
        tenantKey: "admin-directory-tenant",
        displayName: "Admin Directory Tenant"
      }
    });
    assert.equal(tenant.status, 201);
  }
  assert.equal(signIn.status, 200);
  const authorization = `Bearer ${signIn.body.sessionToken}`;

  const tenantAdmin = await requestJson<{
    adminUser: { adminUserId: string };
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: { authorization },
    body: {
      username: "settings.tenant.admin",
      password: "settings-tenant-admin-secret",
      roleAssignments: [
        {
          role: "tenant_admin",
          tenantKey: "admin-directory-tenant"
        }
      ]
    }
  });
  assert.equal(tenantAdmin.status, 201);
  const tenantAdminSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "settings.tenant.admin",
        password: "settings-tenant-admin-secret"
      }
    }
  );
  assert.equal(tenantAdminSignIn.status, 200);
  const tenantAdminSessionToken = await completeRequiredAdminPasswordChangeAt(
    baseUrl,
    tenantAdminSignIn.body.sessionToken,
    "settings.tenant.admin",
    "settings-tenant-admin-final-secret"
  );
  const tenantAdminUpdate = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${tenantAdminSessionToken}`
      },
      body: { appTitle: "Tenant title" }
    }
  );
  assert.equal(tenantAdminUpdate.status, 403);
  assert.equal(tenantAdminUpdate.body.error, "admin_role_required");

  const invalidExpiration = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        globalWarningText: "Maintenance",
        globalWarningExpiresAt: "not-a-date"
      }
    }
  );
  assert.equal(invalidExpiration.status, 400);
  assert.equal(
    invalidExpiration.body.error,
    "application_warning_expiration_invalid"
  );

  const invalidTheme = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        themeName: "Midnight"
      }
    }
  );
  assert.equal(invalidTheme.status, 400);
  assert.equal(invalidTheme.body.error, "application_theme_invalid");

  const invalidIntroHtml = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        introHtml: "x".repeat(100_001)
      }
    }
  );
  assert.equal(invalidIntroHtml.status, 400);
  assert.equal(
    invalidIntroHtml.body.error,
    "application_intro_html_too_large"
  );

  const invalidLegalNoticeHtml = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        legalNoticeHtml: "x".repeat(100_001)
      }
    }
  );
  assert.equal(invalidLegalNoticeHtml.status, 400);
  assert.equal(
    invalidLegalNoticeHtml.body.error,
    "application_legal_notice_html_too_large"
  );

  const invalidPrivacyNotice = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        privacyNotice: "x".repeat(100_001)
      }
    }
  );
  assert.equal(invalidPrivacyNotice.status, 400);
  assert.equal(
    invalidPrivacyNotice.body.error,
    "application_privacy_notice_html_too_large"
  );

  const invalidAccessibilityNotice = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        accessibilityNotice: "x".repeat(100_001)
      }
    }
  );
  assert.equal(invalidAccessibilityNotice.status, 400);
  assert.equal(
    invalidAccessibilityNotice.body.error,
    "application_accessibility_notice_html_too_large"
  );

  const invalidCustomTexts = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        customTexts: { "invalid key": "No" }
      }
    }
  );
  assert.equal(invalidCustomTexts.status, 400);
  assert.equal(
    invalidCustomTexts.body.error,
    "application_custom_texts_invalid"
  );

  const invalidLogo = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        mainLogo: "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9XCJhbGVydCgxKVwiPjwvc3ZnPg=="
      }
    }
  );
  assert.equal(invalidLogo.status, 400);
  assert.equal(invalidLogo.body.error, "application_logo_invalid");

  const missingAssetAssignment = await requestJson<{ error: string }>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "Configured Testcenter",
        assetAssignments: { loginIllustration: "missing-global.png" }
      }
    }
  );
  assert.equal(missingAssetAssignment.status, 400);
  assert.equal(
    missingAssetAssignment.body.error,
    "application_asset_assignment_missing"
  );

  const globalAssetUpload = await requestJson<{
    applicationAsset: { applicationAssetId: string; originalName: string };
  }>("/api/v1/admin/application-assets", {
    method: "POST",
    headers: { authorization },
    body: {
      originalName: "global-login.png",
      mediaType: "image/png",
      dataBase64: applicationAssetPngBytes.toString("base64")
    }
  });
  assert.equal(globalAssetUpload.status, 201);

  const configuredLogo =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const configuredIntroHtml =
    '<p>Welcome to the <strong>configured assessment</strong>.</p>';
  const configuredLegalNoticeHtml =
    '<h3>Provider</h3><p>Assessment Institute · <a href="mailto:privacy@example.test">Privacy contact</a></p>';
  const configuredPrivacyNotice =
    "<h3>Privacy</h3><p>Data processing information.</p>";
  const configuredAccessibilityNotice =
    "<h3>Accessibility</h3><p>Accessibility contact and status.</p>";

  const updatedSettings = await requestJson<{
    applicationSettings: {
      appTitle: string;
      mainLogo: string;
      themeName: string;
      introHtml: string;
      legalNoticeHtml: string;
      privacyNotice: string;
      accessibilityNotice: string;
      customTexts: Record<string, string>;
      assetAssignments: Record<string, string>;
      globalWarningText: string | null;
      globalWarningExpiresAt: string | null;
      updatedAt: string | null;
      updatedByAdminUserId: string | null;
    };
  }>("/api/v1/admin/application-settings", {
    method: "PATCH",
    headers: { authorization },
    body: {
      appTitle: "  Configured Testcenter  ",
      mainLogo: configuredLogo,
      themeName: "Sekundar",
      introHtml: `  ${configuredIntroHtml}  `,
      legalNoticeHtml: `  ${configuredLegalNoticeHtml}  `,
      privacyNotice: `  ${configuredPrivacyNotice}  `,
      accessibilityNotice: `  ${configuredAccessibilityNotice}  `,
      customTexts: {
        login_subtitle: "  Global test selection  ",
        login_testResumeButtonLabel: "Begin"
      },
      assetAssignments: { loginIllustration: "global-login.png" },
      globalWarningText: "  Planned maintenance from 18:00.  ",
      globalWarningExpiresAt: "2050-12-12T19:00:00+01:00"
    }
  });
  assert.equal(updatedSettings.status, 200);
  assert.equal(
    updatedSettings.body.applicationSettings.appTitle,
    "Configured Testcenter"
  );
  assert.equal(updatedSettings.body.applicationSettings.mainLogo, configuredLogo);
  assert.equal(updatedSettings.body.applicationSettings.themeName, "Sekundar");
  assert.equal(
    updatedSettings.body.applicationSettings.introHtml,
    configuredIntroHtml
  );
  assert.equal(
    updatedSettings.body.applicationSettings.legalNoticeHtml,
    configuredLegalNoticeHtml
  );
  assert.equal(
    updatedSettings.body.applicationSettings.privacyNotice,
    configuredPrivacyNotice
  );
  assert.equal(
    updatedSettings.body.applicationSettings.accessibilityNotice,
    configuredAccessibilityNotice
  );
  assert.deepEqual(updatedSettings.body.applicationSettings.customTexts, {
    login_subtitle: "  Global test selection  ",
    login_testResumeButtonLabel: "Begin"
  });
  assert.deepEqual(updatedSettings.body.applicationSettings.assetAssignments, {
    loginIllustration: "global-login.png"
  });
  assert.equal(
    updatedSettings.body.applicationSettings.globalWarningText,
    "Planned maintenance from 18:00."
  );
  assert.equal(
    updatedSettings.body.applicationSettings.globalWarningExpiresAt,
    "2050-12-12T18:00:00.000Z"
  );
  assert.match(
    updatedSettings.body.applicationSettings.updatedAt ?? "",
    ISO_DATE_REGEX
  );
  assert.equal(
    updatedSettings.body.applicationSettings.updatedByAdminUserId,
    signIn.body.adminUser.adminUserId
  );

  const publicSettings = await requestJson<typeof updatedSettings.body>(
    "/api/v1/system/application-settings"
  );
  assert.equal(publicSettings.status, 200);
  assert.deepEqual(
    publicSettings.body.applicationSettings,
    updatedSettings.body.applicationSettings
  );

  const settingsAudit = await requestJson<{
    items: Array<{
      eventType: string;
      actorAdminUserId: string | null;
      details: Record<string, unknown>;
    }>;
  }>("/api/v1/admin/audit-events?eventType=application_settings_updated", {
    headers: { authorization }
  });
  assert.equal(settingsAudit.status, 200);
  assert.equal(settingsAudit.body.items.length, 1);
  assert.equal(
    settingsAudit.body.items[0]?.actorAdminUserId,
    signIn.body.adminUser.adminUserId
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["nextAppTitle"],
    "Configured Testcenter"
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["nextThemeName"],
    "Sekundar"
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["introHtmlChanged"],
    true
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["nextIntroHtmlBytes"],
    Buffer.byteLength(configuredIntroHtml, "utf8")
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["legalNoticeHtmlChanged"],
    true
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["nextLegalNoticeHtmlBytes"],
    Buffer.byteLength(configuredLegalNoticeHtml, "utf8")
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["privacyNoticeChanged"],
    true
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["nextPrivacyNoticeBytes"],
    Buffer.byteLength(configuredPrivacyNotice, "utf8")
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["accessibilityNoticeChanged"],
    true
  );
  assert.equal(
    settingsAudit.body.items[0]?.details["nextAccessibilityNoticeBytes"],
    Buffer.byteLength(configuredAccessibilityNotice, "utf8")
  );
  assert.equal(settingsAudit.body.items[0]?.details["nextCustomLogo"], true);
  assert.equal(settingsAudit.body.items[0]?.details["nextCustomTextCount"], 2);
  assert.deepEqual(
    settingsAudit.body.items[0]?.details["changedCustomTextKeys"],
    ["login_subtitle", "login_testResumeButtonLabel"]
  );
  assert.deepEqual(
    settingsAudit.body.items[0]?.details["changedAssetAssignmentSlots"],
    ["loginIllustration"]
  );

  const assignedAssetDeletion = await requestJson<{ error: string }>(
    `/api/v1/admin/application-assets?applicationAssetId=${encodeURIComponent(globalAssetUpload.body.applicationAsset.applicationAssetId)}`,
    {
      method: "DELETE",
      headers: { authorization }
    }
  );
  assert.equal(assignedAssetDeletion.status, 409);
  assert.equal(assignedAssetDeletion.body.error, "application_asset_in_use");

  const resetSettings = await requestJson<typeof updatedSettings.body>(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "",
        mainLogo: "",
        themeName: "Primar",
        introHtml: "",
        legalNoticeHtml: "",
        privacyNotice: "",
        accessibilityNotice: "",
        customTexts: {},
        assetAssignments: {},
        globalWarningText: "",
        globalWarningExpiresAt: null
      }
    }
  );
  assert.equal(resetSettings.status, 200);
  assert.equal(resetSettings.body.applicationSettings.appTitle, "IQB-Testcenter");
  assert.equal(resetSettings.body.applicationSettings.mainLogo, "app-icon.svg");
  assert.equal(resetSettings.body.applicationSettings.themeName, "Primar");
  assert.equal(resetSettings.body.applicationSettings.introHtml, "");
  assert.equal(resetSettings.body.applicationSettings.legalNoticeHtml, "");
  assert.equal(resetSettings.body.applicationSettings.privacyNotice, "");
  assert.equal(
    resetSettings.body.applicationSettings.accessibilityNotice,
    ""
  );
  assert.deepEqual(resetSettings.body.applicationSettings.customTexts, {});
  assert.deepEqual(resetSettings.body.applicationSettings.assetAssignments, {});
  assert.equal(resetSettings.body.applicationSettings.globalWarningText, null);
  assert.equal(resetSettings.body.applicationSettings.globalWarningExpiresAt, null);

  const deletedGlobalAsset = await requestJson(
    `/api/v1/admin/application-assets?applicationAssetId=${encodeURIComponent(globalAssetUpload.body.applicationAsset.applicationAssetId)}`,
    {
      method: "DELETE",
      headers: { authorization }
    }
  );
  assert.equal(deletedGlobalAsset.status, 200);

  // Uploaded names are valid Unicode. HTTP headers require an ASCII fallback
  // and RFC 5987 encoding; raw non-Latin-1 names previously produced HTTP 500.
  for (const originalName of ["Bild Ω 中文 🙂.png", "Bild ä.png", "Bild \"(')*.png"]) {
    const bytes = applicationAssetPngBytes;
    const uploaded = await requestJson<{applicationAsset: {applicationAssetId: string}}>(
      "/api/v1/admin/application-assets", {method: "POST", headers: {authorization},
        body: {originalName, mediaType: "image/png", dataBase64: bytes.toString("base64")}});
    assert.equal(uploaded.status, 201);
    const id = uploaded.body.applicationAsset.applicationAssetId;
    for (const query of [
      "originalName=" + encodeURIComponent(originalName), "applicationAssetId=" + encodeURIComponent(id)
    ]) {
      const download = await fetch(`${baseUrl}/api/v1/system/application-assets?${query}`);
      assert.equal(download.status, 200);
      assert.equal(download.headers.get("content-type"), "image/png");
      const disposition = download.headers.get("content-disposition") ?? "";
      assert.match(disposition, /^inline; filename="[\x20-\x21\x23-\x5b\x5d-\x7e]+"; filename\*=UTF-8''[^\s]+$/);
      assert.equal(decodeURIComponent(disposition.split("filename*=UTF-8''")[1]!), originalName);
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), bytes);
    }
    const deleted = await requestJson(`/api/v1/admin/application-assets?applicationAssetId=${encodeURIComponent(id)}`,
      {method: "DELETE", headers: {authorization}});
    assert.equal(deleted.status, 200);
  }
});

test("participant custom texts retain global-login-booklet precedence inputs", async () => {
  const tenantKey = "custom-text-tenant";
  const workspaceKey = "custom-text-workspace";
  const bookletKey = "BOOKLET.CUSTOM-TEXTS";
  const unitKey = "UNIT.CUSTOM-TEXTS";
  let signIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "integration-secret"
      }
    }
  );
  if (signIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    });
    assert.equal(bootstrap.status, 201);
    signIn = await requestJson<{ sessionToken: string }>(
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "integration.admin",
          password: "integration-secret"
        }
      }
    );
  }
  assert.equal(signIn.status, 200);
  const authorization = `Bearer ${signIn.body.sessionToken}`;

  const globalSettings = await requestJson<{
    applicationSettings: { customTexts: Record<string, string> };
  }>("/api/v1/admin/application-settings", {
    method: "PATCH",
    headers: { authorization },
    body: {
      appTitle: "IQB-Testcenter",
      customTexts: {
        login_subtitle: "Global selection",
        booklet_loading: "Global loading"
      },
      globalWarningText: null,
      globalWarningExpiresAt: null
    }
  });
  assert.equal(globalSettings.status, 200);
  assert.deepEqual(globalSettings.body.applicationSettings.customTexts, {
    login_subtitle: "Global selection",
    booklet_loading: "Global loading"
  });

  assert.equal(
    (
      await requestJson("/api/v1/platform/tenants", {
        method: "POST",
        headers: { authorization },
        body: { tenantKey, displayName: "Custom Text Tenant" }
      })
    ).status,
    201
  );
  assert.equal(
    (
      await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
        method: "POST",
        headers: { authorization },
        body: { workspaceKey, displayName: "Custom Text Workspace" }
      })
    ).status,
    201
  );

  const zipPayload = createZipBase64([
    {
      fileName: "export/imsmanifest.xml",
      content: `
        <manifest>
          <resources>
            <resource identifier="${bookletKey}" href="booklets/Booklet.xml" />
            <resource identifier="${unitKey}" href="units/Unit.xml" />
          </resources>
        </manifest>
      `
    },
    {
      fileName: "export/booklets/Booklet.xml",
      content: `
        <Booklet>
          <Metadata><Id>${bookletKey}</Id><Label>Custom Text Booklet</Label></Metadata>
          <CustomTexts>
            <CustomText key="booklet_loading">Booklet loading</CustomText>
            <CustomText key="login_testResumeButtonLabel">Open custom booklet</CustomText>
          </CustomTexts>
          <Units><Unit id="${unitKey}" alias="custom-unit" label="Custom Unit" /></Units>
        </Booklet>
      `
    },
    {
      fileName: "export/units/Unit.xml",
      content: `
        <Unit>
          <Metadata><Id>${unitKey}</Id><Label>Custom Unit</Label></Metadata>
        </Unit>
      `
    }
  ]);
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    headers: { authorization },
    body: {
      fileName: "custom-text-export.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${zipPayload}`
    }
  });
  assert.equal(sourcePackage.status, 201);
  const importResult = await requestJson<{
    stagedContentRelease: {
      contentReleaseId: string;
      runtimeSnapshot: {
        bookletEntries: Array<{ customTexts?: Record<string, string> }>;
      };
    };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    headers: { authorization },
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(importResult.status, 201);
  assert.deepEqual(
    importResult.body.stagedContentRelease.runtimeSnapshot.bookletEntries[0]
      ?.customTexts,
    {
      booklet_loading: "Booklet loading",
      login_testResumeButtonLabel: "Open custom booklet"
    }
  );
  assert.equal(
    (
      await requestJson(
        `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${importResult.body.stagedContentRelease.contentReleaseId}/activate`,
        {
          method: "POST",
          headers: { authorization },
          body: { activatedByActorId: "custom-text-integration" }
        }
      )
    ).status,
    200
  );

  const roster = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      headers: { authorization },
      body: {
        rosterText: [
          "<Testtakers>",
          "  <CustomTexts><CustomText key=\"login_subtitle\">Workspace selection</CustomText><CustomText key=\"booklet_loading\">Workspace loading</CustomText></CustomTexts>",
          `  <Group id="custom-group"><Login mode="run-hot-return" name="custom-login"><Booklet>${bookletKey}</Booklet></Login></Group>`,
          "</Testtakers>"
        ].join("\n")
      }
    }
  );
  assert.equal(roster.status, 201);

  const participantSignIn = await requestJson<{
    participantRosterEntry: { customTexts?: Record<string, string> } | null;
    booklets: Array<{ customTexts?: Record<string, string> }>;
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: { tenantKey, workspaceKey, loginKey: "custom-login" }
  });
  assert.equal(participantSignIn.status, 200);
  assert.deepEqual(participantSignIn.body.participantRosterEntry?.customTexts, {
    login_subtitle: "Workspace selection",
    booklet_loading: "Workspace loading"
  });
  assert.deepEqual(participantSignIn.body.booklets[0]?.customTexts, {
    booklet_loading: "Booklet loading",
    login_testResumeButtonLabel: "Open custom booklet"
  });

  const resetSettings = await requestJson(
    "/api/v1/admin/application-settings",
    {
      method: "PATCH",
      headers: { authorization },
      body: {
        appTitle: "IQB-Testcenter",
        customTexts: {},
        globalWarningText: null,
        globalWarningExpiresAt: null
      }
    }
  );
  assert.equal(resetSettings.status, 200);
});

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

test("admin deletion removes roles and sessions while retaining audit evidence", async () => {
  let platformSignIn = await requestJson<{
    adminUser: { adminUserId: string };
    sessionToken: string;
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: {
      username: "integration.admin",
      password: "integration-secret"
    }
  });
  if (platformSignIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    });
    assert.equal(bootstrap.status, 201);
    platformSignIn = await requestJson<{
      adminUser: { adminUserId: string };
      sessionToken: string;
    }>("/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "integration-secret"
      }
    });
  }
  assert.equal(platformSignIn.status, 200);

  const tenantKey = "admin-deletion-tenant";
  const workspaceKey = "admin-deletion-workspace";
  const tenant = await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: "Admin Deletion Tenant" }
  });
  assert.equal(tenant.status, 201);
  const workspace = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces`,
    {
      method: "POST",
      body: { workspaceKey, displayName: "Admin Deletion Workspace" }
    }
  );
  assert.equal(workspace.status, 201);

  const selfDeletion = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${platformSignIn.body.adminUser.adminUserId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${platformSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(selfDeletion.status, 409);
  assert.equal(selfDeletion.body.error, "admin_self_delete_forbidden");

  const victim = await requestJson<{
    adminUser: { adminUserId: string; username: string };
    roleAssignments: Array<{ roleAssignmentId: string }>;
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${platformSignIn.body.sessionToken}`
    },
    body: {
      username: "delete.me",
      password: "delete-me-secret",
      roleAssignments: [
        {
          role: "workspace_admin",
          tenantKey,
          workspaceKey
        }
      ]
    }
  });
  assert.equal(victim.status, 201);
  assert.equal(victim.body.roleAssignments.length, 1);

  const victimSignIn = await requestJson<{
    sessionToken: string;
    adminSession: { adminSessionId: string };
  }>("/api/v1/admin/auth/sign-in", {
    method: "POST",
    body: { username: "delete.me", password: "delete-me-secret" }
  });
  assert.equal(victimSignIn.status, 200);

  const missingDeletionSession = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${victim.body.adminUser.adminUserId}`,
    { method: "DELETE" }
  );
  assert.equal(missingDeletionSession.status, 401);
  assert.equal(missingDeletionSession.body.error, "admin_session_missing");

  for (const [confirmationPassword, status, error] of [
    [undefined, 400, "admin_password_confirmation_required"],
    ["incorrect-deletion-password", 403, "admin_password_confirmation_invalid"],
    ["delete-me-secret", 403, "admin_password_confirmation_invalid"],
    ["x".repeat(61), 403, "admin_password_confirmation_invalid"]
  ] as const) {
    const rejected = await requestJson<{ error: string }>(
      `/api/v1/admin/users/${victim.body.adminUser.adminUserId}`,
      {
        method: "DELETE",
        headers: { authorization: `Bearer ${platformSignIn.body.sessionToken}` },
        body: { confirmationPassword }
      }
    );
    assert.equal(rejected.status, status);
    assert.equal(rejected.body.error, error);
    assert.equal(JSON.stringify(rejected.body).includes("incorrect-deletion-password"), false);
    const retainedSession = await requestJson("/api/v1/admin/auth/current-session", {
      headers: { authorization: `Bearer ${victimSignIn.body.sessionToken}` }
    });
    assert.equal(retainedSession.status, 200, "Rejected step-up must retain the account and its live session.");
  }
  const auditBeforeDeletion = await requestJson<{ items: unknown[] }>(
    `/api/v1/admin/audit-events?eventType=admin_user_deleted&subjectAdminUserId=${victim.body.adminUser.adminUserId}`,
    { headers: { authorization: `Bearer ${platformSignIn.body.sessionToken}` } }
  );
  assert.equal(auditBeforeDeletion.status, 200);
  assert.equal(auditBeforeDeletion.body.items.length, 0);

  const deletion = await requestJson<{
    adminUserId: string;
    username: string;
    deletedRoleAssignmentCount: number;
    deletedSessionCount: number;
  }>(`/api/v1/admin/users/${victim.body.adminUser.adminUserId}`, {
    method: "DELETE",
    body: { confirmationPassword: "integration-secret" },
    headers: {
      authorization: `Bearer ${platformSignIn.body.sessionToken}`
    }
  });
  assert.equal(deletion.status, 200);
  assert.deepEqual(deletion.body, {
    adminUserId: victim.body.adminUser.adminUserId,
    username: "delete.me",
    deletedRoleAssignmentCount: 1,
    deletedSessionCount: 1
  });

  const deletedSession = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/current-session",
    {
      headers: { authorization: `Bearer ${victimSignIn.body.sessionToken}` }
    }
  );
  assert.equal(deletedSession.status, 401);
  assert.equal(deletedSession.body.error, "admin_session_invalid");

  const deletedSignIn = await requestJson<{ error: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: { username: "delete.me", password: "delete-me-secret" }
    }
  );
  assert.equal(deletedSignIn.status, 401);
  assert.equal(deletedSignIn.body.error, "admin_credentials_invalid");

  const directory = await requestJson<{
    items: Array<{ adminUser: { adminUserId: string } }>;
  }>("/api/v1/admin/users?username=delete.me", {
    headers: {
      authorization: `Bearer ${platformSignIn.body.sessionToken}`
    }
  });
  assert.equal(directory.status, 200);
  assert.equal(directory.body.items.length, 0);

  const deletionAudit = await requestJson<{
    items: Array<{
      eventType: string;
      subjectAdminUserId: string | null;
      details: Record<string, unknown>;
    }>;
  }>(
    `/api/v1/admin/audit-events?eventType=admin_user_deleted&subjectAdminUserId=${victim.body.adminUser.adminUserId}`,
    {
      headers: {
        authorization: `Bearer ${platformSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(deletionAudit.status, 200);
  assert.equal(deletionAudit.body.items.length, 1);
  assert.equal(
    deletionAudit.body.items[0]?.subjectAdminUserId,
    victim.body.adminUser.adminUserId
  );
  assert.equal(
    deletionAudit.body.items[0]?.details["deletedRoleAssignmentCount"],
    1
  );
  assert.equal(deletionAudit.body.items[0]?.details["deletedSessionCount"], 1);
  assert.equal(JSON.stringify(deletionAudit.body).includes("integration-secret"), false);
  assert.equal(JSON.stringify(deletionAudit.body).includes("confirmationPassword"), false);

  const repeatedDeletion = await requestJson<{ error: string }>(
    `/api/v1/admin/users/${victim.body.adminUser.adminUserId}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${platformSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(repeatedDeletion.status, 404);
  assert.equal(repeatedDeletion.body.error, "admin_user_not_found");
});

test("workspace aggregate deletion runs on the configured integration store", async () => {
  const tenantKey = "workspace-delete-store-tenant";
  const workspaceKey = "workspace-delete-store-workspace";
  let signIn = await requestJson<{ sessionToken: string }>("/api/v1/admin/auth/sign-in", {
    method: "POST", body: { username: "integration.admin", password: "integration-secret" }
  });
  if (signIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST", body: { username: "integration.admin", displayName: "Integration Admin", password: "integration-secret" }
    });
    assert.equal(bootstrap.status, 201);
    signIn = await requestJson<{ sessionToken: string }>("/api/v1/admin/auth/sign-in", {
      method: "POST", body: { username: "integration.admin", password: "integration-secret" }
    });
  }
  assert.equal(signIn.status, 200);
  const adminHeaders = { authorization: `Bearer ${signIn.body.sessionToken}` };

  const tenant = await requestJson<{ tenant: { tenantKey: string } }>(
    "/api/v1/platform/tenants",
    {
      method: "POST",
      body: { tenantKey, displayName: "Workspace Delete Store Tenant" }
    }
  );
  assert.equal(tenant.status, 201);

  const workspace = await requestJson<{
    workspace: { workspaceKey: string; workspaceId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces`,
    {
      method: "POST",
      body: { workspaceKey, displayName: "Workspace Delete Store Fixture" }
    }
  );
  assert.equal(workspace.status, 201);

  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "workspace-delete-store-fixture.txt",
        mediaType: "text/plain",
        sourceDocument: "Workspace deletion store fixture"
      }
    }
  );
  assert.equal(sourcePackage.status, 201);

  const workspacePath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const anonymousDeletion = await requestJson<{ error: string }>(workspacePath, {
    method: "DELETE", body: { confirmation: workspaceKey, confirmationPassword: "integration-secret" }
  });
  assert.equal(anonymousDeletion.status, 401, "Even diagnostic auth-off mode requires a session for irreversible workspace deletion.");
  assert.equal(anonymousDeletion.body.error, "admin_session_missing");
  const scopedUser = await requestJson("/api/v1/admin/users", {
    method: "POST", headers: adminHeaders,
    body: { username: "workspace.delete.scoped", password: "scoped-delete-secret",
      roleAssignments: [{ role: "workspace_admin", tenantKey, workspaceKey }] }
  });
  assert.equal(scopedUser.status, 201);
  const scopedSignIn = await requestJson<{ sessionToken: string }>("/api/v1/admin/auth/sign-in", {
    method: "POST", body: { username: "workspace.delete.scoped", password: "scoped-delete-secret" }
  });
  assert.equal(scopedSignIn.status, 200);
  const scopedSessionToken = await completeRequiredAdminPasswordChangeAt(
    baseUrl, scopedSignIn.body.sessionToken, "workspace.delete.scoped", "scoped-delete-final-secret"
  );
  const scopedDeletion = await requestJson<{ error: string }>(workspacePath, {
    method: "DELETE", headers: { authorization: `Bearer ${scopedSessionToken}` },
    body: { confirmation: workspaceKey, confirmationPassword: "scoped-delete-final-secret" }
  });
  assert.equal(scopedDeletion.status, 403, "Auth-off mode must not bypass the platform administrator requirement.");
  assert.equal(scopedDeletion.body.error, "admin_role_required");
  for (const [confirmationPassword, status, error] of [
    [undefined, 400, "admin_password_confirmation_required"],
    ["incorrect-workspace-password", 403, "admin_password_confirmation_invalid"],
    ["x".repeat(61), 403, "admin_password_confirmation_invalid"]
  ] as const) {
    const rejected = await requestJson<{ error: string }>(workspacePath, {
      method: "DELETE", headers: adminHeaders,
      body: { confirmation: workspaceKey, confirmationPassword }
    });
    assert.equal(rejected.status, status);
    assert.equal(rejected.body.error, error);
    assert.equal((await requestJson(workspacePath)).status, 200, "A rejected step-up must retain the workspace.");
    assert.equal((await requestJson(`${workspacePath}/source-packages/${sourcePackage.body.sourcePackage.sourcePackageId}`)).status, 200,
      "A rejected step-up must retain source data.");
  }

  const deletion = await requestJson<{
    deletion: {
      workspace: { workspaceKey: string; workspaceId: string };
      counts: {
        deletedWorkspaceCount: number;
        deletedActivityEventCount: number;
        deletedSourcePackageCount: number;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`,
    {
      method: "DELETE",
      headers: adminHeaders,
      body: { confirmation: workspaceKey, confirmationPassword: "integration-secret" }
    }
  );
  assert.equal(deletion.status, 200);
  assert.equal(deletion.body.deletion.workspace.workspaceKey, workspaceKey);
  assert.equal(
    deletion.body.deletion.workspace.workspaceId,
    workspace.body.workspace.workspaceId
  );
  assert.equal(deletion.body.deletion.counts.deletedWorkspaceCount, 1);
  assert.equal(deletion.body.deletion.counts.deletedSourcePackageCount, 1);
  assert.ok(deletion.body.deletion.counts.deletedActivityEventCount >= 2);

  const missingWorkspace = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`
  );
  assert.equal(missingWorkspace.status, 404);
  assert.equal(missingWorkspace.body.error, "workspace_not_found");

});

test("operator API enforces authenticated and scoped admin bearer roles", async () => {
  const expiredWindow = "2000-01-01T00:00:00.000Z";
  let markWindowSaved!: () => void;
  let resumeWindowUpdate!: () => void;
  const windowSaved = new Promise<void>(resolve => { markWindowSaved = resolve; });
  const finishWindowUpdate = new Promise<void>(resolve => { resumeWindowUpdate = resolve; });
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true"
  }, {
    decorateRepository: repository => ({
      ...repository,
      async saveAdminUser(user) {
        await repository.saveAdminUser(user);
        if (user.username === "tenant.required.admin" && user.validTo === expiredWindow) {
          markWindowSaved();
          await finishWindowUpdate;
        }
      }
    })
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        operatorAuthRequired: boolean;
        environment: { firstSliceOperatorAuthRequired: boolean };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.operatorAuthRequired, true);
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceOperatorAuthRequired,
      true
    );

    const rejectedTenantCreate = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants",
      {
        method: "POST",
        body: { tenantKey: "auth-required-tenant", displayName: "Auth Required" }
      }
    );

    assert.equal(rejectedTenantCreate.status, 401);
    assert.equal(rejectedTenantCreate.body.error, "admin_session_missing");

    const rejectedTenantList = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants"
    );

    assert.equal(rejectedTenantList.status, 401);
    assert.equal(rejectedTenantList.body.error, "admin_session_missing");

    await requestJsonAt(isolated.baseUrl, "/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "Required.Admin",
        displayName: "Required Admin",
        password: "required-secret"
      }
    });
    const signIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "required.admin",
          password: "required-secret"
        }
      }
    );
    const adminHeaders = {
      authorization: `Bearer ${signIn.body.sessionToken}`
    };

    const tenantCreate = await requestJsonAt<{ tenant: { tenantKey: string } }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants",
      {
        method: "POST",
        headers: adminHeaders,
        body: { tenantKey: "auth-required-tenant", displayName: "Auth Required" }
      }
    );

    assert.equal(tenantCreate.status, 201);
    assert.equal(tenantCreate.body.tenant.tenantKey, "auth-required-tenant");

    const tenantList = await requestJsonAt<{
      items: Array<{ tenantKey: string }>;
    }>(isolated.baseUrl, "/api/v1/platform/tenants", { headers: adminHeaders });

    assert.equal(tenantList.status, 200);
    assert.equal(
      tenantList.body.items.some(
        tenant => tenant.tenantKey === "auth-required-tenant"
      ),
      true
    );

    const createdWorkspace = await requestJsonAt<{
      workspace: {
        workspaceId: string;
        workspaceKey: string;
        displayName: string;
        createdAt: string;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          workspaceKey: "auth-required-workspace",
          displayName: "Auth Required Workspace"
        }
      }
    );
    assert.equal(createdWorkspace.status, 201);

    const workspaceList = await requestJsonAt<{
      items: Array<{ workspaceKey: string }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: adminHeaders }
    );

    assert.equal(workspaceList.status, 200);
    assert.equal(
      workspaceList.body.items.some(
        workspace => workspace.workspaceKey === "auth-required-workspace"
      ),
      true
    );

    const rejectedOverview = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace"
    );

    assert.equal(rejectedOverview.status, 401);
    assert.equal(rejectedOverview.body.error, "admin_session_missing");

    const rejectedWorkspaceRename = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        body: { displayName: "Rejected Rename" }
      }
    );
    assert.equal(rejectedWorkspaceRename.status, 401);
    assert.equal(rejectedWorkspaceRename.body.error, "admin_session_missing");

    const rejectedWorkspaceOverviewCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/workspace-overview.csv"
    );

    assert.equal(rejectedWorkspaceOverviewCsv.status, 401);
    assert.equal(
      rejectedWorkspaceOverviewCsv.body.error,
      "admin_session_missing"
    );

    const rejectedSourcePackageCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/source-packages.csv"
    );

    assert.equal(rejectedSourcePackageCsv.status, 401);
    assert.equal(rejectedSourcePackageCsv.body.error, "admin_session_missing");

    const rejectedSourcePackageDownload = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized/download"
    );

    assert.equal(rejectedSourcePackageDownload.status, 401);
    assert.equal(
      rejectedSourcePackageDownload.body.error,
      "admin_session_missing"
    );

    const rejectedSourcePackageDeletionReadiness = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized/deletion-readiness"
    );
    assert.equal(rejectedSourcePackageDeletionReadiness.status, 401);
    assert.equal(
      rejectedSourcePackageDeletionReadiness.body.error,
      "admin_session_missing"
    );

    const rejectedSourcePackageDelete = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized",
      { method: "DELETE", body: { confirmation: "not-authorized" } }
    );
    assert.equal(rejectedSourcePackageDelete.status, 401);
    assert.equal(rejectedSourcePackageDelete.body.error, "admin_session_missing");

    const rejectedSourcePackageReplace = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages/not-authorized/replacements",
      {
        method: "POST",
        body: {
          fileName: "not-authorized.xml",
          mediaType: "application/xml",
          sourceDocument: "<assessment />"
        }
      }
    );
    assert.equal(rejectedSourcePackageReplace.status, 401);
    assert.equal(rejectedSourcePackageReplace.body.error, "admin_session_missing");

    const rejectedImportJobCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/import-jobs.csv"
    );

    assert.equal(rejectedImportJobCsv.status, 401);
    assert.equal(rejectedImportJobCsv.body.error, "admin_session_missing");

    const rejectedContentReleaseCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/content-releases.csv"
    );

    assert.equal(rejectedContentReleaseCsv.status, 401);
    assert.equal(rejectedContentReleaseCsv.body.error, "admin_session_missing");

    const rejectedStudyMonitorSummary = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/summary"
    );

    assert.equal(rejectedStudyMonitorSummary.status, 401);
    assert.equal(rejectedStudyMonitorSummary.body.error, "admin_session_missing");

    const rejectedStudyMonitorParticipantMatrix =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/participants"
      );

    assert.equal(rejectedStudyMonitorParticipantMatrix.status, 401);
    assert.equal(
      rejectedStudyMonitorParticipantMatrix.body.error,
      "admin_session_missing"
    );

    const rejectedStudyMonitorParticipant =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/participants/student-auth"
      );

    assert.equal(rejectedStudyMonitorParticipant.status, 401);
    assert.equal(
      rejectedStudyMonitorParticipant.body.error,
      "admin_session_missing"
    );

    const rejectedStudyMonitorBooklet = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/booklets/booklet%3Aauth"
    );

    assert.equal(rejectedStudyMonitorBooklet.status, 401);
    assert.equal(rejectedStudyMonitorBooklet.body.error, "admin_session_missing");

    const rejectedStudyMonitorUnit = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/units/unit-auth"
    );

    assert.equal(rejectedStudyMonitorUnit.status, 401);
    assert.equal(rejectedStudyMonitorUnit.body.error, "admin_session_missing");

    const rejectedStudyMonitorCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/study-monitor.csv"
    );

    assert.equal(rejectedStudyMonitorCsv.status, 401);
    assert.equal(rejectedStudyMonitorCsv.body.error, "admin_session_missing");

    const rejectedStudyMonitorParticipantMatrixCsv =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/study-monitor-participants.csv"
      );

    assert.equal(rejectedStudyMonitorParticipantMatrixCsv.status, 401);
    assert.equal(
      rejectedStudyMonitorParticipantMatrixCsv.body.error,
      "admin_session_missing"
    );

    const rejectedStudyMonitorRunCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/study-monitor-runs/missing-run.csv"
    );

    assert.equal(rejectedStudyMonitorRunCsv.status, 401);
    assert.equal(rejectedStudyMonitorRunCsv.body.error, "admin_session_missing");

    const rejectedTenantDirectoryCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants.csv"
    );

    assert.equal(rejectedTenantDirectoryCsv.status, 401);
    assert.equal(rejectedTenantDirectoryCsv.body.error, "admin_session_missing");

    const rejectedWorkspaceDirectoryCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces.csv"
    );

    assert.equal(rejectedWorkspaceDirectoryCsv.status, 401);
    assert.equal(rejectedWorkspaceDirectoryCsv.body.error, "admin_session_missing");

    const rejectedOpenRunsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/open-runs.csv"
    );

    assert.equal(rejectedOpenRunsCsv.status, 401);
    assert.equal(rejectedOpenRunsCsv.body.error, "admin_session_missing");

    const rejectedMonitorEventStream = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/events"
    );

    assert.equal(rejectedMonitorEventStream.status, 401);
    assert.equal(
      rejectedMonitorEventStream.body.error,
      "admin_session_missing"
    );

    const rejectedParticipantRosterCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/participant-roster.csv"
    );

    assert.equal(rejectedParticipantRosterCsv.status, 401);
    assert.equal(rejectedParticipantRosterCsv.body.error, "admin_session_missing");

    const rejectedParticipantSessionsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/participant-sessions.csv"
    );

    assert.equal(rejectedParticipantSessionsCsv.status, 401);
    assert.equal(rejectedParticipantSessionsCsv.body.error, "admin_session_missing");

    const rejectedParticipantTestLogs = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/test-logs"
    );
    assert.equal(rejectedParticipantTestLogs.status, 401);
    assert.equal(rejectedParticipantTestLogs.body.error, "admin_session_missing");

    const rejectedParticipantTestLogsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/logs.csv"
    );
    assert.equal(rejectedParticipantTestLogsCsv.status, 401);
    assert.equal(
      rejectedParticipantTestLogsCsv.body.error,
      "admin_session_missing"
    );

    const rejectedOriginalResultArchive = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/original-results.zip?groupKey=group%3Aauth"
    );
    assert.equal(rejectedOriginalResultArchive.status, 401);
    assert.equal(
      rejectedOriginalResultArchive.body.error,
      "admin_session_missing"
    );

    const rejectedWorkspaceActivityCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/activity-events.csv"
    );
    assert.equal(rejectedWorkspaceActivityCsv.status, 401);
    assert.equal(rejectedWorkspaceActivityCsv.body.error, "admin_session_missing");

    const publicSystemChecks = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-checks"
    );
    assert.equal(publicSystemChecks.status, 200);
    assert.deepEqual(publicSystemChecks.body.items, []);

    const rejectedSystemCheckReports = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports"
    );
    assert.equal(rejectedSystemCheckReports.status, 401);
    assert.equal(rejectedSystemCheckReports.body.error, "admin_session_missing");

    const rejectedSystemCheckReportStatistics = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports/statistics"
    );
    assert.equal(rejectedSystemCheckReportStatistics.status, 401);
    assert.equal(
      rejectedSystemCheckReportStatistics.body.error,
      "admin_session_missing"
    );

    const rejectedSystemCheckReportDeletion = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports",
      { method: "DELETE", body: { checkIds: ["sample"], confirmation: "no" } }
    );
    assert.equal(rejectedSystemCheckReportDeletion.status, 401);
    assert.equal(
      rejectedSystemCheckReportDeletion.body.error,
      "admin_session_missing"
    );

    const rejectedSystemCheckReportsCsv = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/system-check-reports.csv"
    );
    assert.equal(rejectedSystemCheckReportsCsv.status, 401);
    assert.equal(
      rejectedSystemCheckReportsCsv.body.error,
      "admin_session_missing"
    );

    const rejectedSystemCheckReportsJson = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/system-check-reports.json"
    );
    assert.equal(rejectedSystemCheckReportsJson.status, 401);
    assert.equal(
      rejectedSystemCheckReportsJson.body.error,
      "admin_session_missing"
    );

    for (const accept of ["application/json", "text/csv", "*/*"]) {
      const rejectedNegotiatedReports = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/system-check-reports",
        { headers: { accept } }
      );
      assert.equal(rejectedNegotiatedReports.status, 401);
      assert.equal(rejectedNegotiatedReports.body.error, "admin_session_missing");
    }

    const rejectedSystemCheckReportImport = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/system-check-reports/import",
      {
        method: "POST",
        body: { fileName: "report.json", report: {} }
      }
    );
    assert.equal(rejectedSystemCheckReportImport.status, 401);
    assert.equal(
      rejectedSystemCheckReportImport.body.error,
      "admin_session_missing"
    );

    const overview = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: adminHeaders }
    );

    assert.equal(overview.status, 200);
    assert.equal(
      overview.body.workspaceOverview.workspace.workspaceKey,
      "auth-required-workspace"
    );

    const overviewCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/exports/workspace-overview.csv",
      { headers: adminHeaders }
    );

    assert.equal(overviewCsv.status, 200);
    assert.equal(overviewCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      overviewCsv.body,
      /^tenantKey,workspaceKey,tenantDisplayName,workspaceDisplayName,sourcePackageCount,importJobCount,contentReleaseCount,activeContentReleaseId,latestImportJobAt,participantSessionCount,openTestRunCount\n/
    );
    assert.match(
      overviewCsv.body,
      /"auth-required-tenant","auth-required-workspace","Auth Required","Auth Required Workspace","0","0","0","","","0","0"/
    );

    const tenantDirectoryCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/platform/tenants.csv",
      { headers: adminHeaders }
    );

    assert.equal(tenantDirectoryCsv.status, 200);
    assert.equal(tenantDirectoryCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      tenantDirectoryCsv.body,
      /^tenantKey,displayName,status,tenantId,createdAt\n/
    );
    assert.match(tenantDirectoryCsv.body, /"auth-required-tenant","Auth Required"/);

    const emptyWorkspaceDirectory = await requestJsonAt<{
      items: Array<{
        workspaceKey: string;
        latestFileModificationAt: string | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: adminHeaders }
    );
    assert.equal(emptyWorkspaceDirectory.status, 200);
    assert.equal(emptyWorkspaceDirectory.body.items.length, 1);
    assert.equal(
      emptyWorkspaceDirectory.body.items[0]?.latestFileModificationAt,
      null
    );

    const workspaceDirectoryFile = await requestJsonAt<{
      sourcePackage: { uploadedAt: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          fileName: "workspace-directory-modification.txt",
          mediaType: "text/plain",
          sourceDocument: "Workspace directory modification timestamp"
        }
      }
    );
    assert.equal(workspaceDirectoryFile.status, 201);

    const populatedWorkspaceDirectory = await requestJsonAt<{
      items: Array<{
        workspaceKey: string;
        latestFileModificationAt: string | null;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: adminHeaders }
    );
    assert.equal(populatedWorkspaceDirectory.status, 200);
    assert.equal(
      populatedWorkspaceDirectory.body.items[0]?.latestFileModificationAt,
      workspaceDirectoryFile.body.sourcePackage.uploadedAt
    );

    const workspaceDirectoryCsv = await requestTextAt(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces.csv",
      { headers: adminHeaders }
    );

    assert.equal(workspaceDirectoryCsv.status, 200);
    assert.equal(workspaceDirectoryCsv.contentType, "text/csv; charset=utf-8");
    assert.match(
      workspaceDirectoryCsv.body,
      /^tenantKey,workspaceKey,displayName,status,workspaceId,createdAt,latestFileModificationAt\n/
    );
    assert.match(
      workspaceDirectoryCsv.body,
      /"auth-required-tenant","auth-required-workspace","Auth Required Workspace"/
    );
    assert.match(
      workspaceDirectoryCsv.body,
      new RegExp(workspaceDirectoryFile.body.sourcePackage.uploadedAt)
    );

    const invalidWorkspaceRename = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: { displayName: "x" }
      }
    );
    assert.equal(invalidWorkspaceRename.status, 400);
    assert.equal(
      invalidWorkspaceRename.body.error,
      "workspace_display_name_invalid"
    );

    await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          workspaceKey: "conflicting-workspace",
          displayName: "Conflicting Workspace"
        }
      }
    );
    const conflictingWorkspaceRename = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/conflicting-workspace",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: { displayName: "auth required workspace" }
      }
    );
    assert.equal(conflictingWorkspaceRename.status, 409);
    assert.equal(
      conflictingWorkspaceRename.body.error,
      "workspace_display_name_conflict"
    );

    const platformWorkspaceRename = await requestJsonAt<{
      workspace: {
        workspaceId: string;
        workspaceKey: string;
        displayName: string;
        createdAt: string;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: adminHeaders,
        body: { displayName: "  Renamed Workspace  " }
      }
    );
    assert.equal(platformWorkspaceRename.status, 200);
    assert.deepEqual(platformWorkspaceRename.body.workspace, {
      ...createdWorkspace.body.workspace,
      displayName: "Renamed Workspace"
    });

    const workspaceAdmin = await requestJsonAt<{
      adminUser: { adminUserId: string; username: string };
      roleAssignments: Array<{ role: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Workspace.Required.Admin",
        displayName: "Workspace Required Admin",
        password: "workspace-required-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });

    assert.equal(workspaceAdmin.status, 201);
    assert.equal(workspaceAdmin.body.adminUser.username, "workspace.required.admin");
    assert.equal(workspaceAdmin.body.roleAssignments[0]?.role, "workspace_admin");

    const workspaceAdminSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "workspace.required.admin",
          password: "workspace-required-secret"
        }
      }
    );
    assert.equal(workspaceAdminSignIn.status, 200);
    const workspaceAdminSessionToken =
      await completeRequiredAdminPasswordChangeAt(
        isolated.baseUrl,
        workspaceAdminSignIn.body.sessionToken,
        "workspace.required.admin",
        "workspace-required-final-secret"
      );
    const workspaceAdminHeaders = {
      authorization: `Bearer ${workspaceAdminSessionToken}`
    };

    const scopedWorkspaceRename = await requestJsonAt<{
      workspace: { workspaceKey: string; displayName: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: workspaceAdminHeaders,
        body: { displayName: "Workspace Admin Rename" }
      }
    );
    assert.equal(scopedWorkspaceRename.status, 200);
    assert.equal(
      scopedWorkspaceRename.body.workspace.displayName,
      "Workspace Admin Rename"
    );

    const workspaceRenameActivity = await requestJsonAt<{
      items: Array<{
        activityEvent: {
          eventType: string;
          actorId: string | null;
          details: Record<string, unknown>;
        };
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/activity-events?eventType=workspace_updated",
      { headers: workspaceAdminHeaders }
    );
    assert.equal(workspaceRenameActivity.status, 200);
    assert.equal(workspaceRenameActivity.body.items.length, 2);
    assert.equal(
      workspaceRenameActivity.body.items[0]?.activityEvent.actorId,
      workspaceAdmin.body.adminUser.adminUserId
    );
    assert.deepEqual(workspaceRenameActivity.body.items[0]?.activityEvent.details, {
      workspaceKey: "auth-required-workspace",
      previousDisplayName: "Renamed Workspace",
      nextDisplayName: "Workspace Admin Rename"
    });

    const scopedOverview = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: workspaceAdminHeaders }
    );

    assert.equal(scopedOverview.status, 200);
    assert.equal(
      scopedOverview.body.workspaceOverview.workspace.workspaceKey,
      "auth-required-workspace"
    );

    const readOnlyWorkspaceAdmin = await requestJsonAt<{
      adminUser: { username: string; customTexts: Record<string, string> };
      roleAssignments: Array<{ role: string; accessMode: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Workspace.Read.Only",
        password: "workspace-read-only-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            accessMode: "RO",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });
    assert.equal(readOnlyWorkspaceAdmin.status, 201);
    assert.equal(
      readOnlyWorkspaceAdmin.body.roleAssignments[0]?.accessMode,
      "read_only"
    );

    const readOnlySignIn = await requestJsonAt<{
      sessionToken: string;
      roleAssignments: Array<{ accessMode: string }>;
    }>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "workspace.read.only",
        password: "workspace-read-only-secret"
      }
    });
    assert.equal(readOnlySignIn.status, 200);
    assert.equal(readOnlySignIn.body.roleAssignments[0]?.accessMode, "read_only");
    const readOnlySessionToken = await completeRequiredAdminPasswordChangeAt(
      isolated.baseUrl,
      readOnlySignIn.body.sessionToken,
      "workspace.read.only",
      "workspace-read-only-final-secret"
    );
    const readOnlyHeaders = {
      authorization: `Bearer ${readOnlySessionToken}`
    };

    const readOnlyOverview = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: readOnlyHeaders }
    );
    assert.equal(readOnlyOverview.status, 200);

    const rejectedRenameByReadOnlyAdmin = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      {
        method: "PATCH",
        headers: readOnlyHeaders,
        body: { displayName: "Read Only Rename" }
      }
    );
    assert.equal(rejectedRenameByReadOnlyAdmin.status, 403);
    assert.equal(
      rejectedRenameByReadOnlyAdmin.body.error,
      "admin_write_role_required"
    );

    const readOnlySourcePackages = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages",
      { headers: readOnlyHeaders }
    );
    assert.equal(readOnlySourcePackages.status, 200);

    const sourcePath = "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages";
    const ownedDraft = await requestJsonAt<CreateSourcePackageResponse>(isolated.baseUrl, sourcePath, {
      method: "POST",
      headers: adminHeaders,
      body: { fileName: "owned-f29.json", mediaType: "application/json", sourceDocument: '{"booklets":[]}' }
    });
    assert.equal(ownedDraft.status, 201);
    const ownedDraftUrl = `${sourcePath}/${ownedDraft.body.sourcePackage.sourcePackageId}`;
    const rejectedRetryByReadOnlyAdmin = await requestJsonAt<{ error: string }>(
      isolated.baseUrl, `${ownedDraftUrl}/retry-import`, {
        method: "POST", headers: readOnlyHeaders, body: { fileName: "rejected-change.json" }
      });
    assert.equal(rejectedRetryByReadOnlyAdmin.status, 403);
    assert.equal(rejectedRetryByReadOnlyAdmin.body.error, "admin_write_role_required");
    const unchangedDraft = await requestJsonAt<GetSourcePackageResponse>(isolated.baseUrl, ownedDraftUrl, {
      headers: readOnlyHeaders
    });
    assert.equal(unchangedDraft.status, 200);
    assert.deepEqual(unchangedDraft.body.sourcePackageDetail.sourcePackage, ownedDraft.body.sourcePackage);

    const rejectedWriteByReadOnlyAdmin = await requestJsonAt<{
      error: string;
      details: { requiredAccessMode: string; scope: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-packages",
      {
        method: "POST",
        headers: readOnlyHeaders,
        body: {
          fileName: "read-only-denied.xml",
          mediaType: "application/xml",
          sourceDocument: "<assessment />"
        }
      }
    );
    assert.equal(rejectedWriteByReadOnlyAdmin.status, 403);
    assert.equal(
      rejectedWriteByReadOnlyAdmin.body.error,
      "admin_write_role_required"
    );
    assert.equal(
      rejectedWriteByReadOnlyAdmin.body.details.requiredAccessMode,
      "read_write"
    );
    assert.equal(
      rejectedWriteByReadOnlyAdmin.body.details.scope,
      "workspace:auth-required-tenant/auth-required-workspace"
    );

    const rejectedBatchDeleteByReadOnlyAdmin = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-package-deletions",
      {
        method: "POST",
        headers: readOnlyHeaders,
        body: {
          items: [
            {
              sourcePackageId: "read-only-delete-denied",
              confirmation: "read-only-delete-denied.xml"
            }
          ]
        }
      }
    );
    assert.equal(rejectedBatchDeleteByReadOnlyAdmin.status, 403);
    assert.equal(
      rejectedBatchDeleteByReadOnlyAdmin.body.error,
      "admin_write_role_required"
    );

    const writableBatchDelete = await requestJsonAt<{
      report: { didNotExist: Array<{ sourcePackageId: string }> };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/source-package-deletions",
      {
        method: "POST",
        headers: workspaceAdminHeaders,
        body: {
          items: [
            {
              sourcePackageId: "writable-missing-package",
              confirmation: "writable-missing-package.xml"
            }
          ]
        }
      }
    );
    assert.equal(writableBatchDelete.status, 200);
    assert.equal(
      writableBatchDelete.body.report.didNotExist[0]?.sourcePackageId,
      "writable-missing-package"
    );

    const rejectedWorkspaceListByWorkspaceAdmin = await requestJsonAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      { headers: workspaceAdminHeaders }
    );

    assert.equal(rejectedWorkspaceListByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedWorkspaceListByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedWorkspaceDirectoryCsvByWorkspaceAdmin =
      await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/auth-required-tenant/workspaces.csv",
        { headers: workspaceAdminHeaders }
      );

    assert.equal(rejectedWorkspaceDirectoryCsvByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedWorkspaceDirectoryCsvByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedWorkspaceCreateByWorkspaceAdmin = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/tenants/auth-required-tenant/workspaces", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        workspaceKey: "workspace-admin-created",
        displayName: "Workspace Admin Created"
      }
    });

    assert.equal(rejectedWorkspaceCreateByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedWorkspaceCreateByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedTenantCreateByWorkspaceAdmin = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/platform/tenants", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        tenantKey: "workspace-admin-tenant",
        displayName: "Workspace Admin Tenant"
      }
    });

    assert.equal(rejectedTenantCreateByWorkspaceAdmin.status, 403);
    assert.equal(
      rejectedTenantCreateByWorkspaceAdmin.body.error,
      "admin_role_required"
    );

    const rejectedProfilesOnAdminRole = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "profiles.on.admin",
          password: "profiles-on-admin-secret",
          roleAssignments: [
            {
              role: "workspace_admin",
              tenantKey: "auth-required-tenant",
              workspaceKey: "auth-required-workspace",
              monitorProfiles: [
                {
                  profileId: "invalid-admin-profile",
                  label: "Invalid",
                  settings: {},
                  filters: [],
                  filtersEnabled: {}
                }
              ]
            }
          ]
        }
      }
    );
    assert.equal(rejectedProfilesOnAdminRole.status, 400);
    assert.equal(
      rejectedProfilesOnAdminRole.body.error,
      "admin_monitor_profiles_invalid"
    );

    const rejectedReadOnlyTenantAdmin = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "read.only.tenant.admin",
          password: "read-only-tenant-secret",
          roleAssignments: [
            {
              role: "tenant_admin",
              accessMode: "RO",
              tenantKey: "auth-required-tenant"
            }
          ]
        }
      }
    );
    assert.equal(rejectedReadOnlyTenantAdmin.status, 400);
    assert.equal(
      rejectedReadOnlyTenantAdmin.body.error,
      "admin_role_access_mode_invalid"
    );

    const groupMonitor = await requestJsonAt<{
      adminUser: { username: string; customTexts: Record<string, string> };
      roleAssignments: Array<{
        role: string;
        groupKey: string | null;
        monitorProfiles: Array<{
          profileId: string;
          label: string;
          settings: { view: string; unitColumn: string };
          filters: Array<{
            target: string;
            value: string | string[];
            not: boolean;
          }>;
        }>;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Group.Required.Monitor",
        displayName: "Group Required Monitor",
        password: "group-required-secret",
        customTexts: {
          gm_headline: "Scoped group monitor",
          gm_control_pause: "Hold tests"
        },
        roleAssignments: [
          {
            role: "group_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace",
            groupKey: "group:allowed",
            monitorProfiles: [
              {
                profileId: "allowed-only",
                label: "Allowed Group",
                settings: {
                  blockColumn: "hide",
                  unitColumn: "show",
                  view: "small",
                  groupColumn: "show",
                  bookletColumn: "hide",
                  bookletStatesColumns: "level",
                  autoselectNextBlock: "no"
                },
                filters: [
                  {
                    target: "groupName",
                    value: "group:allowed",
                    subValue: null,
                    label: "Allowed group only",
                    type: "equal",
                    not: true
                  },
                  {
                    target: "state",
                    value: ["error", "connection_lost", "focus_lost", "idle"],
                    subValue: null,
                    label: "Hide attention states",
                    type: "equal",
                    not: false
                  }
                ],
                filtersEnabled: { pending: "yes", locked: "no" }
              }
            ]
          }
        ]
      }
    });

    assert.equal(groupMonitor.status, 201);
    assert.deepEqual(groupMonitor.body.adminUser.customTexts, {
      gm_headline: "Scoped group monitor",
      gm_control_pause: "Hold tests"
    });
    assert.equal(groupMonitor.body.roleAssignments[0]?.role, "group_monitor");
    assert.equal(groupMonitor.body.roleAssignments[0]?.groupKey, "group:allowed");
    assert.equal(
      groupMonitor.body.roleAssignments[0]?.monitorProfiles[0]?.profileId,
      "allowed-only"
    );
    assert.equal(
      groupMonitor.body.roleAssignments[0]?.monitorProfiles[0]?.settings.view,
      "small"
    );
    assert.deepEqual(
      groupMonitor.body.roleAssignments[0]?.monitorProfiles[0]?.filters[1]?.value,
      ["error", "connection_lost", "focus_lost", "idle"]
    );

    const invalidMonitorProfileEnum = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          username: "invalid-monitor-profile",
          displayName: "Invalid Monitor Profile",
          password: "invalid-monitor-profile-secret",
          roleAssignments: [
            {
              role: "group_monitor",
              tenantKey: "auth-required-tenant",
              workspaceKey: "auth-required-workspace",
              groupKey: "group:allowed",
              monitorProfiles: [
                {
                  profileId: "invalid-view",
                  settings: { view: "wide" },
                  filters: [],
                  filtersEnabled: {}
                }
              ]
            }
          ]
        }
      }
    );
    assert.equal(invalidMonitorProfileEnum.status, 400);
    assert.equal(
      invalidMonitorProfileEnum.body.error,
      "admin_monitor_profiles_invalid"
    );

    const invalidMonitorProfileStateArray = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "invalid-monitor-profile-state-array",
        displayName: "Invalid Monitor Profile State Array",
        password: "invalid-monitor-profile-state-array-secret",
        roleAssignments: [
          {
            role: "group_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace",
            groupKey: "group:allowed",
            monitorProfiles: [
              {
                profileId: "invalid-state-array",
                settings: {},
                filters: [
                  {
                    target: "state",
                    value: ["error", "unknown"],
                    subValue: null,
                    label: "Invalid states",
                    type: "equal",
                    not: false
                  }
                ],
                filtersEnabled: {}
              }
            ]
          }
        ]
      }
    });
    assert.equal(invalidMonitorProfileStateArray.status, 400);
    assert.equal(
      invalidMonitorProfileStateArray.body.error,
      "admin_monitor_profiles_invalid"
    );

    const groupMonitorSignIn = await requestJsonAt<{
      adminUser: { customTexts: Record<string, string> };
      sessionToken: string;
      roleAssignments: Array<{
        monitorProfiles: Array<{ profileId: string; filters: unknown[] }>;
      }>;
    }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "group.required.monitor",
          password: "group-required-secret"
        }
      }
    );
    const groupMonitorHeaders = {
      authorization: `Bearer ${groupMonitorSignIn.body.sessionToken}`
    };
    assert.deepEqual(
      groupMonitorSignIn.body.adminUser.customTexts,
      {
        gm_headline: "Scoped group monitor",
        gm_control_pause: "Hold tests"
      }
    );
    assert.deepEqual(
      groupMonitorSignIn.body.roleAssignments[0]?.monitorProfiles.map(
        profile => profile.profileId
      ),
      ["allowed-only"]
    );
    assert.equal(
      groupMonitorSignIn.body.roleAssignments[0]?.monitorProfiles[0]?.filters.length,
      2
    );

    const groupMonitorOpenRuns = await requestJsonAt<{ items: unknown[] }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/open-runs",
      { headers: groupMonitorHeaders }
    );
    assert.equal(groupMonitorOpenRuns.status, 200);
    assert.deepEqual(groupMonitorOpenRuns.body.items, []);

    const rejectedOtherGroupQuery = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/open-runs?groupKey=group%3Aother",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedOtherGroupQuery.status, 403);
    assert.equal(
      rejectedOtherGroupQuery.body.error,
      "monitor_group_access_required"
    );

    const allowedStudyGroup = await requestJsonAt<unknown>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/groups/group%3Aallowed",
      { headers: groupMonitorHeaders }
    );
    assert.equal(
      allowedStudyGroup.status,
      404,
      "An allowed empty group reaches the study-monitor handler instead of failing authorization."
    );

    const rejectedOtherStudyGroup = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/groups/group%3Aother",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedOtherStudyGroup.status, 403);
    assert.equal(rejectedOtherStudyGroup.body.error, "admin_role_required");

    const rejectedSummaryByGroupMonitor = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/summary",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedSummaryByGroupMonitor.status, 403);
    assert.equal(rejectedSummaryByGroupMonitor.body.error, "admin_role_required");

    const rejectedOverviewByGroupMonitor = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: groupMonitorHeaders }
    );
    assert.equal(rejectedOverviewByGroupMonitor.status, 403);
    assert.equal(rejectedOverviewByGroupMonitor.body.error, "admin_role_required");

    const rejectedUnknownRunByGroupMonitor = await issueMonitorCommandAndExecuteAt<{
      error: string;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/monitor/open-runs/not-in-group/commands",
      {
        method: "POST",
        headers: groupMonitorHeaders,
        body: { commandType: "pause", actorId: "group-monitor" }
      }
    );
    assert.equal(rejectedUnknownRunByGroupMonitor.status, 403);
    assert.equal(
      rejectedUnknownRunByGroupMonitor.body.error,
      "monitor_group_access_required"
    );

    const studyMonitor = await requestJsonAt<{
      roleAssignments: Array<{ role: string; groupKey: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Study.Required.Monitor",
        displayName: "Study Required Monitor",
        password: "study-required-secret",
        roleAssignments: [
          {
            role: "study_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });
    assert.equal(studyMonitor.status, 201);
    assert.equal(studyMonitor.body.roleAssignments[0]?.role, "study_monitor");
    assert.equal(studyMonitor.body.roleAssignments[0]?.groupKey, null);

    const studyMonitorSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "study.required.monitor",
          password: "study-required-secret"
        }
      }
    );
    const studyMonitorHeaders = {
      authorization: `Bearer ${studyMonitorSignIn.body.sessionToken}`
    };
    const studyMonitorSummary = await requestJsonAt<unknown>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace/study-monitor/summary",
      { headers: studyMonitorHeaders }
    );
    assert.equal(studyMonitorSummary.status, 200);

    const rejectedOverviewByStudyMonitor = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces/auth-required-workspace",
      { headers: studyMonitorHeaders }
    );
    assert.equal(rejectedOverviewByStudyMonitor.status, 403);
    assert.equal(rejectedOverviewByStudyMonitor.body.error, "admin_role_required");

    const tenantAdmin = await requestJsonAt<CreateAdminUserResponse>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Tenant.Required.Admin",
        displayName: "Tenant Required Admin",
        password: "tenant-required-secret",
        roleAssignments: [
          {
            role: "tenant_admin",
            tenantKey: "auth-required-tenant"
          }
        ]
      }
    });

    assert.equal(tenantAdmin.status, 201);
    assert.equal(tenantAdmin.body.adminUser.username, "tenant.required.admin");
    assert.equal(tenantAdmin.body.roleAssignments[0]?.role, "tenant_admin");

    const tenantAdminSignIn = await requestJsonAt<{ sessionToken: string }>(
      isolated.baseUrl,
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: {
          username: "tenant.required.admin",
          password: "tenant-required-secret"
        }
      }
    );
    assert.equal(tenantAdminSignIn.status, 200);
    const tenantAdminSessionToken = await completeRequiredAdminPasswordChangeAt(
      isolated.baseUrl,
      tenantAdminSignIn.body.sessionToken,
      "tenant.required.admin",
      "tenant-required-final-secret"
    );

    const tenantCreatedWorkspace = await requestJsonAt<{
      workspace: { workspaceKey: string };
    }>(isolated.baseUrl, "/api/v1/tenants/auth-required-tenant/workspaces", {
      method: "POST",
      headers: {
        authorization: `Bearer ${tenantAdminSessionToken}`
      },
      body: {
        workspaceKey: "tenant-admin-created",
        displayName: "Tenant Admin Created"
      }
    });

    assert.equal(tenantCreatedWorkspace.status, 201);
    assert.equal(
      tenantCreatedWorkspace.body.workspace.workspaceKey,
      "tenant-admin-created"
    );

    const tenantAdminWorkspaceList = await requestJsonAt<{
      items: Array<{ workspaceKey: string }>;
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/auth-required-tenant/workspaces",
      {
        headers: {
          authorization: `Bearer ${tenantAdminSessionToken}`
        }
      }
    );

    assert.equal(tenantAdminWorkspaceList.status, 200);
    assert.equal(
      tenantAdminWorkspaceList.body.items.some(
        workspace => workspace.workspaceKey === "tenant-admin-created"
      ),
      true
    );

    const tenantAdminHeaders = {
      authorization: `Bearer ${tenantAdminSessionToken}`
    };
    const delegatedStudyMonitor = await requestJsonAt<{
      adminUser: { adminUserId: string; username: string };
      roleAssignments: Array<{ role: string; workspaceId: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Delegated.Monitor",
        displayName: "Tenant Delegated Monitor",
        password: "tenant-delegated-monitor-secret",
        roleAssignments: [
          {
            role: "study_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });

    assert.equal(delegatedStudyMonitor.status, 201);
    assert.equal(
      delegatedStudyMonitor.body.adminUser.username,
      "tenant.delegated.monitor"
    );
    assert.equal(
      delegatedStudyMonitor.body.roleAssignments[0]?.role,
      "study_monitor"
    );

    const rejectedPlatformAdminDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Cannot.Create.Platform",
        password: "tenant-cannot-create-platform-secret",
        roleAssignments: [{ role: "platform_admin" }]
      }
    });
    assert.equal(rejectedPlatformAdminDelegation.status, 403);
    assert.equal(
      rejectedPlatformAdminDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const rejectedUnscopedUserDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Cannot.Create.Unscoped",
        password: "tenant-cannot-create-unscoped-secret",
        roleAssignments: []
      }
    });
    assert.equal(rejectedUnscopedUserDelegation.status, 403);
    assert.equal(
      rejectedUnscopedUserDelegation.body.error,
      "admin_delegation_scope_required"
    );

    await requestJsonAt(isolated.baseUrl, "/api/v1/platform/tenants", {
      method: "POST",
      headers: adminHeaders,
      body: {
        tenantKey: "other-admin-tenant",
        displayName: "Other Admin Tenant"
      }
    });
    await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          workspaceKey: "other-admin-workspace",
          displayName: "Other Admin Workspace"
        }
      }
    );
    const delegatedView = "/api/v1/admin/auth/current-session?view=original-delegated-administration";
    const tenantDelegation = await requestJsonAt<GetAdminCurrentSessionResponse>(
      isolated.baseUrl, delegatedView, { headers: tenantAdminHeaders }
    );
    assert.equal(tenantDelegation.status, 200);
    assert.deepEqual(
      tenantDelegation.body.delegatedWorkspaceChoices?.map(choice => choice.workspaceKey).sort(),
      tenantAdminWorkspaceList.body.items.map(workspace => workspace.workspaceKey).sort()
    );
    assert.ok(tenantDelegation.body.delegatedWorkspaceChoices?.every(choice =>
      choice.tenantKey === "auth-required-tenant" && choice.roles.includes("workspace_admin")));
    const rootDelegation = await requestJsonAt<GetAdminCurrentSessionResponse>(
      isolated.baseUrl, delegatedView, { headers: adminHeaders }
    );
    assert.equal(rootDelegation.status, 200);
    assert.deepEqual(rootDelegation.body.delegatedWorkspaceChoices, []);
    const unauthenticatedDelegation = await requestJsonAt(isolated.baseUrl, delegatedView);
    assert.equal(unauthenticatedDelegation.status, 401);
    const rejectedCrossTenantDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: tenantAdminHeaders,
      body: {
        username: "Tenant.Cannot.Create.Cross.Scope",
        password: "tenant-cannot-create-cross-scope-secret",
        roleAssignments: [
          {
            role: "study_monitor",
            tenantKey: "other-admin-tenant",
            workspaceKey: "other-admin-workspace"
          }
        ]
      }
    });
    assert.equal(rejectedCrossTenantDelegation.status, 403);
    assert.equal(
      rejectedCrossTenantDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const rejectedDelegationDirectoryCheck = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(
      isolated.baseUrl,
      "/api/v1/admin/users?username=tenant.cannot",
      { headers: adminHeaders }
    );
    assert.equal(rejectedDelegationDirectoryCheck.status, 200);
    assert.deepEqual(rejectedDelegationDirectoryCheck.body.items, []);

    const tenantAdminDirectory = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      headers: tenantAdminHeaders
    });
    assert.equal(tenantAdminDirectory.status, 200);
    assert.equal(
      tenantAdminDirectory.body.items.some(
        item => item.adminUser.username === "tenant.delegated.monitor"
      ),
      true
    );
    assert.equal(
      tenantAdminDirectory.body.items.some(
        item => item.adminUser.username === "required.admin"
      ),
      false
    );

    const workspaceDelegatedMonitor = await requestJsonAt<{
      adminUser: { adminUserId: string; username: string };
      roleAssignments: Array<{ role: string; groupKey: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        username: "Workspace.Delegated.Monitor",
        password: "workspace-delegated-monitor-secret",
        roleAssignments: [
          {
            role: "group_monitor",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace",
            groupKey: "group:delegated"
          }
        ]
      }
    });
    assert.equal(workspaceDelegatedMonitor.status, 201);
    assert.equal(
      workspaceDelegatedMonitor.body.roleAssignments[0]?.role,
      "group_monitor"
    );
    assert.equal(
      workspaceDelegatedMonitor.body.roleAssignments[0]?.groupKey,
      "group:delegated"
    );

    const rejectedWorkspaceAdminDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        username: "Workspace.Cannot.Create.Admin",
        password: "workspace-cannot-create-admin-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: "auth-required-tenant",
            workspaceKey: "auth-required-workspace"
          }
        ]
      }
    });
    assert.equal(rejectedWorkspaceAdminDelegation.status, 403);
    assert.equal(
      rejectedWorkspaceAdminDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const rejectedCrossWorkspaceDelegation = await requestJsonAt<{
      error: string;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: workspaceAdminHeaders,
      body: {
        username: "Workspace.Cannot.Create.Cross.Scope",
        password: "workspace-cannot-create-cross-scope-secret",
        roleAssignments: [
          {
            role: "system_check",
            tenantKey: "auth-required-tenant",
            workspaceKey: "tenant-admin-created"
          }
        ]
      }
    });
    assert.equal(rejectedCrossWorkspaceDelegation.status, 403);
    assert.equal(
      rejectedCrossWorkspaceDelegation.body.error,
      "admin_delegation_scope_required"
    );

    const workspaceAdminDirectory = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      headers: workspaceAdminHeaders
    });
    assert.equal(workspaceAdminDirectory.status, 200);
    assert.equal(
      workspaceAdminDirectory.body.items.some(
        item => item.adminUser.username === "workspace.delegated.monitor"
      ),
      true
    );
    assert.equal(
      workspaceAdminDirectory.body.items.some(
        item => item.adminUser.username === "tenant.required.admin"
      ),
      false
    );

    const delegatedMonitorPasswordReset = await requestJsonAt<{
      adminUser: { username: string };
    }>(
      isolated.baseUrl,
      `/api/v1/admin/users/${workspaceDelegatedMonitor.body.adminUser.adminUserId}/password`,
      {
        method: "POST",
        headers: workspaceAdminHeaders,
        body: { password: "workspace-delegated-monitor-reset" }
      }
    );
    assert.equal(delegatedMonitorPasswordReset.status, 200);
    assert.equal(
      delegatedMonitorPasswordReset.body.adminUser.username,
      "workspace.delegated.monitor"
    );

    const readOnlyDirectory = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/admin/users",
      { headers: readOnlyHeaders }
    );
    assert.equal(readOnlyDirectory.status, 403);
    assert.equal(readOnlyDirectory.body.error, "admin_role_required");

    const tenantAdminSessions = await requestJsonAt<{
      items: Array<{ adminUser: { username: string } }>;
    }>(isolated.baseUrl, "/api/v1/admin/auth/sessions", {
      headers: tenantAdminHeaders
    });
    assert.equal(tenantAdminSessions.status, 200);
    assert.equal(
      tenantAdminSessions.body.items.some(
        item => item.adminUser.username === "tenant.required.admin"
      ),
      true
    );
    assert.equal(
      tenantAdminSessions.body.items.some(
        item => item.adminUser.username === "required.admin"
      ),
      false
    );

    const tenantAdminAudit = await requestJsonAt<{
      items: Array<{
        eventType: string;
        subjectAdminUserId: string | null;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events", {
      headers: tenantAdminHeaders
    });
    assert.equal(tenantAdminAudit.status, 200);
    assert.equal(
      tenantAdminAudit.body.items.some(
        item =>
          item.eventType === "admin_user_created" &&
          item.subjectAdminUserId ===
            delegatedStudyMonitor.body.adminUser.adminUserId
      ),
      true
    );
    assert.equal(
      tenantAdminAudit.body.items.some(
        item => item.eventType === "admin_user_bootstrapped"
      ),
      false
    );

    const platformAdminDirectory = await requestJsonAt<{
      items: Array<{
        adminUser: { adminUserId: string; username: string };
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/users?username=required.admin", {
      headers: adminHeaders
    });
    assert.equal(platformAdminDirectory.status, 200);
    const platformAdmin = platformAdminDirectory.body.items.find(
      item => item.adminUser.username === "required.admin"
    );
    assert.ok(platformAdmin);

    const rejectedHigherScopeDeletion = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      `/api/v1/admin/users/${platformAdmin.adminUser.adminUserId}`,
      { method: "DELETE", headers: tenantAdminHeaders }
    );
    assert.equal(rejectedHigherScopeDeletion.status, 403);
    assert.equal(
      rejectedHigherScopeDeletion.body.error,
      "admin_delegation_scope_required"
    );

    const delegatedDeletion = await requestJsonAt<{
      adminUserId: string;
      deletedRoleAssignmentCount: number;
    }>(
      isolated.baseUrl,
      `/api/v1/admin/users/${delegatedStudyMonitor.body.adminUser.adminUserId}`,
      { method: "DELETE", headers: tenantAdminHeaders,
        body: { confirmationPassword: "tenant-required-final-secret" } }
    );
    assert.equal(delegatedDeletion.status, 200);
    assert.equal(
      delegatedDeletion.body.adminUserId,
      delegatedStudyMonitor.body.adminUser.adminUserId
    );
    assert.equal(delegatedDeletion.body.deletedRoleAssignmentCount, 1);

    const deletionScopedAdmin = await requestJsonAt<{
      adminUser: { adminUserId: string };
      roleAssignments: Array<{ workspaceId: string | null }>;
    }>(isolated.baseUrl, "/api/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: {
        username: "Deletion.Scoped.Admin",
        password: "deletion-scoped-admin-secret",
        roleAssignments: [
          {
            role: "workspace_admin",
            tenantKey: "other-admin-tenant",
            workspaceKey: "other-admin-workspace"
          }
        ]
      }
    });
    assert.equal(deletionScopedAdmin.status, 201);
    assert.ok(deletionScopedAdmin.body.roleAssignments[0]?.workspaceId);

    const deletionSourcePackage = await requestJsonAt<{
      sourcePackage: { sourcePackageId: string };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace/source-packages",
      {
        method: "POST",
        headers: adminHeaders,
        body: {
          fileName: "workspace-deletion-fixture.txt",
          mediaType: "text/plain",
          sourceDocument: "Workspace deletion fixture"
        }
      }
    );
    assert.equal(deletionSourcePackage.status, 201);

    for (const headers of [tenantAdminHeaders, workspaceAdminHeaders]) {
      const rejectedWorkspaceDeletion = await requestJsonAt<{ error: string }>(
        isolated.baseUrl,
        "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
        {
          method: "DELETE",
          headers,
          body: { confirmation: "other-admin-workspace" }
        }
      );
      assert.equal(rejectedWorkspaceDeletion.status, 403);
      assert.equal(rejectedWorkspaceDeletion.body.error, "admin_role_required");
    }

    const mismatchedWorkspaceDeletion = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      {
        method: "DELETE",
        headers: adminHeaders,
        body: { confirmation: "wrong-workspace" }
      }
    );
    assert.equal(mismatchedWorkspaceDeletion.status, 400);
    assert.equal(
      mismatchedWorkspaceDeletion.body.error,
      "workspace_delete_confirmation_mismatch"
    );
    const workspaceAfterMismatch = await requestJsonAt<{
      workspaceOverview: { workspace: { workspaceKey: string } };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      { headers: adminHeaders }
    );
    assert.equal(workspaceAfterMismatch.status, 200);

    const deletedWorkspace = await requestJsonAt<{
      deletion: {
        workspace: { workspaceKey: string };
        counts: Record<string, number>;
      };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      {
        method: "DELETE",
        headers: adminHeaders,
        body: { confirmation: "other-admin-workspace", confirmationPassword: "required-secret" }
      }
    );
    assert.equal(deletedWorkspace.status, 200);
    assert.equal(
      deletedWorkspace.body.deletion.workspace.workspaceKey,
      "other-admin-workspace"
    );
    assert.equal(deletedWorkspace.body.deletion.counts.deletedWorkspaceCount, 1);
    assert.equal(
      deletedWorkspace.body.deletion.counts.deletedAdminRoleAssignmentCount,
      1
    );
    assert.equal(
      deletedWorkspace.body.deletion.counts.deletedSourcePackageCount,
      1
    );
    assert.ok(
      deletedWorkspace.body.deletion.counts.deletedActivityEventCount >= 2
    );

    const missingDeletedWorkspace = await requestJsonAt<{ error: string }>(
      isolated.baseUrl,
      "/api/v1/tenants/other-admin-tenant/workspaces/other-admin-workspace",
      { headers: adminHeaders }
    );
    assert.equal(missingDeletedWorkspace.status, 404);
    assert.equal(missingDeletedWorkspace.body.error, "workspace_not_found");

    const deletedWorkspaceRoleDirectory = await requestJsonAt<{
      items: Array<{ roleAssignments: unknown[] }>;
    }>(isolated.baseUrl, "/api/v1/admin/users?username=deletion.scoped.admin", {
      headers: adminHeaders
    });
    assert.equal(deletedWorkspaceRoleDirectory.status, 200);
    assert.deepEqual(
      deletedWorkspaceRoleDirectory.body.items[0]?.roleAssignments,
      []
    );

    const workspaceDeletionAudit = await requestJsonAt<{
      items: Array<{
        eventType: string;
        actorAdminUserId: string | null;
        details: Record<string, unknown>;
      }>;
    }>(isolated.baseUrl, "/api/v1/admin/audit-events?eventType=workspace_deleted", {
      headers: adminHeaders
    });
    assert.equal(workspaceDeletionAudit.status, 200);
    assert.equal(workspaceDeletionAudit.body.items.length, 1);
    assert.equal(
      workspaceDeletionAudit.body.items[0]?.details.workspaceKey,
      "other-admin-workspace"
    );
    assert.ok(workspaceDeletionAudit.body.items[0]?.actorAdminUserId);

    const expireTenantAdmin = requestJsonAt(
      isolated.baseUrl, `/api/v1/admin/users/${tenantAdmin.body.adminUser.adminUserId}`,
      { method: "PATCH", headers: adminHeaders, body: { validTo: expiredWindow } }
    );
    try {
      await Promise.race([windowSaved, expireTenantAdmin.then(() => assert.fail("Expected a persisted access window"))]);
      const currentSession = "/api/v1/admin/auth/current-session";
      const legacyView = await requestJsonAt<GetAdminCurrentSessionResponse>(
        isolated.baseUrl, currentSession, { headers: tenantAdminHeaders }
      );
      assert.equal(legacyView.status, 200);
      assert.equal(legacyView.body.delegatedWorkspaceChoices, undefined);
      for (const path of [delegatedView, currentSession + "?view=original-workspace-starter&delegatedWorkspaces=1"]) {
        const denied = await requestJsonAt<ApiErrorResponse>(isolated.baseUrl, path, { headers: tenantAdminHeaders });
        assert.equal(denied.status, 401);
        assert.equal(denied.body.error, "admin_session_invalid");
      }
    } finally {
      resumeWindowUpdate();
      assert.equal((await expireTenantAdmin).status, 200);
    }
    const deniedAfterRevocation = await requestJsonAt<ApiErrorResponse>(
      isolated.baseUrl, "/api/v1/admin/users", { headers: tenantAdminHeaders }
    );
    assert.equal(deniedAfterRevocation.status, 401);
  } finally {
    await closeServer(isolated.server);
  }
});

test("API rejects JSON request bodies above the configured limit", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_MAX_JSON_BODY_BYTES: "96",
    FIRST_SLICE_MAX_SOURCE_PACKAGE_JSON_BODY_BYTES: "512",
    FIRST_SLICE_MAX_PARTICIPANT_PROGRESS_JSON_BODY_BYTES: "384"
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        maxJsonBodyBytes: number;
        maxSourcePackageJsonBodyBytes: number;
        maxParticipantProgressJsonBodyBytes: number;
        environment: { firstSliceMaxJsonBodyBytesPresent: boolean };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.maxJsonBodyBytes, 96);
    assert.equal(config.body.runtimeConfig.maxSourcePackageJsonBodyBytes, 512);
    assert.equal(
      config.body.runtimeConfig.maxParticipantProgressJsonBodyBytes,
      384
    );
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceMaxJsonBodyBytesPresent,
      true
    );

    const oversizedResponse = await fetch(
      `${isolated.baseUrl}/api/v1/admin/auth/bootstrap`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: "large-body-admin",
          displayName: "Large Body Admin",
          password: "x".repeat(128)
        })
      }
    );
    const oversizedBody = (await oversizedResponse.json()) as {
      error: string;
      details: { maxJsonBodyBytes: number };
    };

    assert.equal(oversizedResponse.status, 413);
    assert.equal(oversizedBody.error, "request_body_too_large");
    assert.equal(oversizedBody.details.maxJsonBodyBytes, 96);

    const tenant = await requestJsonAt<{ tenant: { tenantKey: string } }>(
      isolated.baseUrl,
      "/api/v1/platform/tenants",
      {
        method: "POST",
        body: { tenantKey: "body-limit", displayName: "Body Limit" }
      }
    );
    assert.equal(tenant.status, 201);
    const workspace = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/body-limit/workspaces",
      {
        method: "POST",
        body: { workspaceKey: "uploads", displayName: "Uploads" }
      }
    );
    assert.equal(workspace.status, 201);
    const sourcePackageWithinUploadLimit = await requestJsonAt(
      isolated.baseUrl,
      "/api/v1/tenants/body-limit/workspaces/uploads/source-packages",
      {
        method: "POST",
        body: {
          fileName: "above-command-limit.txt",
          mediaType: "text/plain",
          sourceDocument: "x".repeat(128)
        }
      }
    );
    assert.equal(sourcePackageWithinUploadLimit.status, 201);

    const sourcePackageAboveUploadLimit = await requestJsonAt<{
      error: string;
      details: { maxJsonBodyBytes: number };
    }>(
      isolated.baseUrl,
      "/api/v1/tenants/body-limit/workspaces/uploads/source-packages",
      {
        method: "POST",
        body: {
          fileName: "above-upload-limit.txt",
          mediaType: "text/plain",
          sourceDocument: "x".repeat(512)
        }
      }
    );
    assert.equal(sourcePackageAboveUploadLimit.status, 413);
    assert.equal(sourcePackageAboveUploadLimit.body.error, "request_body_too_large");
    assert.equal(
      sourcePackageAboveUploadLimit.body.details.maxJsonBodyBytes,
      512
    );
  } finally {
    await closeServer(isolated.server);
  }
});

test("participant progress accepts bounded GeoGebra-sized state without widening ordinary JSON commands",
  () => checkLargeParticipantProgress(integrationHttp)
);

test("HTTP server timeouts are configurable and exposed", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    HTTP_HEADERS_TIMEOUT_MS: "7000",
    HTTP_REQUEST_TIMEOUT_MS: "11000",
    HTTP_KEEP_ALIVE_TIMEOUT_MS: "3000"
  });

  try {
    assert.equal(isolated.server.headersTimeout, 7000);
    assert.equal(isolated.server.requestTimeout, 11000);
    assert.equal(isolated.server.keepAliveTimeout, 3000);

    const config = await requestJsonAt<{
      runtimeConfig: {
        httpTimeouts: {
          headersTimeoutMs: number;
          requestTimeoutMs: number;
          keepAliveTimeoutMs: number;
        };
        environment: {
          httpHeadersTimeoutMsPresent: boolean;
          httpRequestTimeoutMsPresent: boolean;
          httpKeepAliveTimeoutMsPresent: boolean;
        };
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.deepEqual(config.body.runtimeConfig.httpTimeouts, {
      headersTimeoutMs: 7000,
      requestTimeoutMs: 11000,
      keepAliveTimeoutMs: 3000
    });
    assert.equal(
      config.body.runtimeConfig.environment.httpHeadersTimeoutMsPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment.httpRequestTimeoutMsPresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment.httpKeepAliveTimeoutMsPresent,
      true
    );
  } finally {
    await closeServer(isolated.server);
  }
});

test("production transport and secret-file bootstrap stay configurable, idempotent, and redacted", async () => {
  const secretDirectory = mkdtempSync(
    join(tmpdir(), "testcenter-rewrite-bootstrap-")
  );
  const secretFile = join(secretDirectory, "admin-password");
  const storeFile = join(secretDirectory, "bootstrap-store.json");
  const bootstrapPassword = "Production-Bootstrap-Secret-42";
  writeFileSync(secretFile, `${bootstrapPassword}\n`, {
    encoding: "utf8",
    mode: 0o600
  });
  const isolatedEnvironment = {
    FIRST_SLICE_STORE: "file",
    FIRST_SLICE_FILE: storeFile,
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_HSTS_ENABLED: "true",
    FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: "release.admin",
    FIRST_SLICE_BOOTSTRAP_ADMIN_DISPLAY_NAME: "Release Administrator",
    FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE: secretFile
  };
  let activeServer: Awaited<ReturnType<typeof createProductionApiServer>> | null =
    null;

  const verifyBootstrappedRuntime = async (targetBaseUrl: string) => {
    const readiness = await fetch(`${targetBaseUrl}/readyz`);
    assert.equal(readiness.status, 200);
    assert.equal(
      readiness.headers.get("strict-transport-security"),
      "max-age=31536000; includeSubDomains"
    );

    const config = await requestJsonAt<{
      runtimeConfig: {
        transportSecurity: { hstsEnabled: boolean };
        bootstrapAdmin: { configured: boolean };
        environment: {
          firstSliceHstsEnabled: boolean;
          firstSliceBootstrapAdminUsernamePresent: boolean;
          firstSliceBootstrapAdminDisplayNamePresent: boolean;
          firstSliceBootstrapAdminPasswordFilePresent: boolean;
        };
      };
    }>(targetBaseUrl, "/diagnostics/config");
    assert.equal(config.status, 200);
    assert.deepEqual(config.body.runtimeConfig.transportSecurity, {
      hstsEnabled: true
    });
    assert.deepEqual(config.body.runtimeConfig.bootstrapAdmin, {
      configured: true
    });
    assert.equal(
      config.body.runtimeConfig.environment.firstSliceHstsEnabled,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceBootstrapAdminUsernamePresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceBootstrapAdminDisplayNamePresent,
      true
    );
    assert.equal(
      config.body.runtimeConfig.environment
        .firstSliceBootstrapAdminPasswordFilePresent,
      true
    );
    assert.equal(JSON.stringify(config.body).includes(bootstrapPassword), false);
    assert.equal(JSON.stringify(config.body).includes(secretFile), false);

    const signIn = await requestJsonAt<{
      adminUser: { username: string; displayName: string };
      roleAssignments: Array<{ role: string }>;
    }>(targetBaseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST",
      body: {
        username: "release.admin",
        password: bootstrapPassword
      }
    });
    assert.equal(signIn.status, 200);
    assert.equal(signIn.body.adminUser.username, "release.admin");
    assert.equal(
      signIn.body.adminUser.displayName,
      "Release Administrator"
    );
    assert.equal(signIn.body.roleAssignments[0]?.role, "platform_admin");

    const duplicateBootstrap = await requestJsonAt<{ error: string }>(
      targetBaseUrl,
      "/api/v1/admin/auth/bootstrap",
      {
        method: "POST",
        body: {
          username: "second.admin",
          password: "Second-Administrator-Secret-43"
        }
      }
    );
    assert.equal(duplicateBootstrap.status, 409);
    assert.equal(
      duplicateBootstrap.body.error,
      "admin_bootstrap_already_completed"
    );
  };

  try {
    const initial = await createIsolatedServer(isolatedEnvironment);
    activeServer = initial.server;
    await verifyBootstrappedRuntime(initial.baseUrl);
    await closeServer(activeServer);
    activeServer = null;

    const restarted = await createIsolatedServer(isolatedEnvironment);
    activeServer = restarted.server;
    await verifyBootstrappedRuntime(restarted.baseUrl);

    const hstsDisabled = await createIsolatedServer({
      FIRST_SLICE_STORE: "memory",
      FIRST_SLICE_HSTS_ENABLED: "false"
    });
    try {
      const response = await fetch(`${hstsDisabled.baseUrl}/healthz`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("strict-transport-security"), null);
    } finally {
      await closeServer(hstsDisabled.server);
    }
  } finally {
    if (activeServer) {
      await closeServer(activeServer);
    }
    rmSync(secretDirectory, { recursive: true, force: true });
  }
});

test("custom-text values remain exact through protected settings, account creation, update, sign-in and reopen", async () => {
  const directory = mkdtempSync(join(tmpdir(), "exact-custom-text-api-"));
  const environment = {
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE || "memory",
    FIRST_SLICE_FILE: join(directory, "store.json"), FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
    FIRST_SLICE_BOOTSTRAP_DEMO: "false", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_PROOF_OF_WORK_SCOPES: ""
  };
  let isolated = await createIsolatedServer(environment);
  let token = "", previousGlobal: Record<string, string> | null = null;
  const request = <T = any>(path: string, method = "GET", body?: unknown) => requestJsonAt<T>(isolated.baseUrl, path,
    { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
  try {
    let root = await request<AdminSignInResponse>("/api/v1/admin/auth/sign-in", "POST", { username: "integration.admin", password: "integration-secret" });
    if (root.status === 401) {
      assert.equal((await request("/api/v1/admin/auth/bootstrap", "POST", { username: "integration.admin", password: "integration-secret" })).status, 201);
      root = await request<AdminSignInResponse>("/api/v1/admin/auth/sign-in", "POST", { username: "integration.admin", password: "integration-secret" });
    }
    assert.equal(root.status, 200); token = root.body.sessionToken;
    previousGlobal = (await request("/api/v1/system/application-settings")).body.applicationSettings.customTexts;
    const global = { gm_headline: "  Global headline\n", gm_control_pause: "", login_subtitle: " \t " };
    const globalUpdate = await request("/api/v1/admin/application-settings", "PATCH", { customTexts: global });
    assert.equal(globalUpdate.status, 200); assert.deepEqual(globalUpdate.body.applicationSettings.customTexts, global);
    assert.deepEqual((await request("/api/v1/system/application-settings")).body.applicationSettings.customTexts, global);
    const stamp = randomUUID(), tenantKey = `exact-text-${stamp}`, workspaceKey = "owned";
    assert.equal((await request("/api/v1/platform/tenants", "POST", { tenantKey, displayName: tenantKey })).status, 201);
    assert.equal((await request(`/api/v1/tenants/${tenantKey}/workspaces`, "POST", { workspaceKey, displayName: workspaceKey })).status, 201);
    assert.equal((await request(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, "POST", {
      rosterText: [{ loginKey: "p", groupKey: "g", bookletKey: "B", mode: "run-hot-return" }]
    })).status, 201);
    const customTexts = { gm_headline: "", gm_control_pause: "  Local pause\n ", gm_menu_filter: " \t " };
    const username = `exact-text-${stamp}`;
    const created = await request<CreateAdminUserResponse>("/api/v1/admin/users", "POST", {
      username, displayName: "Exact text monitor", password: "exact-text-password", confirmationPassword: "integration-secret", customTexts,
      roleAssignments: [{ role: "group_monitor", tenantKey, workspaceKey, groupKey: "g" }]
    });
    assert.equal(created.status, 201); assert.deepEqual(created.body.adminUser.customTexts, customTexts);
    const signIn = () => request<AdminSignInResponse>("/api/v1/admin/auth/sign-in", "POST", { username, password: "exact-text-password" });
    assert.deepEqual((await signIn()).body.adminUser.customTexts, customTexts);
    const updatedTexts = { ...customTexts, gm_headline: "\t ", gm_control_pause: "", login_subtitle: "  Authored  " };
    const updated = await request(`/api/v1/admin/users/${created.body.adminUser.adminUserId}`, "PATCH", {
      customTexts: updatedTexts, confirmationPassword: "integration-secret"
    });
    assert.equal(updated.status, 200); assert.deepEqual(updated.body.adminUser.customTexts, updatedTexts);
    for (const [path, code, body] of [
      ["/api/v1/admin/application-settings", "application_custom_texts_too_large", { customTexts: { gm_headline: " ".repeat(10001) } }],
      [`/api/v1/admin/users/${created.body.adminUser.adminUserId}`, "admin_custom_texts_too_large", { customTexts: { gm_headline: " ".repeat(10001) }, confirmationPassword: "integration-secret" }]
    ] as const) {
      const oversized = await request(path, "PATCH", body); assert.equal(oversized.status, 400); assert.equal(oversized.body.error, code);
    }
    assert.deepEqual((await signIn()).body.adminUser.customTexts, updatedTexts);
    assert.deepEqual((await request("/api/v1/system/application-settings")).body.applicationSettings.customTexts, global);
    if (environment.FIRST_SLICE_STORE !== "memory") {
      await closeServer(isolated.server); isolated = await createIsolatedServer(environment);
      assert.deepEqual((await signIn()).body.adminUser.customTexts, updatedTexts);
      assert.deepEqual((await request("/api/v1/system/application-settings")).body.applicationSettings.customTexts, global);
    }
  } finally {
    if (previousGlobal) await request("/api/v1/admin/application-settings", "PATCH", { customTexts: previousGlobal });
    await closeServer(isolated.server); rmSync(directory, { recursive: true, force: true });
  }
});

test("runtime port and shutdown drain settings are validated and exposed", async () => {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    PORT: "4510",
    SHUTDOWN_DRAIN_DELAY_MS: "250"
  });

  try {
    const config = await requestJsonAt<{
      runtimeConfig: {
        port: number;
        shutdownDrainDelayMs: number;
      };
    }>(isolated.baseUrl, "/diagnostics/config");

    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.port, 4510);
    assert.equal(config.body.runtimeConfig.shutdownDrainDelayMs, 250);
  } finally {
    await closeServer(isolated.server);
  }

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        PORT: "0"
      }),
    /PORT must be a positive integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        PORT: "70000"
      }),
    /PORT must be between 1 and 65535/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        SHUTDOWN_DRAIN_DELAY_MS: "250ms"
      }),
    /SHUTDOWN_DRAIN_DELAY_MS must be a non-negative integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES: "0"
      }),
    /FIRST_SLICE_PARTICIPANT_LOGIN_MAX_FAILURES must be a positive integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS: "1.5"
      }),
    /FIRST_SLICE_PARTICIPANT_LOGIN_FAILURE_WINDOW_MS must be a non-negative integer/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH: "61"
      }),
    /FIRST_SLICE_ADMIN_PASSWORD_MIN_LENGTH must be between 1 and 60/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_ADMIN_PASSWORD_PATTERN: "["
      }),
    /FIRST_SLICE_ADMIN_PASSWORD_PATTERN must be a valid JavaScript regular expression/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_HSTS_ENABLED: "sometimes"
      }),
    /FIRST_SLICE_HSTS_ENABLED must be a boolean flag/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME: "incomplete.admin"
      }),
    /FIRST_SLICE_BOOTSTRAP_ADMIN_USERNAME and FIRST_SLICE_BOOTSTRAP_ADMIN_PASSWORD_FILE must be configured together/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SCOPES: "admin,unknown",
        FIRST_SLICE_PROOF_OF_WORK_SECRET:
          "startup-proof-of-work-secret-1234567890"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_SCOPES contains unsupported scope 'unknown'/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SCOPES: "admin",
        FIRST_SLICE_PROOF_OF_WORK_SECRET: ""
      }),
    /FIRST_SLICE_PROOF_OF_WORK_SECRET is required when proof-of-work scopes are enabled/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SECRET: "short-secret"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_SECRET must contain at least 32 characters/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_SECRET:
          "same-proof-of-work-secret-1234567890",
        FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET:
          "same-proof-of-work-secret-1234567890"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_PREVIOUS_SECRET must differ/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER: "10000001"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_MAX_NUMBER must be between 1 and 10000000/
  );

  await assert.rejects(
    () =>
      createIsolatedServer({
        FIRST_SLICE_STORE: "memory",
        FIRST_SLICE_PROOF_OF_WORK_TTL_MS: "999"
      }),
    /FIRST_SLICE_PROOF_OF_WORK_TTL_MS must be between 1000 and 600000/
  );
});

test("replacement answer deliveries retain stable logs exactly once on the configured integration store",
  () => checkReplacementAnswers(integrationHttp)
);

test("local demo bootstrap seeds a directly usable app state", async () => {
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
});

test("group result deletion retains other groups on the configured integration store",
  () => checkGroupResultDeletion(integrationHttp)
);

test("local demo bootstrap preserves customized roster state across durable restart", async () => {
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
});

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

test("activation guard returns blocking open-run details", async () => {
  const tenantKey = "integration-tenant-activation";
  const workspaceKey = "integration-workspace-activation";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const firstPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "alpha.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:alpha\" label=\"Alpha\"><unit key=\"unit-alpha\" label=\"Alpha Unit\" /></booklet></assessment>"
    }
  });
  const firstImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: firstPackage.body.sourcePackage.sourcePackageId
    }
  });

  const firstReleaseId = firstImport.body.stagedContentRelease.contentReleaseId;
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${firstReleaseId}/activate`,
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
      loginKey: "activation-student"
    }
  });

  await requestJson(
    `/api/v1/participant/sessions/${signIn.body.participantSession.participantSessionId}/resume`,
    { method: "POST" }
  );
  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText:
          "activation-student,group:activation,booklet:alpha,Activation Student"
      }
    }
  );

  const secondPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "beta.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:beta\" label=\"Beta\"><unit key=\"unit-beta\" label=\"Beta Unit\" /></booklet></assessment>"
    }
  });
  const secondImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: secondPackage.body.sourcePackage.sourcePackageId
    }
  });

  const readiness = await requestJson<{
    activationReadiness: {
      canActivate: boolean;
      activeContentReleaseId: string | null;
      blockingOpenRuns: Array<{
        status: string;
        participantRosterEntry: { displayName: string | null } | null;
      }>;
      participantRosterWarnings: Array<{
        loginKey: string;
        validationWarnings: Array<{ code: string }>;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondImport.body.stagedContentRelease.contentReleaseId}/activation-readiness`
  );

  assert.equal(readiness.status, 200);
  assert.equal(readiness.body.activationReadiness.canActivate, false);
  assert.equal(
    readiness.body.activationReadiness.activeContentReleaseId,
    firstReleaseId
  );
  assert.equal(readiness.body.activationReadiness.blockingOpenRuns.length, 1);
  assert.equal(
    readiness.body.activationReadiness.blockingOpenRuns[0]?.status,
    "running"
  );
  assert.equal(
    readiness.body.activationReadiness.blockingOpenRuns[0]?.participantRosterEntry
      ?.displayName,
    "Activation Student"
  );
  assert.equal(
    readiness.body.activationReadiness.participantRosterWarnings[0]?.loginKey,
    "activation-student"
  );
  assert.deepEqual(
    readiness.body.activationReadiness.participantRosterWarnings[0]?.validationWarnings.map(
      warning => warning.code
    ),
    ["booklet_not_found_in_active_release"]
  );

  const blockedActivation = await requestJson<{
    error: string;
    message: string;
    details: {
      activeContentReleaseId: string;
      openRuns: Array<{
        participantSessionId: string;
        status: string;
        loginKey: string;
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondImport.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "integration-test" }
    }
  );

  assert.equal(blockedActivation.status, 409);
  assert.equal(blockedActivation.body.error, "active_content_release_has_open_runs");
  assert.equal(
    blockedActivation.body.details.activeContentReleaseId,
    firstReleaseId
  );
  assert.equal(blockedActivation.body.details.openRuns.length, 1);
  assert.equal(blockedActivation.body.details.openRuns[0]?.status, "running");
  assert.equal(
    blockedActivation.body.details.openRuns[0]?.loginKey,
    "activation-student"
  );
  assert.equal(
    blockedActivation.body.details.openRuns[0]?.participantSessionId,
    signIn.body.participantSession.participantSessionId
  );
  assert.equal(
    blockedActivation.body.details.openRuns[0]?.participantRosterEntry?.displayName,
    "Activation Student"
  );

  const activityEvents = await requestJson<{
    items: Array<{
      activityEvent: { eventType: string; details: { activeContentReleaseId?: string } };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events`
  );

  assert.equal(activityEvents.status, 200);
  assert.equal(
    activityEvents.body.items.some(
      item =>
        item.activityEvent.eventType === "content_release_activation_blocked" &&
        item.activityEvent.details.activeContentReleaseId === firstReleaseId
    ),
    true
  );

  const forcedActivation = await requestJson<{
    contentRelease: {
      contentReleaseId: string;
      status: string;
    };
    activation: {
      forced: boolean;
      previousActiveContentReleaseId: string | null;
      supersededOpenRunCount: number;
      supersededOpenRuns: Array<{
        loginKey: string;
        participantRosterEntry: { displayName: string | null } | null;
      }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondImport.body.stagedContentRelease.contentReleaseId}/activate`,
    {
      method: "POST",
      body: {
        activatedByActorId: "integration-test",
        forceActivation: true
      }
    }
  );

  assert.equal(forcedActivation.status, 200);
  assert.equal(
    forcedActivation.body.contentRelease.contentReleaseId,
    secondImport.body.stagedContentRelease.contentReleaseId
  );
  assert.equal(forcedActivation.body.contentRelease.status, "active");
  assert.equal(forcedActivation.body.activation.forced, true);
  assert.equal(
    forcedActivation.body.activation.previousActiveContentReleaseId,
    firstReleaseId
  );
  assert.equal(forcedActivation.body.activation.supersededOpenRunCount, 1);
  assert.equal(
    forcedActivation.body.activation.supersededOpenRuns[0]?.loginKey,
    "activation-student"
  );
  assert.equal(
    forcedActivation.body.activation.supersededOpenRuns[0]?.participantRosterEntry
      ?.displayName,
    "Activation Student"
  );

  const firstReleaseAfterForce = await requestJson<{
    contentReleaseDetail: {
      contentRelease: { status: string };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${firstReleaseId}`
  );
  assert.equal(firstReleaseAfterForce.status, 200);
  assert.equal(
    firstReleaseAfterForce.body.contentReleaseDetail.contentRelease.status,
    "superseded"
  );

  const forcedActivityEvents = await requestJson<{
    items: Array<{
      activityEvent: {
        eventType: string;
        subjectId: string;
        details: {
          forced?: boolean;
          previousActiveContentReleaseId?: string | null;
          supersededOpenRunCount?: number;
          supersededOpenRuns?: Array<{
            loginKey: string;
            participantRosterEntry: { displayName: string | null } | null;
          }>;
        };
      };
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=content_release_activated&limit=1`
  );

  assert.equal(forcedActivityEvents.status, 200);
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.subjectId,
    secondImport.body.stagedContentRelease.contentReleaseId
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details.forced,
    true
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details
      .previousActiveContentReleaseId,
    firstReleaseId
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details
      .supersededOpenRunCount,
    1
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details.supersededOpenRuns?.[0]
      ?.loginKey,
    "activation-student"
  );
  assert.equal(
    forcedActivityEvents.body.items[0]?.activityEvent.details.supersededOpenRuns?.[0]
      ?.participantRosterEntry?.displayName,
    "Activation Student"
  );
});

test("activation guard remains after monitor termination and clears after participant completion", async () => {
  const tenantKey = "integration-tenant-activation-monitor";
  const workspaceKey = "integration-workspace-activation-monitor";

  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: workspaceKey }
  });

  const firstPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "alpha-monitor.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:alpha\" label=\"Alpha\"><unit key=\"unit-alpha\" label=\"Alpha Unit\" /></booklet></assessment>"
    }
  });
  const firstImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: firstPackage.body.sourcePackage.sourcePackageId
    }
  });
  const firstReleaseId = firstImport.body.stagedContentRelease.contentReleaseId;

  await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${firstReleaseId}/activate`,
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
      loginKey: "activation-monitor-student"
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

  const secondPackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "beta-monitor.xml",
      mediaType: "application/xml",
      sourceDocument:
        "<assessment><booklet key=\"booklet:beta\" label=\"Beta\"><unit key=\"unit-beta\" label=\"Beta Unit\" /></booklet></assessment>"
    }
  });
  const secondImport = await requestJson<{
    stagedContentRelease: { contentReleaseId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId: secondPackage.body.sourcePackage.sourcePackageId
    }
  });
  const secondReleaseId = secondImport.body.stagedContentRelease.contentReleaseId;

  const blockedReadiness = await requestJson<{
    activationReadiness: {
      canActivate: boolean;
      blockingOpenRuns: Array<{ testRunId: string; status: string }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activation-readiness`
  );

  assert.equal(blockedReadiness.status, 200);
  assert.equal(blockedReadiness.body.activationReadiness.canActivate, false);
  assert.equal(
    blockedReadiness.body.activationReadiness.blockingOpenRuns[0]?.testRunId,
    resumed.body.testRun.testRunId
  );

  const completeCommand = await issueMonitorCommandAndExecute<{
    command: {
      commandType: string;
      testRun: { status: string; completedAt: string | null };
      participantSession: { status: string };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/monitor/open-runs/${resumed.body.testRun.testRunId}/commands`,
    {
      method: "POST",
      body: {
        commandType: "complete",
        actorId: "activation-operator"
      }
    }
  );

  assert.equal(completeCommand.status, 200);
  assert.equal(completeCommand.body.command.commandType, "complete");
  assert.equal(completeCommand.body.command.testRun.status, "paused");
  assert.equal(completeCommand.body.command.testRun.completedAt, null);
  assert.equal(completeCommand.body.command.participantSession.status, "signed_in");

  const terminatedReadiness = await requestJson<{ activationReadiness: { canActivate: boolean } }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activation-readiness`);
  assert.equal(terminatedReadiness.body.activationReadiness.canActivate, false, "A resumable Run still protects its content release.");
  assert.equal((await requestJson(`/api/v1/participant/test-runs/${resumed.body.testRun.testRunId}/complete`, { method: "POST" })).status, 200);

  const clearReadiness = await requestJson<{
    activationReadiness: {
      canActivate: boolean;
      blockingOpenRuns: Array<unknown>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activation-readiness`
  );

  assert.equal(clearReadiness.status, 200);
  assert.equal(clearReadiness.body.activationReadiness.canActivate, true);
  assert.equal(clearReadiness.body.activationReadiness.blockingOpenRuns.length, 0);

  const activation = await requestJson<{
    contentRelease: { contentReleaseId: string; status: string };
    activation: {
      forced: boolean;
      previousActiveContentReleaseId: string | null;
      supersededOpenRunCount: number;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${secondReleaseId}/activate`,
    {
      method: "POST",
      body: { activatedByActorId: "activation-operator" }
    }
  );

  assert.equal(activation.status, 200);
  assert.equal(activation.body.contentRelease.contentReleaseId, secondReleaseId);
  assert.equal(activation.body.contentRelease.status, "active");
  assert.equal(activation.body.activation.forced, false);
  assert.equal(activation.body.activation.previousActiveContentReleaseId, firstReleaseId);
  assert.equal(activation.body.activation.supersededOpenRunCount, 0);
});

test("workspace lists omit inline content while detail and download retain exact bytes", async () => {
  const tenantKey = `compact-list-${process.pid}-${Date.now()}`;
  const workspaceKey = "compact-content";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST", body: { tenantKey, displayName: tenantKey }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST", body: { workspaceKey, displayName: workspaceKey }
  });
  const scope = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
  const prompt = `exact-large-content-${"x".repeat(512 * 1024)}`;
  const contentStructure = {
    bookletEntries: [
      { bookletKey: "compact-a", displayLabel: "First", unitEntries: [
        { unitKey: "compact-a-1", displayLabel: "One", content: prompt },
        { unitKey: "compact-a-2", displayLabel: "Two", content: prompt }
      ] },
      { bookletKey: "compact-b", displayLabel: "Second", unitEntries: [
        { unitKey: "compact-b-1", displayLabel: "Three", content: prompt }
      ] }
    ]
  };
  const sourceDocument = JSON.stringify(contentStructure);
  const uploaded = await requestJson<{ sourcePackage: { sourcePackageId: string } }>(`${scope}/source-packages`, {
    method: "POST", body: {
      fileName: "compact.json", mediaType: "application/json", sourceDocument, contentStructure
    }
  });
  assert.equal(uploaded.status, 201);
  const sourcePackageId = uploaded.body.sourcePackage.sourcePackageId;
  const imported = await requestJson<{
    importJob: { status: string };
    stagedContentRelease: { contentReleaseId: string } | null;
  }>(`${scope}/import-jobs`, { method: "POST", body: { sourcePackageId } });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.importJob.status, "completed");
  const contentReleaseId = imported.body.stagedContentRelease?.contentReleaseId;
  assert.ok(contentReleaseId);
  await requestJson(`${scope}/content-releases/${contentReleaseId}/activate`, {
    method: "POST", body: { activatedByActorId: "compact-list-test" }
  });
  for (let index = 0; index < 4; index += 1) {
    const signedIn = await requestJson<{ participantSession: { participantSessionId: string } }>(
      "/api/v1/participant/auth/sign-in", {
        method: "POST", body: { tenantKey, workspaceKey, loginKey: `compact-reader-${index}` }
      }
    );
    assert.equal(signedIn.status, 200);
    const resumed = await requestJson(
      `/api/v1/participant/sessions/${signedIn.body.participantSession.participantSessionId}/resume`,
      { method: "POST", body: { bookletKey: "compact-a" } }
    );
    assert.equal(resumed.status, 200);
  }
  const files = await requestJson<ListSourcePackagesResponse>(`${scope}/source-packages`);
  const imports = await requestJson<ListImportJobsResponse>(`${scope}/import-jobs`);
  const releases = await requestJson<ListContentReleasesResponse>(`${scope}/content-releases`);
  const sessions = await requestJson<ListParticipantSessionsResponse>(`${scope}/participant-sessions`);
  for (const result of [files, imports, releases, sessions]) {
    assert.equal(result.status, 200);
    assert.ok(Buffer.byteLength(JSON.stringify(result.body)) < 40_000,
      "List payload must not grow with inline media or duplicate it for each participant.");
    assert.equal(JSON.stringify(result.body).includes("exact-large-content-"), false);
  }
  assert.equal(files.body.items[0]?.fileSizeBytes, Buffer.byteLength(sourceDocument));
  assert.equal(files.body.items[0]?.downloadAvailable, true);
  for (const sourcePackage of [files.body.items[0]?.sourcePackage, imports.body.items[0]?.sourcePackage,
    releases.body.items[0]?.sourcePackage]) {
    assert.equal(sourcePackage?.sourceDocument, null);
    assert.equal(sourcePackage?.contentStructure, null);
    assert.equal(sourcePackage?.sourcePackageId, sourcePackageId);
  }
  assert.equal(releases.body.items[0]?.contentRelease.bookletCount, 2);
  assert.equal(releases.body.items[0]?.contentRelease.unitCount, 3);
  assert.equal("runtimeSnapshot" in releases.body.items[0]!.contentRelease, false);
  assert.equal(releases.body.items[0]?.participantSessionCount, 4);
  assert.equal(releases.body.items[0]?.openTestRunCount, 4);
  assert.equal(sessions.body.items.length, 4);
  for (const session of sessions.body.items) {
    assert.equal(session.latestTestRun?.bookletKey, "compact-a");
    assert.equal(session.contentRelease?.contentReleaseId, contentReleaseId);
    assert.equal(session.contentRelease?.bookletCount, 2);
    assert.equal("runtimeSnapshot" in session.contentRelease!, false);
  }
  const releaseDetail = await requestJson<GetContentReleaseResponse>(`${scope}/content-releases/${contentReleaseId}`);
  assert.equal(releaseDetail.status, 200);
  assert.equal(releaseDetail.body.contentReleaseDetail.contentRelease.runtimeSnapshot.bookletEntries[0]?.unitEntries[0]?.content, prompt);
  assert.equal(releaseDetail.body.contentReleaseDetail.sourcePackage?.sourceDocument, sourceDocument);
  const sourceDetail = await requestJson<GetSourcePackageResponse>(`${scope}/source-packages/${sourcePackageId}`);
  assert.equal(sourceDetail.status, 200);
  assert.equal(sourceDetail.body.sourcePackageDetail.sourcePackage.sourceDocument, sourceDocument);
  assert.equal(sourceDetail.body.sourcePackageDetail.sourcePackage.contentStructure?.bookletEntries[0]?.unitEntries[0]?.content, prompt);
  const downloadPath = resolveRoutePath(productionApiRoutes.workspace.downloadSourcePackage, {
    tenantKey, workspaceKey, sourcePackageId
  });
  const downloaded = await fetch(`${baseUrl}${downloadPath}`);
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.headers.get("cache-control"), "private, no-store");
  assert.equal(await downloaded.text(), sourceDocument);
  const csv = await fetch(`${baseUrl}${resolveRoutePath(productionApiRoutes.workspace.exportContentReleasesCsv, {
    tenantKey, workspaceKey
  })}`);
  assert.equal(csv.status, 200);
  assert.equal(csv.headers.get("cache-control"), "private, no-store");
  const csvLines = (await csv.text()).trim().split("\n");
  const columns = csvLines[0]!.split(",");
  const values = csvLines[1]!.split(",").map(value => value.replace(/^"|"$/g, ""));
  assert.equal(values[columns.indexOf("bookletCount")], "2");
  assert.equal(values[columns.indexOf("unitCount")], "3");
});

test("workspace participant-session list shows latest run and active release",
  () => checkParticipantSessionList(integrationHttp)
);

test("metrics endpoint exposes runtime counters and request ids", async () => {
  const healthResponse = await fetch(`${baseUrl}/healthz`);
  assert.equal(healthResponse.status, 200);
  assert.ok(healthResponse.headers.get("x-request-id"));
  assertSecurityHeaders(healthResponse);

  const headHealthResponse = await fetch(`${baseUrl}/healthz`, { method: "HEAD" });
  assert.equal(headHealthResponse.status, 200);
  assert.ok(headHealthResponse.headers.get("x-request-id"));
  assertSecurityHeaders(headHealthResponse);
  assert.equal(await headHealthResponse.text(), "");

  const metricsResponse = await fetch(`${baseUrl}/metrics`);
  assert.equal(metricsResponse.status, 200);
  assert.ok(metricsResponse.headers.get("x-request-id"));
  assertSecurityHeaders(metricsResponse);

  const metrics = (await metricsResponse.json()) as {
    phase: string;
    runtime: {
      activeRequests: number;
      totalRequests: number;
      completedRequests: number;
    };
    memory: {
      rssBytes: number;
      heapTotalBytes: number;
      heapUsedBytes: number;
      externalBytes: number;
      arrayBuffersBytes: number;
    };
    requestCountsByMethod: Record<string, number>;
    requestCountsByRoute: Record<string, number>;
    responseCountsByStatusCode: Record<string, number>;
    requestLatencyByRoute: Record<
      string,
      { count: number; totalMs: number; maxMs: number; bucketCounts: Record<string, number> }
    >;
    errorCounts: {
      firstSlice: number;
      invalidJson: number;
      routeNotFound: number;
      storageNotReady: number;
      internal: number;
    };
  };

  assert.equal(metrics.phase, "production-baseline");
  assert.ok(metrics.runtime.totalRequests >= 3);
  assert.ok(metrics.runtime.completedRequests >= 1);
  assert.ok(metrics.requestCountsByMethod.GET >= 2);
  assert.ok(metrics.requestCountsByMethod.HEAD >= 1);
  assert.ok(metrics.requestCountsByRoute["GET /healthz"] >= 2);
  assert.ok(metrics.requestCountsByRoute["GET /metrics"] >= 1);
  assert.ok(metrics.responseCountsByStatusCode["200"] >= 1);
  assert.equal(typeof metrics.memory.rssBytes, "number");
  assert.ok(metrics.memory.rssBytes > 0);
  assert.ok(metrics.requestLatencyByRoute["GET /healthz"]?.count >= 1);
  assert.ok(
    typeof metrics.requestLatencyByRoute["GET /healthz"]?.bucketCounts["+Inf"] ===
      "number"
  );
  assert.equal(typeof metrics.errorCounts.internal, "number");

  const prometheusResponse = await fetch(`${baseUrl}/metrics/prometheus`);
  assert.equal(prometheusResponse.status, 200);
  assertSecurityHeaders(prometheusResponse);
  assert.match(
    prometheusResponse.headers.get("content-type") ?? "",
    /text\/plain/
  );

  const prometheusBody = await prometheusResponse.text();
  assert.match(prometheusBody, /rewrite_app_total_requests /);
  assert.match(prometheusBody, /rewrite_app_build_info\{/);
  assert.match(prometheusBody, /rewrite_app_request_count_by_route\{route="GET \/healthz"\}/);
  assert.match(prometheusBody, /rewrite_app_request_duration_ms_bucket\{route="GET \/healthz",le="\+Inf"\}/);
  assert.match(prometheusBody, /rewrite_app_process_resident_memory_bytes /);

  const diagnosticsResponse = await fetch(`${baseUrl}/diagnostics/runtime`);
  assert.equal(diagnosticsResponse.status, 200);
  assertSecurityHeaders(diagnosticsResponse);
  const diagnostics = (await diagnosticsResponse.json()) as {
    storage: { kind: string; location: string | null };
    recentEvents: Array<{ event: string; details: { route?: string } }>;
  };

  assert.equal(typeof diagnostics.storage.kind, "string");
  assertPostgresLocationRedacted(
    "diagnostics.storage.location",
    diagnostics.storage.location
  );
  assert.equal(Array.isArray(diagnostics.recentEvents), true);
  assert.equal(
    diagnostics.recentEvents.some(
      event =>
        event.event === "http_request_completed" &&
        event.details.route === "GET /healthz"
    ),
    true
  );

  const configResponse = await fetch(`${baseUrl}/diagnostics/config`);
  assert.equal(configResponse.status, 200);
  const config = (await configResponse.json()) as {
    runtimeConfig: {
      port: number;
      shutdownDrainDelayMs: number;
      maxJsonBodyBytes: number;
      maxSourcePackageJsonBodyBytes: number;
      maxParticipantProgressJsonBodyBytes: number;
      httpTimeouts: {
        headersTimeoutMs: number;
        requestTimeoutMs: number;
        keepAliveTimeoutMs: number;
      };
      storage: { kind: string; location: string | null };
      environment: {
        firstSliceStore: string;
        firstSlicePostgresUrlPresent: boolean;
        firstSliceMaxSourcePackageJsonBodyBytesPresent: boolean;
        firstSliceMaxParticipantProgressJsonBodyBytesPresent: boolean;
      };
    };
  };

  assert.equal(typeof config.runtimeConfig.port, "number");
  assert.equal(typeof config.runtimeConfig.shutdownDrainDelayMs, "number");
  assert.equal(typeof config.runtimeConfig.maxJsonBodyBytes, "number");
  assert.equal(
    typeof config.runtimeConfig.maxSourcePackageJsonBodyBytes,
    "number"
  );
  assert.equal(
    typeof config.runtimeConfig.maxParticipantProgressJsonBodyBytes,
    "number"
  );
  assert.equal(typeof config.runtimeConfig.httpTimeouts.headersTimeoutMs, "number");
  assert.equal(typeof config.runtimeConfig.httpTimeouts.requestTimeoutMs, "number");
  assert.equal(
    typeof config.runtimeConfig.httpTimeouts.keepAliveTimeoutMs,
    "number"
  );
  assert.equal(config.runtimeConfig.storage.kind, diagnostics.storage.kind);
  assert.equal(
    typeof config.runtimeConfig.environment.firstSliceStore,
    "string"
  );
  assert.equal(
    typeof config.runtimeConfig.environment.firstSlicePostgresUrlPresent,
    "boolean"
  );
  assert.equal(
    typeof config.runtimeConfig.environment
      .firstSliceMaxSourcePackageJsonBodyBytesPresent,
    "boolean"
  );
  assert.equal(
    typeof config.runtimeConfig.environment
      .firstSliceMaxParticipantProgressJsonBodyBytesPresent,
    "boolean"
  );
  assertPostgresLocationRedacted(
    "runtimeConfig.storage.location",
    config.runtimeConfig.storage.location
  );

  const manifestResponse = await fetch(`${baseUrl}/manifest`);
  assert.equal(manifestResponse.status, 200);
  const manifest = (await manifestResponse.json()) as {
    storage: { kind: string; location: string | null };
    capabilities: string[];
    routes: {
      platform: {
        exportTenantsCsv: string;
      };
      workspace: {
        exportWorkspacesCsv: string;
        exportWorkspaceOverviewCsv: string;
        deleteWorkspace: string;
        importParticipantRoster: string;
        listParticipantRoster: string;
        exportParticipantRosterCsv: string;
        exportParticipantSessionsCsv: string;
        exportSourcePackagesCsv: string;
        exportImportJobsCsv: string;
        exportContentReleasesCsv: string;
        listDetailedResponses: string;
        listGroupResults: string;
        exportStudyMonitorCsv: string;
        getStudyMonitorParticipantMatrix: string;
        getStudyMonitorParticipant: string;
        exportStudyMonitorParticipantMatrixCsv: string;
        exportStudyMonitorRunCsv: string;
        exportOpenRunsCsv: string;
        exportResponseCsv: string;
        exportOriginalResultArchive: string;
        exportLogCsv: string;
        exportReviewCsv: string;
        downloadSourcePackage: string;
        getSourcePackageDeletionReadiness: string;
        deleteSourcePackage: string;
        deleteSourcePackages: string;
        replaceSourcePackage: string;
        listReviews: string;
        deleteGroupResults: string;
        deleteGroupResultsBulk: string;
        getContentReleaseActivationReadiness: string;
      };
      system: {
        getRuntimeDiagnostics: string;
        getRuntimeConfig: string;
      };
      admin: {
        listSessions: string;
        revokeSessions: string;
        revokeSession: string;
        exportSessionsCsv: string;
        exportUsersCsv: string;
        exportAuditEventsCsv: string;
      };
      monitor: {
        openRuns: string;
        eventStream: string;
        issueRunCommand: string;
      };
      participant: {
        exportReviewsCsv: string;
      };
    };
  };

  assertPostgresLocationRedacted("manifest.storage.location", manifest.storage.location);

  for (const capability of [
    "admin_session_read",
    "admin_user_directory",
    "admin_session_revoke",
    "admin_session_csv_export",
    "admin_user_csv_export",
    "admin_audit_read",
    "admin_audit_csv_export",
    "tenant_directory_csv_export",
    "workspace_directory_csv_export",
    "workspace_overview_csv_export",
    "source_package_read",
    "source_package_download",
    "source_package_delete",
    "source_package_replace",
    "source_package_csv_export",
    "source_package_retry",
    "import_job_read",
    "import_job_csv_export",
    "content_release_read",
    "content_release_csv_export",
    "content_release_readiness",
    "participant_roster_import",
    "participant_roster_read",
    "participant_roster_csv_export",
    "participant_session_read",
    "participant_session_csv_export",
    "detailed_response_read",
    "response_csv_export",
    "original_result_archive_export",
    "result_group_read",
    "review_workflow",
    "review_csv_export",
    "log_csv_export",
    "study_monitor_csv_export",
    "study_monitor_participant_matrix_csv_export",
    "study_monitor_run_csv_export",
    "result_deletion",
    "study_monitor_read",
    "study_monitor_attention",
    "monitor_open_runs_csv_export",
    "monitor_event_stream",
    "monitor_run_control",
    "system_diagnostics",
    "frontend_shell"
  ]) {
    assert.ok(
      manifest.capabilities.includes(capability),
      `Expected manifest capability ${capability}`
    );
  }

  assert.match(manifest.routes.platform.exportTenantsCsv, /tenants\.csv/);
  assert.match(manifest.routes.workspace.exportWorkspacesCsv, /workspaces\.csv/);
  assert.match(manifest.routes.workspace.importParticipantRoster, /participant-roster/);
  assert.match(
    manifest.routes.workspace.exportWorkspaceOverviewCsv,
    /workspace-overview\.csv/
  );
  assert.match(manifest.routes.workspace.listParticipantRoster, /participant-roster/);
  assert.match(
    manifest.routes.workspace.deleteWorkspace,
    /workspaces\/:workspaceKey/
  );
  assert.match(
    manifest.routes.workspace.downloadSourcePackage,
    /source-packages\/.+\/download/
  );
  assert.match(
    manifest.routes.workspace.getSourcePackageDeletionReadiness,
    /source-packages\/.+\/deletion-readiness/
  );
  assert.match(
    manifest.routes.workspace.deleteSourcePackage,
    /source-packages\/.+/
  );
  assert.match(
    manifest.routes.workspace.deleteSourcePackages,
    /source-package-deletions/
  );
  assert.match(
    manifest.routes.workspace.replaceSourcePackage,
    /source-packages\/.+\/replacements/
  );
  assert.match(
    manifest.routes.workspace.exportParticipantRosterCsv,
    /participant-roster\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportParticipantSessionsCsv,
    /participant-sessions\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportSourcePackagesCsv,
    /source-packages\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportImportJobsCsv,
    /import-jobs\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportContentReleasesCsv,
    /content-releases\.csv/
  );
  assert.match(manifest.routes.workspace.listDetailedResponses, /responses\/detailed/);
  assert.match(manifest.routes.workspace.listGroupResults, /results\/groups/);
  assert.match(manifest.routes.workspace.exportStudyMonitorCsv, /study-monitor\.csv/);
  assert.match(
    manifest.routes.workspace.getStudyMonitorParticipantMatrix,
    /study-monitor\/participants/
  );
  assert.match(
    manifest.routes.workspace.getStudyMonitorParticipant,
    /study-monitor\/participants\/:loginKey/
  );
  assert.match(
    manifest.routes.workspace.exportStudyMonitorParticipantMatrixCsv,
    /study-monitor-participants\.csv/
  );
  assert.match(
    manifest.routes.workspace.exportStudyMonitorRunCsv,
    /study-monitor-runs\/:testRunId\.csv/
  );
  assert.match(manifest.routes.workspace.exportOpenRunsCsv, /open-runs\.csv/);
  assert.match(manifest.routes.workspace.exportResponseCsv, /responses\.csv/);
  assert.match(
    manifest.routes.workspace.exportOriginalResultArchive,
    /original-results\.zip/
  );
  assert.match(manifest.routes.workspace.exportLogCsv, /logs\.csv/);
  assert.match(manifest.routes.workspace.exportReviewCsv, /reviews\.csv/);
  assert.match(manifest.routes.participant.exportReviewsCsv, /reviews\.csv/);
  assert.match(manifest.routes.workspace.listReviews, /reviews/);
  assert.match(manifest.routes.workspace.deleteGroupResults, /results\/groups/);
  assert.equal(
    manifest.routes.workspace.deleteGroupResultsBulk,
    manifest.routes.workspace.listGroupResults
  );
  assert.match(
    manifest.routes.workspace.getContentReleaseActivationReadiness,
    /activation-readiness/
  );
  assert.match(manifest.routes.admin.listSessions, /auth\/sessions/);
  assert.match(manifest.routes.admin.revokeSession, /auth\/sessions\/:adminSessionId/);
  assert.match(manifest.routes.admin.revokeSessions, /auth\/sessions:revoke/);
  assert.match(manifest.routes.admin.exportSessionsCsv, /sessions\.csv/);
  assert.match(manifest.routes.admin.exportUsersCsv, /users\.csv/);
  assert.match(manifest.routes.admin.exportAuditEventsCsv, /audit-events\.csv/);
  assert.match(manifest.routes.monitor.openRuns, /monitor\/open-runs/);
  assert.match(manifest.routes.monitor.eventStream, /monitor\/events/);
  assert.match(
    manifest.routes.monitor.issueRunCommand,
    /monitor\/open-runs\/:testRunId\/commands/
  );
  assert.equal(manifest.routes.system.getRuntimeDiagnostics, "/diagnostics/runtime");
  assert.equal(manifest.routes.system.getRuntimeConfig, "/diagnostics/config");
});

test("frontend shell exposes multi-view navigation and diagnostics entrypoints", async () => {
  const appHeadResponse = await requestText("/app", { method: "HEAD" });
  assert.equal(appHeadResponse.status, 200);
  assert.match(appHeadResponse.contentType ?? "", /text\/html/);
  assert.equal(appHeadResponse.body, "");
  const appHeadFetchResponse = await fetch(`${baseUrl}/app`, { method: "HEAD" });
  assertSecurityHeaders(appHeadFetchResponse);

  const appResponse = await requestText("/app");

  assert.equal(appResponse.status, 200);
  assert.match(appResponse.contentType ?? "", /text\/html/);
  assert.match(appResponse.body, /<app-root><\/app-root>/);
  assert.match(appResponse.body, /<base href="\/app\/"\s*\/?>/);
  assert.match(appResponse.body, /<title>Testcenter Rewrite App<\/title>/);
  const appFetchResponse = await fetch(`${baseUrl}/app`);
  assertSecurityHeaders(appFetchResponse);
  assert.match(appFetchResponse.headers.get("cache-control") ?? "", /no-cache/);

  for (const path of [
    "/app/group-monitor/OWNED.UI.GROUP/full",
    "/app/group-monitor/OWNED.UI.GROUP/profile.7",
    "/app/group-monitor/owned%2Fgroup/profile.7",
    "/app/check/1/R99.UNITCHECK",
    ...["w", "n", "u", "q", "r"].map(step => `/app/check/1/R99.UNITCHECK/${step}`)
  ]) {
    for (const method of ["GET", "HEAD"]) {
      const nativeEntry = await fetch(baseUrl + path, { method });
      assert.equal(nativeEntry.status, 200);
      assert.match(nativeEntry.headers.get("content-type") ?? "", /text\/html/);
      assertSecurityHeaders(nativeEntry);
      assert.match(nativeEntry.headers.get("cache-control") ?? "", /no-cache/);
      if (method === "HEAD") assert.equal(await nativeEntry.text(), "");
      else assert.match(await nativeEntry.text(), /<app-root><\/app-root>/);
    }
  }
  for (const path of [
    "/app/missing-native-test.js",
    "/app/group-monitor/owned/profile/unknown.js",
    "/app/check/1/R99.UNITCHECK/unknown.js"
  ]) {
    const missingAsset = await fetch(baseUrl + path);
    assert.equal(missingAsset.status, 404);
    assert.match(missingAsset.headers.get("content-type") ?? "", /application\/json/);
  }

  const participantEntryResponse = await fetch(
    `${baseUrl}/participant?workspaceKey=demo-workspace`,
    { redirect: "manual" }
  );
  assert.equal(participantEntryResponse.status, 302);
  assertSecurityHeaders(participantEntryResponse);
  assert.equal(
    participantEntryResponse.headers.get("location"),
    "/app/participant?workspaceKey=demo-workspace"
  );

  const participantEntryHeadResponse = await fetch(
    `${baseUrl}/participant?workspaceKey=demo-workspace`,
    { method: "HEAD", redirect: "manual" }
  );
  assert.equal(participantEntryHeadResponse.status, 302);
  assertSecurityHeaders(participantEntryHeadResponse);
  assert.equal(
    participantEntryHeadResponse.headers.get("location"),
    "/app/participant?workspaceKey=demo-workspace"
  );
  assert.equal(await participantEntryHeadResponse.text(), "");

  const systemCheckEntryResponse = await fetch(
    `${baseUrl}/system-check?tenantKey=demo-tenant&workspaceKey=demo-workspace`,
    { redirect: "manual" }
  );
  assert.equal(systemCheckEntryResponse.status, 302);
  assertSecurityHeaders(systemCheckEntryResponse);
  assert.equal(
    systemCheckEntryResponse.headers.get("location"),
    "/app/system-check?tenantKey=demo-tenant&workspaceKey=demo-workspace"
  );

  const scriptMatch = appResponse.body.match(
    /<script src="([^"]*main[^"]*\.js)" type="module"><\/script>/
  );
  assert.ok(scriptMatch, "Expected Angular app shell to reference a main bundle.");

  const stylesheetMatch = appResponse.body.match(
    /<link rel="stylesheet" href="([^"]*styles[^"]*\.css)"/
  );
  assert.ok(
    stylesheetMatch,
    "Expected Angular app shell to reference a stylesheet bundle."
  );

  const scriptResponse = await fetch(`${baseUrl}/app/${scriptMatch[1]}`);
  assert.equal(scriptResponse.status, 200);
  assertSecurityHeaders(scriptResponse);
  assert.match(scriptResponse.headers.get("content-type") ?? "", /javascript/);
  assert.match(
    scriptResponse.headers.get("cache-control") ?? "",
    /(?:^|\/)(?:chunk|main)-[a-z0-9]+\.js$/i.test(scriptMatch[1])
      ? /immutable/
      : /no-cache/
  );

  const stylesheetResponse = await fetch(`${baseUrl}/app/${stylesheetMatch[1]}`);
  assert.equal(stylesheetResponse.status, 200);
  assertSecurityHeaders(stylesheetResponse);
  assert.match(stylesheetResponse.headers.get("content-type") ?? "", /text\/css/);
  assert.match(
    stylesheetResponse.headers.get("cache-control") ?? "",
    /(?:^|\/)styles-[a-z0-9]+\.css$/i.test(stylesheetMatch[1])
      ? /immutable/
      : /no-cache/
  );

  const serviceWorkerResponse = await fetch(`${baseUrl}/app/service-worker.js`);
  assert.equal(serviceWorkerResponse.status, 200);
  assertSecurityHeaders(serviceWorkerResponse);
  assert.match(
    serviceWorkerResponse.headers.get("content-type") ?? "",
    /javascript/
  );
  assert.match(
    serviceWorkerResponse.headers.get("cache-control") ?? "",
    /no-cache/
  );
  assert.equal(
    serviceWorkerResponse.headers.get("service-worker-allowed"),
    "/app/"
  );
  assert.match(await serviceWorkerResponse.text(), /APP_SHELL_URL/);

  const webManifestResponse = await fetch(`${baseUrl}/app/manifest.webmanifest`);
  assert.equal(webManifestResponse.status, 200);
  assertSecurityHeaders(webManifestResponse);
  assert.match(
    webManifestResponse.headers.get("content-type") ?? "",
    /application\/manifest\+json/
  );
  const webManifest = (await webManifestResponse.json()) as {
    start_url: string;
    scope: string;
    display: string;
  };
  assert.equal(webManifest.start_url, "/app/native-start/dispatch");
  assert.equal(webManifest.scope, "/app/");
  assert.equal(webManifest.display, "standalone");
});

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
