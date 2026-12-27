import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  productionApiRoutes,
  resolveRoutePath,
  type AdminSignInResponse,
  type CreateImportJobResponse,
  type CreateSourcePackageResponse,
  type GetRuntimeConfigResponse,
  type GetSourcePackageResponse,
  type UploadWorkspaceFileResponse,
  type ListParticipantRosterResponse,
  type GetStudyMonitorParticipantResponse,
  type ParticipantLaunchResponse,
  type ParticipantSignInResponse,
  type ParticipantRuntimeStateResponse,
  type ParticipantCurrentRunStateResponse
} from "@testcenter-rewrite-app/contracts";
import type { TestRun } from "@testcenter-rewrite-app/domain";
import { localDemoSourcePackage } from "../../local-demo-bootstrap.js";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import { type ZipFixtureEntry, createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import type { TestContext } from "node:test";
import { createVeronaPlayerMetadataV2 } from "../fixtures/verona.js";
import { createIsolatedServer, closeServer } from "../servers.js";

export async function checkSysCheckIntake(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true"
  });
  try {
    assert.equal((await requestJsonAt(isolated.baseUrl, "/api/v1/admin/users")).status, 401);
    const signedIn = await requestJsonAt<AdminSignInResponse>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST", body: { username: "demo-admin", password: "demo-admin-password" }
    });
    assert.equal(signedIn.status, 200);
    const headers = { authorization: `Bearer ${signedIn.body.sessionToken}` };
    const post = (path: string, body: unknown) => requestJsonAt<any>(isolated.baseUrl, path, { method: "POST", headers, body });
    for (const malformed of [false, true]) {
      const workspaceKey = `own-syscheck-${randomUUID()}`;
      assert.equal((await post("/api/v1/tenants/demo-tenant/workspaces", {
        workspaceKey, displayName: "Own SysCheck XML"
      })).status, 201);
      const path = `/api/v1/tenants/demo-tenant/workspaces/${workspaceKey}`;
      const validXml = '<SysCheck><Metadata><Id>OWN.SYSCHECK</Id><Label>Own ä🙂</Label></Metadata>' +
        '<Config skipnetwork="true"><Q id="own-question" type="string" prompt="Own question"/></Config></SysCheck>';
      const uploaded = await post(`${path}/source-packages`, {
        fileName: "OWN.SYSCHECK.xml", mediaType: "application/xml",
        sourceDocument: malformed ? validXml.replace("</SysCheck>", "</SysCheck\n injected>") : validXml
      });
      assert.equal(uploaded.status, 201);
      const imported = await post(`${path}/import-jobs`, { sourcePackageId: uploaded.body.sourcePackage.sourcePackageId });
      assert.equal(imported.status, 201);
      assert.equal(imported.body.importJob.status, malformed ? "failed" : "completed");
      assert.equal(imported.body.stagedContentRelease, null);
      if (malformed) {
        assert.deepEqual(imported.body.importJob.diagnostics.map((item: { code: string }) => item.code), ["source_document_xml_malformed"]);
      } else {
        assert.deepEqual(imported.body.importJob.diagnostics, []);
      }
      const stored = await requestJsonAt<GetSourcePackageResponse>(isolated.baseUrl,
        `${path}/source-packages/${uploaded.body.sourcePackage.sourcePackageId}`, { headers });
      assert.equal(stored.status, 200);
      assert.equal(stored.body.sourcePackageDetail.sourcePackage.status, malformed ? "rejected" : "accepted");
    }
  } finally { await closeServer(isolated.server); }
}

export async function checkHistoricalVariableIds(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">,
  t: TestContext
): Promise<void> {
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "memory",
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true",
    FIRST_SLICE_BOOTSTRAP_DEMO: "true"
  });
  try {
    const signedIn = await requestJsonAt<AdminSignInResponse>(isolated.baseUrl, "/api/v1/admin/auth/sign-in", {
      method: "POST", body: { username: "demo-admin", password: "demo-admin-password" }
    });
    assert.equal(signedIn.status, 200);
    const headers = { authorization: `Bearer ${signedIn.body.sessionToken}` };
    const post = <T>(path: string, body: unknown) =>
      requestJsonAt<T>(isolated.baseUrl, path, { method: "POST", headers, body });
    const workspaces = "/api/v1/tenants/demo-tenant/workspaces";
    const xml = (root: string, version: string, body: string) =>
      `<${root} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://raw.githubusercontent.com/iqb-berlin/testcenter/${version}/definitions/vo_${root}.xsd">${body}</${root}>`;
    const booklet = xml("Booklet", "14.3.0",
      '<Metadata><Id>UNIT-ID.BOOKLET</Id><Label>Booklet</Label></Metadata><Units><Unit id="UNIT-ID.UNIT" label="Unit"/></Units>');
    const player = `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2()}</script>`;
    const playerFile = "verona-player-simple-6.0.4.html";
    const variableId = "abcdefghijklmnopqrst";
    const padded = `&#x9; ${variableId} &#xA;`;
    const derived = `<DerivedVariables><Variable id="${variableId}" type="string"/></DerivedVariables>`;

    for (const [name, version, id, extraVariables, errorCode] of [
      ["collapsed-length-20", "14.3.0", padded, "", null],
      ["collapsed-length-21", "14.3.0", ` ${variableId}u `, "", "testcenter_xml_variable_id_invalid"],
      ["non-xml-whitespace", "14.3.0", `&#160;${variableId}`, "", "testcenter_xml_variable_id_invalid"],
      ["collapsed-duplicate", "14.3.0", padded, derived, "testcenter_xml_variable_id_duplicate"],
      ["distinct-string-keys", "14.10.0", padded, derived, null]
    ] as const) {
      await t.test(name, async () => {
        const workspaceKey = `unit-id-${name}`;
        const scope = `${workspaces}/${workspaceKey}`;
        assert.equal((await post(workspaces, { workspaceKey, displayName: name })).status, 201);
        assert.equal((await post(`${scope}/files`, {
          fileName: playerFile, mediaType: "text/html", sourceDocument: player
        })).status, 201);
        const unit = xml("Unit", version,
          '<Metadata><Id>UNIT-ID.UNIT</Id><Label>Unit</Label></Metadata>' +
          '<Definition player="verona-player-simple@6.0.4">Definition</Definition>' +
          `<BaseVariables><Variable id="${id}" type="string"/></BaseVariables>${extraVariables}`);
        const direct = await post<UploadWorkspaceFileResponse | {
          error: string; details: { diagnostics: Array<{ code: string; severity: string }> };
        }>(`${scope}/files`, { fileName: "unit.xml", mediaType: "application/xml", sourceDocument: unit });
        assert.equal(direct.status, errorCode ? 400 : 201, JSON.stringify(direct.body));
        if ("error" in direct.body) {
          assert.equal(direct.body.error, "workspace_file_validation_failed");
          assert.deepEqual(direct.body.details.diagnostics.map(({ code, severity }) => [code, severity]),
            [[errorCode, "error"]]);
        } else {
          assert.equal(direct.body.sourcePackage?.status, "accepted");
        }

        const archive = createZipBase64([
          { fileName: "booklet.xml", content: booklet },
          { fileName: "items/unit.xml", content: unit },
          { fileName: playerFile, content: player }
        ]);
        const upload = await post<CreateSourcePackageResponse>(`${scope}/source-packages`, {
          fileName: "unit-package.zip", mediaType: "application/zip",
          sourceDocument: `data:application/zip;base64,${archive}`
        });
        assert.equal(upload.status, 201);
        const imported = await post<CreateImportJobResponse>(`${scope}/import-jobs`, {
          sourcePackageId: upload.body.sourcePackage.sourcePackageId
        });
        assert.equal(imported.status, 201);
        assert.equal(imported.body.importJob.status, "completed");
        assert.deepEqual(imported.body.importJob.diagnostics.map(({ code, severity }) => [code, severity]),
          errorCode ? [[errorCode, "warning"], ["source_document_booklet_unit_missing", "warning"]] : []);
        if (errorCode) {
          assert.equal(imported.body.stagedContentRelease, null);
        } else {
          assert.equal(imported.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]?.unitEntries[0]?.unitKey,
            "UNIT-ID.UNIT");
        }
      });
    }
  } finally {
    await closeServer(isolated.server);
  }
}

