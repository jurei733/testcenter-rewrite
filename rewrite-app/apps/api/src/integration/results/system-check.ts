import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot, readBrotliBase64Fixture } from "../fixtures/corpus.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";

export async function checkOfficialSystemChecks(
  { requestJson, requestText }: Pick<IntegrationHttp, "requestJson" | "requestText">
): Promise<void> {
  type CurrentSamplePackage = {
    units: Array<{ fixture: string }>;
    player: { fixture: string };
    systemChecks: Array<[fixture: string, checkId: string, sha256: string]>;
  };
  const currentSamplePackage = (
    JSON.parse(
      readFileSync(resolve(originalTestcenterCorpusRoot, "corpus.json"), "utf8")
    ) as { currentOriginalSamplePackage: CurrentSamplePackage }
  ).currentOriginalSamplePackage;
  const readCurrentBase64Fixture = (fixture: string): string =>
    Buffer.from(
      readFileSync(resolve(originalTestcenterCorpusRoot, fixture), "utf8").trim(),
      "base64"
    ).toString("utf8");
  const tenantKey = "system-check-tenant";
  const workspaceKey = "system-check-workspace";
  await requestJson("/api/v1/platform/tenants", {
    method: "POST",
    body: { tenantKey, displayName: "System Check Tenant" }
  });
  await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST",
    body: { workspaceKey, displayName: "System Check Workspace" }
  });
  const sourceDocument = readCurrentBase64Fixture(
    currentSamplePackage.systemChecks[0]![0]
  )
    .replace(
      '    <Q id="1"',
      '    <CustomText key="syscheck_intro">Project-specific readiness introduction</CustomText>\n\n    <Q id="1"'
    )
    .replace('min="1024"', 'min="-1024"')
    .replace(
      'maxDevianceBytesPerSecond="10000"',
      'maxDevianceBytesPerSecond="-10000"'
    )
    .replace('maxErrorsPerSequence="0"', 'maxErrorsPerSequence="-2"')
    .replace('maxSequenceRepetitions="15"', 'maxSequenceRepetitions="-15"')
    .replace(
      '<Q id="1" type="header" prompt="Beispielüberschrift"/>',
      '<Q id="1" type="header" prompt="Fallback heading">Authored heading</Q>'
    )
    .replace('skipnetwork="false"', 'skipnetwork="0"')
    .replace('required="true"', 'required="1"')
    .replace('<Q id="3"', '<Q id="3" required="0"');
  const systemCheckUnitDocument = readCurrentBase64Fixture(
    currentSamplePackage.units[1]!.fixture
  ).replace("<Id>UNIT.SAMPLE-2</Id>", "<Id>UNIT.SAMPLE</Id>");
  for (const dependency of [
    {
      fileName: "SystemCheckUnit.xml",
      mediaType: "application/xml",
      sourceDocument: systemCheckUnitDocument
    },
    {
      fileName: "coding-scheme.vocs.json",
      mediaType: "application/json",
      sourceDocument: readFileSync(
        resolve(originalTestcenterCorpusRoot, "schemes/coding-scheme.vocs.json"),
        "utf8"
      )
    },
    {
      fileName: "verona-player-simple-6.0.html",
      mediaType: "text/html",
      sourceDocument: readBrotliBase64Fixture(
        resolve(originalTestcenterCorpusRoot, currentSamplePackage.player.fixture)
      )
    }
  ]) {
    const dependencyUpload = await requestJson(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
      { method: "POST", body: dependency }
    );
    assert.equal(dependencyUpload.status, 201, dependency.fileName);
  }
  const sourcePackage = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "SysCheck.xml",
        mediaType: "application/xml",
        sourceDocument
      }
    }
  );
  assert.equal(sourcePackage.status, 201);

  const imported = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: unknown[];
    };
    stagedContentRelease: unknown;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
  });
  assert.equal(imported.status, 201);
  assert.equal(imported.body.importJob.status, "completed");
  assert.deepEqual(imported.body.importJob.diagnostics, []);
  assert.equal(imported.body.stagedContentRelease, null);
  assert.notEqual(
    imported.body.importJob.sourcePackageId,
    sourcePackage.body.sourcePackage.sourcePackageId
  );

  const secondSystemCheckDocument = readCurrentBase64Fixture(
    currentSamplePackage.systemChecks[1]![0]
  )
    .replace('skipnetwork="true"', 'skipnetwork="1"')
    .replace('required="true"', 'required="1"');
  const secondSystemCheckSource = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`,
    {
      method: "POST",
      body: {
        fileName: "CY_SysCheck_2.xml",
        mediaType: "application/xml",
        sourceDocument: secondSystemCheckDocument
      }
    }
  );
  assert.equal(secondSystemCheckSource.status, 201);
  const secondSystemCheckImport = await requestJson<{
    importJob: {
      sourcePackageId: string;
      status: string;
      diagnostics: unknown[];
    };
    stagedContentRelease: unknown;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        secondSystemCheckSource.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(secondSystemCheckImport.status, 201);
  assert.equal(secondSystemCheckImport.body.importJob.status, "completed");
  assert.deepEqual(secondSystemCheckImport.body.importJob.diagnostics, []);
  assert.equal(secondSystemCheckImport.body.stagedContentRelease, null);
  assert.notEqual(
    secondSystemCheckImport.body.importJob.sourcePackageId,
    secondSystemCheckSource.body.sourcePackage.sourcePackageId
  );

  const configurations = await requestJson<{
    items: Array<{
      checkId: string;
      displayLabel: string;
      description?: string;
      sourcePackageId: string;
      canSave: boolean;
      skipNetwork: boolean;
      questions: Array<{
        id: string;
        type: string;
        prompt: string;
        required: boolean;
        options: string[];
      }>;
      uploadSpeed: {
        min: number;
        maxDevianceBytesPerSecond: number;
        maxErrorsPerSequence: number;
        maxSequenceRepetitions: number;
        sequenceSizes: number[];
      };
      customTexts: Record<string, string>;
      unit: {
        unitKey: string;
        displayLabel: string;
        playerKey?: string;
        playerHtml?: string;
        unitDefinition?: string;
        unitDefinitionType?: string;
      } | null;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks`);
  assert.equal(configurations.status, 200);
  assert.equal(configurations.body.items.length, 2);
  const configuration = configurations.body.items.find(
    item => item.checkId === "SYSCHECK.SAMPLE"
  );
  const secondConfiguration = configurations.body.items.find(
    item => item.checkId.toUpperCase() === "SYSCHECK-2"
  );
  assert.ok(configuration);
  assert.ok(secondConfiguration);
  assert.equal(configuration?.checkId, "SYSCHECK.SAMPLE");
  assert.equal(configuration?.displayLabel, "System-Check Beispiel");
  assert.equal(configuration?.canSave, true);
  assert.equal(configuration?.skipNetwork, false);
  assert.equal(configuration?.questions.length, 6);
  assert.deepEqual(configuration?.questions[0]?.options, ["Authored heading"]);
  assert.equal(configuration?.questions[1]?.required, true);
  assert.deepEqual(configuration?.questions[2]?.options, ["Option A", "Option B"]);
  assert.equal(configuration?.uploadSpeed.min, -1024);
  assert.equal(configuration?.uploadSpeed.maxDevianceBytesPerSecond, -10000);
  assert.equal(configuration?.uploadSpeed.maxErrorsPerSequence, -2);
  assert.equal(configuration?.uploadSpeed.maxSequenceRepetitions, -15);
  assert.deepEqual(configuration?.uploadSpeed.sequenceSizes, [
    100000,
    200000,
    400000,
    800000
  ]);
  assert.equal(
    configuration?.customTexts.syscheck_intro,
    "Project-specific readiness introduction"
  );
  assert.equal(configuration?.unit?.unitKey, "UNIT.SAMPLE");
  assert.equal(configuration?.unit?.displayLabel, "A sample unit");
  assert.equal(configuration?.unit?.playerKey, "verona-player-simple@6.0");
  assert.match(configuration?.unit?.playerHtml ?? "", /Simple Verona Player 6\.0/);
  assert.match(configuration?.unit?.unitDefinition ?? "", /name="var1"/);
  assert.equal(
    configuration?.unit?.unitDefinitionType,
    "verona-player-simple@6.0"
  );
  assert.equal(
    configuration?.sourcePackageId,
    imported.body.importJob.sourcePackageId
  );
  assert.equal(secondConfiguration.checkId, "syscheck-2");
  assert.equal(secondConfiguration.displayLabel, "System-Check-2");
  assert.equal(secondConfiguration.canSave, true);
  assert.equal(secondConfiguration.skipNetwork, true);
  assert.deepEqual(
    secondConfiguration.questions.map(question => ({
      id: question.id,
      type: question.type,
      prompt: question.prompt,
      required: question.required,
      options: question.options
    })),
    [
      {
        id: "1",
        type: "header",
        prompt: "Beispielüberschrift",
        required: false,
        options: []
      },
      {
        id: "2",
        type: "string",
        prompt: "Eingabefeld",
        required: true,
        options: []
      },
      {
        id: "3",
        type: "select",
        prompt: "Auswahl",
        required: false,
        options: ["Option A", "Option B"]
      },
      {
        id: "4",
        type: "text",
        prompt: "Eingabebereich",
        required: false,
        options: []
      },
      {
        id: "5",
        type: "check",
        prompt: "Kontrollkästchen",
        required: false,
        options: []
      },
      {
        id: "6",
        type: "radio",
        prompt: "Optionsfelder",
        required: false,
        options: ["Option A", "Option B"]
      }
    ]
  );
  assert.equal(secondConfiguration.unit?.unitKey, "UNIT.SAMPLE");
  assert.equal(secondConfiguration.unit?.displayLabel, "A sample unit");
  assert.equal(secondConfiguration.unit?.playerKey, "verona-player-simple@6.0");
  assert.equal(
    secondConfiguration.sourcePackageId,
    secondSystemCheckImport.body.importJob.sourcePackageId
  );
  const systemCheckSnapshotDetail = await requestJson<{
    sourcePackageDetail: {
      dependencyGraph: {
        edges: Array<{ relationshipType: string }>;
      };
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}` +
      `/source-packages/${imported.body.importJob.sourcePackageId}`
  );
  const systemCheckRelationshipTypes = new Set(
    systemCheckSnapshotDetail.body.sourcePackageDetail.dependencyGraph.edges.map(
      edge => edge.relationshipType
    )
  );
  for (const relationshipType of [
    "assembled_from",
    "contains_system_check",
    "uses_unit",
    "uses_player",
    "uses_definition",
    "uses_coding_scheme"
  ]) {
    assert.ok(
      systemCheckRelationshipTypes.has(relationshipType),
      relationshipType
    );
  }

  const incompleteSystemCheckZip = createZipBase64([
    {
      fileName: "imsmanifest.xml",
      content: [
        '<?xml version="1.0" encoding="utf-8"?>',
        '<manifest identifier="incomplete-system-check">',
        "  <resources>",
        '    <resource identifier="SYSCHECK.SAMPLE" href="SysCheck.xml" />',
        "  </resources>",
        "</manifest>"
      ].join("\n")
    },
    { fileName: "SysCheck.xml", content: sourceDocument }
  ]);
  const incompleteSystemCheckSource = await requestJson<{
    sourcePackage: { sourcePackageId: string };
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/source-packages`, {
    method: "POST",
    body: {
      fileName: "incomplete-system-check.zip",
      mediaType: "application/zip",
      sourceDocument: `data:application/zip;base64,${incompleteSystemCheckZip}`
    }
  });
  const incompleteSystemCheckImport = await requestJson<{
    importJob: { status: string; diagnostics: Array<{ code: string }> };
    stagedContentRelease: null;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/import-jobs`, {
    method: "POST",
    body: {
      sourcePackageId:
        incompleteSystemCheckSource.body.sourcePackage.sourcePackageId
    }
  });
  assert.equal(incompleteSystemCheckImport.body.importJob.status, "failed");
  assert.ok(
    incompleteSystemCheckImport.body.importJob.diagnostics.some(
      diagnostic =>
        diagnostic.code === "source_document_system_check_unit_missing"
    )
  );
  assert.equal(incompleteSystemCheckImport.body.stagedContentRelease, null);

  const reportBody = {
    title: "SAMPLE SYS-CHECK REPORT",
    keyPhrase: "wrong",
    responses: "",
    environment: [
      {
        id: "browser",
        type: "environment",
        label: "Browser",
        value: "Chrome",
        warning: false
      }
    ],
    network: [
      {
        id: "overall",
        type: "network",
        label: "Gesamtbewertung",
        value: "good",
        warning: false
      }
    ],
    questionnaire: [
      {
        id: "2",
        type: "string",
        label: "Eingabefeld",
        value: "Sam Sample",
        warning: false
      }
    ],
    unit: [
      {
        id: "loading-time",
        type: "unit/player",
        label: "loading time",
        value: 1594,
        warning: false
      }
    ]
  };
  const wrongKey = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/SYSCHECK.SAMPLE/reports`,
    { method: "POST", body: reportBody }
  );
  assert.equal(wrongKey.status, 403);
  assert.equal(wrongKey.body.error, "system_check_save_key_invalid");

  const saved = await requestJson<{
    report: {
      systemCheckReportId: string;
      checkId: string;
      checkLabel: string;
      title: string;
      environment: unknown[];
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/SYSCHECK.SAMPLE/reports`,
    {
      method: "POST",
      body: { ...reportBody, keyPhrase: "SAVEME" }
    }
  );
  assert.equal(saved.status, 201);
  assert.equal(saved.body.report.checkId, "SYSCHECK.SAMPLE");
  assert.equal(saved.body.report.checkLabel, "System-Check Beispiel");
  assert.equal(saved.body.report.title, "SAMPLE SYS-CHECK REPORT");
  assert.equal(saved.body.report.environment.length, 1);

  const secondReportBody = {
    title: "SECOND ORIGINAL SYS-CHECK REPORT",
    keyPhrase: "saveme",
    responses: "",
    environment: reportBody.environment,
    network: [],
    questionnaire: [
      {
        id: "2",
        type: "string",
        label: "Eingabefeld",
        value: "Test-Input1",
        warning: false
      },
      {
        id: "3",
        type: "select",
        label: "Auswahl",
        value: "Option A",
        warning: false
      },
      {
        id: "4",
        type: "text",
        label: "Eingabebereich",
        value: "Test-Input2",
        warning: false
      },
      {
        id: "5",
        type: "check",
        label: "Kontrollkästchen",
        value: true,
        warning: false
      },
      {
        id: "6",
        type: "radio",
        label: "Optionsfelder",
        value: "Option B",
        warning: false
      }
    ],
    unit: reportBody.unit
  };
  const secondSaved = await requestJson<{
    report: {
      systemCheckReportId: string;
      checkId: string;
      checkLabel: string;
      network: unknown[];
      questionnaire: Array<{ id: string; value: string | boolean }>;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/syscheck-2/reports`,
    { method: "POST", body: secondReportBody }
  );
  assert.equal(secondSaved.status, 201);
  assert.equal(secondSaved.body.report.checkId, "syscheck-2");
  assert.equal(secondSaved.body.report.checkLabel, "System-Check-2");
  assert.deepEqual(secondSaved.body.report.network, []);
  assert.deepEqual(
    secondSaved.body.report.questionnaire.map(entry => ({
      id: entry.id,
      value: entry.value
    })),
    [
      { id: "2", value: "Test-Input1" },
      { id: "3", value: "Option A" },
      { id: "4", value: "Test-Input2" },
      { id: "5", value: true },
      { id: "6", value: "Option B" }
    ]
  );

  const anonymousSystemCheckAccess = await requestJson<{
    accessMode: string;
    authorizedScopes: unknown[];
  }>("/api/v1/system-check/access");
  assert.equal(anonymousSystemCheckAccess.status, 200);
  assert.equal(anonymousSystemCheckAccess.body.accessMode, "anonymous_key");
  assert.deepEqual(anonymousSystemCheckAccess.body.authorizedScopes, []);

  // An identical authored ID in another workspace is a distinct choice.
  // Its configuration is intentionally selection-only, not a Player fixture.
  const otherChoiceWorkspaceKey = "other-system-check-workspace";
  const otherChoiceWorkspace = await requestJson(`/api/v1/tenants/${tenantKey}/workspaces`, {
    method: "POST", body: { workspaceKey: otherChoiceWorkspaceKey, displayName: "Other Check Workspace" }
  });
  assert.equal(otherChoiceWorkspace.status, 201);
  const otherChoiceSource = await requestJson<{ sourcePackage: { sourcePackageId: string } }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${otherChoiceWorkspaceKey}/source-packages`, {
      method: "POST", body: { fileName: "SysCheck.xml", mediaType: "application/xml",
        sourceDocument: sourceDocument.replace(' unit="UNIT.SAMPLE"', '') }
    });
  assert.equal(otherChoiceSource.status, 201);
  const otherChoiceImport = await requestJson<{ importJob: { status: string } }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${otherChoiceWorkspaceKey}/import-jobs`, {
      method: "POST", body: { sourcePackageId: otherChoiceSource.body.sourcePackage.sourcePackageId }
    });
  assert.equal(otherChoiceImport.body.importJob.status, "completed");

  const anonymousChoices = await requestJson<{
    items: Array<{ tenantKey: string; workspaceKey: string; checkId: string; displayLabel: string; description: string }>;
  }>("/api/v1/system-check/choices");
  assert.equal(anonymousChoices.status, 200);
  const ownAnonymousChoices = anonymousChoices.body.items.filter(item => item.tenantKey === tenantKey && item.workspaceKey === workspaceKey);
  assert.equal(ownAnonymousChoices.length, 2);
  assert.ok(ownAnonymousChoices.some(item => item.checkId === "SYSCHECK.SAMPLE"));
  assert.equal(anonymousChoices.body.items.filter(item => item.tenantKey === tenantKey && item.checkId === "SYSCHECK.SAMPLE").length, 2);
  for (const item of anonymousChoices.body.items) {
    assert.deepEqual(Object.keys(item).sort(), ["checkId", "description", "displayLabel", "tenantKey", "workspaceKey"]);
  }
  const anonymousChoicesHead = await requestText("/api/v1/system-check/choices", { method: "HEAD" });
  assert.equal(anonymousChoicesHead.status, 200);
  assert.equal(anonymousChoicesHead.body, "");
  const invalidAnonymousChoiceCredential = await requestJson<{ error: string }>("/api/v1/system-check/choices", {
    headers: { authorization: "Bearer invalid-system-check-key" }
  });
  assert.equal(invalidAnonymousChoiceCredential.status, 401, "Invalid credentials must not silently fall back to public selection");

  const platformAdminBootstrap = await requestJson<{ error?: string }>(
    "/api/v1/admin/auth/bootstrap",
    {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    }
  );
  assert.ok(
    platformAdminBootstrap.status === 201 ||
      (platformAdminBootstrap.status === 409 &&
        platformAdminBootstrap.body.error ===
          "admin_bootstrap_already_completed")
  );
  const platformAdminSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "integration.admin",
        password: "integration-secret"
      }
    }
  );
  assert.equal(platformAdminSignIn.status, 200);
  const systemCheckAccount = await requestJson<{
    adminUser: { username: string };
    roleAssignments: Array<{ role: string }>;
  }>("/api/v1/admin/users", {
    method: "POST",
    headers: {
      authorization: `Bearer ${platformAdminSignIn.body.sessionToken}`
    },
    body: {
      username: "system.check.login",
      password: "system-check-login-secret",
      roleAssignments: [
        {
          role: "system_check",
          tenantKey,
          workspaceKey
        }
      ]
    }
  });
  assert.equal(systemCheckAccount.status, 201);
  assert.equal(systemCheckAccount.body.adminUser.username, "system.check.login");
  assert.equal(systemCheckAccount.body.roleAssignments[0]?.role, "system_check");
  const systemCheckSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "system.check.login",
        password: "system-check-login-secret"
      }
    }
  );
  assert.equal(systemCheckSignIn.status, 200);
  const secondSystemCheckSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: {
        username: "system.check.login",
        password: "system-check-login-secret"
      }
    }
  );
  assert.equal(secondSystemCheckSignIn.status, 200);
  assert.notEqual(
    secondSystemCheckSignIn.body.sessionToken,
    systemCheckSignIn.body.sessionToken
  );
  const protectedSystemCheckAccess = await requestJson<{
    accessMode: string;
    authorizedScopes: Array<{ tenantKey: string; workspaceKey: string }>;
  }>("/api/v1/system-check/access", {
    headers: {
      authorization: `Bearer ${systemCheckSignIn.body.sessionToken}`
    }
  });
  assert.equal(protectedSystemCheckAccess.status, 200);
  assert.equal(protectedSystemCheckAccess.body.accessMode, "login_required");
  assert.deepEqual(protectedSystemCheckAccess.body.authorizedScopes, [
    { tenantKey, workspaceKey }
  ]);
  const protectedChoices = await requestJson<{ items: typeof ownAnonymousChoices }>("/api/v1/system-check/choices", {
    headers: { authorization: `Bearer ${systemCheckSignIn.body.sessionToken}` }
  });
  assert.equal(protectedChoices.status, 200);
  assert.deepEqual(protectedChoices.body.items, ownAnonymousChoices);
  const deniedAnonymousChoices = await requestJson<{ error: string }>("/api/v1/system-check/choices");
  assert.equal(deniedAnonymousChoices.status, 401);
  assert.equal(deniedAnonymousChoices.body.error, "system_check_login_required");
  const deniedAdminChoices = await requestJson<{ error: string }>("/api/v1/system-check/choices", {
    headers: { authorization: `Bearer ${platformAdminSignIn.body.sessionToken}` }
  });
  assert.equal(deniedAdminChoices.status, 403);
  assert.equal(deniedAdminChoices.body.error, "admin_role_required");
  const deniedInvalidChoices = await requestJson<{ error: string }>("/api/v1/system-check/choices", {
    headers: { authorization: "Bearer invalid-system-check-key" }
  });
  assert.equal(deniedInvalidChoices.status, 401);
  const signedOutProtectedSystemCheckAccess = await requestJson<{
    accessMode: string;
    authorizedScopes: unknown[];
  }>("/api/v1/system-check/access");
  assert.equal(signedOutProtectedSystemCheckAccess.status, 200);
  assert.equal(
    signedOutProtectedSystemCheckAccess.body.accessMode,
    "login_required"
  );
  assert.deepEqual(
    signedOutProtectedSystemCheckAccess.body.authorizedScopes,
    []
  );
  const rejectedPlatformAdminAccess = await requestJson<{ error: string }>(
    "/api/v1/system-check/access",
    {
      headers: {
        authorization: `Bearer ${platformAdminSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(rejectedPlatformAdminAccess.status, 403);
  assert.equal(rejectedPlatformAdminAccess.body.error, "admin_role_required");
  const rejectedPlatformAdminReport = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/SYSCHECK.SAMPLE/reports`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${platformAdminSignIn.body.sessionToken}`
      },
      body: reportBody
    }
  );
  assert.equal(rejectedPlatformAdminReport.status, 403);
  assert.equal(rejectedPlatformAdminReport.body.error, "admin_role_required");
  const protectedSaved = await requestJson<{
    report: { systemCheckReportId: string; title: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/SYSCHECK.SAMPLE/reports`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${systemCheckSignIn.body.sessionToken}`
      },
      body: { ...reportBody, keyPhrase: undefined, title: "ignored title" }
    }
  );
  assert.equal(protectedSaved.status, 201);
  assert.equal(protectedSaved.body.report.title, "system.check.login");
  const rejectedCrossWorkspaceReport = await requestJson<{ error: string }>(
    "/api/v1/tenants/admin-directory-tenant/workspaces/admin-directory-workspace/system-checks/SYSCHECK.SAMPLE/reports",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${systemCheckSignIn.body.sessionToken}`
      },
      body: reportBody
    }
  );
  assert.equal(rejectedCrossWorkspaceReport.status, 403);
  assert.equal(rejectedCrossWorkspaceReport.body.error, "admin_role_required");
  const rejectedSystemCheckAdminRead = await requestJson<{ error: string }>(
    "/api/v1/admin/users",
    {
      headers: {
        authorization: `Bearer ${systemCheckSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(rejectedSystemCheckAdminRead.status, 403);
  assert.equal(rejectedSystemCheckAdminRead.body.error, "admin_role_required");

  const rejectedAnonymousKeyReport = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/SYSCHECK.SAMPLE/reports`,
    {
      method: "POST",
      body: { ...reportBody, keyPhrase: "SAVEME" }
    }
  );
  assert.equal(rejectedAnonymousKeyReport.status, 401);
  assert.equal(
    rejectedAnonymousKeyReport.body.error,
    "system_check_login_required"
  );

  const secondProtectedSaved = await requestJson<{
    report: { systemCheckReportId: string };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-checks/SYSCHECK.SAMPLE/reports`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${secondSystemCheckSignIn.body.sessionToken}`
      },
      body: {
        ...reportBody,
        title: "SECOND SYS-CHECK REPORT",
        keyPhrase: undefined,
        environment: [
          {
            id: "os",
            type: "environment",
            label: "Betriebssystem",
            value: "Linux",
            warning: false
          },
          {
            id: "browser",
            type: "environment",
            label: "Browser",
            value: "Firefox",
            warning: false
          }
        ],
        network: [
          {
            id: "nw-overall",
            type: "network",
            label: "Gesamtbewertung",
            value: "insufficient",
            warning: true
          }
        ]
      }
    }
  );
  assert.equal(secondProtectedSaved.status, 201);

  const reports = await requestJson<{
    items: Array<{ systemCheckReportId: string; checkId: string }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports?checkId=SYSCHECK.SAMPLE&limit=1`
  );
  assert.equal(reports.status, 200);
  assert.equal(reports.body.items.length, 1);
  assert.equal(
    reports.body.items[0]?.systemCheckReportId,
    secondProtectedSaved.body.report.systemCheckReportId
  );

  const statistics = await requestJson<{
    items: Array<{
      checkId: string;
      reportCount: number;
      operatingSystems: Array<{ value: string; count: number }>;
      browsers: Array<{ value: string; count: number }>;
      overallRatings: Array<{ value: string; count: number }>;
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports/statistics`
  );
  assert.equal(statistics.status, 200);
  assert.equal(statistics.body.items.length, 2);
  const primaryStatistics = statistics.body.items.find(
    item => item.checkId === "SYSCHECK.SAMPLE"
  );
  const secondStatistics = statistics.body.items.find(
    item => item.checkId.toUpperCase() === "SYSCHECK-2"
  );
  assert.ok(primaryStatistics);
  assert.ok(secondStatistics);
  assert.equal(primaryStatistics.reportCount, 3);
  assert.deepEqual(primaryStatistics.browsers, [
    { value: "Chrome", count: 2 },
    { value: "Firefox", count: 1 }
  ]);
  assert.deepEqual(primaryStatistics.operatingSystems, [
    { value: "unknown", count: 2 },
    { value: "Linux", count: 1 }
  ]);
  assert.deepEqual(primaryStatistics.overallRatings, [
    { value: "good", count: 2 },
    { value: "insufficient", count: 1 }
  ]);
  assert.equal(secondStatistics.reportCount, 1);
  assert.deepEqual(secondStatistics.overallRatings, [
    { value: "unknown", count: 1 }
  ]);

  const csv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/system-check-reports.csv?checkId=SYSCHECK.SAMPLE`
  );
  assert.equal(csv.status, 200);
  assert.equal(csv.contentType, "text/csv; charset=utf-8");
  assert.match(
    csv.body,
    /^"Titel";"SysCheck-Id";"SysCheck";"Responses";"DatumTS";"Datum";"FileName";"Betriebssystem";"Browser";"Gesamtbewertung";"Eingabefeld";"loading time"/
  );
  assert.match(csv.body, /"SAMPLE SYS-CHECK REPORT";"SYSCHECK\.SAMPLE"/);
  const negotiatedSystemCheckPath = `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/system-check-reports?checkId=SYSCHECK.SAMPLE`;
  const fixedJson = await requestText(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/system-check-reports.json?checkId=SYSCHECK.SAMPLE`);
  assert.equal(csv.cacheControl, "private, no-store");
  assert.equal(fixedJson.cacheControl, "private, no-store");
  for (const accept of ["application/json; charset=utf-8, text/csv", "*/*", "application/xml"]) {
    const negotiated = await requestText(negotiatedSystemCheckPath, { headers: { accept } });
    assert.equal(negotiated.status, 200);
    assert.match(negotiated.contentType ?? "", /^application\/json/);
    assert.equal(negotiated.cacheControl, "private, no-store");
    assert.equal(negotiated.body, fixedJson.body);
  }
  for (const accept of [" TEXT/CSV ;charset=UTF-8, application/json", "application/xml, text/csv"]) {
    const negotiated = await requestText(negotiatedSystemCheckPath, { headers: { accept } });
    assert.equal(negotiated.status, 200);
    assert.match(negotiated.contentType ?? "", /^text\/csv/);
    assert.equal(negotiated.cacheControl, "private, no-store");
    assert.equal(negotiated.body, csv.body);
  }

  const rejectedDeletion = await requestJson<{ error: string }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`,
    {
      method: "DELETE",
      body: { checkIds: ["SYSCHECK.SAMPLE"], confirmation: "wrong" }
    }
  );
  assert.equal(rejectedDeletion.status, 400);
  assert.equal(
    rejectedDeletion.body.error,
    "system_check_report_delete_confirmation_mismatch"
  );

  const deleted = await requestJson<{
    deletion: { deletedCount: number; deletedReportIds: string[] };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`,
    {
      method: "DELETE",
      body: {
        checkIds: ["SYSCHECK.SAMPLE"],
        confirmation: workspaceKey
      }
    }
  );
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.deletion.deletedCount, 3);
  assert.deepEqual(
    deleted.body.deletion.deletedReportIds.sort(),
    [
      protectedSaved.body.report.systemCheckReportId,
      saved.body.report.systemCheckReportId,
      secondProtectedSaved.body.report.systemCheckReportId
    ].sort()
  );

  const reportsAfterDeletion = await requestJson<{
    items: Array<{ systemCheckReportId: string; checkId: string }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`
  );
  assert.equal(reportsAfterDeletion.status, 200);
  assert.deepEqual(
    reportsAfterDeletion.body.items.map(item => ({
      systemCheckReportId: item.systemCheckReportId,
      checkId: item.checkId
    })),
    [
      {
        systemCheckReportId: secondSaved.body.report.systemCheckReportId,
        checkId: "syscheck-2"
      }
    ]
  );

  const deletionAudit = await requestJson<{
    items: Array<{ activityEvent: { details: { deletedCount: number } } }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/activity-events?eventType=system_check_reports_deleted`
  );
  assert.equal(deletionAudit.status, 200);
  assert.equal(deletionAudit.body.items[0]?.activityEvent.details.deletedCount, 3);

  const secondDeleted = await requestJson<{
    deletion: { deletedCount: number; deletedReportIds: string[] };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`,
    {
      method: "DELETE",
      body: { checkIds: ["syscheck-2"], confirmation: workspaceKey }
    }
  );
  assert.equal(secondDeleted.status, 200);
  assert.equal(secondDeleted.body.deletion.deletedCount, 1);
  assert.deepEqual(secondDeleted.body.deletion.deletedReportIds, [
    secondSaved.body.report.systemCheckReportId
  ]);
  const reportsAfterAllDeletions = await requestJson<{ items: unknown[] }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`
  );
  assert.deepEqual(reportsAfterAllDeletions.body.items, []);

  type LegacyReportEntry = {
    id: string;
    type: string;
    label: string;
    value: string | number | boolean | null;
    warning: boolean;
  };
  const legacyReport = JSON.parse(
    readFileSync(
      resolve(
        originalTestcenterCorpusRoot,
        "system-checks/SysCheck-Report.json"
      ),
      "utf8"
    )
  ) as {
    date: string;
    checkId: string;
    checkLabel: string;
    title: string;
    responses: unknown;
    environment: LegacyReportEntry[];
    network: LegacyReportEntry[];
    questionnaire: LegacyReportEntry[];
    unit: LegacyReportEntry[];
  };
  const importedDeprecatedReport = await requestJson<{
    report: {
      systemCheckReportId: string;
      checkId: string;
      environment: LegacyReportEntry[];
      network: LegacyReportEntry[];
      questionnaire: LegacyReportEntry[];
      unit: LegacyReportEntry[];
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports/import`,
    {
      method: "POST",
      body: {
        fileName: "DEPRECATED_SYSCHECK-REPORT.JSON",
        report: {
          date: legacyReport.date,
          checkId: "SYSCHECK-2",
          checkLabel: "Deprecated section report",
          title: "DEPRECATED SYS-CHECK REPORT",
          responses: "",
          envData: legacyReport.environment,
          netData: legacyReport.network,
          questData: legacyReport.questionnaire,
          unitData: legacyReport.unit
        }
      }
    }
  );
  assert.equal(importedDeprecatedReport.status, 201);
  assert.equal(importedDeprecatedReport.body.report.checkId, "SYSCHECK-2");
  assert.deepEqual(
    importedDeprecatedReport.body.report.environment,
    legacyReport.environment
  );
  assert.deepEqual(
    importedDeprecatedReport.body.report.network,
    legacyReport.network
  );
  assert.deepEqual(
    importedDeprecatedReport.body.report.questionnaire,
    legacyReport.questionnaire
  );
  assert.deepEqual(
    importedDeprecatedReport.body.report.unit,
    legacyReport.unit
  );
  const removedDeprecatedReport = await requestJson<{
    deletion: { deletedCount: number };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`,
    {
      method: "DELETE",
      body: { checkIds: ["syscheck-2"], confirmation: workspaceKey }
    }
  );
  assert.equal(removedDeprecatedReport.body.deletion.deletedCount, 1);

  const importedLegacyReport = await requestJson<{
    disposition: "imported" | "already_imported";
    report: {
      systemCheckReportId: string;
      originalFileName: string;
      fileModifiedAt: string;
      sourceDate: string;
      createdAt: string;
      checkLabel: string;
      environment: LegacyReportEntry[];
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports/import`,
    {
      method: "POST",
      body: {
        fileName: "SAMPLE_SYSCHECK-REPORT.JSON",
        modifiedAt: "2021-07-29T08:00:00.000Z",
        report: legacyReport
      }
    }
  );
  assert.equal(importedLegacyReport.status, 201);
  assert.equal(importedLegacyReport.body.disposition, "imported");
  assert.equal(
    importedLegacyReport.body.report.originalFileName,
    "SAMPLE_SYSCHECK-REPORT.JSON"
  );
  assert.equal(
    importedLegacyReport.body.report.fileModifiedAt,
    "2021-07-29T08:00:00.000Z"
  );
  assert.equal(importedLegacyReport.body.report.sourceDate, legacyReport.date);
  assert.equal(
    importedLegacyReport.body.report.createdAt,
    "2020-02-17T12:01:31.000Z"
  );
  assert.equal(
    importedLegacyReport.body.report.checkLabel,
    "An example SysCheck definition"
  );
  assert.deepEqual(
    importedLegacyReport.body.report.environment,
    legacyReport.environment
  );

  const repeatedLegacyReport = await requestJson<{
    disposition: "imported" | "already_imported";
    report: {
      systemCheckReportId: string;
      fileModifiedAt: string;
    };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports/import`,
    {
      method: "POST",
      body: {
        fileName: "SAMPLE_SYSCHECK-REPORT.JSON",
        modifiedAt: "2026-08-08T08:00:00.000Z",
        report: legacyReport
      }
    }
  );
  assert.equal(repeatedLegacyReport.status, 200);
  assert.equal(repeatedLegacyReport.body.disposition, "already_imported");
  assert.equal(
    repeatedLegacyReport.body.report.systemCheckReportId,
    importedLegacyReport.body.report.systemCheckReportId
  );
  assert.equal(
    repeatedLegacyReport.body.report.fileModifiedAt,
    "2021-07-29T08:00:00.000Z"
  );

  const reportsAfterRepeatedImport = await requestJson<{
    items: Array<{ systemCheckReportId: string }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports?checkId=SYSCHECK.SAMPLE`
  );
  assert.deepEqual(
    reportsAfterRepeatedImport.body.items.map(item => item.systemCheckReportId),
    [importedLegacyReport.body.report.systemCheckReportId]
  );

  const legacyCsv = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/system-check-reports.csv?checkId=SYSCHECK.SAMPLE`
  );
  assert.equal(legacyCsv.status, 200);
  const quoteLegacyCsvCell = (value: unknown): string => {
    const text =
      typeof value === "boolean" ? (value ? "1" : "") : String(value ?? "");
    return `"${text.replace(/"/g, '""')}"`;
  };
  const legacyEntries = [
    ...legacyReport.environment,
    ...legacyReport.network,
    ...legacyReport.questionnaire,
    ...legacyReport.unit
  ];
  const expectedLegacyHeaders = [
    "Titel",
    "SysCheck-Id",
    "SysCheck",
    "Responses",
    "DatumTS",
    "Datum",
    "FileName",
    ...legacyEntries.map(entry => entry.label)
  ];
  const expectedLegacyValues = [
    legacyReport.title,
    legacyReport.checkId,
    legacyReport.checkLabel,
    "",
    "1627545600",
    "2021-07-29 10:00:00",
    "SAMPLE_SYSCHECK-REPORT.JSON",
    ...legacyEntries.map(entry => entry.value)
  ];
  assert.equal(
    legacyCsv.body,
    `${expectedLegacyHeaders.map(quoteLegacyCsvCell).join(";")}\n${expectedLegacyValues
      .map(quoteLegacyCsvCell)
      .join(";")}`
  );

  const legacyJson = await requestText(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/exports/system-check-reports.json?checkId=SYSCHECK.SAMPLE`
  );
  assert.equal(legacyJson.status, 200);
  assert.equal(legacyJson.contentType, "application/json; charset=utf-8");
  const exportedLegacyReports = JSON.parse(legacyJson.body) as Array<{
    date: string;
    checkId: string;
    checkLabel: string;
    title: string;
    environment: LegacyReportEntry[];
    fileData: Array<{ id: string; label: string; value: string }>;
  }>;
  assert.equal(exportedLegacyReports.length, 1);
  assert.deepEqual(exportedLegacyReports[0], {
    ...legacyReport,
    fileData: [
      { id: "date", label: "DatumTS", value: "1627545600" },
      { id: "datestr", label: "Datum", value: "2021-07-29 10:00:00" },
      {
        id: "filename",
        label: "FileName",
        value: "SAMPLE_SYSCHECK-REPORT.JSON"
      }
    ]
  });

  const removedLegacyReport = await requestJson<{
    deletion: { deletedCount: number; deletedReportIds: string[] };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/system-check-reports`,
    {
      method: "DELETE",
      body: { checkIds: [legacyReport.checkId], confirmation: workspaceKey }
    }
  );
  assert.equal(removedLegacyReport.body.deletion.deletedCount, 1);
  assert.deepEqual(removedLegacyReport.body.deletion.deletedReportIds, [
    importedLegacyReport.body.report.systemCheckReportId
  ]);
}
