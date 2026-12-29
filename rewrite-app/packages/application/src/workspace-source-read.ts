import { workspaceFileTypes } from "@testcenter-rewrite-app/domain";
import type {
  WorkspaceSourcePackageListItem,
  WorkspaceSourcePackageListSummary
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceDependencies } from "./ports/service-contracts.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import type { createOriginalResourcePackages } from "./original-resource-package.js";
import { applyWorkspaceArchiveTimestamps } from "./original-workspace-archive.js";
import {
  readWorkspaceFileReport,
  workspaceFileOverwriteWarning
} from "./original-workspace-file-report.js";
import { buildWorkspaceSourcePackageDependencyGraph } from "./reporting/source-dependency-graph.js";
import { formatSourcePackagesCsv } from "./reporting/workspace-csv.js";
import { toSourcePackageListSummary } from "./reporting/workspace-releases.js";
import { requireSourcePackage } from "./source-package-scope.js";
import { decodePersistedSourceDocument } from "./source/source-document.js";
import {
  buildSourcePackageDeletionReadiness,
  readSourcePackageDeletionContext
} from "./source/source-package-deletion.js";
import { readPersistedSourceText } from "./source/source-text.js";
import { classifyWorkspaceSourcePackage } from "./source/workspace-file-projection.js";
import type { projectOriginalWorkspaceFile } from "./source/workspace-file-projection.js";
import { collectWorkspaceSourcePackageReferences } from "./source/workspace-source-references.js";
import { applyWorkspaceDefinitions, workspaceDefinitionChoices } from "./workspace-definition-choice.js";
import {
  buildWorkspaceFileCatalog,
  literalResourceUnits,
  selectCurrentWorkspaceFiles
} from "./workspace-file-catalog.js";
import { requireWorkspace } from "./workspace-scope.js";
import { readWorkspaceFileSnapshot } from "./workspace-file-snapshot.js";
import { createWorkspaceProjectionCache } from "./workspace-projection-cache.js";
import { validateXmlEncoding } from "./xml/xml-encoding.js";
import { validateTestcenterXmlSourceDocument } from "./xml/xml-source-validation.js";
import type { XmlValidationContext } from "./xml/xml-source-validation.js";

export type WorkspaceSourceReadDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getSourcePackageById"
    | "readWorkspaceFileSnapshot"
    | "getWorkspaceFileVersion"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listImportJobsByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listSourcePackagesByWorkspace"
    | "listTestRunsByWorkspace"
    | "listWorkspaceActivityEventsByWorkspace"
  >;
  dependencies: Pick<FirstSliceDependencies, "originalUiVersion">;
  xmlValidationContext: XmlValidationContext;
  projectWorkspaceFile: typeof projectOriginalWorkspaceFile;
  originalResourcePackages: Pick<ReturnType<typeof createOriginalResourcePackages>, "metadata">;
};

type WorkspaceSourceRead = Pick<WorkspaceAdminReadPort,
  | "getSourcePackageDetail"
  | "downloadSourcePackage"
  | "getSourcePackageDeletionReadiness"
  | "getWorkspaceFileCatalog"
  | "listSourcePackages"
  | "exportSourcePackagesCsv"
>;

