import type {Pool,PoolClient} from 'pg';
import {workspaceSnapshotDocumentIds,readOriginalPhysicalTesttakers,deriveOriginalWorkspaceContentType,repairedOriginalWorkspaceContentType,projectOriginalWorkspaceFile,type OriginalSystemCheckDirectorySnapshot,type WorkspaceSnapshotDocuments} from '@testcenter-rewrite-app/application';
import type {SourcePackage,WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
type Row=Record<string,unknown>;
export type ContentMappers={source:(row:Row|undefined)=>SourcePackage|null;event:(row:Row|undefined)=>WorkspaceActivityEvent|null};
const present=<Value>(value:Value|null):value is Value=>value!==null;
export const readOriginalWorkspaceContentFiles=async (db:PoolClient,map:ContentMappers,tenantId:string,workspaceId:string)=>({
 sourcePackages:(await db.query('SELECT * FROM source_packages WHERE tenant_id=$1 AND workspace_id=$2',[tenantId,workspaceId])).rows.map(map.source).filter(present),
 activityEvents:(await db.query('SELECT * FROM workspace_activity_events WHERE tenant_id=$1 AND workspace_id=$2',[tenantId,workspaceId])).rows.map(map.event).filter(present)
});

export async function readOriginalStudyMonitorFiles(db: PoolClient, map: ContentMappers, tenantId: string, workspaceId: string, includeHistory = false) {
 return readWorkspaceFileSnapshot(db, map, tenantId, workspaceId, includeHistory ? 'roster-history' : 'testtakers');
}

export async function readWorkspaceFileSnapshot(db: PoolClient, map: ContentMappers,
 tenantId: string, workspaceId: string, documents: WorkspaceSnapshotDocuments | 'roster-history') {
 const eventFilter = documents === 'runtime' ? '' : `AND event_type IN ('source_package_created','source_package_replaced','source_package_assembled','source_package_deleted','workspace_file_removed',
     'import_job_failed','import_job_completed')`;
 const catalog = {
  sourcePackages: (await db.query(`SELECT source_package_id,tenant_id,workspace_id,file_name,media_type,
   NULL AS content_structure_json,NULL AS source_document_text,status,uploaded_at FROM source_packages WHERE tenant_id=$1 AND workspace_id=$2`,[tenantId,workspaceId])).rows.map(map.source).filter(present),
  activityEvents: (await db.query(`SELECT * FROM workspace_activity_events WHERE tenant_id=$1 AND workspace_id=$2
   ${eventFilter}`,[tenantId,workspaceId])).rows.map(map.event).filter(present)
 };
 const ids = workspaceSnapshotDocumentIds(catalog, documents);
 if (!ids.length) return catalog;
 const structure = documents === 'runtime' ? 'content_structure_json' : 'NULL AS content_structure_json';
 const rows = (await db.query(`SELECT source_package_id,tenant_id,workspace_id,file_name,media_type,
   ${structure},source_document_text,status,uploaded_at FROM source_packages WHERE tenant_id=$1 AND workspace_id=$2
   AND source_package_id=ANY($3::text[])`,[tenantId,workspaceId,ids])).rows;
 const selected = new Map(rows.map(map.source).filter(present).map(source => [source.sourcePackageId, source]));
 catalog.sourcePackages = catalog.sourcePackages.map(source => selected.get(source.sourcePackageId) ?? source);
 return catalog;
}
export async function readPhysicalRosterRevision(db:PoolClient,map:ContentMappers,tenantId:string,workspaceId:string) {
 return readOriginalPhysicalTesttakers(await readOriginalStudyMonitorFiles(db,map,tenantId,workspaceId)).revision;
}
/** Caller owns the workspace lock and the physical catalog transaction. */
export async function refreshOriginalWorkspaceContentType(db:PoolClient,map:ContentMappers,tenantId:string,workspaceId:string):Promise<void>{
 const type=deriveOriginalWorkspaceContentType(await readOriginalStudyMonitorFiles(db,map,tenantId,workspaceId),projectOriginalWorkspaceFile);
 await db.query('UPDATE workspaces SET original_content_type=$1 WHERE tenant_id=$2 AND workspace_id=$3',[type,tenantId,workspaceId]);
}
export async function repairOriginalWorkspaceContentTypes(db:PoolClient,map:ContentMappers):Promise<void>{
 const candidates=(await db.query<{tenant_id:string;workspace_id:string;original_content_type:string}>(`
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
  ORDER BY w.workspace_id FOR UPDATE`)).rows;
 for(const {tenant_id:tenantId,workspace_id:workspaceId,original_content_type:cachedType} of candidates){
  const files=await readOriginalWorkspaceContentFiles(db,map,tenantId,workspaceId);
  const type=repairedOriginalWorkspaceContentType(files,cachedType,projectOriginalWorkspaceFile);
  if(type!==null)await db.query('UPDATE workspaces SET original_content_type=$1 WHERE tenant_id=$2 AND workspace_id=$3',
   [type,tenantId,workspaceId]);
 }
}
export async function readOriginalSystemCheckDirectory(pool:Pool,map:ContentMappers):Promise<OriginalSystemCheckDirectorySnapshot>{
 const db=await pool.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const active=(await db.query("SELECT w.*,n.workspace_number FROM workspaces w JOIN tenants t ON t.tenant_id=w.tenant_id LEFT JOIN original_workspace_numbers n ON n.workspace_id=w.workspace_id AND n.tenant_id=w.tenant_id WHERE w.status='active' AND t.status='active'")).rows;
  const workspaces=[];
  for(const row of active)if(row.workspace_number!=null)workspaces.push({workspaceNumber:String(row.workspace_number),...await readOriginalWorkspaceContentFiles(db,map,String(row.tenant_id),String(row.workspace_id))});
  await db.query('COMMIT');return{mode:active.some(row=>row.original_content_type==='sysCheck'),workspaces};
 }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}
