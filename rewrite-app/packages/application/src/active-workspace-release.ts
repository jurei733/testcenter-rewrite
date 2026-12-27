import type { ContentRelease } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./index.js";

export const getActiveWorkspaceRelease = async (
  repository: Pick<FirstSliceRepository, "listContentReleasesByWorkspace">,
  tenantId: string,
  workspaceId: string
): Promise<ContentRelease | undefined> =>
  (
    await repository.listContentReleasesByWorkspace(tenantId, workspaceId)
  ).find(release => release.status === "active");
