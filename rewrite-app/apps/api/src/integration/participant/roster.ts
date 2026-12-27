import assert from "node:assert/strict";
import type { IntegrationHttp } from "../http.js";

export async function checkOperationalRoster(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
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
}

export async function checkCanonicalRosterJson(
  { requestJson }: Pick<IntegrationHttp, "requestJson">
): Promise<void> {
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
}

export async function checkRosterLifecycle(
  { baseUrl, requestJson }: Pick<IntegrationHttp, "baseUrl" | "requestJson">
): Promise<void> {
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
}
