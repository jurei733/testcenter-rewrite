import {createHash} from 'node:crypto';
import type {SourcePackage, WorkspaceActivityEvent, WorkspaceCatalogFile, WorkspaceFileCatalog} from '@testcenter-rewrite-app/domain';

export type WorkspaceDefinitionChoice = {
  rootSourcePackageId: string;
  referencingSourcePackageId: string;
  reference: string;
  selectedSourcePackageId: string;
  definitionRevision: string;
};

// Only a literal resource leaf on distinct physical paths may be disambiguated.
// In particular an HTML Player, an alias and a missing resource are not choices.
export function exactDefinitionCandidates(root: WorkspaceCatalogFile, unit: WorkspaceCatalogFile,
  reference: string, candidates: WorkspaceCatalogFile[]): boolean {
  const edge = unit.unresolvedReferences[0];
  return root.fileType === 'Booklet' && unit.fileType === 'Unit' &&
    root.dependencies.some(item => item.relationship === 'containsUnit' && item.sourcePackageId === unit.sourcePackageId) &&
    unit.unresolvedReferences.length === 1 && edge?.relationship === 'isDefinedBy' && edge.fileType === 'Resource' &&
    edge.reference === reference && /^[^/\\]+\.voud$/i.test(reference) && candidates.length > 1 &&
    new Set(candidates.map(file => file.fileName)).size === candidates.length &&
    edge.candidateSourcePackageIds.length === candidates.length && candidates.every(file =>
      file.fileType === 'Resource' && file.fileName.endsWith('/' + reference) &&
      edge.candidateSourcePackageIds.includes(file.sourcePackageId));
}

export function definitionChoice(root: SourcePackage, unit: SourcePackage, reference: string, selected: SourcePackage): WorkspaceDefinitionChoice {
  const hash = createHash('sha256').update(JSON.stringify(reference));
  for (const file of [root,unit,selected]) {
    hash.update(JSON.stringify([file.sourcePackageId,file.fileName,file.mediaType,file.sourceDocument]));
  }
  return {rootSourcePackageId:root.sourcePackageId,referencingSourcePackageId:unit.sourcePackageId,
    reference,selectedSourcePackageId:selected.sourcePackageId,definitionRevision:'sha256:' + hash.digest('hex')};
}

// Never recover a path from a basename, upload order or equal bytes. Only new,
// explicit assembly records have a digest of the three exact physical sources.
// A recorded but stale or conflicting choice blocks that Booklet.
export function workspaceDefinitionChoices(current: SourcePackage[], events: WorkspaceActivityEvent[]) {
  const live = new Map(current.filter(row => row.status !== 'rejected').map(row => [row.sourcePackageId,row]));
  const completed = new Map<string, WorkspaceActivityEvent | null>();
  for (const event of events) {
    const id = event.details.sourcePackageId;
    if (event.eventType === 'import_job_completed' && typeof id === 'string') {
      completed.set(id,completed.has(id) ? null : event);
    }
  }
  const choices = new Map<string,WorkspaceDefinitionChoice | null>();
  for (const event of events) {
    const {rootSourcePackageId:id,originalDependencyChoice:edge,dependencySourcePackageIds:ids,sourcePackages:members} = event.details;
    if (event.eventType !== 'source_package_assembled' || event.details.assemblyMode !== 'workspace_dependencies' ||
        typeof id !== 'string' || !edge || typeof edge !== 'object' || !('definitionRevision' in edge)) continue;
    const duplicate = choices.has(id);
    choices.set(id,null);
    const {referencingSourcePackageId,reference,selectedSourcePackageId} = edge as Record<string,unknown>;
    const completion = completed.get(event.subjectId);
    if (duplicate || event.subjectType !== 'source_package' || !event.actorId || completion?.subjectType !== 'import_job' ||
        completion.actorId !== event.actorId || completion.tenantId !== event.tenantId || completion.workspaceId !== event.workspaceId ||
        completion.details.rootSourcePackageId !== id || typeof completion.details.previousImportJobId !== 'string' ||
        typeof completion.details.originalContentReleaseId !== 'string' || completion.details.contentReleaseId !== null ||
        typeof referencingSourcePackageId !== 'string' || typeof reference !== 'string' || !/^[^/\\]+\.voud$/i.test(reference) ||
        typeof selectedSourcePackageId !== 'string' || !Array.isArray(ids) || ids.length !== 1 || ids[0] !== selectedSourcePackageId ||
        new Set([id,referencingSourcePackageId,selectedSourcePackageId]).size !== 3 || !Array.isArray(members) ||
        !members.every(member => typeof member?.sourcePackageId === 'string' && typeof member.fileName === 'string') ||
        new Set(members.map(member => member.sourcePackageId)).size !== members.length) continue;
    const root = live.get(id), unit = live.get(referencingSourcePackageId), selected = live.get(selectedSourcePackageId);
    if (!root || root.status !== 'accepted' || !root.fileName.startsWith('Booklet/') || !unit || !selected ||
        !selected.fileName.endsWith('/' + reference) ||
        ![root,unit,selected].every(source => source.tenantId === event.tenantId && source.workspaceId === event.workspaceId &&
          members.some(member => member.sourcePackageId === source.sourcePackageId && member.fileName === source.fileName))) continue;
    const choice = definitionChoice(root,unit,reference,selected);
    if (choice.definitionRevision === edge.definitionRevision) choices.set(id,choice);
  }
  return choices;
}

