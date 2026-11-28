// Remove the file-mutation migration and newer additive schema changes when
// reconstructing a database from before SQLite 84 or PostgreSQL 78.
export const workspaceFileMutationRollbackSql = `
  ALTER TABLE participant_roster_entries DROP COLUMN original_study_monitor_membership_json;
  ALTER TABLE workspaces DROP COLUMN original_file_mutation_id;
  ALTER TABLE workspaces DROP COLUMN original_file_mutation_expires_at;
`;
