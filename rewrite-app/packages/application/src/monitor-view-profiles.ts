import type { MonitorViewProfile } from "@testcenter-rewrite-app/domain";
import { FirstSliceError } from "./first-slice-error.js";

const normalizeMonitorProfileText = (
  value: unknown,
  fieldName: string,
  maximumLength: number,
  fallback = ""
): string => {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value !== "string" || value.length > maximumLength) {
    throw new FirstSliceError(
      400,
      "admin_monitor_profiles_invalid",
      `${fieldName} must be a string with up to ${maximumLength} characters.`
    );
  }
  return value.trim();
};

const normalizeMonitorProfileEnum = <const AllowedValues extends readonly string[]>(
  value: unknown,
  fieldName: string,
  allowedValues: AllowedValues,
  fallback: AllowedValues[number]
): AllowedValues[number] => {
  const normalized = normalizeMonitorProfileText(
    value,
    fieldName,
    Math.max(...allowedValues.map(candidate => candidate.length)),
    fallback
  );
  if (!allowedValues.includes(normalized)) {
    throw new FirstSliceError(
      400,
      "admin_monitor_profiles_invalid",
      `${fieldName} must be one of: ${allowedValues.join(", ")}.`
    );
  }
  return normalized as AllowedValues[number];
};

const originalMonitorProfileSuperStates = [
  "monitor_group",
  "demo",
  "pending",
  "locked",
  "error",
  "controller_terminated",
  "connection_lost",
  "paused",
  "focus_lost",
  "idle",
  "connection_websocket",
  "connection_polling",
  "ok"
] as const;

const normalizeMonitorProfileFilterValue = (
  value: unknown,
  target: string,
  fieldName: string
): string | string[] => {
  if (!Array.isArray(value)) {
    return normalizeMonitorProfileText(value, fieldName, 2_048);
  }
  if (target !== "state" || value.length === 0 || value.length > 13) {
    throw new FirstSliceError(
      400,
      "admin_monitor_profiles_invalid",
      `${fieldName} may only be a non-empty array of up to 13 values for state filters.`
    );
  }
  const normalized = value.map((entry, stateIndex) => {
    if (typeof entry !== "string") {
      throw new FirstSliceError(
        400,
        "admin_monitor_profiles_invalid",
        `${fieldName}[${stateIndex}] must be an original monitor super-state.`
      );
    }
    return normalizeMonitorProfileEnum(
      entry,
      `${fieldName}[${stateIndex}]`,
      originalMonitorProfileSuperStates,
      "ok"
    );
  });
  if (new Set(normalized).size !== normalized.length) {
    throw new FirstSliceError(
      400,
      "admin_monitor_profiles_invalid",
      `${fieldName} must not contain duplicate states.`
    );
  }
  return normalized;
};

