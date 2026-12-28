import type {
  ParticipantNativeCommandRequest
} from "@testcenter-rewrite-app/contracts/participant-native-command";
import { createHash } from "node:crypto";
import { FirstSliceError } from "../first-slice-error.js";

export const normalizeOptionalParticipantResponseTimestamp = (value: unknown): number | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new FirstSliceError(400, "participant_response_timestamps_invalid", "responseTimestamp must be a positive safe integer when provided.");
  }
  return value;
};

export const participantProgressPayloadSha256 = (value: unknown): string => createHash("sha256").update(
  JSON.stringify(value, (_key, item) => item !== null && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item)
).digest("hex");

export const nativeCommandPayloadSha256 = (request: ParticipantNativeCommandRequest): string => participantProgressPayloadSha256({
  kind: "participant-native-command/v1", keyword: request.keyword, arguments: request.arguments,
  controllerStatus: request.controllerStatus, timeStamp: request.timeStamp,
  ...(request.controllerDispatch ? { controllerDispatch: request.controllerDispatch } : {}),
  ...(request.terminationNoop ? { terminationNoop: true } : {}),
  ...(request.commandCompletion ? { commandCompletion: request.commandCompletion } : {})
});

export const requireCommandCompletionProtocol = (value: unknown): void => {
  if (value !== undefined && value !== "browser-v1") throw new FirstSliceError(400,
    "participant_command_completion_invalid", "Unsupported command completion protocol.");
};
