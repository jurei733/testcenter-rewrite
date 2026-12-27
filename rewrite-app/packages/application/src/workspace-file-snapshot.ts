import type {SourcePackage, Workspace, WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import type { FirstSliceRepository } from './ports/repository-contracts.js';
import {originalPhysicalSourceIds, selectOriginalPhysicalWorkspaceFiles} from './original-workspace-content-type.js';
import {selectCurrentWorkspaceFiles} from './workspace-file-catalog.js';

type Files = {sourcePackages: SourcePackage[]; activityEvents: WorkspaceActivityEvent[]};
export type WorkspaceSnapshotDocuments = 'runtime' | 'testtakers' | 'booklet-labels';

// Only XML can project to a Booklet. Do not rely on a type folder: historical
// standalone uploads can have a plain basename or a mixed-case extension.
export const isBookletCandidate = (source: SourcePackage): boolean =>
  source.status !== 'rejected' && /\.xml$/i.test(source.fileName);

/** Select before fetching any blobs. Keep the status of every predecessor
 * in the snapshot so replacements and failed imports resolve identically. */
export function workspaceSnapshotDocumentIds(files: Files, documents: WorkspaceSnapshotDocuments | 'roster-history'): string[] {
  if (documents === 'runtime' || documents === 'booklet-labels') {
    const current = selectCurrentWorkspaceFiles(files.sourcePackages, files.activityEvents);
    return (documents === 'runtime' ? current : current.filter(isBookletCandidate)).map(s => s.sourcePackageId);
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

export type WorkspaceFileReader = Pick<FirstSliceRepository,
  'readWorkspaceFileSnapshot'
  | 'listSourcePackagesByWorkspace'
  | 'listWorkspaceActivityEventsByWorkspace'
>;

export async function readWorkspaceFileSnapshot(repository: WorkspaceFileReader,
  scope: Pick<Workspace, 'tenantId' | 'workspaceId'>, documents: WorkspaceSnapshotDocuments): Promise<Files> {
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
