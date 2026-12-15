import {readOriginalStudyMonitorFiles, type ContentMappers} from './original-workspace-content-type.js';
import type {Pool,PoolClient} from 'pg';
import {assertOriginalMonitorActor,selectOriginalMonitorSessions,selectOriginalStudyMonitorMembers,originalMonitorGroupSelection,originalMonitorable,originalParticipantGroupKeysEqual,type OriginalMonitorData,type OriginalMonitorActor,type OriginalMonitorRepository,type OriginalMonitorPacket,type OriginalStudyMonitorFiles,type OriginalStudyMonitorLockGroup} from '@testcenter-rewrite-app/application';
type Row=Record<string,unknown>;
const decode=(value:unknown):any=>value==null?undefined:typeof value==='string'?JSON.parse(value):value;
const text=(value:unknown):string|undefined=>value==null?undefined:String(value);
function person(row:Row):OriginalMonitorData['people'][number]{return {participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:row.content_release_id==null?null:String(row.content_release_id),groupKey:String(row.group_key),originalLoginKey:text(row.original_login_key),originalNameSuffix:text(row.original_name_suffix),participantCode:text(row.participant_code),originalOperationalMode:text(row.original_operational_mode) as OriginalMonitorData['people'][number]['originalOperationalMode']};}
const personColumns='p.participant_session_id,p.tenant_id,p.workspace_id,p.content_release_id,p.group_key,p.original_login_key,p.original_name_suffix,p.original_operational_mode,p.participant_code';
export async function readOriginalMonitorActorData(db:PoolClient,actor:OriginalMonitorActor):Promise<OriginalMonitorData>{
 const q=async(sql:string,args:unknown[]=[]):Promise<Row[]> => (await db.query(sql,args)).rows;
 const scope=[actor.tenantId,actor.workspaceId];
 const tenant=await q('SELECT status FROM tenants WHERE tenant_id=$1',[actor.tenantId]);
 const workspace=await q('SELECT status FROM workspaces WHERE tenant_id=$1 AND workspace_id=$2',scope);
 const privateRow=(await q('SELECT native_logins_json FROM operational_login_migration_candidates WHERE tenant_id=$1 AND workspace_id=$2',scope))[0];
 const bindings=(await q('SELECT tenant_id,workspace_id,login_key,group_key,group_snapshot_key,created_at,last_authenticated_at FROM original_login_bindings WHERE tenant_id=$1 AND workspace_id=$2',scope)).map(row=>({tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),loginKey:String(row.login_key),groupKey:String(row.group_key),groupSnapshotKey:String(row.group_snapshot_key),createdAt:String(row.created_at),lastAuthenticatedAt:String(row.last_authenticated_at)}));
 const data:OriginalMonitorData={scope:actor,tenantActive:tenant[0]?.status==='active',workspaceActive:workspace[0]?.status==='active',
  people:(await q('SELECT '+personColumns+' FROM participant_sessions p WHERE p.participant_session_id=$1 AND p.tenant_id=$2 AND p.workspace_id=$3',[actor.participantSessionId,...scope])).map(person),
  bindings,operationalLogins:decode(privateRow?.native_logins_json)??[],entries:[],runs:[],units:[],personNumbers:[],testNumbers:[]};
 return data;
}
export async function readOriginalMonitorEntries(db: PoolClient, actor: Pick<OriginalMonitorActor, 'tenantId' | 'workspaceId'>) {
 const scope = [actor.tenantId, actor.workspaceId];
 const sql = `SELECT tenant_id,workspace_id,login_key,group_key,group_label,execution_mode,
  original_login_identity,valid_from,valid_to,valid_for_minutes,original_study_monitor_membership_json,
  booklet_key,booklet_keys_json,booklet_state_presets_json,booklet_assignments_json
  FROM participant_roster_entries WHERE tenant_id=$1 AND workspace_id=$2`;
 const rows: Row[] = (await db.query(sql, scope)).rows;
 return rows.map(row => ({
  tenantId: String(row.tenant_id), workspaceId: String(row.workspace_id), loginKey: String(row.login_key),
  groupKey: String(row.group_key), groupLabel: text(row.group_label),
  executionMode: text(row.execution_mode) as OriginalMonitorData['entries'][number]['executionMode'],
  validFrom: text(row.valid_from), validTo: text(row.valid_to),
  validForMinutes: row.valid_for_minutes == null ? null : Number(row.valid_for_minutes),
  bookletKey: text(row.booklet_key) ?? null,
  bookletKeys: decode(row.booklet_keys_json),
  bookletStatePresets: decode(row.booklet_state_presets_json),
  bookletAssignments: decode(row.booklet_assignments_json),
  originalStudyMonitorMembership: decode(row.original_study_monitor_membership_json),
  originalLoginIdentity: row.original_login_identity === true || row.original_login_identity === 1 ? true as const : undefined
 }));
}
export async function readStudyMembers(db: PoolClient, map: ContentMappers, actor: OriginalMonitorActor, data: OriginalMonitorData, lockGroup?: OriginalStudyMonitorLockGroup, files?: OriginalStudyMonitorFiles) {
 assertOriginalMonitorActor(data, actor);
 data.entries = await readOriginalMonitorEntries(db, actor);
 const includeHistory = data.entries.some(entry => entry.originalLoginIdentity &&
   (entry.originalStudyMonitorMembership === undefined || (entry.originalStudyMonitorMembership === null ? lockGroup !== undefined :
     typeof entry.originalStudyMonitorMembership === 'object' && entry.originalStudyMonitorMembership.provenance === 'unknown' &&
       entry.originalStudyMonitorMembership.bookletKey !== undefined)));
 files ??= await readOriginalStudyMonitorFiles(db, map, actor.tenantId, actor.workspaceId, includeHistory);
 return selectOriginalStudyMonitorMembers(data, actor, files, lockGroup);
}
async function readSnapshot(db:PoolClient,map: ContentMappers,actor:OriginalMonitorActor,requested?:string):Promise<OriginalMonitorPacket[]>{
 const q=async(sql:string,args:unknown[]=[]):Promise<Row[]> => (await db.query(sql,args)).rows;
 const scope=[actor.tenantId,actor.workspaceId];
 const data=await readOriginalMonitorActorData(db,actor);
 assertOriginalMonitorActor(data,actor);
 const selected=originalMonitorGroupSelection(actor,requested);if(selected===null)return[];
 data.entries = actor.mode === 'monitor-study' ? await readStudyMembers(db, map, actor, data) : await readOriginalMonitorEntries(db, actor);
 const members = data.entries.filter(entry => originalMonitorable(entry) &&
   (selected === undefined || originalParticipantGroupKeysEqual(entry.groupKey, selected)));
 if (!members.length) return [];
 const logins = [...new Set(members.map(member => member.loginKey))];
 const join = ` JOIN participant_sessions p ON p.participant_session_id=r.participant_session_id AND p.tenant_id=r.tenant_id AND p.workspace_id=r.workspace_id
  WHERE r.tenant_id=$1 AND r.workspace_id=$2 AND p.original_login_key = ANY($3::text[])`;
 const args = [...scope, logins];
 data.people=(await q('SELECT '+personColumns+' FROM participant_sessions p WHERE p.tenant_id=$1 AND p.workspace_id=$2',scope)).map(person);
 data.runs=(await q('SELECT r.test_run_id,r.participant_session_id,r.tenant_id,r.workspace_id,r.content_release_id,r.locked,r.original_result_state_json,r.original_test_state_json FROM test_runs r'+join,args)).map(row=>({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id),locked:row.locked===true||row.locked===1,originalResultState:decode(row.original_result_state_json),originalTestState:decode(row.original_test_state_json)}));
 // Extract state inside SQL. Full native unit_json includes private response
 // parts and must never enter the monitor's application-side JSON decoder.
 data.units=(await q(`SELECT u.test_run_id,u.participant_session_id,u.tenant_id,u.workspace_id,u.content_release_id,u.unit_name,(u.unit_json::jsonb->'state')::text AS state_json,u.unit_json::jsonb->>'unknownHistory' AS unknown_history FROM original_native_units u JOIN test_runs r ON r.test_run_id=u.test_run_id`+join,args)).map(row=>({testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id),unitName:String(row.unit_name),state:decode(row.state_json),unknownHistory:row.unknown_history===true||row.unknown_history===1||row.unknown_history==='true'?true:undefined}));
 data.personNumbers=(await q('SELECT person_number,participant_session_id,tenant_id,workspace_id,original_login_key,original_name_suffix FROM original_person_numbers WHERE tenant_id=$1 AND workspace_id=$2',scope)).map(row=>({personNumber:String(row.person_number),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),originalLoginKey:String(row.original_login_key),originalNameSuffix:String(row.original_name_suffix)}));
 data.testNumbers=(await q('SELECT test_number,test_run_id,participant_session_id,tenant_id,workspace_id,content_release_id FROM original_test_numbers WHERE tenant_id=$1 AND workspace_id=$2',scope)).map(row=>({testNumber:String(row.test_number),testRunId:String(row.test_run_id),participantSessionId:String(row.participant_session_id),tenantId:String(row.tenant_id),workspaceId:String(row.workspace_id),contentReleaseId:String(row.content_release_id)}));
 return selectOriginalMonitorSessions(data,actor,requested);
}

export function createOriginalMonitorRepository(pool: Pool, map: ContentMappers):
  Pick<OriginalMonitorRepository, 'readOriginalMonitorSessions' | 'readOriginalStudyMonitorMembers'> {
 async function snapshot<Result>(read: (client: PoolClient) => Promise<Result>): Promise<Result> {
  const client = await pool.connect();
  try {
   await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const result = await read(client);
   await client.query('COMMIT');
   return result;
  } catch (error) {
   await client.query('ROLLBACK');
   throw error;
  } finally { client.release(); }
 }
 return {
  readOriginalMonitorSessions(actor, groupKey) {
   return snapshot(client => readSnapshot(client, map, actor, groupKey));
  },
  readOriginalStudyMonitorMembers(actor) {
   return snapshot(async client => readStudyMembers(client, map, actor, await readOriginalMonitorActorData(client, actor)));
  }
 };
}