export async function checkStrictVariableReferences(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), "testcenter-strict-variables-ref-"));
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: "sqlite", FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "true", FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false",
    FIRST_SLICE_PROOF_OF_WORK_SCOPES: "",
    REQUIRE_LOGIN_PASSWORD: "false"
  });
  const nativePassword = "Owned-Strict-VariablesRef-Password";
  const nativeUsername = "strict-variables-admin";
  const tenantKey = "strict-variables";
  const workspaces = `/api/v1/tenants/${tenantKey}/workspaces`;
  const request = <T>(path: string, init?: Parameters<typeof requestJsonAt>[2]) =>
    requestJsonAt<T>(isolated.baseUrl, path, init);
  const xml = (root: string, schema: string, body: string) =>
    `<${root} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schema}">${body}</${root}>`;
  const playerName = "verona-player-simple-6.0";
  const playerFileName = `${playerName}.html`;
  const player = readFileSync(resolve(originalTestcenterCorpusRoot, "players", playerFileName));
  const variables = '<BaseVariables><Variable id="score" type="number"/></BaseVariables>';
  const commentsReference = "<UnitCommentsRef>owned-comments.json</UnitCommentsRef>";
  const notesReference = "<UnitRichNotesRef>owned-notes.json</UnitRichNotesRef>";
  const nativeUnitDependencies = '<Dependencies><File>default-player.txt</File>' +
    '<File for="player">explicit-player.txt</File><File for="editor">owned-editor.txt</File>' +
    '<Service for="player">owned-logical-service</Service></Dependencies>';
  const buildPackage = (version: string, scope: string, mode: "external" | "inline" | "undefined") => {
    const prefix = `STRICT.VARIABLES.${scope.toUpperCase()}.${version.replace(".", "")}.${mode.toUpperCase()}`;
    const login = prefix.toLowerCase().replaceAll(".", "-");
    const booklet = xml("Booklet", "testcenter-booklet-xml/18.0",
      `<Metadata><Id>${prefix}.BOOK</Id><Label>Adaptive Booklet</Label></Metadata>` +
      '<States><State id="level" label="Level"><Option id="advanced" label="Advanced">' +
      `<If><Value of="${mode === "undefined" ? "missing" : "score"}" from="decision"/><Is greaterThan="4"/></If>` +
      '</Option><Option id="beginner" label="Beginner"/></State></States>' +
      `<Units><Unit id="${prefix}.UNIT" alias="decision" label="Decision"/><Testlet id="advanced-block">` +
      '<Restrictions><Show if="level" is="advanced"/></Restrictions>' +
      `<Unit id="${prefix}.UNIT" alias="advanced" label="Advanced"/></Testlet></Units>`);
    const usesNativeDependencyRoles = scope === "native" && version === "17.6";
    const unit = xml("Unit", `unit-xml/${version}`,
      `<Metadata><Id>${prefix}.UNIT</Id><Label>Adaptive Unit</Label></Metadata>` +
      `<DefinitionRef player="${playerName}">definition.voud</DefinitionRef>` +
      (version === "17.6" ? commentsReference + notesReference : "") +
      (usesNativeDependencyRoles ? nativeUnitDependencies : "") +
      (mode === "external" ? "<VariablesRef>variables.xml</VariablesRef>" : variables));
    const roster = xml("Testtakers", "testcenter-testtaker-xml/17.4",
      `<Metadata/><Group id="${prefix}.GROUP" label="Group"><Login name="${login}" mode="run-hot-return">` +
      `<Booklet>${prefix}.BOOK</Booklet></Login></Group>`);
    const entries = [
      { fileName: "Booklet.xml", content: booklet },
      { fileName: "Unit.xml", content: unit },
      { fileName: "Testtakers.xml", content: roster },
      { fileName: "definition.voud", content: "<p>Owned unit</p>" },
      { fileName: playerFileName, content: player }
    ];
    if (mode === "external") entries.push({ fileName: "variables.xml", content: `<Variables>${variables}</Variables>` });
    if (usesNativeDependencyRoles) {
      entries.push(
        { fileName: "default-player.txt", content: "Owned default Player file" },
        { fileName: "explicit-player.txt", content: "Owned explicit Player file" }
      );
    }
    return { prefix, login, booklet, unit, entries };
  };

  try {
    assert.equal((await request(productionApiRoutes.admin.bootstrap, {
      method: "POST", body: { username: nativeUsername, password: nativePassword }
    })).status, 201);
    const nativeAdmin = await request<{ id: number; token: string }>("/session/admin", {
      method: "PUT", body: { name: nativeUsername, password: nativePassword }
    });
    assert.equal(nativeAdmin.status, 200);
    const native = { AuthToken: nativeAdmin.body.token };
    const authorization = { Authorization: `Bearer ${nativeAdmin.body.token}` };
    const post = <T>(path: string, body: unknown) => request<T>(path, {
      method: "POST", body, headers: authorization
    });
    assert.equal((await post("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey })).status, 201);

    for (const version of ["17.4", "17.6"]) {
      const file = buildPackage(version, "native", "external");
      const workspace = await request<number>("/workspace", {
        method: "PUT", body: { name: `Strict VariablesRef ${version}` }, headers: native
      });
      assert.equal(workspace.status, 201, JSON.stringify(workspace.body));
      const path = `/workspace/${workspace.body}`;
      const grant = await request(`${path}/users`, {
        method: "PATCH", body: { u: [{id: nativeAdmin.body.id, role: "RW"}] }, headers: native
      });
      assert.equal(grant.status, 200);
      const upload = async (entries: ZipFixtureEntry[]) => {
        const form = new FormData();
        form.append("fileforvo[]", new Blob([Buffer.from(createZipBase64(entries), "base64")], {
          type: "application/zip"
        }), "adaptive.zip");
        const result = await fetch(isolated.baseUrl + path + "/file", { method: "POST", headers: native, body: form });
        assert.equal(result.status, 207);
        return await result.json() as Record<string, { error?: string[] }>;
      };
      if (version === "17.4") {
        const missingDefinition = await upload(file.entries.filter(entry => entry.fileName !== "definition.voud"));
        assert.ok(Object.entries(missingDefinition).find(([name, item]) =>
          name.endsWith("/Unit.xml") && item.error?.some(error => /definition\.voud/i.test(error))));
        const unavailableLogin = await fetch(isolated.baseUrl + "/session/login", {
          method: "PUT", headers: {"content-type": "application/json"},
          body: JSON.stringify({name: file.login, password: ""})
        });
        assert.equal(unavailableLogin.status, 400);
        await unavailableLogin.text();
      }
      if (version === "17.6") {
        for (const [invalid, expectedSchema] of [
          [file.unit.replace("unit-xml/17.6", "unit-xml/17.4"), "17.4"],
          [file.unit.replace(commentsReference, "<UnitCommentsRef><Unexpected/></UnitCommentsRef>"), "17.6"],
          [file.unit.replace("<UnitRichNotesRef>", '<UnitRichNotesRef unexpected="owned-marker">'), "17.6"],
          [file.unit.replace(notesReference, notesReference + notesReference), "17.6"],
          [file.unit.replace('for="editor"', 'for="renderer"'), "17.6"]
        ] as const) {
          const result = await upload(file.entries.map(entry =>
            entry.fileName === "Unit.xml" ? { ...entry, content: invalid } : entry
          ));
          const diagnostics = Object.entries(result).find(([name]) => name.endsWith("/Unit.xml"))?.[1].error;
          assert.equal(diagnostics?.length, 1);
          assert.ok(diagnostics[0]?.includes(`does not conform to its pinned ${expectedSchema} XSD`));
        }
        for (const requiredFile of ["default-player.txt", "explicit-player.txt"]) {
          const missing = await upload(file.entries.map(entry => entry.fileName === "Unit.xml"
            ? { ...entry, content: file.unit.replace(requiredFile, `missing-${requiredFile}`) }
            : entry));
          assert.ok(Object.entries(missing).find(([name, item]) =>
            name.endsWith("/Unit.xml") && item.error?.includes("Resource `missing-" + requiredFile + "` not found")));
        }
      }
      const result = await upload(file.entries);
      assert.deepEqual(Object.values(result).flatMap(item => item.error ?? []), ["Invalid root-tag: `Variables`"]);
      const login = await request<{ token: string }>("/session/login", {
        method: "PUT", body: {name: file.login, password: ""}
      });
      assert.equal(login.status, 200, JSON.stringify(login.body));
      const actor = { AuthToken: login.body.token };
      const started = await request<number>("/test", {
        method: "PUT", headers: actor, body: { bookletName: `${file.prefix}.BOOK` }
      });
      assert.equal(started.status, 201);
      const test = await request<{ xml: string }>(`/test/${started.body}`, { headers: actor });
      assert.equal(test.status, 200);
      assert.equal(test.body.xml, file.booklet);
      const unit = await request(`/test/${started.body}/unit/${file.prefix}.UNIT/alias/decision`, { headers: actor });
      assert.equal(unit.status, 200);

      for (const mode of version === "17.4" ? (["external", "inline", "undefined"] as const) : (["external", "inline"] as const)) {
        const canonical = buildPackage(version, "canonical", mode);
        const workspaceKey = `strict-${version.replace(".", "")}-${mode}`;
        const target = `${workspaces}/${workspaceKey}`;
        assert.equal((await post(workspaces, {workspaceKey, displayName: workspaceKey})).status, 201);
        const staged = await post<CreateSourcePackageResponse>(target + "/source-packages", {
          fileName: "adaptive.zip", mediaType: "application/zip",
          sourceDocument: "data:application/zip;base64," + createZipBase64(canonical.entries)
        });
        assert.equal(staged.status, 201);
        const imported = await post<CreateImportJobResponse>(target + "/import-jobs", {
          sourcePackageId: staged.body.sourcePackage.sourcePackageId
        });
        assert.equal(imported.status, 201);
        const diagnostics = imported.body.importJob.diagnostics.map(({code, severity}) => ({code, severity}));
        if (mode === "undefined") {
          assert.equal(imported.body.importJob.status, "failed");
          assert.equal(imported.body.stagedContentRelease, null);
          assert.deepEqual(diagnostics, [{code:"source_document_adaptive_variable_missing", severity:"error"}]);
          continue;
        }
        assert.equal(imported.body.importJob.status, "completed", JSON.stringify(diagnostics));
        assert.deepEqual(diagnostics, mode === "external" ? [{code:"testcenter_xml_root_invalid", severity:"warning"}] : []);
        const release = imported.body.stagedContentRelease;
        assert.ok(release);
        assert.equal((await post(`${target}/content-releases/${release.contentReleaseId}/activate`, {})).status, 200);
        const signedIn = await request<ParticipantSignInResponse>("/api/v1/participant/auth/sign-in", {
          method: "POST", body: {tenantKey, workspaceKey, loginKey: canonical.login}
        });
        assert.equal(signedIn.status, 200);
        const session = `/api/v1/participant/sessions/${signedIn.body.participantSession.participantSessionId}`;
        const launched = await request<ParticipantLaunchResponse>(session + "/resume", {
          method: "POST", body: {bookletKey: `${canonical.prefix}.BOOK`}
        });
        assert.equal(launched.status, 200);
        assert.deepEqual(launched.body.testRun.bookletStates, {level:"beginner"});
        const progressed = await request<{testRun: TestRun}>(
          `/api/v1/participant/test-runs/${launched.body.testRun.testRunId}/save-progress`, {
            method: "POST", body: {currentUnitKey: "decision", status: "running", unitResponse: JSON.stringify({
              kind: "verona_unit_state", version: 1, unitState: {
                unitStateDataType: "iqb-standard@1.0", presentationProgress: "complete", responseProgress: "complete",
                dataParts: {responses: JSON.stringify([{id:"score", status:"VALUE_CHANGED", value:5}])}
              }
            })}
          }
        );
        assert.equal(progressed.status, 200);
        assert.deepEqual(progressed.body.testRun.bookletStates, {level:"advanced"});
        const current = await request<ParticipantCurrentRunStateResponse>(session + "/current-state");
        assert.equal(current.status, 200);
        assert.deepEqual(current.body.currentRunState.bookletUnits.map(entry => entry.unitKey), ["decision", "advanced"]);
      }
    }
  } finally {
    await closeServer(isolated.server);
    rmSync(directory, {recursive: true, force: true});
  }
}

export async function checkStrictSchemaIntake(
  { requestJsonAt, requestJson }: Pick<IntegrationHttp, "requestJsonAt" | "requestJson">
): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), "testcenter-strict-xsd-api-"));
  const isolated = await createIsolatedServer({
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE || "memory",
    FIRST_SLICE_FILE: join(directory, "store.json"),
    FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
    FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false", FIRST_SLICE_BOOTSTRAP_DEMO: "false",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19",
    FIRST_SLICE_XML_SCHEMA_CACHE: resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas")
  });
  const tenantKey = `strict-xsd-${randomUUID()}`;
  const workspacePath = `/api/v1/tenants/${tenantKey}/workspaces/strict`;
  const post = (path: string, body: unknown) => requestJsonAt<any>(isolated.baseUrl, path, { method: "POST", body });
  const xml = (root: string, repo: string, version: string, body: string) =>
    `<${root} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${repo}/${version}">${body}</${root}>`;
  const metadata = '<Metadata><Id>STRICT.ROOT</Id><Label>Strict XSD</Label></Metadata>';
  try {
    assert.equal((await post("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey })).status, 201);
    assert.equal((await post(`/api/v1/tenants/${tenantKey}/workspaces`, { workspaceKey: "strict", displayName: "Strict" })).status, 201);
    const config = await requestJsonAt<GetRuntimeConfigResponse>(isolated.baseUrl, productionApiRoutes.system.getRuntimeConfig);
    assert.equal(config.status, 200);
    assert.equal(config.body.runtimeConfig.xmlSchema.profile, "original-19");
    assert.equal(config.body.runtimeConfig.xmlSchema.validatedByXsd, true);
    assert.deepEqual(config.body.runtimeConfig.xmlSchema.supportedVersions.map(item => item.root + "/" + item.version).sort(), [
      "Booklet/18.0", "Booklet/18.1", "SysCheck/18.0", "Testtakers/17.4", "Testtakers/18.0", "Testtakers/18.1", "Testtakers/18.2", "Testtakers/18.3", "Unit/17.4", "Unit/17.6", "Unit/17.7"
    ]);
    const compatibilityConfig = await requestJson<GetRuntimeConfigResponse>(productionApiRoutes.system.getRuntimeConfig);
    assert.equal(compatibilityConfig.body.runtimeConfig.xmlSchema.profile, "legacy-compatibility");

    const source = xml("SysCheck", "testcenter-syscheck-xml", "18.0", metadata + '<Config skipnetwork="true"/>');
    const importDocument = async (text: string, contentStructure?: unknown) => {
      const uploaded = await post(`${workspacePath}/source-packages`, {
        fileName: `strict-${randomUUID()}.xml`, mediaType: "application/xml",
        sourceDocument: text.replace("<Id>STRICT.ROOT</Id>", `<Id>STRICT.${randomUUID().replaceAll("-", "")}</Id>`),
        ...(contentStructure ? { contentStructure } : {})
      });
      assert.equal(uploaded.status, 201);
      return post(`${workspacePath}/import-jobs`, { sourcePackageId: uploaded.body.sourcePackage.sourcePackageId });
    };
    const valid = await importDocument(source);
    assert.equal(valid.body.importJob.status, "completed", JSON.stringify(valid.body.importJob.diagnostics));
    for (const prolog of [
      "<!-- introductory comment -->",
      '<?xml version="1.0"?>\n<?style href="theme?mode=test"?> <!-- next -->',
      "<?note <Metadata><Id>IGNORED</Id></Metadata>?>"
    ]) {
      const decorated = await importDocument(prolog + source);
      assert.equal(decorated.body.importJob.status, "completed", JSON.stringify(decorated.body.importJob.diagnostics));
    }
    const bypassStructure = { bookletEntries: [{ bookletKey: "bypass", displayLabel: "Bypass", unitEntries: [
      { unitKey: "unit", displayLabel: "Unit", content: "Bypass" }
    ] }] };
    const validatedSourceWins = await importDocument(source, bypassStructure);
    assert.equal(validatedSourceWins.body.importJob.status, "completed");
    assert.equal(validatedSourceWins.body.stagedContentRelease, null);
    for (const [invalid, code] of [
      [source.replace(/ xsi:noNamespaceSchemaLocation="[^"]+"/u, ""), "testcenter_xml_schema_reference_missing"],
      [source.replace("/18.0", "/17.4"), "testcenter_xml_schema_version_unsupported"],
      [source.replace("/18.0", "/18.99"), "testcenter_xml_schema_version_unavailable"],
      [source.replace("/18.0", "/18.0.1"), "testcenter_xml_schema_reference_invalid"],
      [source.replace("https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0", "http://127.0.0.1:4311/private"), "testcenter_xml_schema_reference_invalid"],
      [source.replace('skipnetwork="true"', 'skipnetwork="perhaps"'), "testcenter_xml_xsd_invalid"],
      [source.replace("<Id>STRICT.ROOT</Id>", "<Id>invalid identifier</Id>"), "testcenter_xml_xsd_invalid"],
      [source.replaceAll("SysCheck", "syscheck"), "testcenter_xml_xsd_invalid"],
      ['<Unknown><Metadata/></Unknown>', "testcenter_xml_root_invalid"],
      ['<!DOCTYPE SysCheck [<!ENTITY secret SYSTEM "file:///private/secret">]>' + source, "source_document_xml_doctype_unsupported"]
    ]) {
      const rejected = await importDocument(invalid!, bypassStructure);
      assert.equal(rejected.body.importJob.status, "failed", code);
      assert.equal(rejected.body.stagedContentRelease, null);
      assert.ok(rejected.body.importJob.diagnostics.some((item: { code: string }) => item.code === code),
        JSON.stringify(rejected.body.importJob.diagnostics));
    }

    const roster = xml("Testtakers", "testcenter-testtaker-xml", "18.0",
      '<Metadata/><Group id="strict-group" label="Strict"><Login name="strict-user" pw="owned-fixture-password"><Booklet>STRICT.ROOT</Booklet></Login></Group>');
    const importedRoster = await post(`${workspacePath}/participant-roster`, { rosterText: roster });
    assert.equal(importedRoster.status, 201, JSON.stringify(importedRoster.body));
    const beforeRoster = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/participant-roster`);
    const badRoster = await post(`${workspacePath}/participant-roster`, {
      rosterText: roster.replace('label="Strict"', 'unexpected="owned-fixture-password"')
    });
    assert.equal(badRoster.status, 400);
    assert.equal(badRoster.body.error, "participant_roster_xml_invalid");
    assert.doesNotMatch(JSON.stringify(badRoster.body), /owned-fixture-password/u);
    const afterRoster = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/participant-roster`);
    assert.deepEqual(afterRoster.body, beforeRoster.body);

    // Dependency assembly and ZIP intake must use the same strict validator.
    const archive = createZipBase64([
      { fileName: "SYS.CHECK.xml", content: source },
      { fileName: "BROKEN.CHECK.xml", content: source.replace("STRICT.ROOT", "BROKEN.ROOT").replace('skipnetwork="true"', 'skipnetwork="perhaps"') }
    ]);
    const packageUpload = await post(`${workspacePath}/source-packages`, {
      fileName: "strict-mixed.zip", mediaType: "application/zip", sourceDocument: `data:application/zip;base64,${archive}`
    });
    const mixed = await post(`${workspacePath}/import-jobs`, { sourcePackageId: packageUpload.body.sourcePackage.sourcePackageId });
    assert.equal(mixed.body.importJob.status, "completed", JSON.stringify(mixed.body));
    assert.ok(mixed.body.importJob.diagnostics.some((item: { code: string; severity: string }) =>
      item.code === "testcenter_xml_xsd_invalid" && item.severity === "warning"));

    const uploadEncodedXml = async (fileName: string, bytes: Buffer, charset = "") => {
      const uploaded = await post(workspacePath + "/source-packages", {
        fileName, mediaType: "application/xml",
        sourceDocument: `data:application/xml${charset};base64,${bytes.toString("base64")}`
      });
      assert.equal(uploaded.status, 201);
      return uploaded.body.sourcePackage.sourcePackageId as string;
    };
    const authoredXml = (id: string, label: string) =>
      source.replace("STRICT.ROOT", id).replace("Strict XSD", label);
    const utf8Bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const malformedMembers = [
      {
        fileName: "bad-byte.xml",
        bytes: Buffer.from('<?xml version="1.0" encoding="ISO-2022-KR"?>' +
          authoredXml("BROKEN.BYTE", "\x80"), "latin1"),
        code: "source_document_xml_encoding_invalid_bytes"
      },
      {
        fileName: "bad-bom.xml",
        bytes: Buffer.concat([utf8Bom, Buffer.from(
          '<?xml version="1.0" encoding="ISO-2022-KR"?>' + authoredXml("BROKEN.BOM", "Conflict"))]),
        code: "source_document_xml_encoding_mismatch"
      },
      {
        fileName: "bad-declaration.xml",
        bytes: Buffer.from('<?xml version="1.0" encoding=" ISO-2022-KR "?>' +
          authoredXml("BROKEN.DECLARATION", "Malformed declaration")),
        code: "source_document_xml_malformed"
      }
    ];
    const malformedIds = [];
    for (const { fileName, bytes, code } of malformedMembers) {
      const sourcePackageId = await uploadEncodedXml(fileName, bytes);
      malformedIds.push(sourcePackageId);
      const looseImport = await post(workspacePath + "/import-jobs", { sourcePackageId });
      assert.equal(looseImport.body.importJob.status, "failed", fileName);
      assert.ok(looseImport.body.importJob.diagnostics.some((item: { code: string }) => item.code === code),
        JSON.stringify(looseImport.body.importJob));
    }
    const cdataLabel = 'Grüße aus Köln <?xml version="1.0" encoding="ISO-8859-1"?>';
    const cdata = "<![CDATA[" + cdataLabel + "]]>";
    const latin1Xml = authoredXml("ASSEMBLED.LATIN1", cdata).replace(
      "<Metadata>", "<!--" + "x".repeat(1100) + "--><Metadata>");
    const latin1Id = await uploadEncodedXml("latin1.xml",
      Buffer.from(latin1Xml, "latin1"), ";charset=ISO-8859-1");
    const utf8Id = await uploadEncodedXml("utf8-content.xml",
      Buffer.from(authoredXml("ASSEMBLED.UTF8", cdata)));
    const longDeclaration = '<?xml version="1.0"' + " ".repeat(1100) + 'encoding="ISO-8859-1"?>';
    const lateEncodingId = await uploadEncodedXml("late-declaration.xml",
      Buffer.from(longDeclaration + authoredXml("ASSEMBLED.LATE", "Grüße aus Köln"), "latin1"));
    const assembled = await post(workspacePath + "/source-package-assemblies", {
      fileName: "strict-encoding.zip",
      sourcePackageIds: [...malformedIds, latin1Id, utf8Id, lateEncodingId]
    });
    assert.equal(assembled.status, 201, JSON.stringify(assembled.body));
    assert.equal(assembled.body.importJob.status, "completed", JSON.stringify(assembled.body));
    for (const { code } of malformedMembers) {
      assert.ok(assembled.body.importJob.diagnostics.some((item: { code: string; severity: string }) =>
        item.code === code && item.severity === "warning"), JSON.stringify(assembled.body.importJob));
    }
    const assemblyChecks = await requestJsonAt<any>(isolated.baseUrl, workspacePath + "/system-checks");
    assert.equal(assemblyChecks.status, 200);
    for (const [id, label] of [
      ["ASSEMBLED.LATIN1", cdataLabel],
      ["ASSEMBLED.UTF8", cdataLabel],
      ["ASSEMBLED.LATE", "Grüße aus Köln"]
    ]) {
      assert.equal(assemblyChecks.body.items.find((row: { checkId: string }) =>
        row.checkId === id)?.displayLabel, label);
    }
    assert.ok(!assemblyChecks.body.items.some((row: { checkId: string }) => row.checkId.startsWith("BROKEN.")));

    const aliasEncodings = ["CP819", "IBM819", "ISO88591", "ISO-IR-100", "L1", "csISOLatin1", "Windows-1252"];
    const aliasProjections: Array<{ id: string; label: string }> = [];
    const aliasArchiveEntries: ZipFixtureEntry[] = [];
    for (const [index, encoding] of aliasEncodings.entries()) {
      const bytes = (id: string) => Buffer.from(
        '<?xml version="1.0" encoding="' + encoding + '"?>' + authoredXml(id, "Grüße [\x80]"), "latin1"
      );
      const label = encoding === "Windows-1252" ? "Grüße [€]" : "Grüße [\x80]";
      const standaloneId = "ALIAS.LOOSE." + index;
      const imported = await post(workspacePath + "/import-jobs", {
        sourcePackageId: await uploadEncodedXml(standaloneId + ".xml", bytes(standaloneId))
      });
      assert.equal(imported.body.importJob.status, "completed", encoding);
      assert.deepEqual(imported.body.importJob.diagnostics, [], encoding);
      aliasProjections.push({ id: standaloneId, label });
      for (const compressionMethod of [0, 8] as const) {
        const id = ["ALIAS.ARCHIVE", index, compressionMethod].join(".");
        aliasArchiveEntries.push({ fileName: id + ".xml", content: bytes(id), compressionMethod });
        aliasProjections.push({ id, label });
      }
    }
    const aliasArchive = await post(workspacePath + "/source-packages", {
      fileName: "strict-latin-1-aliases.zip", mediaType: "application/zip",
      sourceDocument: "data:application/zip;base64," + createZipBase64(aliasArchiveEntries)
    });
    assert.equal(aliasArchive.status, 201);
    const importedAliasArchive = await post(workspacePath + "/import-jobs", {
      sourcePackageId: aliasArchive.body.sourcePackage.sourcePackageId
    });
    assert.equal(importedAliasArchive.body.importJob.status, "completed");
    assert.deepEqual(importedAliasArchive.body.importJob.diagnostics, []);
    const aliasChecks = await requestJsonAt<any>(isolated.baseUrl, workspacePath + "/system-checks");
    assert.equal(aliasChecks.status, 200);
    for (const { id, label } of aliasProjections) {
      assert.equal(aliasChecks.body.items.find((row: { checkId: string }) =>
        row.checkId === id)?.displayLabel, label, id);
    }

    const misleadingComment = "<!--" + "x".repeat(1100) +
      ' <?xml version="1.0" encoding="UTF-8"?> -->';
    const conflictingXml = authoredXml("BROKEN.MIME", "Incompatible media type")
      .replace("<Metadata>", misleadingComment + "<Metadata>");
    const mimeConflictId = await uploadEncodedXml("mime-conflict.xml",
      Buffer.concat([utf8Bom, Buffer.from(conflictingXml)]), ";charset=ISO-8859-1");
    const directMimeConflict = await post(workspacePath + "/import-jobs", {
      sourcePackageId: mimeConflictId
    });
    assert.equal(directMimeConflict.body.importJob.status, "failed");
    assert.ok(directMimeConflict.body.importJob.diagnostics.some((item: { code: string }) =>
      item.code === "source_document_xml_encoding_mismatch"));
    const mimeConflict = await post(workspacePath + "/source-package-assemblies", {
      fileName: "strict-mime-conflict.zip", sourcePackageIds: [mimeConflictId, latin1Id]
    });
    assert.equal(mimeConflict.status, 409);
    assert.equal(mimeConflict.body.error, "source_document_xml_encoding_mismatch");

    const releases = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/content-releases`);
    assert.equal(releases.body.items.length, 0, "Rejected XML/projection must not stage a playable release");

    const literalBookletTitle =
      'Grüße aus Köln <?xml version="1.0" encoding="X-BOGUS"?> 2 < 5 <Title>text</Title> </Label> </Booklet>' +
      ' <BookletKey>FAKE.BOOK</BookletKey> <Unit id="FAKE.UNIT"/> &lt;literal&gt; &#65; &#x03A9;';
    const playable = createZipBase64([
      { fileName: "STRICT.PLAY.xml", content: xml("Booklet", "testcenter-booklet-xml", "18.0",
        '<Metadata><Id>STRICT.PLAY</Id><Label>Book<!--metadata-->let &#65; &#x03A9; &#x1F642; &amp;#65; &#x26;lt; ' +
        'Prefix &amp; <!-- > <Title>ignored</Title> --><?test > ignored?><![CDATA[' + literalBookletTitle +
        ']]><![CDATA[ &amp;]]> &lt;outside&gt; &amp;lt;</Label></Metadata><Units><Unit id="STRICT.UNIT" label="Unit"/></Units>') },
      { fileName: "STRICT.UNIT.xml", content: xml("Unit", "unit-xml", "17.6",
        '<Metadata><Id>STRICT.UNIT</Id><Label>Strict Unit</Label></Metadata><Definition player="verona-player-simple@6.0.4">Strict fixture</Definition>') },
      { fileName: "verona-player-simple-6.0.4.html",
        content: `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2()}</script><main>Owned strict fixture player</main>` },
      { fileName: "STRICT.ROSTER.xml", content: xml("Testtakers", "testcenter-testtaker-xml", "17.4",
        '<Metadata/><Group id="strict-package" label="Strict"><Login name="strict-package-user"><Booklet>STRICT.PLAY</Booklet></Login></Group>') }
    ]);
    const playableUpload = await post(`${workspacePath}/source-packages`, {
      fileName: "strict-playable.zip", mediaType: "application/zip", sourceDocument: `data:application/zip;base64,${playable}`
    });
    const playableImport = await post(`${workspacePath}/import-jobs`, { sourcePackageId: playableUpload.body.sourcePackage.sourcePackageId });
    assert.equal(playableImport.body.importJob.status, "completed", JSON.stringify(playableImport.body));
    assert.ok(playableImport.body.stagedContentRelease, JSON.stringify(playableImport.body));
    const [playableBooklet] = playableImport.body.stagedContentRelease.runtimeSnapshot.bookletEntries;
    assert.equal(playableBooklet.bookletKey, "STRICT.PLAY");
    assert.equal(playableBooklet.displayLabel, "Booklet A Ω 🙂 &#65; &lt; Prefix & " + literalBookletTitle + " &amp; <outside> &lt;");
    assert.deepEqual(playableBooklet.unitEntries.map((entry: { unitKey: string }) => entry.unitKey), ["STRICT.UNIT"]);
    assert.equal(playableImport.body.participantRosterImport.importedCount, 1);

    const looseSources = [
      { fileName: "STRICT.LOOSE.xml", mediaType: "application/xml", sourceDocument: xml("Booklet", "testcenter-booklet-xml", "18.0",
        '<Metadata><Id>STRICT.LOOSE</Id><Label>Loose strict booklet</Label></Metadata><Units><Unit id="STRICT.LOOSE.UNIT" label="Unit"/></Units>') },
      { fileName: "STRICT.LOOSE.UNIT.xml", mediaType: "application/xml", sourceDocument: xml("Unit", "unit-xml", "17.4",
        '<Metadata><Id>STRICT.LOOSE.UNIT</Id><Label>Unit</Label></Metadata><Definition player="strict-loose-player@6.0.4">Strict fixture</Definition>') },
      { fileName: "strict-loose-player-6.0.4.html", mediaType: "text/html",
        sourceDocument: `<!doctype html><script type="application/ld+json">${createVeronaPlayerMetadataV2({ id: "strict-loose-player" })}</script><main>Owned fixture</main>` }
    ];
    for (const loose of looseSources) assert.equal((await post(`${workspacePath}/source-packages`, loose)).status, 201);
    const invalidStandaloneRoster = xml("Testtakers", "testcenter-testtaker-xml", "18.0",
      '<Metadata/><Group id="strict-rejected" label="Rejected"><Login name="strict-rejected"><Booklet>STRICT.LOOSE</Booklet></Login></Group>')
      .replace(/ xsi:noNamespaceSchemaLocation="[^"]+"/u, "");
    const rejectedSource = await post(`${workspacePath}/source-packages`, {
      fileName: "STRICT.REJECTED.ROSTER.xml", mediaType: "application/xml", sourceDocument: invalidStandaloneRoster
    });
    assert.equal(rejectedSource.status, 201);
    const beforePackages = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/source-packages`);
    const beforeReleases = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/content-releases`);
    const beforeRejectedRoster = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/participant-roster`);
    const rejectedRosterImport = await post(`${workspacePath}/import-jobs`, { sourcePackageId: rejectedSource.body.sourcePackage.sourcePackageId });
    assert.equal(rejectedRosterImport.body.importJob.status, "failed");
    assert.equal(rejectedRosterImport.body.stagedContentRelease, null);
    assert.ok(rejectedRosterImport.body.importJob.diagnostics.some((item: { code: string }) => item.code === "testcenter_xml_schema_reference_missing"),
      JSON.stringify(rejectedRosterImport.body.importJob.diagnostics));
    const afterPackages = await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/source-packages`);
    assert.deepEqual(afterPackages.body.items.map((item: any) => item.sourcePackage.sourcePackageId).sort(),
      beforePackages.body.items.map((item: any) => item.sourcePackage.sourcePackageId).sort(),
      "Invalid standalone roster must not create an immutable dependency assembly");
    assert.deepEqual((await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/content-releases`)).body, beforeReleases.body);
    assert.deepEqual((await requestJsonAt<any>(isolated.baseUrl, `${workspacePath}/participant-roster`)).body, beforeRejectedRoster.body);
  } finally {
    await closeServer(isolated.server);
    rmSync(directory, { recursive: true, force: true });
  }
}

