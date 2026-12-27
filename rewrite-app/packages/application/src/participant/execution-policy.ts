import type {
  BookletRuntimePolicy,
  ParticipantExecutionModeDefinition
} from "@testcenter-rewrite-app/domain";

export const applyParticipantExecutionModeToBookletPolicy = (
  policy: BookletRuntimePolicy,
  executionMode: ParticipantExecutionModeDefinition
): BookletRuntimePolicy => ({
  ...policy,
  navigation: {
    ...policy.navigation,
    unitMenuEnabled:
      policy.navigation.unitMenuEnabled || executionMode.showUnitMenu
  },
  timing: {
    ...policy.timing,
    showTimeLeft: policy.timing.showTimeLeft || executionMode.showTimeLeft
  }
});
