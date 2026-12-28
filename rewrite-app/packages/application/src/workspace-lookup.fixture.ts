import assert from "node:assert/strict";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const workspaceStamp = "2026-03-01T10:00:00.000Z";

export function workspaceLookup(
  scope: { tenantKey: string; workspaceKey: string },
  calls: string[]
): Pick<FirstSliceRepository, "getTenantByKey" | "getWorkspaceByScope"> {
  const common = { tenantId: "tenant", displayName: "label", createdAt: workspaceStamp };
  return {
    async getTenantByKey(tenantKey) {
      calls.push("tenant");
      return { ...common, tenantKey, status: "active" };
    },
    async getWorkspaceByScope(tenantKey, workspaceKey) {
      calls.push("workspace " + workspaceKey);
      assert.equal(tenantKey, scope.tenantKey);
      return workspaceKey === scope.workspaceKey ? { ...common, workspaceId: "space", workspaceKey, status: "active" } : null;
    }
  };
}
