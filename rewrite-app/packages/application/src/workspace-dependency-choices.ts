import type { OriginalWorkspaceDependencyChoice } from "@testcenter-rewrite-app/contracts";
import type {
  ImportJob,
  SourcePackage,
  Workspace,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { createHash } from "node:crypto";
import { FirstSliceError } from "./first-slice-error.js";
import type { ImportJobs } from "./import-jobs.js";
import type { ContentIntakePort } from "./ports/content-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { originalPhysicalSourceIds } from "./original-workspace-content-type.js";
import { sourcePackageImportActivityIds } from "./source-package-import.js";
import { resolveWorkspaceDependencySourcePackages } from "./source/workspace-dependencies.js";
import { createWorkspaceDependencyAnalysis } from "./source/workspace-dependency-candidates.js";
import { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
import { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
import { collectWorkspaceSourcePackageReferences } from "./source/workspace-source-references.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import { definitionChoice, exactDefinitionCandidates } from "./workspace-definition-choice.js";
import type { WorkspaceDefinitionChoice } from "./workspace-definition-choice.js";
import {
  buildWorkspaceFileCatalog,
  literalResourceUnits,
  selectCurrentWorkspaceFiles,
  workspaceFileReplacementIdentity
} from "./workspace-file-catalog.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

type WorkspaceDependencyChoicesDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getAdminSessionByToken"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listImportJobsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "mutateSourcePackageImport"
  >;
  xmlValidationContext: XmlValidationContext;
  now: () => string;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;

  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "read" | "prepareInitialPublication">;
  compileOriginalWorkspaceFiles: (
    sources: SourcePackage[],
    scope: Pick<Workspace, "tenantId" | "workspaceId">,
    fileName: string
  ) => ReturnType<Parameters<typeof createWorkspaceFileRuntime>[0]["compile"]>;
  startSourcePackageImport: ImportJobs["startSourcePackageImport"];
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
};

export function createWorkspaceDependencyChoices(dependencies: WorkspaceDependencyChoicesDependencies) {
  const {
    repository,
    xmlValidationContext,
    now,
    projectWorkspaceFile,
    workspaceFiles,
    compileOriginalWorkspaceFiles,
    startSourcePackageImport,
    buildWorkspaceActivity
  } = dependencies;

  const originalWorkspaceReplacementHistory = (events: WorkspaceActivityEvent[]) => {
    const history = new Map<string, WorkspaceActivityEvent[]>();
    for (const event of events) {
      const replacementId = event.details.replacementSourcePackageId;
      if (event.eventType !== 'source_package_replaced' || event.details.replacementMode !== 'workspace_file' ||
          typeof replacementId !== 'string') continue;
      const revisions = history.get(replacementId) ?? [];
      revisions.push(event);
      history.set(replacementId,revisions);
    }
    for (const revisions of history.values()) {
      revisions.sort((left,right) => right.occurredAt.localeCompare(left.occurredAt) ||
        right.activityEventId.localeCompare(left.activityEventId));
    }
    return history;
  };

  // A native file may disappear from the live catalog while an immutable import
    // still owns its source. Require both the recorded IDs and a complete current
    // branch through a native replacement. Never turn this into a physical delete.
  function retainedResourceAssemblies(
    source: SourcePackage, sources: SourcePackage[], events: WorkspaceActivityEvent[],
    references: ReturnType<typeof collectWorkspaceSourcePackageReferences>
  ): string[] | undefined {
    const edges = references.filter(row => row.sourcePackageId === source.sourcePackageId);
    if (!edges.length || edges.some(row => !row.historicalAssemblyId)) return;
    const native = originalPhysicalSourceIds(events);
    if (!native.has(source.sourcePackageId) || !source.fileName.startsWith('Resource/') || source.status !== 'accepted') return;
    const current = selectCurrentWorkspaceFiles(sources, events).filter(row => row.status !== 'rejected');
    const catalog = buildWorkspaceFileCatalog(current.map(projectOriginalWorkspaceFile),
      {requireDependencies:true, literalUnits:literalResourceUnits(events)});
    if (catalog.items.some(file => file.dependencies.some(edge => edge.sourcePackageId === source.sourcePackageId)
      || file.unresolvedReferences.some(edge => edge.candidateSourcePackageIds.includes(source.sourcePackageId)))) return;
    const files = new Map(catalog.items.map(file => [file.sourcePackageId,file]));
    const history = originalWorkspaceReplacementHistory(events);
    const known = new Set(sources.filter(row => row.status === 'accepted').map(row => row.sourcePackageId));
    const assemblies: string[] = [];
    for (const {referencingSourcePackageId, historicalAssemblyId} of edges) {
      const root = files.get(referencingSourcePackageId);
      if (!root || !native.has(referencingSourcePackageId) || root.unresolvedReferences.length ||
          root.dependencies.some(edge => files.get(edge.sourcePackageId)?.unresolvedReferences.length !== 0)) return;
      const assembly = events.find(event => event.eventType === 'source_package_assembled' &&
        event.subjectId === historicalAssemblyId && event.details.rootSourcePackageId === referencingSourcePackageId);
      const members = assembly?.details.sourcePackages;
      if (!assembly || !Array.isArray(members) || !sources.some(row => row.sourcePackageId === historicalAssemblyId)) return;
      const ids = new Set(members.map(member => member?.sourcePackageId));
      if (!ids.has(referencingSourcePackageId) || !ids.has(source.sourcePackageId)) return;
      const changed = root.dependencies.some(edge => {
        if (edge.relationship !== 'containsUnit' || ids.has(edge.sourcePackageId)) return false;
        const seen = new Set<string>();
        let id = edge.sourcePackageId;
        while (!seen.has(id)) {
          seen.add(id);
          const links = history.get(id);
          if (links?.length !== 1) return false;
          id = links[0]!.subjectId;
          if (!known.has(id) || !native.has(id)) return false;
          if (ids.has(id)) return true;
        }
        return false;
      });
      if (!changed) return;
      assemblies.push(assembly.subjectId);
    }
    return assemblies;
  }

  const originalDependencyChoiceStale = () => new FirstSliceError(409, 'original_workspace_dependency_choice_stale',
    'Workspace files or the failed import changed. Reload the dependency choices.');

  const originalDependencyChoiceIncompatible = () => new FirstSliceError(409, 'original_workspace_dependency_choice_incompatible',
    'This file does not satisfy the referenced Original workspace dependency.');

  const readOriginalWorkspaceDependencyChoices = async (input: {tenantKey: string; workspaceKey: string; selectedSourcePackageId?: string}) => {
    const {tenantId, workspaceId} = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
    const scope = {tenantId, workspaceId};
    const [sources, events, jobs, releases] = await Promise.all([
      repository.listSourcePackagesByWorkspace(tenantId, workspaceId),
      repository.listWorkspaceActivityEventsByWorkspace(tenantId, workspaceId),
      repository.listImportJobsByWorkspace(tenantId, workspaceId),
      repository.listContentReleasesByWorkspace(tenantId, workspaceId)
    ]);
    const activeRelease = releases.find(row => row.status === 'active');
    const originalRelease = activeRelease?.runtimeSnapshot.workspaceFilePublication ? activeRelease : null;
    const sourceRevision = createWorkspaceSourcePackageReferenceRevision({sourcePackages: sources, activityEvents: events});
    type Branch = {members:SourcePackage[];proposed:Awaited<ReturnType<typeof workspaceFiles.read>>;definition?:WorkspaceDefinitionChoice};
    const choices: Array<{view:OriginalWorkspaceDependencyChoice;root:SourcePackage;referencingId:string;selected?:Branch}> = [];
    const state = {scope,sources,events,sourceRevision,originalRelease,choices};
    if (!originalRelease && (activeRelease || releases.some(release => release.runtimeSnapshot.workspaceFilePublication))) {
      return state;
    }
    const origins = new Set<string>();
    const latestImport = new Map<string, WorkspaceActivityEvent>();
    for (const event of events) {
      if (event.eventType === 'source_package_created' && event.details.intakeMode === 'workspace_file') origins.add(event.subjectId);
      if (event.eventType === 'source_package_replaced' && event.details.replacementMode === 'workspace_file' &&
          typeof event.details.replacementSourcePackageId === 'string') origins.add(event.details.replacementSourcePackageId);
      // A canonical assembly job belongs to its generated snapshot. It cannot
      // resolve a still-rejected physical root in the native files view.
      const rootId = event.details.sourcePackageId;
      if ((event.eventType !== 'import_job_completed' && event.eventType !== 'import_job_failed') || typeof rootId !== 'string') continue;
      const previous = latestImport.get(rootId);
      if (!previous || previous.occurredAt < event.occurredAt ||
          previous.occurredAt === event.occurredAt && previous.activityEventId < event.activityEventId) latestImport.set(rootId, event);
    }
    const jobsById = new Map(jobs.map(job => [job.importJobId, job]));
    const current = selectCurrentWorkspaceFiles(sources, events);
    const usable = current.filter(row => row.status !== 'rejected');
    const projected = usable.map(projectWorkspaceFile);
    const literalUnits = literalResourceUnits(events);
    const analysis = createWorkspaceDependencyAnalysis(xmlValidationContext.profile, literalUnits);
    const identity = (file: ReturnType<typeof projectWorkspaceFile>) => {
      const row = workspaceFileReplacementIdentity(file);
      return JSON.stringify([row.fileType,row.identifier]);
    };
    const occupants = projected.map(file => ({file,identity:identity(file)}));
    const history = originalWorkspaceReplacementHistory(events);
    const roots = current.filter(root => root.status === 'rejected' &&
      /^(?:Booklet|SysCheck)\//.test(root.fileName) && origins.has(root.sourcePackageId))
      .map(root => ({root,links:history.get(root.sourcePackageId) ?? []}))
      .sort((left,right) =>
        (right.links[0]?.occurredAt ?? right.root.uploadedAt).localeCompare(left.links[0]?.occurredAt ?? left.root.uploadedAt) ||
        (right.links[0]?.activityEventId ?? right.root.sourcePackageId).localeCompare(left.links[0]?.activityEventId ?? left.root.sourcePackageId));
    const consideredPredecessors = new Set<string>();
    for (const {root,links} of roots) {
      const rootFile = projectWorkspaceFile(root);
      const rootIdentity = identity(rootFile);
      const duplicates = occupants.filter(row => row.file.fileName === root.fileName || row.identity === rootIdentity);
      let predecessorId: string | undefined;
      if (links.length) {
        const linkedId = links[0]!.subjectId;
        const incumbent = duplicates[0];
        if (links.some(link => link.subjectId !== linkedId) || duplicates.length !== 1 ||
            incumbent?.file.sourcePackageId !== linkedId || incumbent.file.status !== 'accepted' ||
            incumbent.file.fileName !== root.fileName || incumbent.identity !== rootIdentity ||
            !origins.has(linkedId) || consideredPredecessors.has(linkedId)) continue;
        consideredPredecessors.add(linkedId);
        predecessorId = linkedId;
      } else if (duplicates.length) continue;
      const graphSources = predecessorId ? usable.filter(row => row.sourcePackageId !== predecessorId) : usable;
      const graphFiles = predecessorId ? projected.filter(file => file.sourcePackageId !== predecessorId) : projected;
      const last = latestImport.get(root.sourcePackageId);
      const failed = last?.eventType === 'import_job_failed' && jobsById.get(last.subjectId);
      if (!failed || failed.status !== 'failed' || failed.sourcePackageId !== root.sourcePackageId ||
          !failed.diagnostics.some(row => row.code === 'source_document_workspace_dependency_ambiguous' &&
            row.details?.rootSourcePackageId === root.sourcePackageId)) continue;
      const resolution = resolveWorkspaceDependencySourcePackages({rootSourcePackage: root, workspaceSourcePackages: graphSources, analysis,
        originalFileIds: true, xmlSchemaProfile: xmlValidationContext.profile});
      if (resolution.status !== 'blocked' || resolution.diagnostic.code !== 'source_document_workspace_dependency_ambiguous') continue;
      const {details} = resolution.diagnostic;
      const resolverRevision = details?.dependencySelectionRevision;
      const reference = details?.dependencyReference;
      const referencingId = details?.referencingSourcePackageId;
      const advertised = details?.candidateSourcePackages;
      if (typeof resolverRevision !== 'string' || typeof reference !== 'string' || typeof referencingId !== 'string' ||
          !Array.isArray(advertised)) continue;
      const catalog = buildWorkspaceFileCatalog([...graphFiles, rootFile], {requireDependencies:true,literalUnits});
      const filesById = new Map(catalog.items.map(file => [file.sourcePackageId, file]));
      const nativeRoot = filesById.get(root.sourcePackageId);
      const referencingFile = filesById.get(referencingId);
      if (!nativeRoot || !referencingFile) continue;
      const nativeMembers = new Set([root.sourcePackageId, ...nativeRoot.dependencies.map(file => file.sourcePackageId)]);
      const complete = [...nativeMembers].every(id => filesById.get(id)?.unresolvedReferences.length === 0);
      const advertisedIds = advertised.flatMap(item =>
        item && typeof item === 'object' && 'sourcePackageId' in item && typeof item.sourcePackageId === 'string'
          ? [item.sourcePackageId] : []);
      const firstPass = graphSources.filter(candidate => advertisedIds.includes(candidate.sourcePackageId));
      if (firstPass.length < 2) continue;
      const rooted = firstPass.find(candidate => complete && nativeMembers.has(candidate.sourcePackageId) &&
        referencingFile.dependencies.some(file => file.sourcePackageId === candidate.sourcePackageId) &&
        filesById.get(candidate.sourcePackageId)?.metadata.identifier === reference.replace(/[a-z]/g, letter => letter.toUpperCase()));
      const unit = graphSources.find(source => source.sourcePackageId === referencingId);
      const physical = !rooted && unit && firstPass.length === advertised.length &&
        exactDefinitionCandidates(nativeRoot,referencingFile,reference,firstPass.map(file => filesById.get(file.sourcePackageId)!));
      if (!rooted && !physical) continue;
      const compatible = new Set<string>();
      let selected: Branch | undefined;
      for (const candidate of rooted ? [rooted] : firstPass) {
        const id = candidate.sourcePackageId;
        const definition = physical ? definitionChoice(root,unit!,reference,candidate) : undefined;
        const branch = new Set(nativeMembers);
        if (definition) branch.add(id);
        const resolved = resolveWorkspaceDependencySourcePackages({rootSourcePackage:root,workspaceSourcePackages:graphSources,analysis,
          dependencySourcePackageIds:[id],dependencySelectionRevision:resolverRevision,
          originalFileIds:true,xmlSchemaProfile:xmlValidationContext.profile});
        if (resolved.status !== 'resolved' || resolved.sourcePackages.length !== branch.size ||
            !resolved.sourcePackages.every(member => branch.has(member.sourcePackageId))) continue;
        const proposed = await workspaceFiles.read(scope,true,{
          sources:sources.map(file => file.sourcePackageId === root.sourcePackageId ? {...root,status:'accepted'} : file),
          activityEvents:events,definition
        });
        const members = proposed.compilation?.runtimeSnapshot ? new Set(proposed.compilation.members.map(file => file.sourcePackageId)) : null;
        if (!members || ![...branch].every(member => members.has(member)) || proposed.diagnostics.some(row => row.severity === 'error')) continue;
        compatible.add(id);
        if (id === input.selectedSourcePackageId) selected = {members:resolved.sourcePackages,proposed,definition};
      }
      if (!compatible.size) continue;
      const candidates = firstPass.map(candidate => ({sourcePackageId:candidate.sourcePackageId,fileName:candidate.fileName,
        compatible:compatible.has(candidate.sourcePackageId)})).sort((left,right) => left.fileName.localeCompare(right.fileName));
      const view: OriginalWorkspaceDependencyChoice = {
        rootSourcePackageId: root.sourcePackageId,rootFileName: root.fileName,importJobId: failed.importJobId,
        revision: 'sha256:' + createHash('sha256').update(JSON.stringify([
          sourceRevision, originalRelease?.contentReleaseId, originalRelease?.activatedAt, failed.importJobId, resolverRevision
        ])).digest('hex'),
        referencingFileName: referencingFile.fileName,dependencyReference: reference,candidates
      };
      choices.push({view,root,referencingId,selected});
    }
    return state;
  };

  const resolveOriginalWorkspaceDependencyChoice: ContentIntakePort['resolveOriginalWorkspaceDependencyChoice'] = async input => {
    const state = await readOriginalWorkspaceDependencyChoices(input);
    const choice = state.choices.find(row => row.view.rootSourcePackageId === input.rootSourcePackageId);
    if (!choice || choice.view.importJobId !== input.importJobId || choice.view.revision !== input.revision) {
      throw originalDependencyChoiceStale();
    }
    const branch = choice.selected;
    if (!branch || !choice.view.candidates.some(candidate => candidate.compatible && candidate.sourcePackageId === input.selectedSourcePackageId)) {
      throw originalDependencyChoiceIncompatible();
    }
    const initialPublication = !state.originalRelease ? workspaceFiles.prepareInitialPublication(state.scope,branch.proposed,[]) : null;
    const originalRelease = state.originalRelease ?? initialPublication?.contentRelease;
    if (!originalRelease) throw new FirstSliceError(409, 'original_workspace_dependency_choice_publication_unavailable',
      'The corrected workspace cannot be made available to participants.');
    const originalReleaseId = originalRelease.contentReleaseId;
    const root = {...choice.root,status:'accepted' as const};
    const fileName = root.fileName.slice(root.fileName.indexOf('/')+1).replace(/\.xml$/i,'')+'.workspace-dependencies.zip';
    const assembled = compileOriginalWorkspaceFiles(branch.members,state.scope,fileName);
    if (!assembled.runtimeSnapshot || assembled.diagnostics.some(row => row.severity === 'error')) throw originalDependencyChoiceIncompatible();
    const attempt = startSourcePackageImport({
      source: choice.root,
      expectedImportActivityIds: sourcePackageImportActivityIds(root.sourcePackageId,state.events)
    }, 'import');
    const importJob: ImportJob = {...attempt.job,sourcePackageId:assembled.sourcePackage.sourcePackageId,
      status:'completed',finishedAt:now(),diagnostics:assembled.diagnostics};
    const actor = await repository.getAdminSessionByToken(input.authority.token);
    if (!actor) throw new FirstSliceError(403,'original_admin_token_invalid','Invalid admin token.');
    const assembly = buildWorkspaceActivity({...state.scope,eventType:'source_package_assembled',subjectType:'source_package',
      actorId:actor.adminUserId,
      subjectId:assembled.sourcePackage.sourcePackageId,summary:`Workspace dependencies for '${root.fileName}' resolved into an immutable package.`,
      details:{assemblyMode:'workspace_dependencies',rootSourcePackageId:root.sourcePackageId,
        dependencySourcePackageIds:[input.selectedSourcePackageId],sourcePackages:assembled.members,
        originalDependencyChoice:{referencingSourcePackageId:choice.referencingId,
          reference:choice.view.dependencyReference,selectedSourcePackageId:input.selectedSourcePackageId,
          ...(branch.definition ? {definitionRevision:branch.definition.definitionRevision} : {})}}});
    const completed = buildWorkspaceActivity({...state.scope,eventType:'import_job_completed',subjectType:'import_job',
      actorId:actor.adminUserId,
      subjectId:importJob.importJobId,summary:`Native workspace dependency choice completed for '${root.fileName}'.`,
      details:{rootSourcePackageId:root.sourcePackageId,sourcePackageId:assembled.sourcePackage.sourcePackageId,
        previousImportJobId:input.importJobId,originalContentReleaseId:originalReleaseId,contentReleaseId:null}});
    const committed = await repository.mutateSourcePackageImport({kind:'complete',attempt,checkedAt:now(),
      requiresReservation:false,updatedSource:root,dependencySnapshot:assembled.sourcePackage,
      expectedDependencyRevision:state.sourceRevision,importJob,contentRelease:null,activityEvents:[assembly,completed],
      originalDependencyChoice:{authority:input.authority,failedImportJobId:input.importJobId,
        ...(branch.definition ? {definitionRevision:branch.definition.definitionRevision} : {}),
        activeContentReleaseId:originalReleaseId,activeContentReleaseActivatedAt:originalRelease.activatedAt,
        ...(initialPublication ? {initialPublication} : {})}},input.authority);
    if (!committed) throw originalDependencyChoiceStale();
    return {rootSourcePackageId:root.sourcePackageId, sourcePackageId:assembled.sourcePackage.sourcePackageId,
      importJobId:importJob.importJobId,contentReleaseId:originalReleaseId};
  };

  return {
    retainedResourceAssemblies,
    readOriginalWorkspaceDependencyChoices,
    resolveOriginalWorkspaceDependencyChoice
  };
}

export type WorkspaceDependencyChoices = ReturnType<typeof createWorkspaceDependencyChoices>;
