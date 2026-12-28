import type {
  AttachmentFile,
  OriginalWorkspaceFileDeletionReport,
  SystemCheckChoice,
  SystemCheckReport,
  SystemCheckReportDeletion,
  SystemCheckReportEntry,
  WorkspaceAttachment,
  WorkspaceGroupResultDeletion,
  WorkspaceGroupResultsDeletion,
  WorkspaceReviewListItem,
  WorkspaceSystemCheck
} from "@testcenter-rewrite-app/domain";
import type { OriginalWorkspaceWriteAuthority } from "../original-workspace-write.js";
import type { ResultExportOptions } from "../result-export-options.js";

export type SystemCheckPort = {
  listSystemCheckChoices(input: {
    scopes?: Array<{ tenantKey: string; workspaceKey: string }>;
  }): Promise<SystemCheckChoice[]>;
  listSystemChecks(input: {
    tenantKey: string;
    workspaceKey: string;
  }): Promise<WorkspaceSystemCheck[]>;
  getSystemCheck(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId: string;
  }): Promise<WorkspaceSystemCheck>;
  saveSystemCheckReport(input: {
    tenantKey: string;
    workspaceKey: string;
    checkId: string;
    keyPhrase?: string;
    authenticatedLoginName?: string;
    title?: string;
    responses?: unknown;
    environment: SystemCheckReportEntry[];
    network: SystemCheckReportEntry[];
    questionnaire: SystemCheckReportEntry[];
    unit: SystemCheckReportEntry[];
  }): Promise<SystemCheckReport>;
};

export type WorkspaceResultsPort = {
  deleteGroupResults(input: {
    tenantKey: string;
    workspaceKey: string;
    groupKey: string;
  }): Promise<WorkspaceGroupResultDeletion>;
  deleteGroupResultsBulk(input: {
    tenantKey: string;
    workspaceKey: string;
    groupKeys: string[];
    confirmation: string;
    authority?: OriginalWorkspaceWriteAuthority;
  }): Promise<WorkspaceGroupResultsDeletion>;
  deleteSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkIds: string[];
    confirmation: string;
  }): Promise<SystemCheckReportDeletion>;
  deleteOriginalSystemCheckReports(input: {
    tenantKey: string;
    workspaceKey: string;
    checkIds: string[];
    authority: OriginalWorkspaceWriteAuthority;
  }): Promise<OriginalWorkspaceFileDeletionReport>;
  importSystemCheckReport(input: {
    tenantKey: string;
    workspaceKey: string;
    fileName: string;
    modifiedAt?: string;
    report: unknown;
  }): Promise<{
    report: SystemCheckReport;
    disposition: "imported" | "already_imported";
  }>;
};

export type WorkspaceReviewPort = {
  listReviews(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    reviewerId?: string;
    category?: string;
    limit?: number;
  }): Promise<WorkspaceReviewListItem[]>;
  createReview(input: {
    tenantKey: string;
    workspaceKey: string;
    participantSessionId: string;
    testRunId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment: string;
    userAgent?: string | null;
  }): Promise<WorkspaceReviewListItem>;
  updateReview(input: {
    tenantKey: string;
    workspaceKey: string;
    reviewId: string;
    unitKey?: string | null;
    page?: number | null;
    pageLabel?: string | null;
    reviewerId?: string;
    category?: string;
    categories?: string[];
    priority?: number;
    comment?: string;
  }): Promise<WorkspaceReviewListItem>;
  deleteReview(input: {
    tenantKey: string;
    workspaceKey: string;
    reviewId: string;
  }): Promise<string>;
  exportReviewCsv(input: {
    tenantKey: string;
    workspaceKey: string;
    loginKey?: string;
    groupKey?: string;
    groupKeys?: string[];
    bookletKey?: string;
    participantSessionId?: string;
    testRunId?: string;
    unitKey?: string;
    reviewerId?: string;
    category?: string;
    limit?: number;
  } & ResultExportOptions): Promise<string>;
};

export type AttachmentPort = {
  listAttachments(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    groupKey?: string;
  }): Promise<WorkspaceAttachment[]>;
  getAttachment(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
  }): Promise<WorkspaceAttachment>;
  uploadAttachmentFile(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
    fileName: string;
    mediaType: string;
    dataBase64: string;
  }): Promise<WorkspaceAttachment>;
  getAttachmentFile(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
    attachmentFileId: string;
  }): Promise<AttachmentFile>;
  deleteAttachmentFile(input: {
    sessionToken: string;
    tenantKey: string;
    workspaceKey: string;
    attachmentId: string;
    attachmentFileId: string;
  }): Promise<WorkspaceAttachment>;
};
