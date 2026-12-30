import type { ContentRelease, WorkspaceParticipantSessionListItem } from "@testcenter-rewrite-app/domain";
import { getActiveWorkspaceRelease } from "./active-workspace-release.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { FirstSliceRepository } from "./ports/repository-contracts.js";
import type { WorkspaceAdminReadPort } from "./ports/workspace-read-contracts.js";
import { normalizeTestRun, toPublicParticipantRosterEntry } from "./participant-run-projection.js";
import { requireParticipantSession } from "./participant-scope.js";
import { formatParticipantRosterCsv, formatParticipantSessionsCsv } from "./reporting/participant-csv.js";
import { toContentReleaseSummary } from "./reporting/workspace-releases.js";
import { normalizeWorkspaceReview } from "./review-input.js";
import type { RosterImport } from "./roster-import.js";
import { buildParticipantRosterReadItems } from "./roster/roster-booklets.js";
import { requireWorkspace } from "./workspace-scope.js";

export type WorkspaceRosterReadDependencies = {
  repository: Pick<FirstSliceRepository,
    | "getContentReleaseById"
    | "getParticipantSessionById"
    | "getTenantByKey"
    | "getWorkspaceByScope"
    | "listContentReleasesByWorkspace"
    | "listOperationalLoginMigrationCandidatesByWorkspace"
    | "listParticipantRosterEntriesByWorkspace"
    | "listParticipantSessionsByWorkspace"
    | "listTestRunsByParticipantSessionId"
    | "listTestRunsByWorkspace"
    | "listWorkspaceReviewsByWorkspace"
  >;
  listRuntimeContentReleases: (tenantId: string, workspaceId: string) => Promise<ContentRelease[]>;
  importParticipantRosterDocumentsForWorkspace: RosterImport["importParticipantRosterDocumentsForWorkspace"];
};

type WorkspaceRosterRead = Pick<WorkspaceAdminReadPort,
  | "listParticipantSessions"
  | "exportParticipantSessionsCsv"
  | "importParticipantRoster"
  | "listParticipantRoster"
  | "exportParticipantRosterCsv"
  | "getParticipantSessionDetail"
>;

