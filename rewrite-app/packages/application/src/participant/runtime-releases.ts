import type { ContentRelease } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { requireContentRelease } from "../participant-scope.js";
import type { createWorkspaceFileRuntime } from "../workspace-file-runtime.js";

type RuntimeReleasesDependencies = {
  repository: Pick<FirstSliceRepository, "listContentReleasesByWorkspace">;
  workspaceFiles: Pick<ReturnType<typeof createWorkspaceFileRuntime>, "projectRelease">;
};

export function createRuntimeReleases(dependencies: RuntimeReleasesDependencies) {
  const { repository, workspaceFiles } = dependencies;

  const requireRuntimeContentRelease = async (repo: Pick<FirstSliceRepository, "getContentReleaseById">, releaseId: string): Promise<ContentRelease> =>
    workspaceFiles.projectRelease(await requireContentRelease(repo, releaseId));

  const listRuntimeContentReleases = async (tenantId: string, workspaceId: string): Promise<ContentRelease[]> =>
    Promise.all((await repository.listContentReleasesByWorkspace(tenantId, workspaceId)).map(workspaceFiles.projectRelease));

  return { requireRuntimeContentRelease, listRuntimeContentReleases };
}

export type RuntimeReleases = ReturnType<typeof createRuntimeReleases>;
