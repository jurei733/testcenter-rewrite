import type { Pool, PoolClient } from 'pg';
import { workspaceFileActivityTypes } from '@testcenter-rewrite-app/application';

// Never reuse a stamp after delete/recreate. The trigger runs inside the
// writer's transaction. Test answers and other activity leave it untouched.
const events = workspaceFileActivityTypes.map(type => `'${type}'`).join(', ');
export const workspaceFileVersionMigration = `
  CREATE TABLE IF NOT EXISTS workspace_file_versions (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL, version UUID NOT NULL DEFAULT gen_random_uuid()
  );
  INSERT INTO workspace_file_versions(workspace_id,tenant_id)
    SELECT workspace_id,tenant_id FROM workspaces ON CONFLICT DO NOTHING;

  CREATE OR REPLACE FUNCTION initialize_workspace_file_version() RETURNS trigger AS $$
  BEGIN
    INSERT INTO workspace_file_versions(workspace_id,tenant_id) VALUES(NEW.workspace_id,NEW.tenant_id);
    RETURN NULL;
  END; $$ LANGUAGE plpgsql;
  CREATE OR REPLACE TRIGGER initialize_workspace_files AFTER INSERT ON workspaces
    FOR EACH ROW EXECUTE FUNCTION initialize_workspace_file_version();

  CREATE OR REPLACE FUNCTION change_workspace_file_version() RETURNS trigger AS $$
  BEGIN
    UPDATE workspace_file_versions SET version=gen_random_uuid()
      WHERE workspace_id IN (OLD.workspace_id, NEW.workspace_id);
    RETURN NULL;
  END; $$ LANGUAGE plpgsql;
  CREATE OR REPLACE TRIGGER change_workspace_sources AFTER INSERT OR UPDATE OR DELETE ON source_packages
    FOR EACH ROW EXECUTE FUNCTION change_workspace_file_version();
  CREATE OR REPLACE TRIGGER add_workspace_file_event AFTER INSERT ON workspace_activity_events
    FOR EACH ROW WHEN (NEW.event_type IN (${events})) EXECUTE FUNCTION change_workspace_file_version();
  CREATE OR REPLACE TRIGGER remove_workspace_file_event AFTER DELETE ON workspace_activity_events
    FOR EACH ROW WHEN (OLD.event_type IN (${events})) EXECUTE FUNCTION change_workspace_file_version();
  CREATE OR REPLACE TRIGGER change_workspace_file_event AFTER UPDATE ON workspace_activity_events
    FOR EACH ROW WHEN (OLD.event_type IN (${events}) OR NEW.event_type IN (${events}))
    EXECUTE FUNCTION change_workspace_file_version();
`;

export async function readWorkspaceFileVersion(db: Pool | PoolClient, tenantId: string, workspaceId: string, lock = false) {
  const { rows } = await db.query<{version: string}>(
    'SELECT version FROM workspace_file_versions WHERE tenant_id=$1 AND workspace_id=$2' + (lock ? ' FOR UPDATE' : ''), [tenantId, workspaceId]
  );
  return rows[0]?.version ?? null;
}
