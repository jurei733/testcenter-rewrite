import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { normalizeTestRun, resolveParticipantExecutionMode } from "../participant-run-projection.js";
import { normalizeParticipantSessionId } from "./delivery-input.js";
import {
  buildParticipantRuntimeBooklets,
  sanitizeParticipantRosterEntryForSession
} from "./participant-booklets.js";
import type { ParticipantLogin } from "./participant-login.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import {
  getLatestParticipantSessionRun,
  resolveParticipantSessionScope
} from "./participant-session-scope.js";
import type { ParticipantSessions } from "./participant-sessions.js";

export type ParticipantEntryDependencies = {
  repository: Pick<FirstSliceRepository,
    | "listParticipantRosterEntriesByWorkspace"
    | "listTenants"
    | "listTestRunsByParticipantSessionId"
    | "listWorkspacesByTenantId"
  >;
  requireParticipantContentRelease: ParticipantSessions["requireParticipantContentRelease"];
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
  signInParticipant: ParticipantLogin["signInParticipant"];
};

type ParticipantEntry = Pick<ParticipantRuntimePort, "signIn" | "getRuntimeState">;

export function createParticipantEntry(dependencies: ParticipantEntryDependencies): ParticipantEntry {
  const {
    repository,
    requireParticipantContentRelease,
    requireAccessibleParticipantSession,
    signInParticipant
  } = dependencies;

  return {
    signIn: input => signInParticipant(input),
    async getRuntimeState(input) {
      const participantSessionId = normalizeParticipantSessionId(
        input.participantSessionId
      );
      const participantSession = await requireAccessibleParticipantSession(
        participantSessionId
      );
      const scope = await resolveParticipantSessionScope(
        repository,
        participantSession
      );
      const latestTestRun = await getLatestParticipantSessionRun(
        repository,
        participantSession.participantSessionId
      );
      const participantRosterEntry = await findParticipantRosterEntryByLoginKey(
        repository,
        participantSession.tenantId,
        participantSession.workspaceId,
        participantSession.loginKey
      );
      const contentRelease = await requireParticipantContentRelease(participantSession);
      const testRuns = (
        await repository.listTestRunsByParticipantSessionId(
          participantSession.participantSessionId
        )
      ).map(normalizeTestRun);
      const booklets = buildParticipantRuntimeBooklets({
        contentRelease,
        participantRosterEntry,
        participantCode: participantSession.participantCode,
        testRuns
      });
      const publicParticipantRosterEntry =
        sanitizeParticipantRosterEntryForSession(
          participantRosterEntry,
          participantSession.participantCode
        );
      const hasAvailableBooklet = booklets.some(
        booklet => booklet.status === "available"
      );
      const hasInProgressBooklet = booklets.some(booklet => booklet.status === "in_progress");
      const hasLockedBooklet = booklets.some(booklet => booklet.status === "locked");
      const executionMode = resolveParticipantExecutionMode(
        latestTestRun?.executionMode ??
          participantSession.executionMode ??
          participantRosterEntry?.executionMode
      );

      if (!latestTestRun) {
        return {
          participantSession,
          participantRosterEntry: publicParticipantRosterEntry,
          scope,
          executionMode,
          latestTestRun: null,
          booklets,
          runtimeStatus: "ready_to_launch",
          availableAction: "launch"
        };
      }

      if (latestTestRun.status === "completed") {
        return {
          participantSession,
          participantRosterEntry: publicParticipantRosterEntry,
          scope,
          executionMode,
          latestTestRun: normalizeTestRun(latestTestRun),
          booklets,
          runtimeStatus: hasAvailableBooklet ? "ready_to_launch" : hasInProgressBooklet ? "in_progress" : hasLockedBooklet ? "locked" : "completed",
          availableAction: hasAvailableBooklet ? "launch" : hasInProgressBooklet ? "resume" : "none"
        };
      }

      if (latestTestRun.locked) {
        return {
          participantSession,
          participantRosterEntry: publicParticipantRosterEntry,
          scope,
          executionMode,
          latestTestRun: normalizeTestRun(latestTestRun),
          booklets,
          runtimeStatus: "locked",
          availableAction: "none"
        };
      }

      return {
        participantSession,
        participantRosterEntry: publicParticipantRosterEntry,
        scope,
        executionMode,
        latestTestRun: normalizeTestRun(latestTestRun),
        booklets,
        runtimeStatus: "in_progress",
        availableAction: "resume"
      };
    }
  };
}
