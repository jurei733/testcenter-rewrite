import type { TestRun } from "@testcenter-rewrite-app/domain";
import { optionalArray, optionalObject, readJsonValue, type JsonReader } from "./json-columns.js";

type RunColumns = {
  readJson: JsonReader;
  readFlag: (value: unknown) => boolean;
};

export const integerFlag = (value: unknown) => Number(value ?? 0) === 1;
export const booleanFlag = (value: unknown) => value === true || String(value ?? "false") === "true";

function keyList(value: unknown): string[] {
  return optionalArray(value).filter((key): key is string => typeof key === "string");
}

function responseTimestamps(value: unknown): Pick<TestRun, "unitResponseFieldTimestamps"> {
  const fields = JSON.parse(String(value ?? "{}")) as NonNullable<TestRun["unitResponseFieldTimestamps"]>;
  return Object.keys(fields).length > 0 ? { unitResponseFieldTimestamps: fields } : {};
}

function parameterTimestamps(value: unknown): Pick<TestRun, "sharedParameterTimestamps"> {
  const fields = JSON.parse(String(value ?? "{}")) as NonNullable<TestRun["sharedParameterTimestamps"]>;
  return Object.keys(fields).length > 0 ? { sharedParameterTimestamps: fields } : {};
}

export function testRunFromRow(
  row: Record<string, unknown> | undefined,
  { readJson, readFlag }: RunColumns
): TestRun | null {
  if (!row) return null;
  return {
    ...(row.controller_entry_json == null ? {} : {
      controllerEntry: readJson(row.controller_entry_json) as TestRun["controllerEntry"]
    }),
    ...(row.original_test_state_json == null ? {} : {
      originalTestState: JSON.parse(String(row.original_test_state_json)) as NonNullable<TestRun["originalTestState"]>
    }),
    ...(row.original_result_state_json == null ? {} : {
      originalResultState: readJsonValue(row.original_result_state_json) as TestRun["originalResultState"]
    }),
    ...(row.state_revision == null ? {} : { stateRevision: Number(row.state_revision) }),
    ...(row.controller_dispatches_json == null ? {} : {
      controllerDispatches: readJson(row.controller_dispatches_json) as TestRun["controllerDispatches"]
    }),
    testRunId: String(row.test_run_id),
    participantSessionId: String(row.participant_session_id),
    tenantId: String(row.tenant_id),
    workspaceId: String(row.workspace_id),
    contentReleaseId: String(row.content_release_id),
    bookletKey: String(row.booklet_key),
    executionMode: row.execution_mode == null ? undefined : String(row.execution_mode) as TestRun["executionMode"],
    bookletAssignmentKey: row.booklet_assignment_key == null ? String(row.booklet_key) : String(row.booklet_assignment_key),
    status: row.status as TestRun["status"],
    pauseSource: row.pause_source === "monitor" || row.pause_source === "participant" ? row.pause_source : undefined,
    locked: readFlag(row.locked),
    currentUnitKey: row.current_unit_key == null ? null : String(row.current_unit_key),
    unitResponses: JSON.parse(String(row.unit_responses_json ?? "{}")) as Record<string, string>,
    ...responseTimestamps(row.response_field_timestamps_json),
    ...(row.response_part_types_json == null ? {} : {
      unitResponsePartTypes: JSON.parse(String(row.response_part_types_json)) as NonNullable<TestRun["unitResponsePartTypes"]>
    }),
    ...parameterTimestamps(row.shared_parameter_timestamps_json),
    sharedParameters: optionalArray(row.shared_parameters_json, readJson) as NonNullable<TestRun["sharedParameters"]>,
    presetBookletStates: optionalObject(row.preset_booklet_states_json) as NonNullable<TestRun["presetBookletStates"]>,
    bookletStates: optionalObject(row.booklet_states_json) as NonNullable<TestRun["bookletStates"]>,
    bookletStateOverrides: optionalObject(row.booklet_state_overrides_json) as NonNullable<TestRun["bookletStateOverrides"]>,
    unlockedTestletKeys: keyList(row.unlocked_testlet_keys_json),
    monitorNavigationUnlocked: readFlag(row.monitor_navigation_unlocked),
    testletTimers: optionalObject(row.testlet_timers_json) as NonNullable<TestRun["testletTimers"]>,
    lockedTestletKeys: keyList(row.locked_testlet_keys_json),
    lockedUnitKeys: keyList(row.locked_unit_keys_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    completedAt: row.completed_at == null ? null : String(row.completed_at)
  };
}
