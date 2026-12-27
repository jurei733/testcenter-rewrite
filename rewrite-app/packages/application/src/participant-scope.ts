import type { ContentRelease, ParticipantSession } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";

export const requireContentRelease = async (
  repository: Pick<FirstSliceRepository, "getContentReleaseById">,
  contentReleaseId: string
): Promise<ContentRelease> => {
  const contentRelease = await repository.getContentReleaseById(contentReleaseId);

  if (!contentRelease) {
    throw new FirstSliceError(
      404,
      "content_release_not_found",
      `Content release '${contentReleaseId}' was not found.`
    );
  }

  return contentRelease;
};

export const requireParticipantSession = async (
  repository: Pick<FirstSliceRepository, "getParticipantSessionById">,
  participantSessionId: string
): Promise<ParticipantSession> => {
  const participantSession = await repository.getParticipantSessionById(
    participantSessionId
  );

  if (!participantSession) {
    throw new FirstSliceError(
      404,
      "participant_session_not_found",
      `Participant session '${participantSessionId}' was not found.`
    );
  }

  return participantSession;
};

export const requireRuntimeUnitForBooklet = (
  contentRelease: ContentRelease,
  bookletKey: string,
  unitKey: string
): ContentRelease["runtimeSnapshot"]["bookletEntries"][number]["unitEntries"][number] => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ?? null;

  if (!bookletEntry) {
    throw new FirstSliceError(
      409,
      "test_run_booklet_not_found",
      `Booklet '${bookletKey}' from the test run was not found in content release '${contentRelease.contentReleaseId}'.`
    );
  }

  const unitEntry = bookletEntry.unitEntries.find(
    candidate => candidate.unitKey === unitKey
  );
  if (!unitEntry) {
    throw new FirstSliceError(
      404,
      "unit_not_found",
      `Unit '${unitKey}' was not found in booklet '${bookletKey}'.`
    );
  }
  return unitEntry;
};
