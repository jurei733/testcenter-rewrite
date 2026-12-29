import type {SourcePackage, WorkspaceActivityEvent} from '@testcenter-rewrite-app/domain';
import type {XmlValidationContext} from './xml/xml-source-validation.js';
import type {WorkspaceScope} from './workspace-projection-cache.js';
import {collectTesttakersRosterIdentityValues} from './roster/participant-roster-source.js';
import {readWorkspaceFileSnapshot, workspaceSnapshotDocumentIds, type WorkspaceFileReader} from './workspace-file-snapshot.js';
import {literalResourceUnits} from './workspace-file-catalog.js';
import {createWorkspaceDependencyAnalysis} from './source/workspace-dependency-candidates.js';
import {createWorkspaceSourcePackageReferenceRevision} from './source/workspace-dependency-revision.js';

// A successful, diagnostic-free assembly can supply the per-root check in
// this upload only. Compare every input consumed by assembleSourcePackageArchive
// in order. Never reuse the compiled payload or skip the combined validation.
export function createCheckedWorkspaceRoots() {
  const signatures = new Map<string, ReadonlyArray<Pick<SourcePackage,
    'tenantId' | 'workspaceId' | 'sourcePackageId' | 'fileName' | 'mediaType' | 'sourceDocument'>>>();
  let remaining = 10_000;
  return {
    add(sources: SourcePackage[]) {
      const first = sources[0];
      if (!first || sources.length > remaining) return;
      remaining -= sources.length;
      signatures.set(first.sourcePackageId, sources.map(({tenantId, workspaceId, sourcePackageId,
        fileName, mediaType, sourceDocument}) => ({tenantId, workspaceId, sourcePackageId,
        fileName, mediaType, sourceDocument})));
    },
    has(sources: SourcePackage[]) {
      const first = sources[0];
      const known = first && signatures.get(first.sourcePackageId);
      return !!known && known.length === sources.length && known.every((old, i) => {
        const source = sources[i]!;
        return source.tenantId === old.tenantId && source.workspaceId === old.workspaceId &&
          source.sourcePackageId === old.sourcePackageId && source.fileName === old.fileName &&
          source.mediaType === old.mediaType && source.sourceDocument === old.sourceDocument;
      });
    }
  };
}
export type CheckedWorkspaceRoots = Pick<ReturnType<typeof createCheckedWorkspaceRoots>, 'has'>;

type Snapshot = {sourcePackages: SourcePackage[]; activityEvents: WorkspaceActivityEvent[]};
export type FileVersionChange = {readonly expected: string; written?: string};

export async function readUploadFiles(repository: WorkspaceFileReader, scope: WorkspaceScope): Promise<Snapshot> {
  const [sourcePackages, activityEvents] = await Promise.all([
    repository.listSourcePackagesByWorkspace(scope.tenantId, scope.workspaceId),
    repository.listWorkspaceActivityEventsByWorkspace(scope.tenantId, scope.workspaceId)
  ]);
  return {sourcePackages, activityEvents};
}

/** One sequential archive request, never shared across workspaces. Each member
 * still commits independently. The DB checks the expected version under its
 * write lock and supplies the next version from the same transaction. */
export function createWorkspaceUploadBatch(repository: WorkspaceFileReader, scope: WorkspaceScope,
  profile: XmlValidationContext['profile']) {
  const version = () => repository.getWorkspaceFileVersion!(scope.tenantId, scope.workspaceId);
  const load = async (stamp: string | null) => {
    const files = stamp ? await readWorkspaceFileSnapshot(repository, scope, 'runtime')
      : await readUploadFiles(repository, scope);
    const literalUnits = literalResourceUnits(files.activityEvents);
    const analysis = createWorkspaceDependencyAnalysis(profile, literalUnits);
    return {files, literalUnits, analysis, stamp, checked: createCheckedWorkspaceRoots()};
  };
  let state: Awaited<ReturnType<typeof load>> | undefined;
  const read = async () => {
    const stamp = await version();
    if (!stamp || state?.stamp !== stamp) state = await load(stamp);
    return state.files;
  };

  // Identity checks also include standalone packages outside the file list.
  // Never advance the version during a check: the pending reservation is for
  // the snapshot seen at the start of this member.
  async function identityFiles(workspace: WorkspaceScope): Promise<Snapshot | undefined> {
    if (scope.tenantId !== workspace.tenantId || scope.workspaceId !== workspace.workspaceId ||
        !state?.stamp || await version() !== state.stamp) return;
    const files = state.files;
    const required = new Set(workspaceSnapshotDocumentIds(files, 'identity-checks'));
    if (files.sourcePackages.some(row => required.has(row.sourcePackageId) && row.sourceDocument === null)) return;
    return files;
  }
  const identities = new WeakMap<SourcePackage, ReturnType<typeof collectTesttakersRosterIdentityValues>>();
  function readIdentities(source: SourcePackage) {
    const known = identities.get(source);
    if (known !== undefined) return known;
    const values = collectTesttakersRosterIdentityValues(source);
    identities.set(source, values);
    return values;
  }

  function committed(change: FileVersionChange | undefined, sources: SourcePackage[], events: WorkspaceActivityEvent[]) {
    if (!state || !change?.written || change.expected !== state.stamp) {
      state = undefined;
      return;
    }
    const {sourcePackages, activityEvents} = state.files;
    for (const source of sources) {
      const index = sourcePackages.findIndex(row => row.sourcePackageId === source.sourcePackageId);
      if (index === -1) sourcePackages.push(source);
      else sourcePackages[index] = source;
    }
    for (const id of literalResourceUnits(events)) state.literalUnits.add(id);
    activityEvents.push(...events);
    state.stamp = change.written;
  }
  return {
    read,
    analysis: () => state?.analysis,
    checked: () => state?.checked,
    identityFiles, readIdentities,
    change: (): FileVersionChange | undefined => state?.stamp ? {expected: state.stamp} : undefined,
    committed,
    invalidate() { state = undefined; }
  };
}
export type WorkspaceUploadBatch = ReturnType<typeof createWorkspaceUploadBatch>;

export function uploadRevision(files: Snapshot, change?: FileVersionChange) {
  return change ? 'catalog:' + change.expected : createWorkspaceSourcePackageReferenceRevision(files);
}
