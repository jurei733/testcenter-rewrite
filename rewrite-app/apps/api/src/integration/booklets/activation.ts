import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { originalTestcenterCorpusRoot } from "../fixtures/corpus.js";
import type { BookletWorkspace } from "./workspace.js";
import type { BookletReleases } from "./releases.js";

export async function checkActivationAndRoster(
  workspace: BookletWorkspace,
  { releaseIdsByBookletKey }: BookletReleases
): Promise<void> {
  const { corpus, tenantKey, workspaceKey, requestJson } = workspace;
  const primaryReleaseId = releaseIdsByBookletKey.get("BOOKLET.SAMPLE-1");
  assert.ok(primaryReleaseId);
  const activation = await requestJson(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/content-releases/${primaryReleaseId}/activate`,
    { method: "POST", body: {} }
  );
  assert.equal(activation.status, 200);

  const rosterImport = await requestJson<{
    importedCount: number;
    items: Array<{ loginKey: string }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: {
      rosterText: readFileSync(
        resolve(originalTestcenterCorpusRoot, corpus.roster.fixture),
        "utf8"
      )
    }
  });
  assert.equal(rosterImport.status, 201);
  assert.equal(
    rosterImport.body.importedCount,
    corpus.roster.participantLoginKeys.length
  );
  assert.deepEqual(
    rosterImport.body.items.map(item => item.loginKey),
    [...corpus.roster.participantLoginKeys].sort()
  );

  const legacyRoster = corpus.legacyRosters[0]!;
  const legacyRosterXml = readFileSync(
    resolve(originalTestcenterCorpusRoot, legacyRoster.fixture),
    "utf8"
  );
  const legacyRosterImport = await requestJson<{
    importedCount: number;
    updatedCount: number;
    items: Array<{ loginKey: string }>;
    operationalLoginCandidates: Array<{ loginKey: string }>;
  }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
    method: "POST",
    body: { rosterText: legacyRosterXml }
  });
  assert.equal(legacyRosterImport.status, 201);
  assert.equal(legacyRosterImport.body.importedCount, 0);
  assert.equal(
    legacyRosterImport.body.updatedCount,
    legacyRoster.participantLoginKeys.length
  );
  assert.deepEqual(
    legacyRosterImport.body.items.map(item => item.loginKey),
    [...legacyRoster.participantLoginKeys].sort()
  );
  assert.deepEqual(
    legacyRosterImport.body.operationalLoginCandidates.map(item => item.loginKey),
    legacyRoster.operationalLoginKeys
  );

  const schema154RosterImport = await requestJson<{
    importedCount: number;
    updatedCount: number;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText: readFileSync(
          resolve(originalTestcenterCorpusRoot, corpus.roster.fixture),
          "utf8"
        ).replace(
          "/17.6.0/definitions/vo_Testtakers.xsd",
          "/15.4.0/definitions/vo_Testtakers.xsd"
        )
      }
    }
  );
  assert.equal(schema154RosterImport.status, 201);
  assert.equal(schema154RosterImport.body.importedCount, 0);
  assert.equal(
    schema154RosterImport.body.updatedCount,
    corpus.roster.participantLoginKeys.length
  );

  const operationalLogin = await requestJson<{ error: string }>(
    "/api/v1/participant/auth/sign-in",
    {
      method: "POST",
      body: {
        tenantKey,
        workspaceKey,
        loginKey: corpus.roster.excludedOperationalLoginKeys[0],
        password: "user123"
      }
    }
  );
  // An imported operational identity is explicitly forbidden from canonical
  // participant access; it is not an unknown participant credential.
  assert.equal(operationalLogin.status, 403);
  assert.equal(operationalLogin.body.error, "participant_operational_identity_forbidden");

  const participantLogin = await requestJson<{
    participantSession: {
      loginKey: string;
      groupKey: string;
      participantCode: string | null;
    };
  }>("/api/v1/participant/auth/sign-in", {
    method: "POST",
    body: {
      tenantKey,
      workspaceKey,
      loginKey: "test",
      password: "user123",
      participantCode: "xxx"
    }
  });
  assert.equal(participantLogin.status, 200);
  assert.equal(participantLogin.body.participantSession.loginKey, "test");
  assert.equal(participantLogin.body.participantSession.groupKey, "sample_group");
  assert.equal(participantLogin.body.participantSession.participantCode, "xxx");
}
