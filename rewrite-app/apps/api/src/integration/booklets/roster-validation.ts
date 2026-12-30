import assert from "node:assert/strict";
import { makeInvalidRosterFacetCases } from "./roster-facets.js";
import type { BookletWorkspace } from "./workspace.js";
import type { RosterExamples } from "./roster.js";

export async function checkRosterValidation(
  workspace: BookletWorkspace,
  { validRosterXml, currentRosterXml }: RosterExamples
): Promise<void> {
  const { tenantKey, workspaceKey, requestJson } = workspace;
  const invalidRosterFacetCases = makeInvalidRosterFacetCases({
    validRosterXml,
    currentRosterXml
  });
  for (const rosterFacetCase of invalidRosterFacetCases) {
    const invalidRoster = await requestJson<{
      error: string;
      details: { diagnostics: Array<{ code: string }> };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`, {
      method: "POST",
      body: { rosterText: rosterFacetCase.rosterText }
    });
    assert.equal(invalidRoster.status, 400, rosterFacetCase.label);
    assert.equal(
      invalidRoster.body.error,
      "participant_roster_xml_invalid",
      rosterFacetCase.label
    );
    assert.ok(
      invalidRoster.body.details.diagnostics.some(
        diagnostic => diagnostic.code === rosterFacetCase.diagnosticCode
      ),
      rosterFacetCase.label
    );
    if (rosterFacetCase.forbiddenDiagnosticCode) {
      assert.ok(
        invalidRoster.body.details.diagnostics.every(
          diagnostic => diagnostic.code !== rosterFacetCase.forbiddenDiagnosticCode
        ),
        rosterFacetCase.label
      );
    }
  }

  for (const relativeLifetimeCase of [
    { lexicalValue: "+45", expectedMinutes: 45 },
    { lexicalValue: "0", expectedMinutes: null },
    { lexicalValue: "-15", expectedMinutes: null }
  ]) {
    const roster = await requestJson<{
      items: Array<{ loginKey: string; validForMinutes: number | null }>;
    }>(
      `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
      {
        method: "POST",
        body: {
          rosterText: validRosterXml.replace(
            'validFor="45"',
            `validFor="${relativeLifetimeCase.lexicalValue}"`
          )
        }
      }
    );
    assert.equal(
      roster.status,
      201,
      `validFor=${relativeLifetimeCase.lexicalValue}`
    );
    assert.equal(
      roster.body.items.find(item => item.loginKey === "test-trial")
        ?.validForMinutes ?? null,
      relativeLifetimeCase.expectedMinutes,
      `validFor=${relativeLifetimeCase.lexicalValue}`
    );
  }

  const operationalOnlyRoster = await requestJson<{
    importedCount: number;
    updatedCount: number;
    operationalLoginCandidates: Array<{
      loginKey: string;
      loginMode: string;
      groupKey: string | null;
      groupLabel?: string | null;
      passwordRequired: boolean;
      profileIds: string[];
      monitorProfiles: unknown[];
      customTexts: Record<string, string>;
      unresolvedProfileIds: string[];
    }>;
  }>(
    `/api/v1/tenants/${tenantKey}/workspaces/${workspaceKey}/participant-roster`,
    {
      method: "POST",
      body: {
        rosterText:
          '<Testtakers><Group id="operators"><Login mode="monitor-study" name="study-monitor" /></Group></Testtakers>'
      }
    }
  );
  assert.equal(operationalOnlyRoster.status, 201);
  assert.equal(operationalOnlyRoster.body.importedCount, 0);
  assert.equal(operationalOnlyRoster.body.updatedCount, 0);
  assert.deepEqual(
    operationalOnlyRoster.body.operationalLoginCandidates,
    [
      {
        loginKey: "study-monitor",
        loginMode: "monitor-study",
        groupKey: "operators",
        passwordRequired: false,
        profileIds: [],
        monitorProfiles: [],
        monitorBookletVisibility: "visible",
        customTexts: {},
        unresolvedProfileIds: []
      }
    ]
  );
}
