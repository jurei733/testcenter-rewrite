import type { WorkspaceActivityEvent } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { OriginalWorkspaceWriteAuthority } from "./original-workspace-write.js";

type WorkspaceActivityDependencies = {
  repository: Pick<FirstSliceRepository, "saveWorkspaceActivityEvent">;
  now: () => string;
  idGenerator: () => string;
};

export function createWorkspaceActivity(dependencies: WorkspaceActivityDependencies) {
  const { repository, now, idGenerator } = dependencies;

  const buildWorkspaceActivity = (input: {
    activityEventId?: string;
    tenantId: string;
    workspaceId: string;
    eventType: WorkspaceActivityEvent["eventType"];
    actorId?: string | null;
    subjectType: WorkspaceActivityEvent["subjectType"];
    subjectId: string;
    summary: string;
    details?: Record<string, unknown>;
  }): WorkspaceActivityEvent => ({
      activityEventId: input.activityEventId ?? idGenerator(),
      tenantId: input.tenantId,
      workspaceId: input.workspaceId,
      eventType: input.eventType,
      actorId: input.actorId ?? null,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      occurredAt: now(),
      summary: input.summary,
      details: input.details ?? {}
  });

  const recordWorkspaceActivity = async (input: Parameters<typeof buildWorkspaceActivity>[0], authority?: OriginalWorkspaceWriteAuthority): Promise<void> => {
    await repository.saveWorkspaceActivityEvent(buildWorkspaceActivity(input), authority);
  };

  return { buildWorkspaceActivity, recordWorkspaceActivity };
}

export type WorkspaceActivity = ReturnType<typeof createWorkspaceActivity>;