export function createWorkspaceSourceRead(context: WorkspaceSourceReadDependencies): WorkspaceSourceRead {
  // Native downloads resolve the original file name against this same listing.
  // Cache only the public catalog, never credentials, scope checks or file bytes.
  const listing = createWorkspaceProjectionCache<Awaited<ReturnType<WorkspaceSourceRead["getWorkspaceFileCatalog"]>>>(8 * 1024 * 1024);
  const {
    dependencies,
    repository,
    xmlValidationContext,
    projectWorkspaceFile,
    originalResourcePackages
  } = context;

  return {
    async getSourcePackageDetail(input) {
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

      const [
        allSourcePackages,
        allImportJobs,
        allContentReleases,
        activityEvents
      ] = await Promise.all([
        repository.listSourcePackagesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listImportJobsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listWorkspaceActivityEventsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      ]);
      const importJobs = allImportJobs
        .filter(importJob => importJob.sourcePackageId === sourcePackage.sourcePackageId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
      const importJobIds = new Set(importJobs.map(importJob => importJob.importJobId));
      const contentReleases = allContentReleases
        .filter(contentRelease => importJobIds.has(contentRelease.importJobId))
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

      return {
        sourcePackage,
        importJobs,
        contentReleases,
        dependencyGraph: buildWorkspaceSourcePackageDependencyGraph({
          rootSourcePackage: sourcePackage,
          sourcePackages: allSourcePackages,
          importJobs: allImportJobs,
          contentReleases: allContentReleases,
          activityEvents
        })
      };
    },
    async downloadSourcePackage(input) {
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

      const decodedDocument = decodePersistedSourceDocument(sourcePackage);
      if (!decodedDocument) {
        throw new FirstSliceError(
          409,
          "source_package_download_unavailable",
          `Source package '${input.sourcePackageId}' has no downloadable source document.`
        );
      }

      return {
        fileName: sourcePackage.fileName,
        mediaType: decodedDocument.mediaType,
        sizeBytes: decodedDocument.bytes.byteLength,
        dataBase64: decodedDocument.bytes.toString("base64")
      };
    },
    async getSourcePackageDeletionReadiness(input) {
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

      const { sourcePackages, activityEvents, importJobs, contentReleases, participantSessions, testRuns } =
        await readSourcePackageDeletionContext(repository, sourcePackage);

      return buildSourcePackageDeletionReadiness({
        sourcePackage,
        importJobs,
        contentReleases,
        participantSessions,
        testRuns,
        workspaceSourcePackageReferences:
          collectWorkspaceSourcePackageReferences({
            sourcePackages,
            activityEvents,
            xmlSchemaProfile: xmlValidationContext.profile
          })
      });
    },
    async getWorkspaceFileCatalog(input) {
      const workspace = await requireWorkspace(repository, input.tenantKey, input.workspaceKey);
      const version = input.original?.includeDependencies === false
        ? await repository.getWorkspaceFileVersion?.(workspace.tenantId, workspace.workspaceId) : undefined;
      const previous = listing.get(workspace, version);
      if (previous) return structuredClone(previous);
      const {sourcePackages, activityEvents} = await readWorkspaceFileSnapshot(repository, workspace, 'runtime');
      // Assemblies and replaced immutable revisions stay available through
      // canonical history/download APIs, but are not current loose files.
      const sourceFileEvents = new Map<string, {mode: 'created' | 'replaced'; reportedUnused?: boolean}>();
      for (const event of activityEvents) {
        const reportedUnused = typeof event.details.reportedUnused === 'boolean' ? event.details.reportedUnused : undefined;
        if (event.eventType === 'source_package_created' && event.details.intakeMode === 'workspace_file') {
          sourceFileEvents.set(event.subjectId, {mode:'created',reportedUnused});
        }
        if (event.eventType === 'source_package_replaced' && event.details.replacementMode === 'workspace_file' &&
            typeof event.details.replacementSourcePackageId === 'string') {
          sourceFileEvents.set(event.details.replacementSourcePackageId, {mode:'replaced',reportedUnused});
        }
      }
      const currentFiles=selectCurrentWorkspaceFiles(sourcePackages,activityEvents);
      const catalogFiles=currentFiles
        .map(source => {
          if (sourceFileEvents.has(source.sourcePackageId)) return projectWorkspaceFile(source);
          const decoded = decodePersistedSourceDocument(source);
          return {sourcePackageId: source.sourcePackageId, fileName: source.fileName,
            fileType: classifyWorkspaceSourcePackage(source, decoded), status: source.status,
            uploadedAt: source.uploadedAt, fileSizeBytes: decoded?.bytes.byteLength ?? null,
            sourceText: decoded ? readPersistedSourceText(source, decoded) : null,
            ...(decoded&&/\.html$/i.test(source.fileName)?{sourceBytes:decoded.bytes}:{}),
            resourceIdentifier: null};
        })
        // Failed loose revisions are history. The canonical catalogue keeps
        // rejected roots so an operator can explicitly repair their graph.
        .filter(file => !(file.status === 'rejected' && sourceFileEvents.get(file.sourcePackageId)?.mode === 'replaced' &&
          (file.fileType === 'Testtakers' || input.original && (file.fileType === 'Booklet' || file.fileType === 'SysCheck'))));
      const catalog=buildWorkspaceFileCatalog(applyWorkspaceArchiveTimestamps(catalogFiles,activityEvents),
        {requireDependencies:input.original?.includeDependencies,
          nativeCatalogVersion:input.original ? dependencies.originalUiVersion ?? 'default' : undefined,
          literalUnits:literalResourceUnits(activityEvents)});
      applyWorkspaceDefinitions(catalog,workspaceDefinitionChoices(currentFiles,activityEvents));
      const byId=new Map(currentFiles.map(source=>[source.sourcePackageId,source]));
      for (const file of catalog.items) {
        const source=byId.get(file.sourcePackageId);
        if(!source)continue;
        const reportedUnused = sourceFileEvents.get(file.sourcePackageId)?.reportedUnused;
        if (input.original && reportedUnused !== undefined) file.originalUnusedWarning = reportedUnused;
        if(file.fileType==='Resource'&&/\.itcr\.zip$/i.test(source.fileName)){
          try{
            const metadata=originalResourcePackages.metadata(source);
            file.metadata.description=metadata.comment;
            file.validationDiagnostics=[{code:'workspace_resource_archive_info',severity:'info',message:`Contains ${metadata.entryCount} files.`}];
          }catch{
            // Legacy/canonical rows remain listable without publishing raw
            // archive errors, contents, paths or unbounded parser messages.
            file.validationDiagnostics=[{code:'workspace_resource_archive_invalid',severity:'error',message:'Das Ressourcenarchiv konnte nicht gelesen werden.'}];
          }
        }
        if (!/\.xml$/i.test(source.fileName)) continue;
        const decoded=decodePersistedSourceDocument(source), text=decoded ? readPersistedSourceText(source,decoded) ?? '' : '';
        const diagnostics=[
          ...(decoded && /^data:/i.test(source.sourceDocument ?? '') ? validateXmlEncoding(decoded.bytes,text,source.fileName,decoded.mediaType) : []),
          ...validateTestcenterXmlSourceDocument(text,source.fileName,xmlValidationContext)
        ];
        // A catalog never publishes parser/XSD excerpts or roster contents.
        // Full Source validation-report wording remains a separate contract.
        const messages:Record<string,string>={
          source_document_xml_malformed:'Die Datei enthält fehlerhaftes XML.',
          source_document_xml_doctype_unsupported:'DOCTYPE-Deklarationen werden nicht akzeptiert.',
          source_document_xml_encoding_invalid:'Die Zeichenkodierung der XML-Datei ist ungültig.',
          testcenter_xml_schema_reference_missing:'Für diese XML-Datei fehlt die XSD-Referenz.',
          testcenter_xml_schema_version_unsupported:'Die angegebene XML-Schemaversion wird nicht unterstützt.',
          testcenter_xml_schema_reference_invalid:'Die XSD-Referenz ist ungültig.',
          testcenter_xml_root_invalid:'Die Datei enthält keinen unterstützten Testcenter-XML-Typ.',
          testcenter_xml_xsd_invalid:'Die XML-Datei entspricht nicht dem angegebenen Schema.',
          testcenter_xml_schema_validator_unavailable:'Die XML-Schemaprüfung ist derzeit nicht verfügbar.'
        };
        file.validationDiagnostics=diagnostics.map(({code,severity})=>({code,severity,
          message:messages[code]??'Die XML-Datei konnte nicht vollständig geprüft werden.'}));
        // The notice generator emits only fixed deprecation paths and an
        // attachment count for XML; raw validation/roster text stays private.
        const notices=readWorkspaceFileReport({sourcePackageId:source.sourcePackageId,fileName:source.fileName,
          fileType:file.fileType,status:source.status,uploadedAt:source.uploadedAt,fileSizeBytes:file.fileSizeBytes,
          sourceText:text,resourceIdentifier:null});
        for(const level of ['warning','info'] as const)for(const message of notices[level]??[]){
          file.validationDiagnostics.push({code:'workspace_xml_'+level,severity:level,message});
        }
      }
      // The replacement event commits with the new physical revision. Only
      // the catalog's current revision can carry its overwrite warning.
      for (const file of catalog.items) {
        if (file.status === 'rejected' || sourceFileEvents.get(file.sourcePackageId)?.mode !== 'replaced') continue;
        (file.validationDiagnostics ??= []).push({
          code: 'workspace_file_overwritten',
          severity: 'warning',
          message: workspaceFileOverwriteWarning(file.fileName)
        });
      }
      if (version) listing.set(workspace, version, structuredClone(catalog), Buffer.byteLength(JSON.stringify(catalog)));
      return catalog;
    },
    async listSourcePackages(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const sourcePackages = await repository.listSourcePackagesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const [
        importJobs,
        contentReleases,
        participantSessions,
        testRuns,
        activityEvents
      ] = await Promise.all([
        repository.listImportJobsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listContentReleasesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listTestRunsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listWorkspaceActivityEventsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      ]);
      const workspaceSourcePackageReferences =
        collectWorkspaceSourcePackageReferences({
          sourcePackages,
          activityEvents,
          xmlSchemaProfile: xmlValidationContext.profile
        });

      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

      const sortBy = input.sortBy ?? "uploadedAt";
      const sortDirection = input.sortDirection ?? "desc";
      const direction = sortDirection === "asc" ? 1 : -1;

      const allItems = sourcePackages.map<WorkspaceSourcePackageListItem>(
        sourcePackage => {
          const sourcePackageImportJobs = importJobs
            .filter(
              importJob => importJob.sourcePackageId === sourcePackage.sourcePackageId
            )
            .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
          const latestImportJob = sourcePackageImportJobs[0] ?? null;
          const importJobIds = new Set(
            sourcePackageImportJobs.map(importJob => importJob.importJobId)
          );
          const decodedDocument = decodePersistedSourceDocument(sourcePackage);
          const deletionReadiness = buildSourcePackageDeletionReadiness({
            sourcePackage,
            importJobs: sourcePackageImportJobs,
            contentReleases,
            participantSessions,
            testRuns,
            workspaceSourcePackageReferences
          });

          return {
            sourcePackage: toSourcePackageListSummary(sourcePackage)!,
            fileType: classifyWorkspaceSourcePackage(
              sourcePackage,
              decodedDocument
            ),
            latestImportJob,
            fileSizeBytes: decodedDocument?.bytes.byteLength ?? null,
            downloadAvailable: decodedDocument !== null,
            importJobCount: sourcePackageImportJobs.length,
            contentReleaseCount: contentReleases.filter(contentRelease =>
              importJobIds.has(contentRelease.importJobId)
            ).length,
            canDelete: deletionReadiness.canDelete,
            blockingDependencyCount:
              deletionReadiness.blockingDependencies.length
          };
        }
      );
      const summarizeItems = (
        items: WorkspaceSourcePackageListItem[]
      ): Omit<WorkspaceSourcePackageListSummary, "fileTypes"> => ({
        totalCount: items.length,
        validCount: items.filter(
          item => item.sourcePackage.status === "accepted"
        ).length,
        pendingCount: items.filter(
          item => item.sourcePackage.status === "uploaded"
        ).length,
        invalidCount: items.filter(
          item => item.sourcePackage.status === "rejected"
        ).length,
        warningFileCount: items.filter(item =>
          item.latestImportJob?.diagnostics.some(
            diagnostic => diagnostic.severity === "warning"
          )
        ).length
      });
      const workspaceSummary: WorkspaceSourcePackageListSummary = {
        ...summarizeItems(allItems),
        fileTypes: workspaceFileTypes.map(fileType => ({
          fileType,
          ...summarizeItems(
            allItems.filter(item => item.fileType === fileType)
          )
        }))
      };
      const filteredItems = allItems.filter(
        item =>
          (!input.status || item.sourcePackage.status === input.status) &&
          (!input.fileType || item.fileType === input.fileType) &&
          (!input.mediaType || item.sourcePackage.mediaType === input.mediaType) &&
          (!input.fileName || item.sourcePackage.fileName === input.fileName) &&
          (!input.latestImportStatus ||
            item.latestImportJob?.status === input.latestImportStatus)
      );

      const items = filteredItems
        .sort((left, right) => {
          let comparison = 0;
          if (sortBy === "fileName") {
            comparison = left.sourcePackage.fileName.localeCompare(
              right.sourcePackage.fileName,
              undefined,
              { sensitivity: "base" }
            );
          } else if (sortBy === "fileSize") {
            comparison =
              (left.fileSizeBytes ?? -1) - (right.fileSizeBytes ?? -1);
          } else {
            comparison = left.sourcePackage.uploadedAt.localeCompare(
              right.sourcePackage.uploadedAt
            );
          }
          if (comparison !== 0) {
            return comparison * direction;
          }
          return left.sourcePackage.sourcePackageId.localeCompare(
            right.sourcePackage.sourcePackageId
          );
        })
        .slice(0, limit);

      return {
        items,
        filteredCount: filteredItems.length,
        workspaceSummary
      };
    },
    async exportSourcePackagesCsv(input) {
      const { items } = await this.listSourcePackages(input);

      return formatSourcePackagesCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        items
      });
    }
  };
}
