import type { AdminAuditEvent } from "@testcenter-rewrite-app/domain";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

type AdminAuditDependencies = {
  repository: Pick<FirstSliceRepository, "saveAdminAuditEvent">;
  idGenerator: () => string;
  now: () => string;
};

export function createAdminAudit(dependencies: AdminAuditDependencies) {
  const { repository, idGenerator, now } = dependencies;

  const recordAdminAuditEvent = async (input: {
    eventType: AdminAuditEvent["eventType"];
    actorAdminUserId?: string | null;
    subjectAdminUserId?: string | null;
    summary: string;
    details?: Record<string, unknown>;
  }): Promise<void> => {
    await repository.saveAdminAuditEvent({
      adminAuditEventId: idGenerator(),
      eventType: input.eventType,
      actorAdminUserId: input.actorAdminUserId ?? null,
      subjectAdminUserId: input.subjectAdminUserId ?? null,
      occurredAt: now(),
      summary: input.summary,
      details: input.details ?? {}
    });
  };

  return { recordAdminAuditEvent };
}

export type AdminAudit = ReturnType<typeof createAdminAudit>;
