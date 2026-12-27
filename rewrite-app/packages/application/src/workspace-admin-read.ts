import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { createStudyMonitorRead } from "./study-monitor-read.js";
import type { StudyMonitorReadDependencies } from "./study-monitor-read.js";
import { createWorkspaceImportRead } from "./workspace-import-read.js";
import type { WorkspaceImportReadDependencies } from "./workspace-import-read.js";
import { createWorkspaceOverviewRead } from "./workspace-overview.js";
import type { WorkspaceOverviewReadDependencies } from "./workspace-overview.js";
import { createWorkspaceReleaseRead } from "./workspace-release-read.js";
import type { WorkspaceReleaseReadDependencies } from "./workspace-release-read.js";
import { createWorkspaceResponseRead } from "./workspace-response-read.js";
import type { WorkspaceResponseReadDependencies } from "./workspace-response-read.js";
import { createWorkspaceRosterRead } from "./workspace-roster-read.js";
import type { WorkspaceRosterReadDependencies } from "./workspace-roster-read.js";
import { createWorkspaceSourceRead } from "./workspace-source-read.js";
import type { WorkspaceSourceReadDependencies } from "./workspace-source-read.js";
import { createWorkspaceSystemCheckRead } from "./workspace-system-check-read.js";
import type { WorkspaceSystemCheckReadDependencies } from "./workspace-system-check-read.js";

type WorkspaceAdminReadDependencies =
  WorkspaceOverviewReadDependencies
  & StudyMonitorReadDependencies
  & WorkspaceSourceReadDependencies
  & WorkspaceImportReadDependencies
  & WorkspaceRosterReadDependencies
  & WorkspaceResponseReadDependencies
  & WorkspaceReleaseReadDependencies
  & WorkspaceSystemCheckReadDependencies;

export function createWorkspaceAdminRead(context: WorkspaceAdminReadDependencies): WorkspaceAdminReadPort {
  return {
    ...createWorkspaceOverviewRead(context),
    ...createStudyMonitorRead(context),
    ...createWorkspaceSourceRead(context),
    ...createWorkspaceImportRead(context),
    ...createWorkspaceRosterRead(context),
    ...createWorkspaceResponseRead(context),
    ...createWorkspaceReleaseRead(context),
    ...createWorkspaceSystemCheckRead(context)
  };
}
