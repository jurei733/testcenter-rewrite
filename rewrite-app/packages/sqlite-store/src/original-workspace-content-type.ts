import type {DatabaseSync} from 'node:sqlite';
import {originalPhysicalSourceIds,selectOriginalPhysicalWorkspaceFiles,readOriginalPhysicalTesttakers,deriveOriginalWorkspaceContentType,repairedOriginalWorkspaceContentType,projectOriginalWorkspaceFile,type OriginalSystemCheckDirectorySnapshot} from '@testcenter-rewrite-app/application';
import type {SourcePackage,WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
type Row=Record<string,unknown>;
export type ContentMappers={source:(row:Row|undefined)=>SourcePackage|null;event:(row:Row|undefined)=>WorkspaceActivityEvent|null};
const present=<Value>(value:Value|null):value is Value=>value!==null;
export const readOriginalWorkspaceContentFiles=(db:DatabaseSync,map:ContentMappers,tenantId:string,workspaceId:string)=>({
 sourcePackages:db.prepare('SELECT * FROM source_packages WHERE tenant_id=? AND workspace_id=?').all(tenantId,workspaceId).map(map.source).filter(present),
 activityEvents:db.prepare('SELECT * FROM workspace_activity_events WHERE tenant_id=? AND workspace_id=?').all(tenantId,workspaceId).map(map.event).filter(present)
});

export function readOriginalStudyMonitorFiles(db: DatabaseSync, map: ContentMappers, tenantId: string, workspaceId: string, includeHistory = false) {
 // Lineage needs all source IDs and statuses. Only current Testtakers need file bytes.
 const catalog = {
  sourcePackages: db.prepare(`SELECT source_package_id,tenant_id,workspace_id,file_name,media_type,
   NULL AS content_structure_json,NULL AS source_document_text,status,uploaded_at FROM source_packages WHERE tenant_id=? AND workspace_id=?`).all(tenantId,workspaceId).map(map.source).filter(present),
  activityEvents: db.prepare(`SELECT * FROM workspace_activity_events WHERE tenant_id=? AND workspace_id=?
   AND event_type IN ('source_package_created','source_package_replaced','source_package_assembled','source_package_deleted','workspace_file_removed',
     'import_job_failed','import_job_completed')`).all(tenantId,workspaceId).map(map.event).filter(present)
 };
 const physical = originalPhysicalSourceIds(catalog.activityEvents);
 const current = selectOriginalPhysicalWorkspaceFiles(catalog);
 const sources = includeHistory ? [...current, ...catalog.sourcePackages.filter(source =>
   physical.has(source.sourcePackageId) && source.status === 'accepted')] : current;
 const ids = [...new Set(sources.filter(source => source.fileName.startsWith('Testtakers/')).map(source => source.sourcePackageId))];
 if (ids.length === 0) return catalog;
 const rows = db.prepare(`SELECT source_package_id,source_document_text FROM source_packages WHERE tenant_id=? AND workspace_id=?
   AND source_package_id IN (SELECT value FROM json_each(?))`).all(tenantId,workspaceId,JSON.stringify(ids));
 const documents = new Map(rows.map(row => [String(row.source_package_id), row.source_document_text]));
 for (const source of catalog.sourcePackages) {
  const document = documents.get(source.sourcePackageId);
  if (typeof document === 'string') source.sourceDocument = document;
 }
 return catalog;
}
export function readPhysicalRosterRevision(db:DatabaseSync,map:ContentMappers,tenantId:string,workspaceId:string) {
 return readOriginalPhysicalTesttakers(readOriginalWorkspaceContentFiles(db,map,tenantId,workspaceId)).revision;
}
/** Caller owns the same write transaction as the physical catalog mutation. */
export function refreshOriginalWorkspaceContentType(db:DatabaseSync,map:ContentMappers,tenantId:string,workspaceId:string):void{
 const type=deriveOriginalWorkspaceContentType(readOriginalWorkspaceContentFiles(db,map,tenantId,workspaceId),projectOriginalWorkspaceFile);
 db.prepare('UPDATE workspaces SET original_content_type=? WHERE tenant_id=? AND workspace_id=?').run(type,tenantId,workspaceId);
}
export function repairOriginalWorkspaceContentTypes(db:DatabaseSync,map:ContentMappers):void{
 const candidates=db.prepare(`
  SELECT w.tenant_id,w.workspace_id,w.original_content_type FROM workspaces AS w
  WHERE EXISTS (
   SELECT 1 FROM source_packages AS prior
   JOIN workspace_activity_events AS replacement ON replacement.tenant_id=prior.tenant_id
    AND replacement.workspace_id=prior.workspace_id AND replacement.subject_id=prior.source_package_id
   WHERE prior.tenant_id=w.tenant_id AND prior.workspace_id=w.workspace_id AND prior.status='accepted'
    AND prior.file_name LIKE 'Testtakers/%' AND replacement.event_type='source_package_replaced'
  ) AND EXISTS (
   SELECT 1 FROM workspace_activity_events AS failed
   WHERE failed.tenant_id=w.tenant_id AND failed.workspace_id=w.workspace_id AND failed.event_type='import_job_failed'
  )
  ORDER BY w.workspace_id`).all();
 const update=db.prepare('UPDATE workspaces SET original_content_type=? WHERE tenant_id=? AND workspace_id=?');
 for(const row of candidates){
  const tenantId=String(row.tenant_id),workspaceId=String(row.workspace_id);
  const files=readOriginalWorkspaceContentFiles(db,map,tenantId,workspaceId);
  const type=repairedOriginalWorkspaceContentType(files,String(row.original_content_type),projectOriginalWorkspaceFile);
  if(type!==null)update.run(type,tenantId,workspaceId);
 }
}
export function readOriginalSystemCheckDirectory(db:DatabaseSync,map:ContentMappers):OriginalSystemCheckDirectorySnapshot{
 db.exec('BEGIN');
 try{
  const active=db.prepare("SELECT w.*,n.workspace_number FROM workspaces w JOIN tenants t ON t.tenant_id=w.tenant_id LEFT JOIN original_workspace_numbers n ON n.workspace_id=w.workspace_id AND n.tenant_id=w.tenant_id WHERE w.status='active' AND t.status='active'").all();
  const result={mode:active.some(row=>row.original_content_type==='sysCheck'),workspaces:active.filter(row=>row.workspace_number!=null).map(row=>({workspaceNumber:String(row.workspace_number),...readOriginalWorkspaceContentFiles(db,map,String(row.tenant_id),String(row.workspace_id))}))};
  db.exec('COMMIT');return result;
 }catch(error){db.exec('ROLLBACK');throw error;}
}
