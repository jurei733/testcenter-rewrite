import { createAdaptiveState } from "./participant/adaptive-state.js";
import type { AdaptiveStateDependencies } from "./participant/adaptive-state.js";
import { createControllerCommands } from "./participant/controller-commands.js";
import type { ControllerCommandsDependencies } from "./participant/controller-commands.js";
import { createCurrentRun } from "./participant/current-run.js";
import type { CurrentRunDependencies } from "./participant/current-run.js";
import type { ParticipantRuntimePort } from "./ports/participant-contracts.js";
import { createParticipantCommands } from "./participant/participant-commands.js";
import type { ParticipantCommandsDependencies } from "./participant/participant-commands.js";
import { createParticipantConnections } from "./participant/participant-connections.js";
import type { ParticipantConnectionsDependencies } from "./participant/participant-connections.js";
import { createParticipantEntry } from "./participant/participant-entry.js";
import type { ParticipantEntryDependencies } from "./participant/participant-entry.js";
import { createParticipantProgress } from "./participant/participant-progress.js";
import type { ParticipantProgressDependencies } from "./participant/participant-progress.js";
import { createParticipantReviews } from "./participant/participant-reviews.js";
import type { ParticipantReviewsDependencies } from "./participant/participant-reviews.js";
import { createParticipantStart } from "./participant/participant-start.js";
import type { ParticipantStartDependencies } from "./participant/participant-start.js";
import { createRunCompletion } from "./participant/run-completion.js";
import type { RunCompletionDependencies } from "./participant/run-completion.js";
import { createStarterReturn } from "./participant/starter-return.js";
import type { StarterReturnDependencies } from "./participant/starter-return.js";
import { createTestletResume } from "./participant/testlet-resume.js";
import type { TestletResumeDependencies } from "./participant/testlet-resume.js";

type ParticipantRuntimeDependencies =
  ParticipantConnectionsDependencies
  & ParticipantEntryDependencies
  & ParticipantCommandsDependencies
  & ControllerCommandsDependencies
  & CurrentRunDependencies
  & AdaptiveStateDependencies
  & ParticipantReviewsDependencies
  & ParticipantStartDependencies
  & ParticipantProgressDependencies
  & TestletResumeDependencies
  & StarterReturnDependencies
  & RunCompletionDependencies;

export function createParticipantRuntime(context: ParticipantRuntimeDependencies): ParticipantRuntimePort {
  return {
    ...createParticipantConnections(context),
    ...createParticipantEntry(context),
    ...createParticipantCommands(context),
    ...createControllerCommands(context),
    ...createCurrentRun(context),
    ...createAdaptiveState(context),
    ...createParticipantReviews(context),
    ...createParticipantStart(context),
    ...createParticipantProgress(context),
    ...createTestletResume(context),
    ...createStarterReturn(context),
    ...createRunCompletion(context)
  };
}
