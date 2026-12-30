import type { ParticipantSession, ParticipantSessionScope, TestRun } from "@testcenter-rewrite-app/domain";
import { normalizeTestRunId } from "./delivery-input.js";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { normalizeTestRun } from "../participant-run-projection.js";

export const resolveParticipantSessionScope = async (
  repository: Pick<FirstSliceRepository, "listTenants" | "listWorkspacesByTenantId">,
  participantSession: ParticipantSession
): Promise<ParticipantSessionScope> => {
  const tenant = (await repository.listTenants()).find(
    item => item.tenantId === participantSession.tenantId
  );
  const workspace = (
    await repository.listWorkspacesByTenantId(participantSession.tenantId)
  ).find(item => item.workspaceId === participantSession.workspaceId);

  if (!tenant || !workspace) {
    throw new FirstSliceError(
      500,
      "participant_session_scope_not_found",
      `Scope for participant session '${participantSession.participantSessionId}' could not be resolved.`
    );
  }

  return {
    tenantKey: tenant.tenantKey,
    workspaceKey: workspace.workspaceKey
  };
};

export const getLatestParticipantSessionRun = async (
  repository: Pick<FirstSliceRepository, "listTestRunsByParticipantSessionId">,
  participantSessionId: string
): Promise<TestRun | null> => {
  const testRuns = await repository.listTestRunsByParticipantSessionId(
    participantSessionId
  );

  if (testRuns.length === 0) {
    return null;
  }

  return normalizeTestRun(
    testRuns.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0]!
  );
};

export const getSelectedParticipantSessionRun = async (
  repository: Pick<FirstSliceRepository, "getTestRunById" | "listTestRunsByParticipantSessionId">,
  participantSession: ParticipantSession,
  requestedTestRunId?: string
): Promise<TestRun | null> => {
  if (requestedTestRunId === undefined) {
    // Preserve historical session-only links. New run-specific links must not
    // follow answer-update chronology or select a different browser tab's run.
    return getLatestParticipantSessionRun(repository, participantSession.participantSessionId);
  }
  const testRunId = normalizeTestRunId(requestedTestRunId);
  const run = await repository.getTestRunById(testRunId);
  if (!run || run.participantSessionId !== participantSession.participantSessionId ||
    run.tenantId !== participantSession.tenantId || run.workspaceId !== participantSession.workspaceId) {
    // Do not disclose whether an unknown or foreign run exists.
    throw new FirstSliceError(404, "test_run_not_found", `Test run '${testRunId}' was not found.`);
  }
  return normalizeTestRun(run);
};
