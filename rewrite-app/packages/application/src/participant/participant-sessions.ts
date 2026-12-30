import type { ContentRelease, ParticipantSession } from "@testcenter-rewrite-app/domain";
import { getActiveWorkspaceRelease } from "../active-workspace-release.js";
import { FirstSliceError } from "../first-slice-error.js";
import type { FirstSliceRepository } from "../ports/repository-contracts.js";
import { requireContentRelease, requireParticipantSession } from "../participant-scope.js";
import { findParticipantRosterEntryByLoginKey } from "./participant-lookup.js";
import { assertParticipantAccessWindow } from "./participant-window.js";
import type { createWorkspaceFileRuntime } from "../workspace-file-runtime.js";

type ParticipantSessionsDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getParticipantSessionById"
    | "listContentReleasesByWorkspace"
    | "listOperationalLoginMigrationCandidatesByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
  >;
  now: () => string;
  projectRelease: ReturnType<typeof createWorkspaceFileRuntime>["projectRelease"];
};

export function createParticipantSessions(dependencies: ParticipantSessionsDependencies) {
  const { repository, now, projectRelease } = dependencies;

  const requireAccessibleParticipantSession = async (
    participantSessionId: string
  ): Promise<ParticipantSession> => {
    const participantSession = await requireParticipantSession(
      repository,
      participantSessionId
    );
    if (participantSession.originalOperationalMode !== undefined ||
      (participantSession.originalLoginKey !== undefined && (await repository.listOperationalLoginMigrationCandidatesByWorkspace(participantSession.tenantId,participantSession.workspaceId)).some(login=>login.loginKey===participantSession.loginKey))) {
      throw new FirstSliceError(403,'participant_operational_identity_forbidden','An operational native identity cannot use canonical participant access.');
    }
    const rosterEntry = await findParticipantRosterEntryByLoginKey(
      repository,
      participantSession.tenantId,
      participantSession.workspaceId,
      participantSession.loginKey
    );
    if (participantSession.originalLoginKey !== undefined &&
      (rosterEntry?.originalLoginIdentity !== true || rosterEntry.loginKey !== participantSession.originalLoginKey)) {
      throw new FirstSliceError(410, 'original_login_gone', 'The Original login is no longer available.');
    }
    assertParticipantAccessWindow(
      rosterEntry,
      now(),
      participantSession.validUntil
    );
    return participantSession;
  };

  const requireParticipantReleaseOrigin = async (person: ParticipantSession): Promise<ContentRelease> => {
    if (person.contentReleaseId !== null) return requireContentRelease(repository, person.contentReleaseId);
    if (person.originalLoginKey === undefined) throw new FirstSliceError(409, 'participant_content_unbound', 'Canonical participant content is missing.');
    const active = await getActiveWorkspaceRelease(repository, person.tenantId, person.workspaceId);
    if (!active) throw new FirstSliceError(409, 'workspace_has_no_active_content_release', 'No active content is available for a Test.');
    return active;
  };

  const requireParticipantContentRelease = async (person: ParticipantSession) =>
    projectRelease(await requireParticipantReleaseOrigin(person));

  return {
    requireParticipantReleaseOrigin,
    requireAccessibleParticipantSession,
    requireParticipantContentRelease
  };
}

export type ParticipantSessions = ReturnType<typeof createParticipantSessions>;
