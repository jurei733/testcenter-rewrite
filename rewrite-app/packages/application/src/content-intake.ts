import type {
  ContentRelease,
  SourcePackage,
  WorkspaceActivityEvent,
  WorkspaceSourcePackageDeletion
} from "@testcenter-rewrite-app/domain";
import { listOpenMonitorRunsForActiveRelease } from "./active-release-runs.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { ImportJobs } from "./import-jobs.js";
import type {
  ActivateContentReleaseBlockedDetails,
  ContentIntakePort,
  ContentReleaseActivationSummary
} from "./ports/content-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import { selectOriginalPhysicalWorkspaceFiles } from "./original-workspace-content-type.js";
import { requireContentRelease } from "./participant-scope.js";
import type { SourceIdentityChecks } from "./source-identity-checks.js";
import { requireSourcePackage } from "./source-package-scope.js";
import { assembleSourcePackageArchive } from "./source/source-assembly.js";
import {
  buildSourcePackageDeletionReadiness,
  readSourcePackageDeletionContext
} from "./source/source-package-deletion.js";
import {
  normalizeOptionalSourceDocument,
  normalizeOptionalSourcePackageFileName,
  normalizeOptionalSourcePackageText,
  normalizeSourcePackageFileName,
  normalizeSourcePackageText
} from "./source/source-package-input.js";
import { createWorkspaceSourcePackageReferenceRevision } from "./source/workspace-dependency-revision.js";
import { collectWorkspaceSourcePackageReferences } from "./source/workspace-source-references.js";
import type { WorkspaceActivity } from "./workspace-activity.js";
import type { WorkspaceDependencyChoices } from "./workspace-dependency-choices.js";
import { selectCurrentWorkspaceFiles } from "./workspace-file-catalog.js";
import type { WorkspaceFileChanges } from "./workspace-file-changes.js";
import type { createWorkspaceFileRuntime } from "./workspace-file-runtime.js";
import { requireWorkspace } from "./workspace-scope.js";
import type { WorkspaceUploads } from "./workspace-uploads.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

type ContentIntakeDependencies = {
  repository: Pick<FirstSliceRepository,
    | "commitContentReleaseActivation"
    | "deleteSourcePackageAggregate"
    | "getContentReleaseActivationRevision"
    | "getContentReleaseById"
    | "getSourcePackageById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listImportJobsByWorkspace"
    | "listLatestParticipantTestStateLogsByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
    | "reserveSourcePackageAssembly"
    | "saveSourcePackage"
  >;
  xmlValidationContext: XmlValidationContext;
  now: () => string;
  idGenerator: () => string;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "projectRelease">;
  workspaceActivity: WorkspaceActivity;
  sourceIdentityChecks: SourceIdentityChecks;
  importJobs: ImportJobs;
  fileChanges: Pick<WorkspaceFileChanges, "replaceSourcePackageInternal" | "importRosterOnlyWorkspaceFile">;
  uploads: WorkspaceUploads;
  dependencyChoices: WorkspaceDependencyChoices;
};

