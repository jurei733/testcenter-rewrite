import type {
  OriginalWorkspaceDependencyChoicesResponse,
  ResolveOriginalWorkspaceDependencyChoiceRequest,
  ResolveOriginalWorkspaceDependencyChoiceResponse,
  SourceDocumentSource
} from "@testcenter-rewrite-app/contracts";
import type {
  ContentRelease,
  ImportJob,
  OpenMonitorRun,
  OriginalWorkspaceUploadReport,
  ParticipantRosterImportSummary,
  SourcePackage,
  SourcePackageContentStructure,
  WorkspaceArchiveUploadReport,
  WorkspaceSourcePackageDeletion
} from "@testcenter-rewrite-app/domain";
import type { OriginalWorkspaceWriteAuthority } from "../original-workspace-write.js";
import type { WorkspaceFileAvailability } from "../workspace-file-runtime.js";

export type ContentIntakePort = {
  createSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    mediaType: string;
    contentStructure?: SourcePackageContentStructure;
    sourceDocument?: SourceDocumentSource;
  }): Promise<SourcePackage>;
  assembleSourcePackages(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    sourcePackageIds: string[];
  }): Promise<
    CreateImportJobResult & {
      sourcePackage: SourcePackage;
      assembledFrom: Array<{
        sourcePackageId: string;
        fileName: string;
        sizeBytes: number;
      }>;
    }
  >;
  createImportJob(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    dependencySourcePackageIds?: string[];
    dependencySelectionRevision?: string;
  }): Promise<ImportJob>;
  retrySourcePackageImport(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    fileName?: string;
    mediaType?: string;
    contentStructure?: SourcePackageContentStructure | null;
    sourceDocument?: SourceDocumentSource | null;
  }): Promise<CreateImportJobResult & { sourcePackage: SourcePackage }>;
  replaceSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    fileName: string;
    mediaType: string;
    contentStructure?: SourcePackageContentStructure;
    sourceDocument?: SourceDocumentSource;
  }): Promise<
    CreateImportJobResult & {
      replacedSourcePackage: SourcePackage;
      replacementSourcePackage: SourcePackage;
    }
  >;
  uploadWorkspaceFile(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    mediaType: string;
    sourceDocument: string;
  }): Promise<UploadWorkspaceFileResult>;
  getOriginalWorkspaceDependencyChoices(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<OriginalWorkspaceDependencyChoicesResponse>;
  resolveOriginalWorkspaceDependencyChoice(input: ResolveOriginalWorkspaceDependencyChoiceRequest & {
    tenantKey: string;
    workspaceKey: string;
    authority: OriginalWorkspaceWriteAuthority;
  }): Promise<ResolveOriginalWorkspaceDependencyChoiceResponse>;
  uploadOriginalWorkspaceFiles(input: {
    tenantKey: string;
    workspaceKey: string;
    authority: OriginalWorkspaceWriteAuthority;
    files: Array<{fileName:string;bytes:Uint8Array}>;
  }): Promise<{report:OriginalWorkspaceUploadReport; containsErrors:boolean}>;
  replaceWorkspaceFile(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    mediaType: string;
    sourceDocument: SourceDocumentSource;
  }): Promise<ReplaceWorkspaceFileResult>;
  deleteSourcePackage(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    confirmation: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<WorkspaceSourcePackageDeletion>;
  activateContentRelease(input: {
    tenantKey: string;
    workspaceKey: string;
    contentReleaseId: string;
    activatedByActorId: string;
    forceActivation?: boolean;
  }): Promise<ActivateContentReleaseResult>;
};

export type SingleWorkspaceFileUploadResult = {
  archiveReport?:never;
  workspaceAvailability?: WorkspaceFileAvailability;
  sourcePackage: SourcePackage;
  replacedSourcePackageId: string | null;
  importJob: ImportJob | null;
  stagedContentRelease: ContentRelease | null;
  participantRosterImport?: CreateImportJobResult['participantRosterImport'];
};

export type UploadWorkspaceFileResult = SingleWorkspaceFileUploadResult | {
  sourcePackage:null; replacedSourcePackageId:null; importJob:null; stagedContentRelease:null;
  archiveReport:WorkspaceArchiveUploadReport; workspaceAvailability?:WorkspaceFileAvailability;
};

export type ReplaceWorkspaceFileResult = Omit<Awaited<ReturnType<ContentIntakePort['replaceSourcePackage']>>, 'importJob'> & {importJob: ImportJob | null; workspaceAvailability?: WorkspaceFileAvailability};

export type CreateImportJobResult = {
  importJob: ImportJob;
  stagedContentRelease: ContentRelease | null;
  participantRosterImport?: ParticipantRosterImportSummary;
};

export type ContentReleaseActivationSummary = {
  forced: boolean;
  previousActiveContentReleaseId: string | null;
  supersededOpenRunCount: number;
  supersededOpenRuns: OpenMonitorRun[];
};

export type ActivateContentReleaseResult = {
  contentRelease: ContentRelease;
  activation: ContentReleaseActivationSummary;
};

export type ActivateContentReleaseBlockedDetails = {
  activeContentReleaseId: string;
  openRuns: OpenMonitorRun[];
};
