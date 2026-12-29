import type {
  ContentRelease,
  ContentReleaseRuntimeSnapshot,
  ImportJob,
  ImportJobDiagnostic,
  ParticipantRosterImportSummary,
  SourcePackage,
  Workspace,
  WorkspaceActivityEvent
} from "@testcenter-rewrite-app/domain";
import { zipEntryPathIdentity } from "./archive/zip-entry-acceptance.js";
import { FirstSliceError } from "./first-slice-error.js";
import { createImportDiagnostic } from "./import-diagnostic.js";
import type { CreateImportJobResult } from "./ports/content-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";
import type { RosterImport } from "./roster-import.js";
import {
  extractTesttakersRosterDocumentsFromZipSourcePackage
} from "./roster/participant-roster-source.js";
import { readOriginalRosterDependencyChoices } from "./roster/roster-dependencies.js";
import {
  originalImportReservationDetails,
  sourcePackageImportActivityIds,
  sourcePackageImportActivityTypes,
  sourcePackageImportReservationCode
} from "./source-package-import.js";
import type { SourcePackageImportAttempt } from "./source-package-import.js";
import { requireSourcePackage } from "./source-package-scope.js";
import { buildRuntimeSnapshot } from "./source/runtime-snapshot.js";
import { assembleSourcePackageArchive } from "./source/source-assembly.js";
import { readStandaloneTestcenterFileIdentity } from "./source/testcenter-identity.js";
import { resolveWorkspaceDependencySourcePackages } from "./source/workspace-dependencies.js";
import { createWorkspaceDependencyAnalysis } from "./source/workspace-dependency-candidates.js";
import {readUploadFiles, uploadRevision, type WorkspaceUploadBatch, type FileVersionChange} from './workspace-upload-batch.js';
import type { WorkspaceActivity } from "./workspace-activity.js";
import { literalResourceUnits, selectCurrentWorkspaceFiles } from "./workspace-file-catalog.js";
import { requireWorkspace } from "./workspace-scope.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

type ImportJobsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getSourcePackageById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listSourcePackagesByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "mutateSourcePackageImport"
    | "reserveSourcePackageAssembly"
  >;
  xmlValidationContext: XmlValidationContext;
  now: () => string;
  idGenerator: () => string;
  buildWorkspaceActivity: WorkspaceActivity["buildWorkspaceActivity"];
  readPhysicalRoster: RosterImport["readPhysicalRoster"];
  physicalRosterConflict: RosterImport["physicalRosterConflict"];
  importParticipantRosterDocumentsForWorkspace: RosterImport["importParticipantRosterDocumentsForWorkspace"];
};