// The standalone Unit stays ambiguous. Supply its resolved view only when the
// caller has the matching Booklet. A .voud leaf cannot add further dependencies.
export function applyWorkspaceDefinitions(catalog: WorkspaceFileCatalog, choices: ReturnType<typeof workspaceDefinitionChoices>) {
  const units = new Map<string,WorkspaceCatalogFile | null>();
  if (!choices.size || !catalog.dependencySizesCalculated) return units;
  const files = new Map(catalog.items.map(file => [file.sourcePackageId,file]));
  for (const [id,choice] of choices) {
    const root = files.get(id);
    if (!root || root.fileType !== 'Booklet') continue;
    units.set(id,null);
    if (!choice) continue;
    const unit = files.get(choice.referencingSourcePackageId), selected = files.get(choice.selectedSourcePackageId);
    if (unit?.fileType !== 'Unit' || selected?.fileType !== 'Resource' || !selected.fileName.endsWith('/' + choice.reference) ||
        !root.dependencies.some(item => item.relationship === 'containsUnit' && item.sourcePackageId === unit.sourcePackageId)) continue;
    const edge = unit.unresolvedReferences.find(item => item.relationship === 'isDefinedBy' &&
      item.reference === choice.reference && item.candidateSourcePackageIds.includes(selected.sourcePackageId));
    const has = (file: WorkspaceCatalogFile) => file.dependencies.some(item =>
      item.relationship === 'isDefinedBy' && item.sourcePackageId === selected.sourcePackageId);
    if (!edge && !has(unit)) continue;
    const add = (file: WorkspaceCatalogFile) => {
      if (has(file)) return;
      file.dependencies.push({relationship:'isDefinedBy',sourcePackageId:selected.sourcePackageId,fileName:selected.fileName});
      file.totalSizeBytes = file.totalSizeBytes === null || selected.fileSizeBytes === null ? null : file.totalSizeBytes + selected.fileSizeBytes;
    };
    const scoped = {...unit,dependencies:[...unit.dependencies],unresolvedReferences:unit.unresolvedReferences.filter(item => item !== edge)};
    add(scoped);
    add(root);
    units.set(id,scoped);
  }
  // A stale selection must not silently resolve to a different file when
  // the ordinary catalogue has only one same-named resource left.
  for (const [id,unit] of units) if (!unit) {
    const root = files.get(id)!;
    root.dependencies = root.dependencies.filter(edge => edge.relationship !== 'isDefinedBy');
    root.totalSizeBytes = null;
  }
  return units;
}
