import type { DatabaseSync } from 'node:sqlite';
import { workspaceFileActivityTypes } from '@testcenter-rewrite-app/application';

// SQLite permits only one operation per trigger. UPDATE must also invalidate
// the previous scope when a row moves, or ceases to be a catalog event.
const events = workspaceFileActivityTypes.map(type => `'${type}'`).join(', ');
const triggers = ['source_packages', 'workspace_activity_events'].flatMap(table =>
  ['INSERT', 'UPDATE', 'DELETE'].map(operation => {
    const rows = operation === 'INSERT' ? ['NEW'] : operation === 'DELETE' ? ['OLD'] : ['OLD', 'NEW'];
    const when = table === 'source_packages' ? '' :
      'WHEN ' + rows.map(row => `${row}.event_type IN (${events})`).join(' OR ');
    return `
      CREATE TRIGGER IF NOT EXISTS change_files_${table}_${operation} AFTER ${operation} ON ${table}
        FOR EACH ROW ${when}
        BEGIN
          UPDATE workspace_file_versions SET version=lower(hex(randomblob(16)))
            WHERE workspace_id IN (${rows.map(row => row + '.workspace_id').join(', ')});
        END;`;
  })
);

export const workspaceFileVersionMigration = `
  CREATE TABLE IF NOT EXISTS workspace_file_versions (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(workspace_id) ON DELETE CASCADE,
    tenant_id TEXT NOT NULL, version TEXT NOT NULL
  );
  INSERT OR IGNORE INTO workspace_file_versions(workspace_id,tenant_id,version)
    SELECT workspace_id,tenant_id,lower(hex(randomblob(16))) FROM workspaces;
  CREATE TRIGGER IF NOT EXISTS initialize_workspace_files AFTER INSERT ON workspaces
    FOR EACH ROW BEGIN
      INSERT INTO workspace_file_versions(workspace_id,tenant_id,version)
        VALUES(NEW.workspace_id,NEW.tenant_id,lower(hex(randomblob(16))));
    END;
  ${triggers.join('\n')}
`;

export function readWorkspaceFileVersion(db: DatabaseSync, tenantId: string, workspaceId: string) {
  const row = db.prepare('SELECT version FROM workspace_file_versions WHERE tenant_id=? AND workspace_id=?')
    .get(tenantId, workspaceId);
  return row ? String(row.version) : null;
}
