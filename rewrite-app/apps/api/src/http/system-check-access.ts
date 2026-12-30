import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  GetSystemCheckAccessResponse,
  ListSystemCheckChoicesResponse
} from "@testcenter-rewrite-app/contracts";
import { readBearerToken } from "./bearer-token.js";
import type { SystemCheckRoleReader, SystemCheckScopeReader } from "./workspace-access.js";
import type { HttpRequest } from "./request.js";
import { sendError, sendJson } from "./responses.js";
import { listSystemCheckRoleAssignments, resolveSystemCheckAuthorizedScopes } from "./workspace-access.js";

type SystemCheckAccessRequest = HttpRequest & {
  services: Pick<FirstSliceServices, "adminAuth" | "systemCheck">;
  runtime: { repository: SystemCheckRoleReader & SystemCheckScopeReader };
};

export async function handleSystemCheckAccessHttp(input: SystemCheckAccessRequest): Promise<boolean> {
  const { request, response, pathname, services, runtime } = input;

  if (
    request.method === "GET" &&
    (pathname === productionApiRoutes.system.getSystemCheckAccess ||
      pathname === productionApiRoutes.system.listSystemCheckChoices)
  ) {
    const allSystemCheckRoles = await listSystemCheckRoleAssignments(
      runtime.repository
    );
    const sessionToken = readBearerToken(request);
    let authorizedScopes: GetSystemCheckAccessResponse["authorizedScopes"] = [];
    if (sessionToken) {
      const { roleAssignments } = await services.adminAuth.getCurrentSession({
        sessionToken
      });
      const systemCheckRoles = roleAssignments.filter(
        roleAssignment => roleAssignment.role === "system_check"
      );
      if (systemCheckRoles.length === 0) {
        sendError(
          response,
          403,
          "admin_role_required",
          "The admin session does not have dedicated system-check access.",
          { requiredRoles: ["system_check"] }
        );
        return true;
      }
      authorizedScopes = await resolveSystemCheckAuthorizedScopes(
        runtime.repository,
        systemCheckRoles
      );
    }
    const access: GetSystemCheckAccessResponse = {
      accessMode:
        allSystemCheckRoles.length > 0 ? "login_required" : "anonymous_key",
      authorizedScopes
    };
    if (pathname === productionApiRoutes.system.listSystemCheckChoices) {
      if (access.accessMode === "login_required" && !sessionToken) {
        sendError(response, 401, "system_check_login_required", "Sign in with a dedicated system-check account to select a check.");
        return true;
      }
      const items = await services.systemCheck.listSystemCheckChoices({
        // A valid dedicated login stays scoped even on an anonymous-key
        // installation. Other administrator roles were rejected above.
        scopes: sessionToken ? authorizedScopes : undefined
      });
      sendJson<ListSystemCheckChoicesResponse>(response, 200, { items });
    } else {
      sendJson<GetSystemCheckAccessResponse>(response, 200, access);
    }
    return true;
  }
  return false;
}
