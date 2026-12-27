import type { Tenant, Workspace } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const requireTenant = async (
  repository: Pick<FirstSliceRepository, "getTenantByKey">,
  tenantKey: string
): Promise<Tenant> => {
  const tenant = await repository.getTenantByKey(tenantKey);

  if (!tenant) {
    throw new FirstSliceError(
      404,
      "tenant_not_found",
      `Tenant '${tenantKey}' was not found.`
    );
  }

  return tenant;
};

export const requireWorkspace = async (
  repository: Pick<FirstSliceRepository, "getTenantByKey" | "getWorkspaceByScope">,
  tenantKey: string,
  workspaceKey: string
): Promise<Workspace> => {
  await requireTenant(repository, tenantKey);
  const workspace = await repository.getWorkspaceByScope(tenantKey, workspaceKey);

  if (!workspace) {
    throw new FirstSliceError(
      404,
      "workspace_not_found",
      `Workspace '${workspaceKey}' was not found in tenant '${tenantKey}'.`
    );
  }

  return workspace;
};
