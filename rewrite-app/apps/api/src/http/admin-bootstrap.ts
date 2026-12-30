import type { FirstSliceServices } from "@testcenter-rewrite-app/application";
import { productionApiRoutes } from "@testcenter-rewrite-app/contracts";
import type {
  BootstrapAdminUserRequest,
  BootstrapAdminUserResponse
} from "@testcenter-rewrite-app/contracts";
import { toPublicAdminUser } from "./admin-presentation.js";
import type { HttpRequest } from "./request.js";
import { sendJson } from "./responses.js";

type AdminBootstrapRequest = HttpRequest & {
  services: { adminAuth: Pick<FirstSliceServices["adminAuth"], "bootstrapAdminUser"> };
  readRequestJsonBody: <T>() => Promise<T>;
};

export async function handleAdminBootstrapHttp(input: AdminBootstrapRequest): Promise<boolean> {
  const { request, response, pathname, services, readRequestJsonBody } = input;

  if (
    request.method === "POST" &&
    pathname === productionApiRoutes.admin.bootstrap
  ) {
    const body = await readRequestJsonBody<BootstrapAdminUserRequest>();
    const { adminUser, roleAssignments } =
      await services.adminAuth.bootstrapAdminUser(body);
    sendJson<BootstrapAdminUserResponse>(response, 201, {
      adminUser: toPublicAdminUser(adminUser),
      roleAssignments
    });
    return true;
  }
  return false;
}