export function createContentIntake(dependencies: ContentIntakeDependencies): ContentIntakePort {
  const {
    repository,
    xmlValidationContext,
    now,
    idGenerator,
    workspaceFiles,
    workspaceActivity,
    sourceIdentityChecks,
    importJobs,
    fileChanges,
    uploads,
    dependencyChoices
  } = dependencies;
  const { buildWorkspaceActivity, recordWorkspaceActivity } = workspaceActivity;
  const {
    assertWorkspaceSourcePackageIdentitiesAvailable,
    assertTenantTesttakersIdentitiesAvailable
  } = sourceIdentityChecks;
  const {
    readSourcePackageImportDraft,
    startSourcePackageImport,
    createImportJobWithRelease
  } = importJobs;
  const { replaceSourcePackageInternal, importRosterOnlyWorkspaceFile } = fileChanges;
  const { uploadWorkspaceFile, uploadOriginalWorkspaceFiles } = uploads;
  const {
    retainedResourceAssemblies,
    readOriginalWorkspaceDependencyChoices,
    resolveOriginalWorkspaceDependencyChoice
  } = dependencyChoices;

  return {
    async createSourcePackage(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const sourceDocument = normalizeOptionalSourceDocument(
        input.sourceDocument
      );
      const sourcePackage: SourcePackage = {
        sourcePackageId: idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        fileName: normalizeSourcePackageFileName(input.fileName),
        mediaType: normalizeSourcePackageText(
          input.mediaType,
          "mediaType",
          "source_package_media_type_required"
        ),
        contentStructure: input.contentStructure ?? null,
        sourceDocument: sourceDocument ?? null,
        status: "uploaded",
        uploadedAt: now()
      };
      await assertWorkspaceSourcePackageIdentitiesAvailable({
        workspace,
        sourcePackage
      });
      await assertTenantTesttakersIdentitiesAvailable({
        workspace,
        sourcePackage
      });
      await repository.saveSourcePackage(sourcePackage);
      await recordWorkspaceActivity({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: "source_package_created",
        subjectType: "source_package",
        subjectId: sourcePackage.sourcePackageId,
        summary: `Source package '${sourcePackage.fileName}' uploaded.`,
        details: {
          fileName: sourcePackage.fileName,
          mediaType: sourcePackage.mediaType
        }
      });
      return sourcePackage;
    },
    async assembleSourcePackages(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      if (
        !Array.isArray(input.sourcePackageIds) ||
        input.sourcePackageIds.length < 2 ||
        input.sourcePackageIds.length > 100 ||
        input.sourcePackageIds.some(
          sourcePackageId =>
            typeof sourcePackageId !== "string" || !sourcePackageId.trim()
        )
      ) {
        throw new FirstSliceError(
          400,
          "source_package_assembly_selection_invalid",
          "sourcePackageIds must contain between 2 and 100 source package ids."
        );
      }
      const sourcePackageIds = input.sourcePackageIds.map(sourcePackageId =>
        sourcePackageId.trim()
      );
      if (new Set(sourcePackageIds).size !== sourcePackageIds.length) {
        throw new FirstSliceError(
          400,
          "source_package_assembly_selection_duplicate",
          "sourcePackageIds must not contain duplicates."
        );
      }
      const [workspaceSourcePackages, workspaceActivityEvents] =
        await Promise.all([
          repository.listSourcePackagesByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          ),
          repository.listWorkspaceActivityEventsByWorkspace(
            workspace.tenantId,
            workspace.workspaceId
          )
        ]);
      const sourcePackageById = new Map(
        workspaceSourcePackages.map(sourcePackage => [
          sourcePackage.sourcePackageId,
          sourcePackage
        ])
      );
      const sourcePackages = sourcePackageIds.map(sourcePackageId => {
        const sourcePackage = sourcePackageById.get(sourcePackageId);
        if (!sourcePackage) {
          throw new FirstSliceError(
            404,
            "source_package_not_found",
            `Source package '${sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
          );
        }
        return sourcePackage;
      });
      const fileNameInput = normalizeSourcePackageFileName(input.fileName);
      const fileName = normalizeSourcePackageFileName(
        fileNameInput.toLowerCase().endsWith(".zip")
          ? fileNameInput
          : `${fileNameInput}.zip`
      );
      const { archive, members } = assembleSourcePackageArchive(sourcePackages);
      const assembledSourcePackage: SourcePackage = {
        sourcePackageId: idGenerator(),
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        fileName,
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
        subjectId: assembledSourcePackage.sourcePackageId,
        occurredAt: now(),
        summary: `Source package '${assembledSourcePackage.fileName}' assembled from ${members.length} uploaded files.`,
        details: {
          fileName: assembledSourcePackage.fileName,
          sizeBytes: archive.length,
          sourcePackages: members.map(member => ({
            sourcePackageId: member.sourcePackageId,
            fileName: member.fileName,
            sizeBytes: member.bytes.length
          }))
        }
      };
      const reserved =
        await repository.reserveSourcePackageAssembly({
          assembledSourcePackage,
          assemblyActivityEvent,
          expectedWorkspaceSourcePackageReferenceRevision:
            createWorkspaceSourcePackageReferenceRevision({
              sourcePackages: workspaceSourcePackages,
              activityEvents: workspaceActivityEvents
            })
        });
      if (!reserved) {
        throw new FirstSliceError(
          409,
          "source_package_assembly_conflict",
          "Workspace files changed while the package was being assembled. Refresh the source packages and retry the assembly."
        );
      }
      const importResult = await createImportJobWithRelease({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        sourcePackageId: assembledSourcePackage.sourcePackageId
      });
      return {
        sourcePackage:
          (await repository.getSourcePackageById(
            assembledSourcePackage.sourcePackageId
          )) ?? assembledSourcePackage,
        assembledFrom: members.map(member => ({
          sourcePackageId: member.sourcePackageId,
          fileName: member.fileName,
          sizeBytes: member.bytes.length
        })),
        ...importResult
      };
    },
    async createImportJob(input) {
      const result = await createImportJobWithRelease(input);
      return result.importJob;
    },
    async retrySourcePackageImport(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const draft = await readSourcePackageImportDraft(workspace, input.sourcePackageId);
      const sourcePackage = draft.source;
      if (sourcePackage.status === "accepted") {
        throw new FirstSliceError(
          409,
          "source_package_retry_not_allowed",
          `Source package '${sourcePackage.fileName}' was already imported successfully. Create a replacement to preserve the imported version.`
        );
      }

      const fileName = normalizeOptionalSourcePackageFileName(input.fileName);
      const mediaType = normalizeOptionalSourcePackageText(
        input.mediaType,
        "mediaType",
        "source_package_media_type_required"
      );
      const sourceDocument = normalizeOptionalSourceDocument(
        input.sourceDocument
      );
      const updatedSourcePackage: SourcePackage = {
        ...sourcePackage,
        fileName: fileName ?? sourcePackage.fileName,
        mediaType: mediaType ?? sourcePackage.mediaType,
        contentStructure:
          input.contentStructure !== undefined
            ? input.contentStructure
            : sourcePackage.contentStructure,
        sourceDocument:
          sourceDocument !== undefined
            ? sourceDocument
            : sourcePackage.sourceDocument,
        status: "uploaded"
      };

      await assertWorkspaceSourcePackageIdentitiesAvailable({
        workspace,
        sourcePackage: updatedSourcePackage,
        excludedSourcePackageIds: [sourcePackage.sourcePackageId]
      });
      await assertTenantTesttakersIdentitiesAvailable({
        workspace,
        sourcePackage: updatedSourcePackage,
        excludedSourcePackageIds: [sourcePackage.sourcePackageId]
      });
      const attempt = startSourcePackageImport(draft, "retry");
      const result = await createImportJobWithRelease({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        sourcePackageId: updatedSourcePackage.sourcePackageId
      }, { retry: { workspace, attempt, correctedSource: updatedSourcePackage } });
      if (!result.retrySourcePackage) {
        throw new Error("Source package retry completed without its committed source.");
      }
      return {
        sourcePackage: result.retrySourcePackage,
        importJob: result.importJob,
        stagedContentRelease: result.stagedContentRelease,
        ...(result.participantRosterImport
          ? { participantRosterImport: result.participantRosterImport }
          : {})
      };
    },
    replaceSourcePackage: input => replaceSourcePackageInternal(input),
    uploadWorkspaceFile,
    uploadOriginalWorkspaceFiles,
    async getOriginalWorkspaceDependencyChoices(input) {
      return {choices:(await readOriginalWorkspaceDependencyChoices(input)).choices.map(row => row.view)};
    },
    resolveOriginalWorkspaceDependencyChoice,
    replaceWorkspaceFile: input => replaceSourcePackageInternal({...input, fileName: ''}, true),
    async deleteSourcePackage(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const sourcePackage = await requireSourcePackage(repository, input.sourcePackageId);
      if (
        sourcePackage.tenantId !== workspace.tenantId ||
        sourcePackage.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "source_package_not_found",
          `Source package '${input.sourcePackageId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }
      if (input.confirmation !== sourcePackage.fileName) {
        throw new FirstSliceError(
          400,
          "source_package_delete_confirmation_mismatch",
          `Confirm deletion by sending the exact file name '${sourcePackage.fileName}'.`
        );
      }

      const { sourcePackages, activityEvents, importJobs, contentReleases, participantSessions, testRuns } =
        await readSourcePackageDeletionContext(repository, sourcePackage);
      if (input.authority && !selectCurrentWorkspaceFiles(sourcePackages, activityEvents)
        .some(source => source.sourcePackageId === sourcePackage.sourcePackageId)) {
        throw new FirstSliceError(404, "source_package_not_found", "File not found.");
      }
      const references = collectWorkspaceSourcePackageReferences({
        sourcePackages, activityEvents, xmlSchemaProfile: xmlValidationContext.profile
      });
      const readiness = buildSourcePackageDeletionReadiness({
        sourcePackage, importJobs, contentReleases, participantSessions, testRuns,
        workspaceSourcePackageReferences: references
      });
      const retained = input.authority && !readiness.canDelete && !readiness.importJobs.length &&
        readiness.blockingDependencies.every(row => row.dependencyType === 'workspace_source_package_reference')
        ? retainedResourceAssemblies(sourcePackage, sourcePackages, activityEvents, references) : undefined;
      if (!readiness.canDelete && !retained) {
        throw new FirstSliceError(
          409,
          "source_package_delete_blocked",
          `Source package '${sourcePackage.fileName}' is still used and was not deleted.`,
          readiness
        );
      }

      const deletion: WorkspaceSourcePackageDeletion = {
        sourcePackageId: sourcePackage.sourcePackageId,
        fileName: sourcePackage.fileName,
        deletedImportJobCount: readiness.importJobs.length,
        deletedContentReleaseCount: readiness.contentReleases.length
      };
      const deletionActivity = {
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        eventType: retained ? "workspace_file_removed" : "source_package_deleted",
        subjectType: "source_package",
        subjectId: sourcePackage.sourcePackageId,
        summary: retained ? "Workspace file removed. Its source is retained for existing imports." :
          `Source package '${sourcePackage.fileName}' deleted.`,
        details: {
          ...(retained ? {retainedAssemblyIds: retained} : {}),
          fileName: sourcePackage.fileName,
          mediaType: sourcePackage.mediaType,
          deletedImportJobCount: deletion.deletedImportJobCount,
          deletedContentReleaseCount: deletion.deletedContentReleaseCount
        }
      } satisfies Parameters<typeof buildWorkspaceActivity>[0];
      const recordsDeletionAtomically = Boolean(input.authority) || sourcePackage.fileName.startsWith('Testtakers/');
      const deleted = await repository.deleteSourcePackageAggregate({
        tenantId: workspace.tenantId,
        workspaceId: workspace.workspaceId,
        sourcePackageId: sourcePackage.sourcePackageId,
        expectedImportJobIds: readiness.importJobs.map(
          importJob => importJob.importJobId
        ),
        expectedContentReleaseIds: readiness.contentReleases.map(
          contentRelease => contentRelease.contentReleaseId
        ),
        expectedWorkspaceSourcePackageReferenceRevision:
          createWorkspaceSourcePackageReferenceRevision({
            sourcePackages,
            activityEvents
          }),
        authority: input.authority,
        ...(recordsDeletionAtomically ? {
          deletionActivityEvent: buildWorkspaceActivity(deletionActivity)
        } : {})
      });
      if (!deleted) {
        throw new FirstSliceError(
          409,
          "source_package_delete_conflict",
          "Source package dependencies changed while deletion was being confirmed. Refresh deletion readiness and try again."
        );
      }

      if (!recordsDeletionAtomically) await recordWorkspaceActivity(deletionActivity);
      if(sourcePackage.fileName.startsWith('Testtakers/')&&selectOriginalPhysicalWorkspaceFiles({sourcePackages,activityEvents}).some(row=>row.sourcePackageId===sourcePackage.sourcePackageId))await importRosterOnlyWorkspaceFile(sourcePackage,input,input.authority);
      return deletion;
    },
    async activateContentRelease(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const expectedRevision = await repository.getContentReleaseActivationRevision(workspace.tenantId, workspace.workspaceId);
      const targetRelease = await requireContentRelease(
        repository,
        input.contentReleaseId
      );

      if (
        targetRelease.tenantId !== workspace.tenantId ||
        targetRelease.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "content_release_not_found",
          `Content release '${input.contentReleaseId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      const activatedAt = now();
      const workspaceReleases = await repository.listContentReleasesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const activeRelease =
        workspaceReleases.find(release => release.status === "active") ?? null;
      const supersededOpenRuns =
        activeRelease &&
        activeRelease.contentReleaseId !== targetRelease.contentReleaseId
          ? await listOpenMonitorRunsForActiveRelease({
              repository,
              tenantId: workspace.tenantId,
              workspaceId: workspace.workspaceId,
              activeContentRelease: activeRelease,
              resolveRelease: workspaceFiles.projectRelease,
              timestamp: activatedAt
            })
          : [];

      if (
        activeRelease &&
        activeRelease.contentReleaseId !== targetRelease.contentReleaseId &&
        !input.forceActivation &&
        supersededOpenRuns.length > 0
      ) {
        await recordWorkspaceActivity({
          tenantId: workspace.tenantId,
          workspaceId: workspace.workspaceId,
          eventType: "content_release_activation_blocked",
          actorId: input.activatedByActorId,
          subjectType: "content_release",
          subjectId: targetRelease.contentReleaseId,
          summary: `Activation blocked for release '${targetRelease.contentReleaseId}'.`,
          details: {
            activeContentReleaseId: activeRelease.contentReleaseId,
            openRuns: supersededOpenRuns
          }
        });

        throw new FirstSliceError(
          409,
          "active_content_release_has_open_runs",
          `Active content release '${activeRelease.contentReleaseId}' still has ${supersededOpenRuns.length} open run(s). Re-submit with forceActivation to supersede it.`,
          {
            activeContentReleaseId: activeRelease.contentReleaseId,
            openRuns: supersededOpenRuns
          } satisfies ActivateContentReleaseBlockedDetails
        );
      }

      const activatedRelease: ContentRelease = {...targetRelease, status: "active", activatedAt};
      const activation: ContentReleaseActivationSummary = {
        forced: Boolean(input.forceActivation),
        previousActiveContentReleaseId: activeRelease?.contentReleaseId ?? null,
        supersededOpenRunCount: supersededOpenRuns.length,
        supersededOpenRuns
      };
      const committed = await repository.commitContentReleaseActivation({
        tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
        contentReleaseId: targetRelease.contentReleaseId, activatedAt, expectedRevision,
        activityEvent: {
          activityEventId: idGenerator(), tenantId: workspace.tenantId, workspaceId: workspace.workspaceId,
          eventType: "content_release_activated", actorId: input.activatedByActorId ?? null,
          subjectType: "content_release", subjectId: targetRelease.contentReleaseId, occurredAt: activatedAt,
          summary: `Content release '${targetRelease.contentReleaseId}' activated.`, details: activation
        }
      });
      if (!committed) throw new FirstSliceError(409, "content_release_activation_conflict",
        "Workspace content or participant state changed during activation. Reload and try again.");
      return {
        contentRelease: activatedRelease,
        activation
      };
    }
  };
}
