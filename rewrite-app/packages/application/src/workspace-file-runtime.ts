import type {CheckedWorkspaceRoots} from './workspace-upload-batch.js';
import {createWorkspaceProjectionCache} from './workspace-projection-cache.js';
import type {WorkspaceDocumentIndex} from './workspace-document-index.js';
import {applyWorkspaceDefinitions,workspaceDefinitionChoices,type WorkspaceDefinitionChoice} from './workspace-definition-choice.js';
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";
import type {ContentRelease, ContentReleaseRuntimeSnapshot, ImportJob, ImportJobDiagnostic,
  SourcePackage, Workspace, WorkspaceActivityEvent, WorkspaceFileAvailability} from '@testcenter-rewrite-app/domain';
import type { FirstSliceRepository } from './ports/repository-contracts.js';
import {literalResourceUnits,buildWorkspaceFileCatalog, selectCurrentWorkspaceFiles, type WorkspaceCatalogInput} from './workspace-file-catalog.js';
import {createWorkspaceFilePublicationRevision,type WorkspaceFilePublicationInput} from './workspace-file-publication.js';
import {FirstSliceError} from './first-slice-error.js';
import {createContentReleaseActivationRevision} from './content-release-activation.js';
import {readWorkspaceFileSnapshot} from './workspace-file-snapshot.js';

type Scope = Pick<Workspace, 'tenantId' | 'workspaceId'>;
export type {WorkspaceFileAvailability} from '@testcenter-rewrite-app/domain';
type Compilation = {
  sourcePackage: SourcePackage;
  runtimeSnapshot: ContentReleaseRuntimeSnapshot | null;
  diagnostics: ImportJobDiagnostic[];
  members: Array<{sourcePackageId: string; fileName: string; sizeBytes: number}>;
};
type Current = {
  revision: string;
  compilation: Compilation | null;
  diagnostics: ImportJobDiagnostic[];
};

export function assertRuntimeAvailable(current: Current) {
  if (current.diagnostics.some(value => value.severity === 'error')) {
    throw new FirstSliceError(409, 'workspace_file_runtime_unavailable', 'The current workspace files could not be made available.');
  }
}

/** The persisted release is a fixed origin, not a new test identity for every
 * file edit. Only private runtime projections resolve current file contents. */
