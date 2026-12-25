import type {SourcePackage, Workspace, WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import type {FirstSliceRepository} from './index.js';
import {originalPhysicalSourceIds, selectOriginalPhysicalWorkspaceFiles} from './original-workspace-content-type.js';
import {selectCurrentWorkspaceFiles} from './workspace-file-catalog.js';

type Files = {sourcePackages: SourcePackage[]; activityEvents: WorkspaceActivityEvent[]};

/** Select before fetching any blobs. Keep the status of every predecessor
 * in the snapshot so replacements and failed imports resolve identically. */
export function workspaceSnapshotDocumentIds(files: Files, documents: 'runtime' | 'testtakers' | 'roster-history'): string[] {
  if (documents === 'runtime') {
    return selectCurrentWorkspaceFiles(files.sourcePackages, files.activityEvents).map(s => s.sourcePackageId);
  }
  const sources = selectOriginalPhysicalWorkspaceFiles(files);
  if (documents === 'roster-history') {
    const physical = originalPhysicalSourceIds(files.activityEvents);
    for (const source of files.sourcePackages) {
      if (physical.has(source.sourcePackageId) && source.status === 'accepted') sources.push(source);
    }
  }
  return [...new Set(sources.filter(s => s.fileName.startsWith('Testtakers/')).map(s => s.sourcePackageId))];
}

export async function readWorkspaceFileSnapshot(repository: FirstSliceRepository,
  scope: Pick<Workspace, 'tenantId' | 'workspaceId'>, documents: 'runtime' | 'testtakers'): Promise<Files> {
  const {tenantId, workspaceId} = scope;
  if (repository.readWorkspaceFileSnapshot) {
    return repository.readWorkspaceFileSnapshot(tenantId, workspaceId, documents);
  }
  const [sourcePackages, activityEvents] = await Promise.all([
    repository.listSourcePackagesByWorkspace(tenantId, workspaceId),
    repository.listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId)
  ]);
  return {sourcePackages, activityEvents};
}
