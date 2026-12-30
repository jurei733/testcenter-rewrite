import type { Workspace } from "@testcenter-rewrite-app/domain";

export type ResultExportOptions = {
  /** A bounded selection either fits the report row limit or fails as a whole. */
  completeSelection?: boolean;
  verifyCurrentAccess?: (target: Pick<Workspace, "tenantId" | "workspaceId">) => Promise<void>;
};
