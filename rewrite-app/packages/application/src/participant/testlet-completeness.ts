import type {
  BookletLeaveRestriction,
  BookletRuntimePolicy,
  ContentReleaseBookletEntry
} from "@testcenter-rewrite-app/domain";

export const resolveTestletCompletenessPolicy = (
  booklet: ContentReleaseBookletEntry | undefined,
  currentUnitKey: string | null,
  policy: BookletRuntimePolicy
): BookletRuntimePolicy => {
  const currentUnit = booklet?.unitEntries.find(
    unit => unit.unitKey === currentUnitKey
  );
  const testletPath = currentUnit?.testletPath ?? [];
  const resolveRestriction = (
    field: "presentation" | "response",
    fallback: BookletLeaveRestriction
  ): BookletLeaveRestriction => {
    for (let index = testletPath.length - 1; index >= 0; index -= 1) {
      const testlet = booklet?.testletEntries?.find(
        entry => entry.testletKey === testletPath[index]
      );
      const restriction =
        testlet?.restrictions?.denyNavigationOnIncomplete?.[field];
      if (restriction) {
        return restriction;
      }
    }
    return (
      booklet?.rootRestrictions?.denyNavigationOnIncomplete?.[field] ?? fallback
    );
  };

  return {
    ...policy,
    navigation: {
      ...policy.navigation,
      requirePresentationComplete: resolveRestriction(
        "presentation",
        policy.navigation.requirePresentationComplete
      ),
      requireResponseComplete: resolveRestriction(
        "response",
        policy.navigation.requireResponseComplete
      )
    }
  };
};
