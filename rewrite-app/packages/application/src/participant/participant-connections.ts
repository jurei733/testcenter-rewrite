import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import type { ParticipantRuntimePort } from "../ports/participant-contracts.js";
import { normalizeParticipantSessionId, normalizeTestRunId } from "./delivery-input.js";
import type { ParticipantSessions } from "./participant-sessions.js";

export type ParticipantConnectionsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getTestRunById"
    | "listExpiredParticipantPresence"
    | "updateParticipantPresence"
  >;
  rawNow: () => string;
  requireAccessibleParticipantSession: ParticipantSessions["requireAccessibleParticipantSession"];
};

type ParticipantConnections = Pick<ParticipantRuntimePort, "updateConnection" | "expireConnections">;

export function createParticipantConnections(dependencies: ParticipantConnectionsDependencies): ParticipantConnections {
  const { repository, rawNow, requireAccessibleParticipantSession } = dependencies;

  return {
    async updateConnection(input) {
      const participantSessionId = normalizeParticipantSessionId(input.participantSessionId);
      await requireAccessibleParticipantSession(participantSessionId);
      const testRunId = normalizeTestRunId(input.testRunId);
      const run = await repository.getTestRunById(testRunId);
      if (run?.participantSessionId !== participantSessionId) return false;
      const result = await repository.updateParticipantPresence({
        ...input, participantSessionId, testRunId,
        // Presence deadlines use actual wall time, not the business-event
        // sequence clock (which can run ahead under sustained request load).
        timestamp: Date.parse(rawNow())
      });
      return result.accepted;
    },
    async expireConnections() {
      const timestamp = Date.parse(rawNow());
      const expired = await repository.listExpiredParticipantPresence(timestamp, 500);
      for (const presence of expired) {
        await repository.updateParticipantPresence({ ...presence, action: "expire", timestamp });
      }
    }
  };
}
