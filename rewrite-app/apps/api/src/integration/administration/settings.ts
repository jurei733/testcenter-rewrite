import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AdminSignInResponse, CreateAdminUserResponse } from "@testcenter-rewrite-app/contracts";
import { applicationAssetPngBytes } from "../fixtures/assets.js";
import { createZipBase64 } from "../fixtures/zip.js";
import type { IntegrationHttp } from "../http.js";
import { createIsolatedServer, closeServer } from "../servers.js";
import { ISO_DATE_REGEX } from "../fixtures/dates.js";

export async function checkApplicationSettings(
  { baseUrl, requestJson, completeRequiredAdminPasswordChangeAt }: Pick<IntegrationHttp, "baseUrl" | "requestJson" | "completeRequiredAdminPasswordChangeAt">
): Promise<void> {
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
}

export async function checkParticipantCustomTexts(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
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
}

export async function checkProtectedCustomTexts(
  { requestJsonAt }: Pick<IntegrationHttp, "requestJsonAt">
): Promise<void> {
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
}
