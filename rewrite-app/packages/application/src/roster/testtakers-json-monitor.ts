import { asTesttakersJsonObject, findUnsupportedJsonProperty } from "./testtakers-json-input.js";

const testtakersJsonMonitorProfileProperties = [
  "id",
  "label",
  "blockColumn",
  "unitColumn",
  "groupColumn",
  "bookletColumn",
  "bookletStatesColumns",
  "view",
  "filterPending",
  "filterLocked",
  "autoselectNextBlock",
  "filters"
] as const;

const testtakersJsonMonitorFilterFields = [
  "bookletLabel",
  "personLabel",
  "state",
  "blockLabel",
  "groupName",
  "bookletId",
  "unitId",
  "unitLabel",
  "blockId",
  "testState",
  "mode",
  "bookletSpecies",
  "bookletStates"
] as const;

export const validateTesttakersJsonMonitorProfiles = (
  value: unknown,
  path: string
): string | null => {
  if (value === undefined) {
    return null;
  }
  const profiles = asTesttakersJsonObject(value);
  if (!profiles) {
    return `${path} must be an object when present`;
  }
  const unsupportedProfilesProperty = findUnsupportedJsonProperty(profiles, [
    "groupMonitor"
  ]);
  if (unsupportedProfilesProperty) {
    return `${path}.${unsupportedProfilesProperty} is not supported`;
  }
  if (profiles.groupMonitor === undefined) {
    return null;
  }
  if (!Array.isArray(profiles.groupMonitor)) {
    return `${path}.groupMonitor must be an array when present`;
  }

  const seenProfileIds = new Set<string>();
  for (const [profileIndex, profileValue] of profiles.groupMonitor.entries()) {
    const profilePath = `${path}.groupMonitor[${profileIndex}]`;
    const profile = asTesttakersJsonObject(profileValue);
    if (!profile) {
      return `${profilePath} must be an object`;
    }
    const unsupportedProfileProperty = findUnsupportedJsonProperty(
      profile,
      testtakersJsonMonitorProfileProperties
    );
    if (unsupportedProfileProperty) {
      return `${profilePath}.${unsupportedProfileProperty} is not supported`;
    }
    const profileId = typeof profile.id === "string" ? profile.id.trim() : "";
    if (!profileId) {
      return `${profilePath}.id must be a non-empty string`;
    }
    const normalizedProfileId = profileId.toLocaleLowerCase("en-US");
    if (seenProfileIds.has(normalizedProfileId)) {
      return `${path}.groupMonitor must not contain duplicate profile ID '${profileId}'`;
    }
    seenProfileIds.add(normalizedProfileId);
    if (profile.label !== undefined && typeof profile.label !== "string") {
      return `${profilePath}.label must be a string when present`;
    }
    for (const columnProperty of [
      "blockColumn",
      "unitColumn",
      "groupColumn",
      "bookletColumn"
    ]) {
      if (
        profile[columnProperty] !== undefined &&
        (typeof profile[columnProperty] !== "string" ||
          !["show", "hide"].includes(profile[columnProperty]))
      ) {
        return `${profilePath}.${columnProperty} must be show or hide`;
      }
    }
    if (
      profile.bookletStatesColumns !== undefined &&
      typeof profile.bookletStatesColumns !== "string"
    ) {
      return `${profilePath}.bookletStatesColumns must be a string when present`;
    }
    if (
      profile.view !== undefined &&
      (typeof profile.view !== "string" ||
        !["full", "medium", "small"].includes(profile.view))
    ) {
      return `${profilePath}.view must be full, medium, or small`;
    }
    for (const toggleProperty of [
      "filterPending",
      "filterLocked",
      "autoselectNextBlock"
    ]) {
      if (
        profile[toggleProperty] !== undefined &&
        (typeof profile[toggleProperty] !== "string" ||
          !["yes", "no"].includes(profile[toggleProperty]))
      ) {
        return `${profilePath}.${toggleProperty} must be yes or no`;
      }
    }
    if (profile.filters === undefined) {
      continue;
    }
    if (!Array.isArray(profile.filters)) {
      return `${profilePath}.filters must be an array when present`;
    }
    for (const [filterIndex, filterValue] of profile.filters.entries()) {
      const filterPath = `${profilePath}.filters[${filterIndex}]`;
      const filter = asTesttakersJsonObject(filterValue);
      if (!filter) {
        return `${filterPath} must be an object`;
      }
      const unsupportedFilterProperty = findUnsupportedJsonProperty(filter, [
        "label",
        "field",
        "type",
        "value",
        "subValue",
        "not"
      ]);
      if (unsupportedFilterProperty) {
        return `${filterPath}.${unsupportedFilterProperty} is not supported`;
      }
      for (const stringProperty of ["label", "value", "subValue"]) {
        if (
          filter[stringProperty] !== undefined &&
          typeof filter[stringProperty] !== "string"
        ) {
          return `${filterPath}.${stringProperty} must be a string when present`;
        }
      }
      if (
        filter.field !== undefined &&
        (typeof filter.field !== "string" ||
          !(testtakersJsonMonitorFilterFields as readonly string[]).includes(
            filter.field
          ))
      ) {
        return `${filterPath}.field must be a supported monitor filter field`;
      }
      if (
        filter.type !== undefined &&
        (typeof filter.type !== "string" ||
          !["equal", "substring", "regex"].includes(filter.type))
      ) {
        return `${filterPath}.type must be equal, substring, or regex`;
      }
      if (filter.not !== undefined && typeof filter.not !== "boolean") {
        return `${filterPath}.not must be a boolean when present`;
      }
    }
  }
  return null;
};
