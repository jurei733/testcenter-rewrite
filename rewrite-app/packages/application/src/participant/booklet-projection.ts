import { compileBookletRuntimePolicy } from "@testcenter-rewrite-app/contracts";
import type { ContentRelease, ParticipantCurrentRunState } from "@testcenter-rewrite-app/domain";
import { toDisplayLabel } from "../source/content-normalization.js";

export const resolveRuntimeBooklet = (
  contentRelease: ContentRelease,
  bookletKey: string
): ParticipantCurrentRunState["booklet"] => {
  const bookletEntry =
    contentRelease.runtimeSnapshot.bookletEntries.find(
      candidate => candidate.bookletKey === bookletKey
    ) ??
    contentRelease.runtimeSnapshot.bookletEntries[0] ??
    null;

  if (!bookletEntry) {
    return {
      bookletKey,
      displayLabel: toDisplayLabel("Booklet", bookletKey) ?? bookletKey,
      policy: compileBookletRuntimePolicy({}),
      testlets: []
    };
  }

  const policyDefaults = compileBookletRuntimePolicy(
    bookletEntry.policy?.sourceConfig ?? {}
  );
  // Project new presentation keys from old immutable snapshots without
  // rewriting their policy, responses or navigation/locking state.
  const toolbarUnitLabel = bookletEntry.policy?.display.toolbarUnitLabel ?? (
    Object.keys(bookletEntry.policy?.sourceConfig ?? {}).some(
      key => key.toLowerCase() === "toolbar_unit_label"
    ) ? policyDefaults.display.toolbarUnitLabel
      : bookletEntry.policy?.display.unitTitle === false ? "hidden" : "label"
  );

  return {
    bookletKey: bookletEntry.bookletKey,
    displayLabel: bookletEntry.displayLabel,
    policy: bookletEntry.policy
      ? {
          ...bookletEntry.policy,
          navigation: {
            ...bookletEntry.policy.navigation,
            unitLabel:
              policyDefaults.navigation.unitLabel === "label_short"
                ? "label_short"
                : bookletEntry.policy.navigation.unitLabel ?? policyDefaults.navigation.unitLabel,
            unitListEnabled:
              bookletEntry.policy.navigation.unitListEnabled ??
              policyDefaults.navigation.unitListEnabled
          },
          player: {
            ...bookletEntry.policy.player,
            loadingMode:
              bookletEntry.policy.player.loadingMode ??
              policyDefaults.player.loadingMode
          },
          display: {
            ...bookletEntry.policy.display,
            headerContent: policyDefaults.display.headerContent === "unit_short"
              ? "unit_short" : bookletEntry.policy.display.headerContent,
            toolbarUnitLabel,
            unitTitle: toolbarUnitLabel !== "hidden"
          },
          persistence:
            bookletEntry.policy.persistence ?? policyDefaults.persistence
        }
      : policyDefaults,
    testlets: (bookletEntry.testletEntries ?? []).map(testletEntry => ({
      testletKey: testletEntry.testletKey,
      displayLabel: testletEntry.displayLabel,
      parentTestletKey: testletEntry.parentTestletKey ?? null,
      requiresCode: Boolean(testletEntry.restrictions?.codeToEnter?.code),
      codePrompt: testletEntry.restrictions?.codeToEnter?.prompt ?? null,
      timeMax: testletEntry.restrictions?.timeMax ?? null,
      lockAfterLeaving:
        testletEntry.restrictions?.lockAfterLeaving ?? null
    }))
  };
};