export function createImportJobs(dependencies: ImportJobsDependencies) {
  const {
    repository,
    xmlValidationContext,
    now,
    idGenerator,
    buildWorkspaceActivity,
    readPhysicalRoster,
    physicalRosterConflict,
    importParticipantRosterDocumentsForWorkspace
  } = dependencies;

  const sourcePackageImportConflict = (mode: SourcePackageImportAttempt["mode"]) => new FirstSliceError(
    409,
    mode === "retry" ? "source_package_retry_not_allowed" : "source_package_import_conflict",
    mode === "retry"
      ? "This source package changed or another import is in progress. Refresh the source package before retrying."
      : "This source package changed or another import is in progress. Refresh the source package before importing again."
  );

  const readSourcePackageImportDraft = async (workspace: Workspace, sourcePackageId: string) => {
    // Capture history before the source so a completed import with identical
    // source bytes still invalidates a competing attempt.
    const events = await repository.listWorkspaceActivityEventsByWorkspace(
      workspace.tenantId, workspace.workspaceId, sourcePackageImportActivityTypes
    );
    const source = await requireSourcePackage(repository, sourcePackageId);
    if (source.tenantId !== workspace.tenantId || source.workspaceId !== workspace.workspaceId) {
      throw new FirstSliceError(
        409,
        "source_package_workspace_mismatch",
        `Source package '${sourcePackageId}' does not belong to workspace '${workspace.workspaceKey}'.`
      );
    }
    return { source, expectedImportActivityIds: sourcePackageImportActivityIds(source.sourcePackageId, events) };
  };

  const startSourcePackageImport = (
    draft: Pick<SourcePackageImportAttempt, "source" | "expectedImportActivityIds">,
    mode: SourcePackageImportAttempt["mode"],
    authority?: OriginalWorkspaceWriteAuthority
  ): SourcePackageImportAttempt => ({
    ...draft,
    mode,
    job: {
      importJobId: idGenerator(),
      tenantId: draft.source.tenantId,
      workspaceId: draft.source.workspaceId,
      sourcePackageId: draft.source.sourcePackageId,
      status: "running",
      createdAt: now(),
      finishedAt: null,
      diagnostics: [createImportDiagnostic(
        sourcePackageImportReservationCode,
        mode === "retry" ? "Import retry in progress." : "Import in progress.",
        "warning",
        originalImportReservationDetails(authority?.fileMutationId)
      )]
    }
  });

  const createImportJobWithRelease = async (input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    dependencySourcePackageIds?: string[];
    dependencySelectionRevision?: string;
  }, options: {
    currentWorkspaceFilesOnly?: boolean;
    batch?: WorkspaceUploadBatch;
    authority?: OriginalWorkspaceWriteAuthority;
    retry?: {
      workspace: Workspace;
      attempt: SourcePackageImportAttempt;
      correctedSource: SourcePackage;
    };
  } = {}): Promise<CreateImportJobResult & { retrySourcePackage?: SourcePackage }> => {
    if (
      input.dependencySourcePackageIds !== undefined &&
      (!Array.isArray(input.dependencySourcePackageIds) ||
        input.dependencySourcePackageIds.length > 100 ||
        input.dependencySourcePackageIds.some(
          sourcePackageId =>
            typeof sourcePackageId !== "string" || !sourcePackageId.trim()
        ))
    ) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_invalid",
        "dependencySourcePackageIds must contain at most 100 non-empty source package ids."
      );
    }
    const dependencySourcePackageIds = (
      input.dependencySourcePackageIds ?? []
    ).map(sourcePackageId => sourcePackageId.trim());
    if (
      input.dependencySelectionRevision !== undefined &&
      (typeof input.dependencySelectionRevision !== "string" ||
        !/^sha256:[a-f0-9]{64}$/.test(input.dependencySelectionRevision))
    ) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_revision_invalid",
        "dependencySelectionRevision must be a sha256 revision returned by the dependency ambiguity diagnostic."
      );
    }
    if (
      new Set(dependencySourcePackageIds).size !==
      dependencySourcePackageIds.length
    ) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_duplicate",
        "dependencySourcePackageIds must not contain duplicates."
      );
    }
    if (dependencySourcePackageIds.includes(input.sourcePackageId.trim())) {
      throw new FirstSliceError(
        400,
        "source_document_workspace_dependency_selection_root",
        "dependencySourcePackageIds must not contain the root sourcePackageId."
      );
    }
    const { retry, authority, batch } = options;
    const workspace = retry?.workspace ?? await requireWorkspace(
      repository,
      input.tenantKey,
      input.workspaceKey
    );
    const attempt = retry?.attempt ?? startSourcePackageImport(
      await readSourcePackageImportDraft(workspace, input.sourcePackageId), "import", authority
    );
    let sourcePackage = retry?.correctedSource ?? attempt.source;
    let dependency: { source: SourcePackage; event: WorkspaceActivityEvent; expectedRevision: string; change?: FileVersionChange } | undefined;
    let standaloneImportResolution = buildRuntimeSnapshot(sourcePackage, xmlValidationContext);
    const sourceDocumentRejected = xmlValidationContext.profile === "original-19" &&
      standaloneImportResolution.diagnostics.some(diagnostic =>
        diagnostic.severity === "error" && diagnostic.code !== "source_document_runtime_structure_invalid");
    let workspaceDependencyDiagnostic: ImportJobDiagnostic | null = null;
    if (
      !sourceDocumentRejected &&
      (standaloneImportResolution.runtimeSnapshot ||
        readStandaloneTestcenterFileIdentity(sourcePackage)?.fileType ===
          "Testtakers")
    ) {
      const files = await (batch?.read() ?? readUploadFiles(repository, workspace));
      const {sourcePackages: workspaceSourcePackages, activityEvents: workspaceActivityEvents} = files;
      const currentSources = selectCurrentWorkspaceFiles(workspaceSourcePackages, workspaceActivityEvents)
        .filter(source => !options.currentWorkspaceFilesOnly || source.status !== 'rejected');
      const originalRosterChoices = options.currentWorkspaceFilesOnly && sourcePackage.fileName.startsWith('Testtakers/')
        ? readOriginalRosterDependencyChoices(currentSources,workspaceActivityEvents) : undefined;
      const workspaceDependencyResolution =
        resolveWorkspaceDependencySourcePackages({
          rootSourcePackage: sourcePackage,
          workspaceSourcePackages: currentSources,
          originalRosterChoices,
          analysis: batch?.analysis() ?? createWorkspaceDependencyAnalysis(xmlValidationContext.profile, literalResourceUnits(workspaceActivityEvents)),
          dependencySourcePackageIds,
          dependencySelectionRevision: input.dependencySelectionRevision,
          originalFileIds: options.currentWorkspaceFilesOnly === true,
          xmlSchemaProfile: xmlValidationContext.profile
        });
      if (workspaceDependencyResolution.status === "blocked") {
        workspaceDependencyDiagnostic = workspaceDependencyResolution.diagnostic;
      }
      if (workspaceDependencyResolution.status === "resolved") {
        const { archive, members } = assembleSourcePackageArchive(
          workspaceDependencyResolution.sourcePackages,
          options.currentWorkspaceFilesOnly === true
        );
        const sourceBaseName = (sourcePackage.fileName
          .replace(/\\/g, "/")
          .split("/")
          .at(-1) ?? sourcePackage.fileName)
          .replace(/\.[^.]+$/, "")
          .trim() || "workspace-source";
        const dependencySnapshot: SourcePackage = {
          sourcePackageId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          fileName: `${sourceBaseName}.workspace-dependencies.zip`,
          mediaType: "application/zip",
          contentStructure: null,
          sourceDocument: `data:application/zip;base64,${archive.toString("base64")}`,
          status: "uploaded",
          uploadedAt: now()
        };
        const assemblyActivityEvent: WorkspaceActivityEvent = {
          activityEventId: idGenerator(),
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "source_package_assembled",
          actorId: null,
          subjectType: "source_package",
          subjectId: dependencySnapshot.sourcePackageId,
          occurredAt: now(),
          summary: `Workspace dependencies for '${sourcePackage.fileName}' resolved into immutable package '${dependencySnapshot.fileName}'.`,
          details: {
            fileName: dependencySnapshot.fileName,
            sizeBytes: archive.length,
            assemblyMode: "workspace_dependencies",
            rootSourcePackageId: sourcePackage.sourcePackageId,
            dependencySourcePackageIds,
            sourcePackages: members.map(member => ({
              sourcePackageId: member.sourcePackageId,
              fileName: member.fileName,
              sizeBytes: member.bytes.length
            }))
          }
        };
        const change = batch?.change();
        dependency = {
          source: dependencySnapshot,
          event: assemblyActivityEvent,
          expectedRevision: uploadRevision(files, change),
          change
        };
        sourcePackage = dependencySnapshot;
        standaloneImportResolution = buildRuntimeSnapshot(sourcePackage, xmlValidationContext);
        if (options.currentWorkspaceFilesOnly && standaloneImportResolution.runtimeSnapshot &&
            !standaloneImportResolution.diagnostics.length) {
          batch?.checked()?.add(workspaceDependencyResolution.sourcePackages);
        }
      }
    }

    const timestamp = now();
    const importJob: ImportJob = {
      ...attempt.job,
      sourcePackageId: sourcePackage.sourcePackageId,
      status: "completed",
      diagnostics: []
    };
    const importResolution: {
      runtimeSnapshot: ContentReleaseRuntimeSnapshot | null;
      diagnostics: ImportJobDiagnostic[];
      acceptedZipEntryPaths?: string[];
    } = workspaceDependencyDiagnostic
      ? {
          runtimeSnapshot: null,
          diagnostics: [workspaceDependencyDiagnostic]
        }
      : standaloneImportResolution;

    let reservationRequested = false;
    const persistImportOutcome = async (
      job: ImportJob,
      updatedSource: SourcePackage,
      contentRelease: ContentRelease | null,
      activity: Parameters<typeof buildWorkspaceActivity>[0]
    ): Promise<SourcePackage | undefined> => {
      const root = dependency
        ? (retry ? { ...retry.correctedSource, status: updatedSource.status } : attempt.source)
        : updatedSource;
      const activityEvents = [];
      if (dependency && !reservationRequested) activityEvents.push(dependency.event);
      activityEvents.push(buildWorkspaceActivity(dependency ? {
        ...activity,
        details: { ...activity.details, rootSourcePackageId: root.sourcePackageId }
      } : activity));
      if (retry) activityEvents.push(buildWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "source_package_import_retried",
        subjectType: "source_package",
        subjectId: root.sourcePackageId,
        summary: `Import retried for '${root.fileName}'.`,
        details: {
          importJobId: job.importJobId,
          stagedContentReleaseId: contentRelease?.contentReleaseId ?? null
        }
      }));
      const change = batch?.change();
      const committed = await repository.mutateSourcePackageImport({
        kind: "complete",
        attempt,
        checkedAt: now(),
        requiresReservation: reservationRequested,
        updatedSource: root,
        ...(dependency ? {
          dependencySnapshot: updatedSource,
          ...(reservationRequested
            ? { reservedDependencySource: dependency.source }
            : { expectedDependencyRevision: dependency.expectedRevision })
        } : {}),
        importJob: job,
        contentRelease,
        activityEvents
      }, authority, change);
      if (!committed) throw sourcePackageImportConflict(attempt.mode);
      const sources = dependency ? [root, {...updatedSource, sourceDocument: null, contentStructure: null}] : [root];
      batch?.committed(change, sources, activityEvents);
      return retry ? root : undefined;
    };

    const failImport = async (
      diagnostics: ImportJobDiagnostic[]
    ): Promise<CreateImportJobResult & { retrySourcePackage?: SourcePackage }> => {
      const failedImportJob: ImportJob = {
        ...importJob,
        status: "failed",
        finishedAt: timestamp,
        diagnostics
      };

      const retrySourcePackage = await persistImportOutcome(failedImportJob, {
        ...sourcePackage,
        status: "rejected"
      }, null, {
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "import_job_failed",
        subjectType: "import_job",
        subjectId: failedImportJob.importJobId,
        summary: `Import failed for '${sourcePackage.fileName}'.`,
        details: {
          sourcePackageId: sourcePackage.sourcePackageId,
          diagnostics: failedImportJob.diagnostics
        }
      });

      return {
        importJob: failedImportJob,
        stagedContentRelease: null,
        ...(retrySourcePackage ? { retrySourcePackage } : {})
      };
    };

    const rosterDocuments = importResolution.runtimeSnapshot
      ? extractTesttakersRosterDocumentsFromZipSourcePackage(
        sourcePackage,
        importResolution.acceptedZipEntryPaths
          ? new Set(
              importResolution.acceptedZipEntryPaths.map(
                zipEntryPathIdentity
              )
            )
          : undefined
      ) : [];
    try {
      // The existing dependency reservation is needed by ordinary imports and
      // by roster imports, which write participants before the final outcome.
      if (rosterDocuments.length > 0 || (dependency && !retry)) {
        reservationRequested = true;
        if (!await repository.mutateSourcePackageImport({ kind: "reserve", attempt, checkedAt: now() }, authority)) {
          throw sourcePackageImportConflict(attempt.mode);
        }
        if (dependency && !await repository.reserveSourcePackageAssembly({
          assembledSourcePackage: dependency.source,
          assemblyActivityEvent: dependency.event,
          expectedWorkspaceSourcePackageReferenceRevision: dependency.expectedRevision,
          change: dependency.change,
          authority
        })) {
          throw retry ? sourcePackageImportConflict(attempt.mode) : new FirstSliceError(
            409,
            "source_document_workspace_dependency_snapshot_conflict",
            "Workspace dependencies changed while the immutable package was being prepared. Refresh the source packages and retry the import."
          );
        }
        if (dependency) batch?.committed(dependency.change,
          [{...dependency.source, sourceDocument: null, contentStructure: null}], [dependency.event]);
      }
      if (!importResolution.runtimeSnapshot) return await failImport(importResolution.diagnostics);
      let participantRosterImport: ParticipantRosterImportSummary | undefined;
      if (rosterDocuments.length > 0) {
        try {
          // Loose files are validated and imported one at a time. Their
          // operational credentials replace a workspace-wide index, so include
          // the other current physical sources without importing them as part
          // of this job or rewriting their participant rows.
          let physicalRoster: Parameters<typeof importParticipantRosterDocumentsForWorkspace>[0]['physicalRoster'];
          const root = attempt.source;
          if (options.currentWorkspaceFilesOnly && root.fileName.startsWith('Testtakers/')) {
            const {documents, revision} = await readPhysicalRoster(workspace);
            if (!documents.some(document => document.sourcePackageId === root.sourcePackageId)) {
              throw physicalRosterConflict();
            }
            physicalRoster = {revision, siblingDocuments: documents.filter(
              document => document.sourcePackageId !== root.sourcePackageId)};
          }
          const rosterImport =
            await importParticipantRosterDocumentsForWorkspace({
              tenantKey: input.tenantKey,
              workspaceKey: input.workspaceKey,
              rosterDocuments,
              sourcePackageId: sourcePackage.sourcePackageId,
              importJobId: importJob.importJobId,
              physicalRoster,
              authority
            });
          participantRosterImport = {
            sourceFileNames: rosterDocuments.map(
              rosterDocument => rosterDocument.sourceFileName
            ),
            importedCount: rosterImport.importedCount,
            updatedCount: rosterImport.updatedCount,
            operationalLoginCandidateCount:
              rosterImport.operationalLoginCandidates.length
          };
        } catch (error) {
          if (!(error instanceof FirstSliceError) || error.errorCode === 'workspace_file_roster_conflict' ||
              error.errorCode === 'original_workspace_file_mutation_blocked') {
            throw error;
          }
          return await failImport([
            createImportDiagnostic(
              "source_document_testtakers_import_failed",
              `Testtakers import failed compatibility validation (${error.errorCode}).`
            )
          ]);
        }
      }

      const completedImportJob: ImportJob = {
        ...importJob,
        status: "completed",
        finishedAt: timestamp,
        diagnostics: importResolution.diagnostics
      };
      if (importResolution.runtimeSnapshot.bookletEntries.length === 0) {
        const systemCheckCount =
          importResolution.runtimeSnapshot.systemCheckEntries?.length ?? 0;
        const retrySourcePackage = await persistImportOutcome(completedImportJob, {
          ...sourcePackage,
          contentStructure: {
            bookletEntries: [],
            ...(importResolution.runtimeSnapshot.playerEntries?.length
              ? {
                  playerEntries: importResolution.runtimeSnapshot.playerEntries
                }
              : {}),
            systemCheckEntries:
              importResolution.runtimeSnapshot.systemCheckEntries ?? []
          },
          status: "accepted"
        }, null, {
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "import_job_completed",
          subjectType: "import_job",
          subjectId: completedImportJob.importJobId,
          summary: systemCheckCount > 0
            ? `System-check definition import completed for '${sourcePackage.fileName}'.`
            : `Import completed for '${sourcePackage.fileName}' without a content release.`,
          details: {
            sourcePackageId: sourcePackage.sourcePackageId,
            contentReleaseId: null,
            systemCheckCount,
            acceptedZipEntryPaths:
              importResolution.acceptedZipEntryPaths ?? null,
            diagnostics: completedImportJob.diagnostics
          }
        });
        return {
          importJob: completedImportJob,
          stagedContentRelease: null,
          ...(retrySourcePackage ? { retrySourcePackage } : {}),
          ...(participantRosterImport ? { participantRosterImport } : {})
        };
      }
      const stagedContentRelease: ContentRelease = {
        contentReleaseId: idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        importJobId: completedImportJob.importJobId,
        releaseLabel: `${sourcePackage.fileName} import`,
        runtimeSnapshot: importResolution.runtimeSnapshot,
        status: "staged",
        createdAt: timestamp,
        activatedAt: null
      };

      const retrySourcePackage = await persistImportOutcome(completedImportJob, {
        ...sourcePackage,
        status: "accepted"
      }, stagedContentRelease, {
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "import_job_completed",
        subjectType: "import_job",
        subjectId: completedImportJob.importJobId,
        summary: `Import completed for '${sourcePackage.fileName}'.`,
        details: {
          sourcePackageId: sourcePackage.sourcePackageId,
          contentReleaseId: stagedContentRelease.contentReleaseId,
          participantRosterImport: participantRosterImport ?? null,
          acceptedZipEntryPaths:
            importResolution.acceptedZipEntryPaths ?? null,
          diagnostics: completedImportJob.diagnostics
        }
      });

      return {
        importJob: completedImportJob,
        stagedContentRelease,
        ...(retrySourcePackage ? { retrySourcePackage } : {}),
        ...(participantRosterImport ? { participantRosterImport } : {})
      };
    } catch (error) {
      if (reservationRequested) {
        await repository.mutateSourcePackageImport({ kind: "cancel", attempt });
      }
      throw error;
    }
  };

  return {
    readSourcePackageImportDraft,
    startSourcePackageImport,
    createImportJobWithRelease
  };
}

export type ImportJobs = ReturnType<typeof createImportJobs>;
