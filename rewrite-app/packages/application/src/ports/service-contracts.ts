import type { AdminPasswordPolicy } from "@testcenter-rewrite-app/contracts";
import type {
  AdminAuthPort,
  AdminDirectoryPort,
  ApplicationSettingsPort,
  PlatformPort
} from "./administration-contracts.js";
import type { ContentIntakePort, CreateImportJobResult } from "./content-contracts.js";
import type { MonitorControlPort, MonitorReadPort } from "./monitor-contracts.js";
import type { createOriginalWorkspaceReportPort } from "../original-workspace-reports.js";
import type { OriginalXmlSchemaValidator, XmlSchemaProfile } from "../original-xml-schema.js";
import type { ParticipantAccessPort } from "../participant-access.js";
import type { ParticipantRuntimePort } from "./participant-contracts.js";
import type { FirstSliceRepository } from "./repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./workspace-read-contracts.js";
import type {
  AttachmentPort,
  SystemCheckPort,
  WorkspaceResultsPort,
  WorkspaceReviewPort
} from "./workspace-write-contracts.js";

export type FirstSlicePorts = {
  applicationSettings: ApplicationSettingsPort;
  attachments: AttachmentPort;
  originalAttachments: import('../original-attachment.js').OriginalAttachmentPort;
  adminAuth: AdminAuthPort;
  adminDirectory: AdminDirectoryPort;
  platform: PlatformPort;
  contentIntake: ContentIntakePort;
  workspaceAdminRead: WorkspaceAdminReadPort;
  workspaceResults: WorkspaceResultsPort;
  workspaceReview: WorkspaceReviewPort;
  participantRuntime: ParticipantRuntimePort;
  participantAccess: ParticipantAccessPort;
  /** Trusted native authentication core; HTTP must separately enforce configured proof of work. */
  originalAuthentication: import('../original-authentication.js').OriginalAuthenticationPort;
  originalTest: import('../original-test.js').OriginalTestPort;
  originalCommand: import('../original-command.js').OriginalCommandPort;
  originalMonitor: import('../original-monitor.js').OriginalMonitorPort;
  originalUnit:import('../original-unit.js').OriginalUnitPort;
  originalReview:import('../original-review.js').OriginalReviewPort;
  originalSession: import('../original-session.js').OriginalSessionPort;
  originalAssets:import('../original-asset.js').OriginalAssetPort;
  originalSystemCheck:import('../original-system-check.js').OriginalSystemCheckPort;
  originalAdminSession: import('../original-admin-session.js').OriginalAdminSessionPort;
  originalAdminDirectory: import('../original-admin-directory.js').OriginalAdminDirectoryPort;
  originalAdminPermissions: import('../original-admin-permissions.js').OriginalAdminPermissionsPort;
  originalGroupResults: import('../original-group-results.js').OriginalGroupResultsPort;
  originalWorkspaceAdministration: import('../original-workspace-administration.js').OriginalWorkspaceAdministrationPort;
  originalWorkspaceReport:ReturnType<typeof createOriginalWorkspaceReportPort>;
  originalTestAdministration: import('../original-test-administration.js').OriginalTestAdministrationPort;
  monitorRead: MonitorReadPort;
  monitorControl: MonitorControlPort;
  systemCheck: SystemCheckPort;
};

export type FirstSliceServices = FirstSlicePorts & {
  createImportJobWithRelease(input: {
    tenantKey: string;
    workspaceKey: string;
    sourcePackageId: string;
    dependencySourcePackageIds?: string[];
    dependencySelectionRevision?: string;
  }): Promise<CreateImportJobResult>;
};

export type FirstSliceDependencies = {
  repository: FirstSliceRepository;
  idGenerator?: () => string;
  now?: () => string;
  adminSessionTtlMs?: number;
  adminLoginMaxFailures?: number;
  adminLoginFailureWindowMs?: number;
  adminPasswordPolicy?: AdminPasswordPolicy;
  participantAccessTimeZone?: string;
  participantLoginMaxFailures?: number;
  participantLoginFailureWindowMs?: number;
  requireLoginPassword?: boolean;
  originalUiVersion?: '19.0' | '19.2';
  xmlSchemaProfile?: XmlSchemaProfile;
  originalXmlSchemaValidator?: OriginalXmlSchemaValidator;
};