export function createWorkspaceFileRuntime(deps: {
  repository: FirstSliceRepository;
  documents?: WorkspaceDocumentIndex;
  project: (source: SourcePackage) => WorkspaceCatalogInput;
  compile: (sources: SourcePackage[], scope: Scope) => Compilation;
  now: () => string;
  id: () => string;
}) {
  const {repository} = deps;
  const cache = createWorkspaceProjectionCache<Current>();
  const ignored = (sourcePackageId: string, fileName: string): ImportJobDiagnostic => ({
    severity: 'warning', code: 'workspace_file_root_ignored',
    message: `Workspace file '${fileName}' has unavailable runtime dependencies and is ignored.`,
    details: {sourcePackageId}
  });
  const read = async (scope: Scope, requireArchive = false,
    proposedFiles?: {sources: SourcePackage[]; activityEvents: WorkspaceActivityEvent[]; definition?: WorkspaceDefinitionChoice},
    checked?: CheckedWorkspaceRoots): Promise<Current> => {
    // Read the version first. A concurrent write can only make this key
    // obsolete. It cannot attach a new version to an older snapshot.
    const version = proposedFiles ? null : await repository.getWorkspaceFileVersion?.(scope.tenantId, scope.workspaceId);
    const known = cache.get(scope, version);
    if (known && !requireArchive) return structuredClone(known);
    const {sourcePackages: sources, activityEvents} = proposedFiles
      ? {sourcePackages: proposedFiles.sources, activityEvents: proposedFiles.activityEvents}
      : await readWorkspaceFileSnapshot(repository, scope, 'runtime');
    const revision = createWorkspaceFilePublicationRevision({sourcePackages: sources, activityEvents},proposedFiles?.definition);
    const previous = version || proposedFiles ? undefined : cache.get(scope, revision);
    if (previous && !requireArchive) return structuredClone(previous);
    const currentSources = selectCurrentWorkspaceFiles(sources, activityEvents)
      .filter(source => source.status !== 'rejected');
    const byId = new Map(currentSources.map(source => [source.sourcePackageId, source]));
    const projectedFiles = currentSources.map(deps.project);
    const projectedById = new Map(projectedFiles.map(source => [source.sourcePackageId,source]));
    const catalog = buildWorkspaceFileCatalog(projectedFiles, {requireDependencies:true, literalUnits:literalResourceUnits(activityEvents)});
    const definitions = workspaceDefinitionChoices(currentSources,activityEvents);
    if (proposedFiles?.definition) definitions.set(proposedFiles.definition.rootSourcePackageId,proposedFiles.definition);
    const units = applyWorkspaceDefinitions(catalog,definitions);
    if (version) deps.documents?.remember(scope, version, currentSources, {catalog, units});
    const roots = catalog.items.filter(file => file.fileType === 'Booklet' || file.fileType === 'SysCheck');
    const included = new Map<string, SourcePackage>();
    const diagnostics: ImportJobDiagnostic[] = [];
    let single: Compilation | null = null, accepted = 0;
    for (const root of roots) {
      const ids = new Set([root.sourcePackageId, ...root.dependencies.map(value => value.sourcePackageId)]);
      const unit = units.get(root.sourcePackageId);
      if (unit === null || catalog.items.some(file => ids.has(file.sourcePackageId) &&
          (unit?.sourcePackageId === file.sourcePackageId ? unit : file).unresolvedReferences.length)) {
        diagnostics.push(ignored(root.sourcePackageId, root.fileName)); continue;
      }
      const members = [...ids].flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
      if (checked?.has(members)) {
        accepted++;
        single = null;
        for (const source of members) included.set(source.sourcePackageId, source);
        continue;
      }
      let compiled: Compilation;
      try { compiled = deps.compile(members, scope); }
      catch { diagnostics.push(ignored(root.sourcePackageId, root.fileName)); continue; }
      if (!compiled.runtimeSnapshot || compiled.diagnostics.some(value => value.severity === 'error')) {
        diagnostics.push(ignored(root.sourcePackageId, root.fileName)); continue;
      }
      accepted++; single = compiled;
      for (const source of members) included.set(source.sourcePackageId, source);
      diagnostics.push(...compiled.diagnostics);
    }
    let compilation: Compilation | null = null;
    try {
      compilation = accepted === 1 && single ? single : accepted > 0 ? deps.compile([...included.values()], scope) : null;
      if (compilation?.diagnostics.some(value => value.severity === 'error')) {
        diagnostics.push(...compilation.diagnostics); compilation = null;
      }
    } catch {
      diagnostics.push({severity: 'error', code: 'workspace_file_compilation_failed',
        message: 'The current workspace files could not be compiled.'});
    }
    if (compilation?.runtimeSnapshot) {
      // Source XMLFile keeps Label node text exactly. Canonical presentation may
      // trim/fallback; retain the physical native value separately for new Tests.
      const nativeLabels = new Map(catalog.items.filter(file => file.fileType === 'Booklet' &&
        projectedById.get(file.sourcePackageId)?.sourceText?.trimStart().startsWith('<'))
        .map(file => [file.metadata.identifier,file.metadata.label]));
      compilation = {...compilation,runtimeSnapshot:{...compilation.runtimeSnapshot,
        bookletEntries:compilation.runtimeSnapshot.bookletEntries.map(booklet => {
          const raw = nativeLabels.get(booklet.bookletKey.replace(/[a-z]/g,letter=>letter.toUpperCase()));
          return raw === undefined || raw === booklet.displayLabel ? booklet : {...booklet,originalBookletLabel:raw};
        })}};
    }
    const current: Current = {revision, compilation, diagnostics};
    if (proposedFiles) return current;
    // Never retain the temporary archive across runtime reads. It is needed
    // only once when the durable origin is created, and can be rebuilt then.
    const retained: Current = {...current, compilation: compilation ? {...compilation, sourcePackage: {...compilation.sourcePackage, sourceDocument: null}} : null};
    const bytes = Buffer.byteLength(JSON.stringify(retained), 'utf8');
    cache.set(scope, version ?? revision, structuredClone(retained), bytes);
    return current;
  };
  const projectRelease = async (release: ContentRelease): Promise<ContentRelease> => {
    const origin = release.runtimeSnapshot.workspaceFilePublication;
    if (!origin) return release;
    const current = await read(release);
    assertRuntimeAvailable(current);
    return {...release, runtimeSnapshot: {
      ...(current.compilation?.runtimeSnapshot ?? {bookletEntries: []}), workspaceFilePublication: origin
    }};
  };
  const buildPublicationEvent = (workspace:Scope, stamp:string) =>
    (eventType: WorkspaceActivityEvent['eventType'], subjectType: WorkspaceActivityEvent['subjectType'],
      subjectId: string, details: WorkspaceActivityEvent['details']): WorkspaceActivityEvent => ({
      activityEventId: deps.id(), tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
      eventType, subjectType, subjectId, actorId: null, occurredAt: stamp, summary: 'Workspace files made available.', details
    });
  const prepareInitialPublication = (workspace:Scope, current:Current,
    activeReleases:ContentRelease[]): (WorkspaceFilePublicationInput & {contentRelease:ContentRelease}) | null => {
    const compiled = current.compilation;
    if (!compiled?.runtimeSnapshot) return null;
    const previous = activeReleases.find(release => release.status === 'active') ?? null;
    const stamp = deps.now();
    const event = buildPublicationEvent(workspace,stamp);
    const source = compiled.sourcePackage;
    const job: ImportJob = {importJobId: deps.id(), tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
      sourcePackageId: source.sourcePackageId, status: 'completed', createdAt: stamp, finishedAt: stamp, diagnostics: current.diagnostics};
    const release: ContentRelease = {contentReleaseId: deps.id(), tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
      importJobId: job.importJobId, releaseLabel: 'Live workspace files', createdAt: stamp, activatedAt: stamp, status: 'active',
      runtimeSnapshot: {...compiled.runtimeSnapshot, workspaceFilePublication: {revision: current.revision, sourcePackageId: source.sourcePackageId}}};
    return {sourcePackage: {...source, status: 'accepted'}, importJob: job,
      contentRelease: release, expectedWorkspaceFileRevision: current.revision, expectedActiveContentReleaseId: previous?.contentReleaseId ?? null,
      expectedActiveContentReleaseRevision: createContentReleaseActivationRevision({
        contentReleases: activeReleases.filter(value => value.status === 'active'), participantSessions: [], testRuns: []
      }),
      activityEvents: [event('source_package_assembled', 'source_package', source.sourcePackageId, {
        assemblyMode: 'workspace_files', workspaceFileRevision: current.revision, sourcePackages: compiled.members,
        importJobId: job.importJobId, contentReleaseId: release.contentReleaseId
      }), event('import_job_completed', 'import_job', job.importJobId, {sourcePackageId: source.sourcePackageId, contentReleaseId: release.contentReleaseId}),
      event('content_release_activated', 'content_release', release.contentReleaseId, {
        previousActiveContentReleaseId: previous?.contentReleaseId ?? null, publicationMode: 'workspace_files', retainedSessions: true
      })]};
  };
  const ensureAvailable = async (workspace: Workspace, authority?: OriginalWorkspaceWriteAuthority, checked?: CheckedWorkspaceRoots): Promise<WorkspaceFileAvailability> => {
    // An active publication already owns the live file projection. No
    // activation or competing draft payload is needed to refresh its files.
    const active = await repository.listContentReleasesByWorkspace(workspace.tenantId, workspace.workspaceId, 'active');
    const live = active.find(release => release.status === 'active' && release.runtimeSnapshot.workspaceFilePublication);
    if (live) {
      const current = await read(workspace, false, undefined, checked);
      const failed = current.diagnostics.some(value => value.severity === 'error');
      return {status: failed ? 'failed' : 'available', revision: current.revision,
        contentReleaseId: failed ? null : live.contentReleaseId, importJobId: null, diagnostics: current.diagnostics};
    }
    // Capture the activation revision before compilation, so a later manual
    // activation cannot be silently overwritten by a fresh post-compile read.
    const expectedActivationRevision = await repository.getContentReleaseActivationRevision(workspace.tenantId, workspace.workspaceId);
    const releases = await repository.listContentReleasesByWorkspace(workspace.tenantId, workspace.workspaceId);
    const origin = releases.find(release => release.runtimeSnapshot.workspaceFilePublication);
    const current = await read(workspace, !origin, undefined, checked);
    const result = (status: WorkspaceFileAvailability['status'], release: ContentRelease | null = null,
      importJobId: string | null = null): WorkspaceFileAvailability => ({status, revision: current.revision,
      contentReleaseId: release?.contentReleaseId ?? null, importJobId, diagnostics: current.diagnostics});
    if (current.diagnostics.some(value => value.severity === 'error')) return result('failed');
    if (origin?.status === 'active') return result('available', origin);
    if (!current.compilation?.runtimeSnapshot) return result('not_ready');
    if (origin) {
      const previous = releases.find(release => release.status === 'active') ?? null;
      const stamp = deps.now();
      const event = buildPublicationEvent(workspace,stamp);
      const committed = await repository.commitContentReleaseActivation({tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId, contentReleaseId: origin.contentReleaseId, activatedAt: stamp,
        expectedRevision: expectedActivationRevision,
        activityEvent: event('content_release_activated', 'content_release', origin.contentReleaseId, {
          previousActiveContentReleaseId: previous?.contentReleaseId ?? null, publicationMode: 'workspace_files', retainedSessions: true
        })}, authority);
      return result(committed ? 'available' : 'conflict', committed ? origin : null);
    }
    const publication = prepareInitialPublication(workspace,current,releases);
    if (!publication) return result('not_ready');
    const committed = await repository.publishWorkspaceFiles(publication, authority);
    if (committed) return result('available', publication.contentRelease, publication.importJob.importJobId);
    // Another first writer may have committed the same workspace origin.
    const winner = (await repository.listContentReleasesByWorkspace(workspace.tenantId, workspace.workspaceId))
      .find(value => value.status === 'active' && value.runtimeSnapshot.workspaceFilePublication);
    return result(winner ? 'available' : 'conflict', winner ?? null);
  };
  return {read, projectRelease, prepareInitialPublication, ensureAvailable};
}
