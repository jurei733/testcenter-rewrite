import type { ParticipantRosterEntry } from "@testcenter-rewrite-app/domain";
import { readOriginalAssetAssignmentLayers } from "@testcenter-rewrite-app/application";
import { optionalArray, optionalObject, stringMap, type JsonReader } from "./json-columns.js";

export function rosterEntryFromRow(
  row: Record<string, unknown> | undefined,
  readSettings: JsonReader
): ParticipantRosterEntry | null {
  if (!row) return null;
  const parsedBookletKeys = [...new Set(optionalArray(row.booklet_keys_json)
    .filter((key): key is string => typeof key === "string" && Boolean(key.trim())))];
  const bookletStatePresets = optionalObject(row.booklet_state_presets_json) as
    NonNullable<ParticipantRosterEntry["bookletStatePresets"]>;
  const bookletAssignments = optionalArray(row.booklet_assignments_json) as
    NonNullable<ParticipantRosterEntry["bookletAssignments"]>;
  const customTexts = stringMap(row.custom_texts_json, readSettings);
  const viewSettings = optionalObject(row.view_settings_json, readSettings) as
    NonNullable<ParticipantRosterEntry["viewSettings"]>;
  const assetAssignments = stringMap(row.asset_assignments_json, readSettings);
  return {
    participantRosterEntryId: String(row.participant_roster_entry_id),
    tenantId: String(row.tenant_id),
    workspaceId: String(row.workspace_id),
    loginKey: String(row.login_key),
    executionMode: row.execution_mode == null
      ? undefined
      : String(row.execution_mode) as ParticipantRosterEntry["executionMode"],
    groupKey: String(row.group_key),
    ...(row.original_login_identity ? { originalLoginIdentity: true as const } : {}),
    ...(row.original_study_monitor_membership_json == null ? {} : {
      originalStudyMonitorMembership: JSON.parse(String(row.original_study_monitor_membership_json))
    }),
    ...(row.group_label == null ? {} : { groupLabel: String(row.group_label) }),
    bookletKey: row.booklet_key == null ? null : String(row.booklet_key),
    ...(parsedBookletKeys.length > 1 ? { bookletKeys: parsedBookletKeys } : {}),
    ...(Object.keys(bookletStatePresets).length > 0 ? { bookletStatePresets } : {}),
    ...(bookletAssignments.length > 0 ? { bookletAssignments } : {}),
    displayName: row.display_name == null ? null : String(row.display_name),
    passwordRequired: row.password_hash != null,
    validFrom: row.valid_from == null ? null : String(row.valid_from),
    validTo: row.valid_to == null ? null : String(row.valid_to),
    validForMinutes: row.valid_for_minutes == null ? null : Number(row.valid_for_minutes),
    customTexts,
    viewSettings,
    ...(Object.keys(assetAssignments).length > 0 ? { assetAssignments } : {}),
    ...(row.original_asset_assignment_layers_json ? {
      originalAssetAssignmentLayers: readOriginalAssetAssignmentLayers(
        JSON.parse(String(row.original_asset_assignment_layers_json))
      )
    } : {}),
    importedAt: String(row.imported_at)
  };
}
