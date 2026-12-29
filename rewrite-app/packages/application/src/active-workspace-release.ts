import type { ContentRelease } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const getActiveWorkspaceRelease = async (
  repository: Pick<FirstSliceRepository, "listContentReleasesByWorkspace">,
  tenantId: string,
  workspaceId: string
): Promise<ContentRelease | undefined> =>
  (
    await repository.listContentReleasesByWorkspace(tenantId, workspaceId, "active")
  ).find(release => release.status === "active");
