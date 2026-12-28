import assert from "node:assert/strict";
import { historicalRosterXml } from "./roster-facets.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { applicationAssetPngBytes, applicationAssetWebpBytes } from "../fixtures/assets.js";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";

export async function checkHistoricalRosterAndAssets(workspace: BookletWorkspace) {
  const { corpus, tenantKey, workspaceKey, baseUrl, requestJson } = workspace;
  const validRosterXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, corpus.roster.fixture),
    "utf8"
  );
  const currentRosterXml = validRosterXml.replace(
    "https://raw.githubusercontent.com/iqb-berlin/testcenter/17.6.0/definitions/vo_Testtakers.xsd",
    "https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0/definitions/vo_Testtakers.xsd"
  );
  for (const historicalRosterCase of [
    {
      label: "monitor-study at schema 14.7",
      schemaVersion: "14.7.0",
      groupId: "schema-14-7",
      loginName: "study-monitor-14-7",
      mode: "monitor-study"
    },
    {
      label: "run-simulation at schema 15.1",
      schemaVersion: "15.1.0",
      groupId: "schema-15-1-simulation",
      loginName: "simulation-15-1",
      mode: "run-simulation",
      bookletId: "BOOKLET.SAMPLE-1"
    },
    {
      label: "unrestricted login and custom-text ids at schema 15.1",
      schemaVersion: "15.1.0",
      groupId: "schema-15-1-string-ids",
      loginName: "1login",
      mode: "monitor-group",
      customTextKey: "1login"
    },
    {
      label: "sys-check-login at schema 15.2",
      schemaVersion: "15.2.0",
      groupId: "schema-15-2",
      loginName: "system-check-15-2",
      mode: "sys-check-login"
    }
  ] as const) {
    const historicalRoster = await requestJson<{
      items: Array<{ loginKey: string }>;
      operationalLoginCandidates: Array<{ loginKey: string }>;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
      method: "POST",
      body: {
        rosterText: historicalRosterXml(historicalRosterCase)
      }
    });
    assert.equal(historicalRoster.status, 201, historicalRosterCase.label);
    assert.ok(
      [
        ...historicalRoster.body.items,
        ...historicalRoster.body.operationalLoginCandidates
      ].some(item => item.loginKey === historicalRosterCase.loginName),
      historicalRosterCase.label
    );
  }
  const numericBooleanRoster = await requestJson<{
    operationalLoginCandidates: Array<{
      loginKey: string;
      monitorProfiles: Array<{
        profileId: string;
        filters: Array<{ not: boolean }>;
      }>;
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: validRosterXml.replace(
        'field="bookletLabel"',
        'field="bookletLabel" not="1"'
      )
    }
  });
  assert.equal(numericBooleanRoster.status, 201);
  assert.equal(
    numericBooleanRoster.body.operationalLoginCandidates
      .find(candidate => candidate.loginKey === "test-group-monitor-2")
      ?.monitorProfiles.find(profile => profile.profileId === "small")
      ?.filters[0]?.not,
    true
  );
  const assetAssignmentsRosterText = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Testtakers xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-testtaker-xml/18.0/definitions/vo_Testtakers.xsd">',
    "  <Metadata><Description>Asset assignments</Description></Metadata>",
    '  <Group id="asset-group" label="Asset Group">',
    '    <AssetAssignments><Asset slot="logo">school.png</Asset></AssetAssignments>',
    '    <Login mode="run-hot-return" name="asset-participant">',
    '      <Booklet>BOOKLET.SAMPLE-1</Booklet>',
    '      <AssetAssignments><Asset slot="starterCompanion">start.webp</Asset></AssetAssignments>',
    "      <ViewSettings>",
    "        <theme>Primar</theme>",
    "        <codeInput><type>keypad-numbers</type><length>+4</length></codeInput>",
    "        <monitorBookletVisibility>hidden</monitorBookletVisibility>",
    "      </ViewSettings>",
    "    </Login>",
    "  </Group>",
    "</Testtakers>"
  ].join("\n");
  const missingAssetAssignmentsRoster = await requestJson<{
    error: string;
    details: { missingAssetNames: string[] };
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: { rosterText: assetAssignmentsRosterText }
    }
  );
  assert.equal(missingAssetAssignmentsRoster.status, 400);
  assert.equal(
    missingAssetAssignmentsRoster.body.error,
    "participant_roster_asset_missing"
  );
  assert.deepEqual(missingAssetAssignmentsRoster.body.details.missingAssetNames, [
    "school.png",
    "start.webp"
  ]);
  let assetAdminSignIn = await requestJson<{ sessionToken: string }>(
    "/api/v1/admin/auth/sign-in",
    {
      method: "POST",
      body: { username: "integration.admin", password: "integration-secret" }
    }
  );
  if (assetAdminSignIn.status === 401) {
    const bootstrap = await requestJson("/api/v1/admin/auth/bootstrap", {
      method: "POST",
      body: {
        username: "integration.admin",
        displayName: "Integration Admin",
        password: "integration-secret"
      }
    });
    assert.equal(bootstrap.status, 201);
    assetAdminSignIn = await requestJson<{ sessionToken: string }>(
      "/api/v1/admin/auth/sign-in",
      {
        method: "POST",
        body: { username: "integration.admin", password: "integration-secret" }
      }
    );
  }
  assert.equal(assetAdminSignIn.status, 200);
  for (const asset of [
    {
      originalName: "school.png",
      mediaType: "image/png",
      dataBase64: applicationAssetPngBytes.toString("base64")
    },
    {
      originalName: "start.webp",
      mediaType: "image/webp",
      dataBase64: applicationAssetWebpBytes.toString("base64")
    }
  ]) {
    const upload = await requestJson<{
      applicationAsset: { applicationAssetId: string; originalName: string };
    }>("/api/v1/admin/application-assets", {
      method: "POST",
      headers: { authorization: `Bearer ${assetAdminSignIn.body.sessionToken}` },
      body: asset
    });
    assert.equal(upload.status, 201);
    assert.equal(upload.body.applicationAsset.originalName, asset.originalName);
  }
  const applicationAssets = await requestJson<{
    items: Array<{
      applicationAssetId: string;
      originalName: string;
      dataBase64?: string;
    }>;
  }>("/api/v1/admin/application-assets", {
    headers: { authorization: `Bearer ${assetAdminSignIn.body.sessionToken}` }
  });
  assert.equal(applicationAssets.status, 200);
  assert.equal(
    applicationAssets.body.items.some(item => "dataBase64" in item),
    false
  );
  const schoolAsset = applicationAssets.body.items.find(
    item => item.originalName === "school.png"
  );
  assert.ok(schoolAsset);
  const schoolAssetDownload = await fetch(
    `${baseUrl}/api/v1/system/application-assets?applicationAssetId=${encodeURIComponent(schoolAsset.applicationAssetId)}`
  );
  assert.equal(schoolAssetDownload.status, 200);
  assert.equal(schoolAssetDownload.headers.get("content-type"), "image/png");
  assert.equal(schoolAssetDownload.headers.get("cache-control"), "public, max-age=300");
  assert.deepEqual(
    Buffer.from(await schoolAssetDownload.arrayBuffer()),
    applicationAssetPngBytes
  );
  const assetAssignmentsRoster = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: { rosterText: assetAssignmentsRosterText }
    }
  );
  assert.equal(assetAssignmentsRoster.status, 201);
  const persistedAssetAssignments = await requestJson<{
    items: Array<{
      loginKey: string;
      assetAssignments?: Record<string, string>;
      viewSettings?: {
        theme?: string;
        codeInput?: { type: string; length?: number };
      };
    }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`);
  assert.deepEqual(
    persistedAssetAssignments.body.items.find(
      item => item.loginKey === "asset-participant"
    )?.assetAssignments,
    {
      logo: "school.png",
      starterCompanion: "start.webp"
    }
  );
  assert.deepEqual(
    persistedAssetAssignments.body.items.find(
      item => item.loginKey === "asset-participant"
    )?.viewSettings,
    {
      theme: "Primar",
      codeInput: { type: "keypad-numbers", length: 4 },
      monitorBookletVisibility: "hidden"
    }
  );
  const assignedRosterAssetDeletion = await requestJson<{
    error: string;
    details: {
      rosterReferenceCount: number;
      rosterReferences: Array<{
        loginKey: string;
        source: string;
        slots: string[];
      }>;
    };
  }>(
    `/api/v1/admin/application-assets?applicationAssetId=${encodeURIComponent(schoolAsset.applicationAssetId)}`,
    {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${assetAdminSignIn.body.sessionToken}`
      }
    }
  );
  assert.equal(assignedRosterAssetDeletion.status, 409);
  assert.equal(
    assignedRosterAssetDeletion.body.error,
    "application_asset_in_use"
  );
  assert.equal(
    assignedRosterAssetDeletion.body.details.rosterReferenceCount >= 1,
    true
  );
  assert.equal(
    assignedRosterAssetDeletion.body.details.rosterReferences.some(
      reference =>
        reference.loginKey === "asset-participant" &&
        reference.source === "participant" &&
        reference.slots.includes("logo")
    ),
    true
  );

  return { validRosterXml, currentRosterXml };
}

export type RosterExamples = Awaited<ReturnType<typeof checkHistoricalRosterAndAssets>>;
