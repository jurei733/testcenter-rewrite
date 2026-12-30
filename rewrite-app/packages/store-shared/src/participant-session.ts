import type { ParticipantSession } from "@testcenter-rewrite-app/domain";

export function mapParticipantSession(
  row: Record<string, unknown> | undefined
): ParticipantSession | null {
  if (!row) return null;
  return {
    participantSessionId: String(row.participant_session_id),
    tenantId: String(row.tenant_id),
    workspaceId: String(row.workspace_id),
    contentReleaseId: row.content_release_id === null ? null : String(row.content_release_id),
    loginKey: String(row.login_key),
    groupKey: String(row.group_key),
    ...(row.original_login_key == null ? {} : { originalLoginKey: String(row.original_login_key) }),
    ...(row.original_name_suffix == null ? {} : { originalNameSuffix: String(row.original_name_suffix) }),
    ...(row.original_operational_mode == null ? {} : {
      originalOperationalMode: String(row.original_operational_mode) as NonNullable<ParticipantSession["originalOperationalMode"]>
    }),
    participantCode: row.participant_code == null ? null : String(row.participant_code),
    executionMode: row.execution_mode == null
      ? undefined
      : String(row.execution_mode) as ParticipantSession["executionMode"],
    status: row.status as ParticipantSession["status"],
    validUntil: row.valid_until == null ? null : String(row.valid_until),
    createdAt: String(row.created_at)
  };
}
