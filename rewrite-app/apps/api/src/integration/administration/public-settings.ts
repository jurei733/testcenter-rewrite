import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  productionApiRoutes,
  type AdminSignInResponse,
  type GetApplicationSettingsResponse,
  type GetRuntimeConfigResponse,
  type GetSystemTimeResponse
} from "@testcenter-rewrite-app/contracts";
import type { IntegrationHttp } from "../http.js";
import type { TestContext } from "node:test";
import { createIsolatedServer, closeServer } from "../servers.js";
import { assertSecurityHeaders } from "../assertions.js";

export async function checkReleaseStatus(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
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
}

export async function checkPublicSettings(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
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
}

export async function checkScopedRootSettings(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">,
  t: TestContext
): Promise<void> {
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
}

export async function checkBrowserLists(): Promise<void> {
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
}

export async function checkUiRelease(): Promise<void> {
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
}

export async function checkPublicHttps(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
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
}

export async function checkInvalidDeploymentUrls(): Promise<void> {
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
}

export async function checkSpeedTestSizes(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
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
}

export async function checkParticipantTimeZone(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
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
}