export function createWorkspaceRosterRead(dependencies: WorkspaceRosterReadDependencies): WorkspaceRosterRead {
  const {
    repository,
    listRuntimeContentReleases,
    importParticipantRosterDocumentsForWorkspace
  } = dependencies;

  return {
    async listParticipantSessions(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const participantSessions =
        await repository.listParticipantSessionsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const participantRosterEntries =
        await repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        );
      const testRuns = await repository.listTestRunsByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const contentReleases = await listRuntimeContentReleases(
        workspace.tenantId,
        workspace.workspaceId
      );
      const participantRosterEntriesByLoginKey = new Map(
        participantRosterEntries.map(entry => [entry.loginKey, entry])
      );
      const contentReleaseSummariesById = new Map(
        contentReleases.map(contentRelease => [
          contentRelease.contentReleaseId,
          toContentReleaseSummary(contentRelease)
        ])
      );

      const limit = Math.max(1, Math.min(input.limit ?? 100, 500));

      return participantSessions
        .map<WorkspaceParticipantSessionListItem>(participantSession => {
          const sessionRuns = testRuns
            .filter(
              testRun =>
                testRun.participantSessionId ===
                participantSession.participantSessionId
            )
            .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

          return {
            participantSession,
            participantRosterEntry: toPublicParticipantRosterEntry(
              participantRosterEntriesByLoginKey.get(
                participantSession.loginKey
              )
            ),
            latestTestRun: sessionRuns[0] ?? null,
            contentRelease: participantSession.contentReleaseId === null ? null : contentReleaseSummariesById.get(
              participantSession.contentReleaseId
            ) ?? null
          };
        })
        .filter(item => {
          const participantSession = item.participantSession;
          if (input.status && participantSession.status !== input.status) {
            return false;
          }
          if (input.groupKey && participantSession.groupKey !== input.groupKey) {
            return false;
          }
          if (input.loginKey && participantSession.loginKey !== input.loginKey) {
            return false;
          }
          if (
            input.bookletKey &&
            item.latestTestRun?.bookletKey !== input.bookletKey &&
            item.participantRosterEntry?.bookletKey !== input.bookletKey
          ) {
            return false;
          }
          if (
            input.contentReleaseId &&
            participantSession.contentReleaseId !== input.contentReleaseId
          ) {
            return false;
          }
          return true;
        })
        .sort((left, right) =>
          right.participantSession.createdAt.localeCompare(
            left.participantSession.createdAt
          )
        )
        .slice(0, limit);
    },
    async exportParticipantSessionsCsv(input) {
      const items = await this.listParticipantSessions(input);
      return formatParticipantSessionsCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        items
      });
    },
    async importParticipantRoster(input) {
      return importParticipantRosterDocumentsForWorkspace({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        rosterDocuments: [
          {
            sourceFileName: "participant-roster.xml",
            rosterText: input.rosterText
          }
        ]
      });
    },
    async listParticipantRoster(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const entries = await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const [activeRelease, operationalLoginCandidates] = await Promise.all([
        getActiveWorkspaceRelease(
          repository,
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listOperationalLoginMigrationCandidatesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      ]);
      return {
        items: buildParticipantRosterReadItems(entries, activeRelease),
        operationalLoginCandidates
      };
    },
    async exportParticipantRosterCsv(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const entries = await repository.listParticipantRosterEntriesByWorkspace(
        workspace.tenantId,
        workspace.workspaceId
      );
      const items = buildParticipantRosterReadItems(
        entries,
        await getActiveWorkspaceRelease(
          repository,
          workspace.tenantId,
          workspace.workspaceId
        )
      );
      return formatParticipantRosterCsv({
        tenantKey: input.tenantKey,
        workspaceKey: input.workspaceKey,
        items
      });
    },
    async getParticipantSessionDetail(input) {
      const workspace = await requireWorkspace(
        repository,
        input.tenantKey,
        input.workspaceKey
      );
      const participantSession = await requireParticipantSession(
        repository,
        input.participantSessionId
      );

      if (
        participantSession.tenantId !== workspace.tenantId ||
        participantSession.workspaceId !== workspace.workspaceId
      ) {
        throw new FirstSliceError(
          404,
          "participant_session_not_found",
          `Participant session '${input.participantSessionId}' was not found in workspace '${input.workspaceKey}'.`
        );
      }

      const [
        contentRelease,
        rawTestRuns,
        workspaceReviews,
        participantRosterEntries
      ] = await Promise.all([
        participantSession.contentReleaseId === null ? Promise.resolve(null) : repository.getContentReleaseById(participantSession.contentReleaseId),
        repository.listTestRunsByParticipantSessionId(
          participantSession.participantSessionId
        ),
        repository.listWorkspaceReviewsByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        ),
        repository.listParticipantRosterEntriesByWorkspace(
          workspace.tenantId,
          workspace.workspaceId
        )
      ]);
      const testRuns = rawTestRuns
        .map(normalizeTestRun)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
      const testRunIds = new Set(testRuns.map(testRun => testRun.testRunId));
      const reviews = workspaceReviews
        .map(normalizeWorkspaceReview)
        .filter(
          review =>
            review.participantSessionId ===
              participantSession.participantSessionId &&
            testRunIds.has(review.testRunId)
        )
        .sort(
          (left, right) =>
            right.updatedAt.localeCompare(left.updatedAt) ||
            right.reviewId.localeCompare(left.reviewId)
        );

      return {
        participantSession,
        participantRosterEntry: toPublicParticipantRosterEntry(
          participantRosterEntries.find(
            entry => entry.loginKey === participantSession.loginKey
          )
        ),
        contentRelease: contentRelease ?? null,
        testRuns,
        runSummaries: testRuns.map(testRun => ({
          testRun,
          responseCount: Object.keys(testRun.unitResponses).length,
          reviewCount: reviews.filter(
            review => review.testRunId === testRun.testRunId
          ).length
        })),
        responseCount: testRuns.reduce(
          (total, testRun) => total + Object.keys(testRun.unitResponses).length,
          0
        ),
        reviewCount: reviews.length,
        reviews
      };
    }
  };
}
