import type { FirstSliceRepository } from "@testcenter-rewrite-app/application";
import type { AdminRoleAssignment } from "@testcenter-rewrite-app/domain";
import type { IncomingMessage } from "node:http";

export type MonitorRunReader = Pick<
  FirstSliceRepository,
  "getWorkspaceByScope" | "getTestRunById" | "getParticipantSessionById"
>;

export type OperatorAccessScope =
  | { kind: "platform" }
  | { kind: "tenant"; tenantKey: string }
  | { kind: "workspace"; tenantKey: string; workspaceKey: string };

export type MonitorRouteScope =
  | { kind: "workspace_monitor" }
  | { kind: "study_workspace" }
  | { kind: "study_group"; groupKey: string };

type MonitorOperatorAccess =
  | { kind: "full" }
  | { kind: "groups"; groupKeys: string[] };

export const monitorOperatorAccessByRequest = new WeakMap<
  IncomingMessage,
  MonitorOperatorAccess
>();

export const operatorAdminUserIdByRequest = new WeakMap<IncomingMessage, string>();

export const resolveMonitorOperatorAccess = async (input: {
  repository: Pick<FirstSliceRepository, "getWorkspaceByScope">;
  roleAssignments: AdminRoleAssignment[];
  tenantKey: string;
  workspaceKey: string;
  routeScope: MonitorRouteScope;
}): Promise<MonitorOperatorAccess | null> => {
  const workspace = await input.repository.getWorkspaceByScope(
    input.tenantKey,
    input.workspaceKey
  );
  if (!workspace) {
    return null;
  }

  if (
    input.roleAssignments.some(
      assignment =>
        assignment.role === "study_monitor" &&
        assignment.workspaceId === workspace.workspaceId
    )
  ) {
    return { kind: "full" };
  }

  const groupKeys = [
    ...new Set(
      input.roleAssignments
        .filter(
          assignment =>
            assignment.role === "group_monitor" &&
            assignment.workspaceId === workspace.workspaceId &&
            assignment.groupKey
        )
        .map(assignment => assignment.groupKey as string)
    )
  ];
  if (groupKeys.length === 0) {
    return null;
  }
  if (
    input.routeScope.kind === "study_group" &&
    !groupKeys.includes(input.routeScope.groupKey)
  ) {
    return null;
  }
  if (input.routeScope.kind === "study_workspace") {
    return null;
  }

  return { kind: "groups", groupKeys };
};

export const getMonitorGroupKeys = (request: IncomingMessage): string[] | undefined => {
  const access = monitorOperatorAccessByRequest.get(request);
  return access?.kind === "groups" ? access.groupKeys : undefined;
};

export const canAccessMonitorRuns = async (input: {
  repository: MonitorRunReader;
  tenantKey: string;
  workspaceKey: string;
  testRunIds: string[];
  groupKeys?: string[];
}): Promise<boolean> => {
  if (!input.groupKeys) {
    return true;
  }
  const workspace = await input.repository.getWorkspaceByScope(
    input.tenantKey,
    input.workspaceKey
  );
  if (!workspace) {
    return false;
  }

  for (const testRunId of input.testRunIds) {
    const testRun = await input.repository.getTestRunById(testRunId);
    if (
      !testRun ||
      testRun.tenantId !== workspace.tenantId ||
      testRun.workspaceId !== workspace.workspaceId
    ) {
      return false;
    }
    const participantSession = await input.repository.getParticipantSessionById(
      testRun.participantSessionId
    );
    if (!participantSession || !input.groupKeys.includes(participantSession.groupKey)) {
      return false;
    }
  }

  return true;
};

export const describeOperatorAccessScope = (scope: OperatorAccessScope): string => {
  if (scope.kind === "platform") {
    return "platform";
  }

  if (scope.kind === "tenant") {
    return `tenant:${scope.tenantKey}`;
  }

  return `workspace:${scope.tenantKey}/${scope.workspaceKey}`;
};
