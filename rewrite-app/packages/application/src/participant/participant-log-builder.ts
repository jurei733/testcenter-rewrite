import type {
  ParticipantTestLog,
  ParticipantTestLogEntryInput,
  TestRun
} from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "../first-slice-error.js";

type ParticipantLogBuilderDependencies = {
  now: () => string;
  idGenerator: () => string;
};

export function createParticipantLogBuilder(dependencies: ParticipantLogBuilderDependencies) {
  const { now, idGenerator } = dependencies;

  const buildParticipantTestLogs = (input: {
    testRun: TestRun;
    deliveryId?: string;
    batches: Array<{
      unitKey?: string | null;
      originalUnitId?: string | null;
      entries: ParticipantTestLogEntryInput[];
    }>;
  }): ParticipantTestLog[] => {
    if (!Array.isArray(input.batches) || input.batches.length > 20) {
      throw new FirstSliceError(
        400,
        "participant_test_logs_invalid",
        "At most 20 participant test-log batches may be saved at once."
      );
    }
    const entryCount = input.batches.reduce(
      (count, batch) => count + (Array.isArray(batch.entries) ? batch.entries.length : 201),
      0
    );
    if (entryCount > 200) {
      throw new FirstSliceError(
        400,
        "participant_test_logs_invalid",
        "At most 200 participant test-log entries may be saved at once."
      );
    }
    let entryIndex = 0;
    return input.batches.flatMap(batch => {
      if (!Array.isArray(batch.entries)) {
        throw new FirstSliceError(
          400,
          "participant_test_logs_invalid",
          "Participant test-log entries must be an array."
        );
      }
      const unitKey =
        batch.unitKey == null ? null : String(batch.unitKey).trim() || null;
      const originalUnitId =
        batch.originalUnitId == null
          ? unitKey
          : String(batch.originalUnitId).trim() || unitKey;
      return batch.entries.map(entry => {
        const clientEntryId = entry?.clientEntryId;
        if (
          clientEntryId !== undefined &&
          (typeof clientEntryId !== "string" ||
            !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,209}$/.test(clientEntryId))
        ) {
          throw new FirstSliceError(
            400,
            "participant_test_log_entry_id_invalid",
            "Test-log entry IDs must contain 1–210 URL-safe identifier characters."
          );
        }
        const logKey = typeof entry?.key === "string" ? entry.key.trim() : "";
        const logContent =
          entry?.content == null ? "" : String(entry.content);
        if (!logKey || logKey.length > 200) {
          throw new FirstSliceError(
            400,
            "participant_test_log_key_invalid",
            "Participant test-log keys must contain between 1 and 200 characters."
          );
        }
        if (logContent.length > 32_768) {
          throw new FirstSliceError(
            400,
            "participant_test_log_content_too_large",
            "Participant test-log content must not exceed 32768 characters."
          );
        }
        if (
          !Number.isSafeInteger(entry.timeStamp) ||
          entry.timeStamp < 0 ||
          entry.timeStamp > 8_640_000_000_000_000
        ) {
          throw new FirstSliceError(
            400,
            "participant_test_log_timestamp_invalid",
            "Participant test-log timestamps must be valid non-negative Unix millisecond values."
          );
        }
        const logIndex = entryIndex++;
        return {
          participantTestLogId: clientEntryId
            ? `delivery:${input.testRun.testRunId}:${clientEntryId}`
            : input.deliveryId
              ? `delivery:${input.testRun.testRunId}:${input.deliveryId}:log:${logIndex}`
              : idGenerator(),
          tenantId: input.testRun.tenantId,
          workspaceId: input.testRun.workspaceId,
          participantSessionId: input.testRun.participantSessionId,
          testRunId: input.testRun.testRunId,
          unitKey,
          originalUnitId,
          logKey,
          logContent,
          timestamp: entry.timeStamp,
          recordedAt: now()
        } satisfies ParticipantTestLog;
      });
    });
  };

  return { buildParticipantTestLogs };
}

export type ParticipantLogBuilder = ReturnType<typeof createParticipantLogBuilder>;
