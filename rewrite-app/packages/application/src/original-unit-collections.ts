import type { OriginalTestNumberRecord } from './original-test-number.js';
import type { WorkspaceUnitReadOptions } from './ports/repository-contracts.js';
import type {AttachmentFile,OriginalNativeUnit,ParticipantSession,ParticipantTestLog,ParticipantProgressDelivery,TestRun,WorkspaceReview,WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import {originalAttachmentHistoryProjector, indexOriginalAttachmentFiles, prepareOriginalAttachmentResponse, projectOriginalAttachmentHistory, type OriginalAttachmentMutation} from './original-attachment-response.js';
import {FirstSliceError} from './first-slice-error.js';
import {prepareOriginalUnitDelivery} from './original-unit-delivery.js';
import {assertOriginalUnitParent,assertOriginalUnitRecord,originalUnitParentMatches,originalUnitRecordKey,selectOriginalUnitName,prepareOriginalUnitMutation,originalUnitHistoryUnavailable,type OriginalUnitInput,type OriginalUnitTransform} from './original-unit-record.js';
import {selectOriginalSavedUnitKeys} from './original-saved-unit-projection.js';
import {originalParticipantGroupKeysEqual} from './original-participant-group.js';
type Collection<Row>=Map<string,Row>|Record<string,Row>;
type State={originalNativeUnits:Collection<OriginalNativeUnit>;testRuns:Collection<TestRun>;participantSessions:Collection<ParticipantSession>;participantTestLogs:Collection<ParticipantTestLog>;participantProgressDeliveries?:Collection<ParticipantProgressDelivery>;workspaceReviews:Collection<WorkspaceReview>;workspaceActivityEvents:Collection<WorkspaceActivityEvent>};
const get=<Row>(collection:Collection<Row>,key:string):Row|undefined=>collection instanceof Map?collection.get(key):Object.hasOwn(collection,key)?collection[key]:undefined;
const set=<Row>(collection:Collection<Row>,key:string,row:Row):void=>{if(collection instanceof Map)collection.set(key,row);else collection[key]=row;};
const values=<Row>(collection:Collection<Row>):Row[]=>collection instanceof Map?[...collection.values()]:Object.values(collection);

type WorkspaceUnitCollections = Pick<State, 'originalNativeUnits'> & {
  attachmentFiles: Collection<AttachmentFile>;
  originalTestNumbers: Collection<OriginalTestNumberRecord>;
};

/** File and memory repositories retain the records. Detach exactly once, after projection. */
export function readWorkspaceUnitCollection(
  state: WorkspaceUnitCollections,
  tenantId: string,
  workspaceId: string,
  testRunIds?: readonly string[],
  options?: WorkspaceUnitReadOptions
): OriginalNativeUnit[] {
  const selected = testRunIds && new Set(testRunIds);
  const units = values(state.originalNativeUnits).filter(unit =>
    unit.tenantId === tenantId && unit.workspaceId === workspaceId && (!selected || selected.has(unit.testRunId)));
  if (!options?.includeLegacyAttachmentParts || !units.length) return structuredClone(units);

  const files = values(state.attachmentFiles);
  if (!files.length) return structuredClone(units);
  const project = originalAttachmentHistoryProjector({tenantId, workspaceId}, files, values(state.originalTestNumbers));
  return structuredClone(units.map(project));
}

export function readOriginalUnitCollection(state:State,input:OriginalUnitInput):OriginalNativeUnit|null{
 assertOriginalUnitParent(input,get(state.testRuns,input.testRunId),get(state.participantSessions,input.participantSessionId));
 const rows=values(state.originalNativeUnits).filter(row=>originalUnitParentMatches(input,row)),name=selectOriginalUnitName(input,rows.map(row=>row.unitName));
 const row=name===null?null:rows.find(row=>row.unitName===name)!;
 if(row)assertOriginalUnitRecord(row);
 else{const run=get(state.testRuns,input.testRunId)!,legacy=selectOriginalSavedUnitKeys({testRuns:[run],reviews:values(state.workspaceReviews),activityEvents:values(state.workspaceActivityEvents)}).get(input.testRunId);
  if([...legacy??[]].some(key=>originalParticipantGroupKeysEqual(key,input.unitName)))throw originalUnitHistoryUnavailable();}
 return structuredClone(row);
}
export function readOriginalUnitAttachmentCollection(state:State & {attachmentFiles:Collection<AttachmentFile>},
  input:OriginalUnitInput, testNumber?:string):OriginalNativeUnit|null {
  const unit = readOriginalUnitCollection(state, input);
  if (!unit || unit.unknownHistory || testNumber === undefined) return unit;
  return projectOriginalAttachmentHistory(unit, testNumber, indexOriginalAttachmentFiles(values(state.attachmentFiles), input).get(input.testRunId));
}

/** Generic canonical projections cannot silently masquerade as native history. */
export function invalidateOriginalUnitCollection(state:Pick<State,'originalNativeUnits'>,previous:TestRun|undefined,next:TestRun):void{
 if(!previous)return;
 for(const[key,unit]of state.originalNativeUnits instanceof Map?state.originalNativeUnits.entries():Object.entries(state.originalNativeUnits)){
  if(!originalUnitParentMatches(next,unit))continue;
  const aliases=new Set([...Object.keys(previous.unitResponses),...Object.keys(next.unitResponses)]);
  if([...aliases].some(alias=>originalParticipantGroupKeysEqual(alias,unit.unitName)&&previous.unitResponses[alias]!==next.unitResponses[alias]))set(state.originalNativeUnits,key,{...unit,unknownHistory:true});
 }
}
export function mutateOriginalAttachmentCollection(state:State & {attachmentFiles:Collection<AttachmentFile>},input:OriginalAttachmentMutation):void {
  const files = values(state.attachmentFiles).filter(row => row.attachmentId === input.attachmentId &&
    row.tenantId === input.tenantId && row.workspaceId === input.workspaceId);
  const unit = prepareOriginalAttachmentResponse(input, readOriginalUnitCollection(state, input), files);
  if ('file' in input.change) {
    const file = input.change.file;
    if (get(state.attachmentFiles, file.attachmentFileId)) {
      throw new FirstSliceError(409, 'original_attachment_file_conflict', 'The attachment file identity conflicts with stored data.');
    }
    set(state.attachmentFiles, file.attachmentFileId, file);
  } else if (state.attachmentFiles instanceof Map) {
    state.attachmentFiles.delete(input.change.deleteFileId);
  } else {
    delete state.attachmentFiles[input.change.deleteFileId];
  }
  if (unit) set(state.originalNativeUnits, originalUnitRecordKey(unit), unit);
}

export function mutateOriginalUnitCollection(state:State,input:OriginalUnitInput,transform:OriginalUnitTransform):OriginalNativeUnit|null{
 const previous=readOriginalUnitCollection(state,input);
 const receiptKey=input.delivery?JSON.stringify([input.testRunId,input.delivery.deliveryId]):undefined;
 if(input.delivery&&!state.participantProgressDeliveries)throw Error('Native delivery storage is unavailable.');
 const receipt=input.delivery?prepareOriginalUnitDelivery(input,input.delivery,get(state.participantProgressDeliveries!,receiptKey!)):undefined;
 if(receipt===null)return previous;
 const effect=prepareOriginalUnitMutation(input,previous,transform);
 if(effect.logs.some(row=>get(state.participantTestLogs,row.participantTestLogId)))throw Error('Native Unit log identity collision.');
 // All validation happens before publishing either state or logs.
 if(effect.unit)set(state.originalNativeUnits,originalUnitRecordKey(effect.unit),effect.unit);
 for(const log of effect.logs)set(state.participantTestLogs,log.participantTestLogId,log);
 if(receipt)set(state.participantProgressDeliveries!,receiptKey!,receipt);
 return structuredClone(effect.unit??previous);
}
