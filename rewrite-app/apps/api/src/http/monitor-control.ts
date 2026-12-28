import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import type {
  IssueMonitorRunCommandRequest,
  IssueMonitorRunCommandResponse,
  IssueMonitorRunCommandsRequest,
  IssueMonitorRunCommandsResponse
} from "@testcenter-rewrite-app/contracts";
import {
  canAccessMonitorRuns,
  getMonitorGroupKeys,
  operatorAdminUserIdByRequest
} from "./monitor-access.js";
import { decodeRouteGroup } from "./query.js";
import type { MonitorRunReader } from "./monitor-access.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { monitorRunCommandPattern, monitorRunCommandsPattern } from "./route-patterns.js";

type MonitorControlRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "monitorControl" | "monitorRead">;
  runtime: { repository: MonitorRunReader };
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleMonitorControlHttp(input: MonitorControlRequest): Promise<boolean> {
  const { request, response, pathname, services, runtime, readRequestJsonBody } = input;

  const monitorRunCommandMatch = monitorRunCommandPattern.exec(pathname);
  const monitorRunCommandsMatch = monitorRunCommandsPattern.exec(pathname);
  if (request.method === "POST" && monitorRunCommandsMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      monitorRunCommandsMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      monitorRunCommandsMatch.groups.workspaceKey
    );
    if (!tenantKey || !workspaceKey) {
      sendError(
        response,
        400,
        "invalid_monitor_bulk_command_scope",
        "tenantKey and workspaceKey are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<IssueMonitorRunCommandsRequest>();
    const groupKeys = getMonitorGroupKeys(request);
    let normalizedTestRunIds: string[];
    if (body.scope === "all_unlocked_open_runs") {
      if (
        body.commandType !== "complete_and_lock" ||
        body.testRunIds !== undefined
      ) {
        sendError(
          response,
          400,
          "monitor_bulk_scope_invalid",
          "all_unlocked_open_runs only supports complete_and_lock without testRunIds."
        );
        return true;
      }
      const openRuns = await services.monitorRead.listOpenRuns({
        tenantKey,
        workspaceKey,
        groupKeys,
        limit: null
      });
      normalizedTestRunIds = openRuns
        .filter(openRun => openRun.locked !== true)
        .map(openRun => openRun.testRunId);
    } else {
      if (body.scope !== undefined) {
        sendError(
          response,
          400,
          "monitor_bulk_scope_invalid",
          "The requested monitor bulk scope is not supported."
        );
        return true;
      }
      if (!Array.isArray(body.testRunIds)) {
        sendError(
          response,
          400,
          "monitor_bulk_test_run_ids_invalid",
          "testRunIds must be an array containing 1 to 100 run ids."
        );
        return true;
      }
      normalizedTestRunIds = [
        ...new Set(
          body.testRunIds.map(testRunId =>
            typeof testRunId === "string" ? testRunId.trim() : ""
          )
        )
      ];
      if (
        normalizedTestRunIds.length === 0 ||
        normalizedTestRunIds.length > 100 ||
        normalizedTestRunIds.some(testRunId => !testRunId)
      ) {
        sendError(
          response,
          400,
          "monitor_bulk_test_run_ids_invalid",
          "testRunIds must contain 1 to 100 non-empty run ids."
        );
        return true;
      }

      if (
        !(await canAccessMonitorRuns({
          repository: runtime.repository,
          tenantKey,
          workspaceKey,
          testRunIds: normalizedTestRunIds,
          groupKeys
        }))
      ) {
        sendError(
          response,
          403,
          "monitor_group_access_required",
          "The monitor session does not have access to every requested run."
        );
        return true;
      }
    }

    const { commands, failures } =
      await services.monitorControl.issueRunCommands({
        tenantKey,
        workspaceKey,
        testRunIds: normalizedTestRunIds,
        commandType: body.commandType,
        debugArguments: body.debugArguments,
        actorId:
          operatorAdminUserIdByRequest.get(request) ?? body.actorId,
        targetUnitKey: body.targetUnitKey,
        remainingSeconds: body.remainingSeconds
      });

    sendJson<IssueMonitorRunCommandsResponse>(response, 200, {
      requestedCount: normalizedTestRunIds.length,
      succeededCount: commands.length,
      failedCount: failures.length,
      commands,
      failures
    });
    return true;
  }

  if (request.method === "POST" && monitorRunCommandMatch?.groups) {
    const tenantKey = decodeRouteGroup(
      monitorRunCommandMatch.groups.tenantKey
    );
    const workspaceKey = decodeRouteGroup(
      monitorRunCommandMatch.groups.workspaceKey
    );
    const testRunId = decodeRouteGroup(monitorRunCommandMatch.groups.testRunId);
    if (!tenantKey || !workspaceKey || !testRunId) {
      sendError(
        response,
        400,
        "invalid_monitor_command_scope",
        "tenantKey, workspaceKey, and testRunId are required."
      );
      return true;
    }

    const body = await readRequestJsonBody<IssueMonitorRunCommandRequest>();
    if (
      !(await canAccessMonitorRuns({
        repository: runtime.repository,
        tenantKey,
        workspaceKey,
        testRunIds: [testRunId],
        groupKeys: getMonitorGroupKeys(request)
      }))
    ) {
      sendError(
        response,
        403,
        "monitor_group_access_required",
        "The monitor session does not have access to the requested run."
      );
      return true;
    }
    const command = await services.monitorControl.issueRunCommand({
      tenantKey,
      workspaceKey,
      testRunId,
      commandType: body.commandType,
      debugArguments: body.debugArguments,
      actorId: operatorAdminUserIdByRequest.get(request) ?? body.actorId,
      targetUnitKey: body.targetUnitKey,
      remainingSeconds: body.remainingSeconds
    });
    sendJson<IssueMonitorRunCommandResponse>(response, 200, { command });
    return true;
  }
  return false;
}