export const normalizeMonitorViewProfiles = (value: unknown): MonitorViewProfile[] => {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value) || value.length > 20) {
    throw new FirstSliceError(
      400,
      "admin_monitor_profiles_invalid",
      "Monitor profiles must be an array with at most 20 entries."
    );
  }

  const profileIds = new Set<string>();
  return value.map((candidate, profileIndex) => {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      throw new FirstSliceError(
        400,
        "admin_monitor_profiles_invalid",
        `Monitor profile ${profileIndex + 1} must be an object.`
      );
    }
    const input = candidate as Record<string, unknown>;
    const profileId = normalizeMonitorProfileText(
      input.profileId,
      `monitorProfiles[${profileIndex}].profileId`,
      128
    );
    if (!profileId || profileIds.has(profileId)) {
      throw new FirstSliceError(
        400,
        "admin_monitor_profiles_invalid",
        "Monitor profile IDs must be non-empty and unique."
      );
    }
    profileIds.add(profileId);
    const settingsInput = input.settings;
    if (!settingsInput || typeof settingsInput !== "object" || Array.isArray(settingsInput)) {
      throw new FirstSliceError(
        400,
        "admin_monitor_profiles_invalid",
        `monitorProfiles[${profileIndex}].settings must be an object.`
      );
    }
    const settings = settingsInput as Record<string, unknown>;
    const autoselectNextBlock = normalizeMonitorProfileEnum(
      settings.autoselectNextBlock,
      `monitorProfiles[${profileIndex}].settings.autoselectNextBlock`,
      ["yes", "no"],
      "yes"
    );
    if (!Array.isArray(input.filters) || input.filters.length > 50) {
      throw new FirstSliceError(
        400,
        "admin_monitor_profiles_invalid",
        `monitorProfiles[${profileIndex}].filters must contain at most 50 entries.`
      );
    }
    const filters = input.filters.map((filterCandidate, filterIndex) => {
      if (
        !filterCandidate ||
        typeof filterCandidate !== "object" ||
        Array.isArray(filterCandidate)
      ) {
        throw new FirstSliceError(
          400,
          "admin_monitor_profiles_invalid",
          `Monitor filter ${filterIndex + 1} must be an object.`
        );
      }
      const filter = filterCandidate as Record<string, unknown>;
      if (typeof filter.not !== "boolean") {
        throw new FirstSliceError(
          400,
          "admin_monitor_profiles_invalid",
          `monitorProfiles[${profileIndex}].filters[${filterIndex}].not must be boolean.`
        );
      }
      const target = normalizeMonitorProfileEnum(
        filter.target,
        "filter.target",
        [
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
        ],
        "personLabel"
      );
      const filterValue = normalizeMonitorProfileFilterValue(
        filter.value,
        target,
        "filter.value"
      );
      const subValue =
        filter.subValue === undefined || filter.subValue === null
          ? null
          : normalizeMonitorProfileText(filter.subValue, "filter.subValue", 2_048);
      const filterType = normalizeMonitorProfileEnum(
        filter.type,
        "filter.type",
        ["equal", "substring", "regex"],
        "equal"
      );
      if (Array.isArray(filterValue) && (subValue !== null || filterType !== "equal")) {
        throw new FirstSliceError(
          400,
          "admin_monitor_profiles_invalid",
          "State-array filters must use equal comparison without a subValue."
        );
      }
      return {
        target,
        value: filterValue,
        subValue,
        label: normalizeMonitorProfileText(filter.label, "filter.label", 256),
        type: filterType,
        not: filter.not
      };
    });
    const filtersEnabledInput = input.filtersEnabled;
    if (
      !filtersEnabledInput ||
      typeof filtersEnabledInput !== "object" ||
      Array.isArray(filtersEnabledInput)
    ) {
      throw new FirstSliceError(
        400,
        "admin_monitor_profiles_invalid",
        `monitorProfiles[${profileIndex}].filtersEnabled must be an object.`
      );
    }
    const filtersEnabled = filtersEnabledInput as Record<string, unknown>;
    return {
      profileId,
      label: normalizeMonitorProfileText(input.label, "monitor profile label", 256),
      settings: {
        blockColumn: normalizeMonitorProfileEnum(
          settings.blockColumn,
          "blockColumn",
          ["show", "hide"],
          "show"
        ),
        unitColumn: normalizeMonitorProfileEnum(
          settings.unitColumn,
          "unitColumn",
          ["show", "hide"],
          "show"
        ),
        view: normalizeMonitorProfileEnum(
          settings.view === "middle"
            ? "medium"
            : settings.view === "large"
              ? "full"
              : settings.view,
          "view",
          ["full", "medium", "small"],
          "medium"
        ),
        groupColumn: normalizeMonitorProfileEnum(
          settings.groupColumn,
          "groupColumn",
          ["show", "hide"],
          "hide"
        ),
        bookletColumn: normalizeMonitorProfileEnum(
          settings.bookletColumn,
          "bookletColumn",
          ["show", "hide"],
          "show"
        ),
        bookletStatesColumns: normalizeMonitorProfileText(
          settings.bookletStatesColumns,
          "bookletStatesColumns",
          1_024
        ),
        autoselectNextBlock
      },
      filters,
      filtersEnabled: {
        pending: normalizeMonitorProfileEnum(
          filtersEnabled.pending,
          "filterPending",
          ["yes", "no"],
          "no"
        ),
        locked: normalizeMonitorProfileEnum(
          filtersEnabled.locked,
          "filterLocked",
          ["yes", "no"],
          "no"
        )
      }
    };
  });
};