export async function checkSchemaIsolation(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
  const directory = mkdtempSync(join(tmpdir(), "testcenter-xsd-policy-isolation-"));
  const originalProfile = process.env.FIRST_SLICE_XML_SCHEMA_PROFILE;
  try {
    await assert.rejects(createIsolatedServer({ FIRST_SLICE_XML_SCHEMA_PROFILE: "unknown" }), /FIRST_SLICE_XML_SCHEMA_PROFILE/u);
    await assert.rejects(createIsolatedServer({ FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19",
      FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false", FIRST_SLICE_XML_SCHEMA_CACHE: join(directory, "missing") }), /cache is unavailable/u);
    const config = await requestJson<GetRuntimeConfigResponse>(productionApiRoutes.system.getRuntimeConfig);
    assert.equal(config.body.runtimeConfig.xmlSchema.profile, "legacy-compatibility");
    assert.equal(config.body.runtimeConfig.xmlSchema.validatedByXsd, false);
    assert.equal(process.env.FIRST_SLICE_XML_SCHEMA_PROFILE, originalProfile);
  } finally { rmSync(directory, { recursive: true, force: true }); }
}

export async function checkStrictCustomTexts(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
  const reference = JSON.parse(readFileSync(resolve(process.cwd(),
    "test-fixtures/original-testcenter/current-roster-custom-text-reference.json"), "utf8")) as {
    cases: Array<{ name: string; xml: string; expected: Record<string, string> }>;
  };
  const directory = mkdtempSync(join(tmpdir(), "original-custom-text-api-"));
  const environment = {
    FIRST_SLICE_STORE: process.env.FIRST_SLICE_STORE || "memory",
    FIRST_SLICE_FILE: join(directory, "store.json"), FIRST_SLICE_SQLITE_FILE: join(directory, "store.sqlite"),
    FIRST_SLICE_BOOTSTRAP_DEMO: "false", FIRST_SLICE_OPERATOR_AUTH_REQUIRED: "false",
    FIRST_SLICE_XML_SCHEMA_PROFILE: "original-19", FIRST_SLICE_XML_SCHEMA_DOWNLOAD: "false",
    REQUIRE_LOGIN_PASSWORD: "false"
  };
  let isolated = await createIsolatedServer(environment);
  const tenantKey = `custom-text-${randomUUID()}`;
  const stored: Array<{ path: string; expected: Record<string, string> }> = [];
  const post = <T = any>(path: string, body: unknown) => requestJsonAt<T>(isolated.baseUrl, path, { method: "POST", body });
  try {
    const config = await requestJsonAt<GetRuntimeConfigResponse>(isolated.baseUrl, productionApiRoutes.system.getRuntimeConfig);
    assert.equal(config.body.runtimeConfig.xmlSchema.profile, "original-19");
    assert.equal(config.body.runtimeConfig.xmlSchema.validatedByXsd, true);
    assert.equal((await post("/api/v1/platform/tenants", { tenantKey, displayName: tenantKey })).status, 201);
    for (const item of reference.cases) {
      const workspaceKey = item.name;
      assert.equal((await post(`/api/v1/tenants/${tenantKey}/workspaces`, { workspaceKey, displayName: workspaceKey })).status, 201);
      const path = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}`;
      const imported = await post(`${path}/participant-roster`, { rosterText: item.xml.replace("<Testtakers>", '<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0"><Metadata/>').replace('<Group id="g">', '<Group id="g" label="Original custom text">') });
      if (item.name === "self-closing-section") {
        // Native XSD requires one CustomText when the section exists. The
        // lower-level SimpleXML extraction oracle does not weaken that guard.
        assert.equal(imported.status, 400);
        assert.equal(imported.body.error, "participant_roster_xml_invalid");
        continue;
      }
      assert.equal(imported.status, 201, `${item.name}: ${JSON.stringify(imported.body)}`);
      assert.deepEqual(imported.body.items.map((entry: { loginKey: string }) => entry.loginKey), ["p"]);
      assert.deepEqual(imported.body.operationalLoginCandidates.map((entry: { loginKey: string }) => entry.loginKey), ["m"]);
      const importedEntry = imported.body.items[0];
      assert.equal(Object.hasOwn(importedEntry, "originalStudyMonitorMembership"), false);
      assert.deepEqual(importedEntry.customTexts, item.expected);
      assert.deepEqual(importedEntry.validationWarnings.map((warning: {code: string}) => warning.code),
        ["active_content_release_missing"]);

      const roster = await requestJsonAt<ListParticipantRosterResponse>(isolated.baseUrl, `${path}/participant-roster`);
      assert.equal(roster.status, 200);
      assert.deepEqual(roster.body.items, [importedEntry]);
      const detail = await requestJsonAt<GetStudyMonitorParticipantResponse>(
        isolated.baseUrl, `${path}/study-monitor/participants/p`
      );
      assert.equal(detail.status, 200);
      const { validationWarnings: _warnings, ...expectedDetailEntry } = importedEntry;
      assert.deepEqual(detail.body.studyMonitorParticipant.rosterEntry, expectedDetailEntry);
      assert.deepEqual(imported.body.operationalLoginCandidates[0].customTexts, item.expected);
      const source = JSON.parse(localDemoSourcePackage.sourceDocument!);
      source.bookletEntries = [{ ...source.bookletEntries[0], bookletKey: "B" }];
      const uploaded = await post(`${path}/source-packages`, { fileName: "custom-text-runtime.json", mediaType: "application/json", contentStructure: source });
      assert.equal(uploaded.status, 201);
      const staged = await post(`${path}/import-jobs`, { sourcePackageId: uploaded.body.sourcePackage.sourcePackageId });
      assert.equal(staged.body.importJob.status, "completed", JSON.stringify(staged.body.importJob.diagnostics));
      assert.equal((await post(`${path}/content-releases/${staged.body.stagedContentRelease.contentReleaseId}/activate`, {})).status, 200);
      const identity = await post<ParticipantSignInResponse>("/api/v1/participant/auth/sign-in", { tenantKey, workspaceKey, loginKey: "p" });
      assert.equal(identity.status, 200);
      assert.ok(identity.body.participantRosterEntry);
      assert.equal(Object.hasOwn(identity.body.participantRosterEntry, "originalStudyMonitorMembership"), false);
      assert.deepEqual(identity.body.participantRosterEntry?.customTexts, item.expected);
      const resumed = await requestJsonAt<any>(isolated.baseUrl,
        `/api/v1/participant/sessions/${identity.body.participantSession.participantSessionId}/resume`, {
          method: "POST", headers: { authorization: `Bearer ${identity.body.sessionToken}` }, body: { bookletKey: "B" }
        });
      assert.equal(resumed.status, 200);
      const launched = await requestJsonAt<ParticipantLaunchResponse>(
        isolated.baseUrl, productionApiRoutes.participant.launch, {
          method: "POST",
          headers: { authorization: `Bearer ${identity.body.sessionToken}` },
          body: { participantSessionId: identity.body.participantSession.participantSessionId, bookletKey: "B" }
        }
      );
      assert.equal(launched.status, 200);
      assert.deepEqual(launched.body.participantRosterEntry, identity.body.participantRosterEntry);
      const runtime = await requestJsonAt<ParticipantRuntimeStateResponse>(isolated.baseUrl,
        `/api/v1/participant/sessions/${identity.body.participantSession.participantSessionId}/runtime-state`, {
          headers: { authorization: `Bearer ${identity.body.sessionToken}` }
        });
      assert.equal(runtime.status, 200);
      assert.deepEqual(runtime.body.runtimeState.participantRosterEntry, identity.body.participantRosterEntry);

      const current = await requestJsonAt<ParticipantCurrentRunStateResponse>(
        isolated.baseUrl,
        resolveRoutePath(productionApiRoutes.participant.getCurrentRunState, {
          participantSessionId: identity.body.participantSession.participantSessionId
        }),
        { headers: { authorization: `Bearer ${identity.body.sessionToken}` } }
      );
      assert.equal(current.status, 200);
      assert.deepEqual(current.body.currentRunState.participantRosterEntry, identity.body.participantRosterEntry);
      stored.push({ path, expected: item.expected });
    }
    assert.equal(stored.length, reference.cases.filter(item => item.name !== "self-closing-section").length);
    if (environment.FIRST_SLICE_STORE !== "memory") {
      await closeServer(isolated.server);
      isolated = await createIsolatedServer(environment);
      for (const item of stored) {
        const roster = await requestJsonAt<any>(isolated.baseUrl, `${item.path}/participant-roster`);
        assert.equal(roster.status, 200);
        assert.equal(Object.hasOwn(roster.body.items[0], "originalStudyMonitorMembership"), false);
        assert.deepEqual(roster.body.items[0].customTexts, item.expected);
      }
    }
  } finally {
    await closeServer(isolated.server);
    rmSync(directory, { recursive: true, force: true });
  }
}
