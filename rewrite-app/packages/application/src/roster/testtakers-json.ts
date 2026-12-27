import { participantExecutionModes } from "@testcenter-rewrite-app/domain";
import { normalizeParticipantAccessBoundary } from "../participant-access-window.js";
import {
  asTesttakersJsonObject,
  findUnsupportedJsonProperty,
  validateTesttakersJsonAssetAssignments,
  validateTesttakersJsonViewSettings
} from "./testtakers-json-input.js";
import type {
  TesttakersJsonRosterDocument,
  TesttakersJsonRosterInspection,
  TesttakersRosterStructure
} from "./testtakers-json-input.js";
import { validateTesttakersJsonMonitorProfiles } from "./testtakers-json-monitor.js";
import { testcenterXmlSchemaStatePresetPattern } from "../xml/values.js";

export const looksLikeTesttakersJsonFileName = (sourceFileName: string): boolean =>
  /^testtakers?(?:[-_.]|$)/i.test(
    sourceFileName.split(/[\\/]/).at(-1) ?? sourceFileName
  );

export const inspectTesttakersJsonRosterDocument = (
  sourceDocument: string,
  sourceFileName = ""
): TesttakersJsonRosterInspection => {
  const fileNameIdentifiesRoster =
    looksLikeTesttakersJsonFileName(sourceFileName);
  let parsed: unknown;
  try {
    parsed = JSON.parse(sourceDocument);
  } catch {
    return fileNameIdentifiesRoster
      ? { status: "invalid", reason: "the document is not valid JSON" }
      : { status: "not_testtakers" };
  }

  const isObjectRoot =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
  const parsedRoot = isObjectRoot
    ? (parsed as Record<string, unknown>)
    : null;
  const groupsCandidate = parsedRoot?.groups;
  const hasGroupsProperty = Boolean(
    parsedRoot && Object.prototype.hasOwnProperty.call(parsedRoot, "groups")
  );
  const hasMetadataProperty = Boolean(
    parsedRoot && Object.prototype.hasOwnProperty.call(parsedRoot, "metadata")
  );
  const hasCurrentSchemaMarker =
    hasGroupsProperty &&
    (hasMetadataProperty ||
      (Array.isArray(groupsCandidate) &&
        groupsCandidate.some(
          groupValue =>
            typeof groupValue === "object" &&
            groupValue !== null &&
            !Array.isArray(groupValue) &&
            Object.prototype.hasOwnProperty.call(groupValue, "logins")
        )));
  if (!fileNameIdentifiesRoster && !hasCurrentSchemaMarker) {
    return { status: "not_testtakers" };
  }
  if (!isObjectRoot) {
    return {
      status: "invalid",
      reason: "the document root must be an object"
    };
  }

  const root = parsed as Record<string, unknown>;
  const unsupportedRootProperty = findUnsupportedJsonProperty(root, [
    "metadata",
    "customTexts",
    "profiles",
    "groups"
  ]);
  if (unsupportedRootProperty) {
    return {
      status: "invalid",
      reason: `$.${unsupportedRootProperty} is not supported`
    };
  }
  const metadata = asTesttakersJsonObject(root.metadata);
  if (!metadata) {
    return {
      status: "invalid",
      reason: "$.metadata must be an object"
    };
  }
  const unsupportedMetadataProperty = findUnsupportedJsonProperty(metadata, [
    "description"
  ]);
  if (unsupportedMetadataProperty) {
    return {
      status: "invalid",
      reason: `$.metadata.${unsupportedMetadataProperty} is not supported`
    };
  }
  if (
    metadata.description !== undefined &&
    typeof metadata.description !== "string"
  ) {
    return {
      status: "invalid",
      reason: "$.metadata.description must be a string when present"
    };
  }
  if (
    root.customTexts !== undefined &&
    !asTesttakersJsonObject(root.customTexts)
  ) {
    return {
      status: "invalid",
      reason: "$.customTexts must be an object when present"
    };
  }
  const monitorProfileError = validateTesttakersJsonMonitorProfiles(
    root.profiles,
    "$.profiles"
  );
  if (monitorProfileError) {
    return { status: "invalid", reason: monitorProfileError };
  }
  const groupMonitorProfiles = asTesttakersJsonObject(
    root.profiles
  )?.groupMonitor;
  const knownMonitorProfileIds = new Set(
    Array.isArray(groupMonitorProfiles)
      ? groupMonitorProfiles.flatMap(profileValue => {
          const profile = asTesttakersJsonObject(profileValue);
          return typeof profile?.id === "string" && profile.id.trim()
            ? [profile.id.trim()]
            : [];
        })
      : []
  );

  const groupsValue = root.groups;
  if (!Array.isArray(groupsValue) || groupsValue.length === 0) {
    return {
      status: "invalid",
      reason: "$.groups must be a non-empty array"
    };
  }

  const bookletIds = new Set<string>();
  const groups: TesttakersRosterStructure["groups"] = [];
  const seenGroupIds = new Set<string>();
  const seenLoginNames = new Set<string>();
  for (const [groupIndex, groupValue] of groupsValue.entries()) {
    if (
      typeof groupValue !== "object" ||
      groupValue === null ||
      Array.isArray(groupValue)
    ) {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}] must be an object`
      };
    }
    const group = groupValue as Record<string, unknown>;
    const unsupportedGroupProperty = findUnsupportedJsonProperty(group, [
      "id",
      "label",
      "validTo",
      "validFrom",
      "validFor",
      "assetAssignment",
      "logins"
    ]);
    if (unsupportedGroupProperty) {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}].${unsupportedGroupProperty} is not supported`
      };
    }
    const groupId = typeof group.id === "string" ? group.id.trim() : "";
    if (!groupId) {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}].id must be a non-empty string`
      };
    }
    const normalizedGroupId = groupId.toLocaleLowerCase("en-US");
    if (seenGroupIds.has(normalizedGroupId)) {
      return {
        status: "invalid",
        reason: `$.groups must not contain duplicate group ID '${groupId}'`
      };
    }
    seenGroupIds.add(normalizedGroupId);
    if (typeof group.label !== "string") {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}].label must be a string`
      };
    }
    const normalizedAccessBoundaries = new Map<string, string>();
    for (const accessProperty of ["validFrom", "validTo"]) {
      const accessValue = group[accessProperty];
      if (accessValue === undefined) {
        continue;
      }
      const normalizedAccessBoundary =
        typeof accessValue === "string" &&
        /^\d{1,2}\/\d{1,2}\/\d{2,4}\D\d{1,2}:\d{2}$/.test(accessValue)
          ? normalizeParticipantAccessBoundary(accessValue)
          : null;
      if (!normalizedAccessBoundary) {
        return {
          status: "invalid",
          reason: `$.groups[${groupIndex}].${accessProperty} must be a valid dd/mm/yyyy hh:mm timestamp`
        };
      }
      normalizedAccessBoundaries.set(
        accessProperty,
        normalizedAccessBoundary
      );
    }
    const validFrom = normalizedAccessBoundaries.get("validFrom");
    const validTo = normalizedAccessBoundaries.get("validTo");
    if (validFrom && validTo && Date.parse(validFrom) > Date.parse(validTo)) {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}].validFrom must not be after validTo`
      };
    }
    if (
      group.validFor !== undefined &&
      (typeof group.validFor !== "number" ||
        !Number.isSafeInteger(group.validFor) ||
        group.validFor < 1)
    ) {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}].validFor must be a safe integer of at least 1`
      };
    }
    const groupAssetError = validateTesttakersJsonAssetAssignments(
      group.assetAssignment,
      `$.groups[${groupIndex}].assetAssignment`
    );
    if (groupAssetError) {
      return { status: "invalid", reason: groupAssetError };
    }
    if (!Array.isArray(group.logins) || group.logins.length === 0) {
      return {
        status: "invalid",
        reason: `$.groups[${groupIndex}].logins must be a non-empty array`
      };
    }

    const loginNames: string[] = [];
    for (const [loginIndex, loginValue] of group.logins.entries()) {
      const loginPath = `$.groups[${groupIndex}].logins[${loginIndex}]`;
      if (
        typeof loginValue !== "object" ||
        loginValue === null ||
        Array.isArray(loginValue)
      ) {
        return {
          status: "invalid",
          reason: `${loginPath} must be an object`
        };
      }
      const login = loginValue as Record<string, unknown>;
      const unsupportedLoginProperty = findUnsupportedJsonProperty(login, [
        "name",
        "pw",
        "mode",
        "booklets",
        "profiles",
        "assetAssignment",
        "viewSettings"
      ]);
      if (unsupportedLoginProperty) {
        return {
          status: "invalid",
          reason: `${loginPath}.${unsupportedLoginProperty} is not supported`
        };
      }
      const loginName = typeof login.name === "string" ? login.name.trim() : "";
      const loginMode = typeof login.mode === "string" ? login.mode.trim() : "";
      const supportedLoginMode =
        participantExecutionModes.includes(
          loginMode as (typeof participantExecutionModes)[number]
        ) ||
        ["monitor-group", "monitor-study", "sys-check-login"].includes(
          loginMode
        );
      if (!loginName) {
        return {
          status: "invalid",
          reason: `${loginPath}.name must be a non-empty string`
        };
      }
      const normalizedLoginName = loginName.toLocaleLowerCase("en-US");
      if (seenLoginNames.has(normalizedLoginName)) {
        return {
          status: "invalid",
          reason: `$.groups must not contain duplicate login name '${loginName}'`
        };
      }
      seenLoginNames.add(normalizedLoginName);
      if (!supportedLoginMode) {
        return {
          status: "invalid",
          reason: `${loginPath}.mode must be a supported Testtakers login mode`
        };
      }
      if (login.pw !== undefined && typeof login.pw !== "string") {
        return {
          status: "invalid",
          reason: `${loginPath}.pw must be a string when present`
        };
      }
      if (login.booklets !== undefined && login.profiles !== undefined) {
        return {
          status: "invalid",
          reason: `${loginPath} must not define both booklets and profiles`
        };
      }
      if (login.booklets !== undefined && !Array.isArray(login.booklets)) {
        return {
          status: "invalid",
          reason: `${loginPath}.booklets must be an array when present`
        };
      }
      if (login.booklets) {
        for (const [bookletIndex, bookletValue] of login.booklets.entries()) {
          const bookletPath = `${loginPath}.booklets[${bookletIndex}]`;
          if (
            typeof bookletValue !== "object" ||
            bookletValue === null ||
            Array.isArray(bookletValue)
          ) {
            return {
              status: "invalid",
              reason: `${bookletPath} must be an object`
            };
          }
          const booklet = bookletValue as Record<string, unknown>;
          const unsupportedBookletProperty = findUnsupportedJsonProperty(
            booklet,
            ["id", "codes", "state"]
          );
          if (unsupportedBookletProperty) {
            return {
              status: "invalid",
              reason: `${bookletPath}.${unsupportedBookletProperty} is not supported`
            };
          }
          const bookletId = booklet.id;
          if (typeof bookletId !== "string" || !bookletId.trim()) {
            return {
              status: "invalid",
              reason: `${bookletPath}.id must be a non-empty string`
            };
          }
          if (booklet.codes !== undefined && typeof booklet.codes !== "string") {
            return {
              status: "invalid",
              reason: `${bookletPath}.codes must be a string when present`
            };
          }
          if (booklet.state !== undefined && typeof booklet.state !== "string") {
            return {
              status: "invalid",
              reason: `${bookletPath}.state must be a string when present`
            };
          }
          if (
            typeof booklet.state === "string" &&
            !testcenterXmlSchemaStatePresetPattern.test(booklet.state.trim())
          ) {
            return {
              status: "invalid",
              reason: `${bookletPath}.state must use state-id:option-id pairs separated by commas or semicolons`
            };
          }
          bookletIds.add(bookletId.trim());
        }
      }
      if (login.profiles !== undefined) {
        if (!Array.isArray(login.profiles)) {
          return {
            status: "invalid",
            reason: `${loginPath}.profiles must be an array when present`
          };
        }
        const seenProfileReferences = new Set<string>();
        for (const [profileIndex, profileValue] of login.profiles.entries()) {
          const profilePath = `${loginPath}.profiles[${profileIndex}]`;
          const profile = asTesttakersJsonObject(profileValue);
          if (!profile) {
            return {
              status: "invalid",
              reason: `${profilePath} must be an object`
            };
          }
          const unsupportedProfileProperty = findUnsupportedJsonProperty(
            profile,
            ["id"]
          );
          if (unsupportedProfileProperty) {
            return {
              status: "invalid",
              reason: `${profilePath}.${unsupportedProfileProperty} is not supported`
            };
          }
          const profileId =
            typeof profile.id === "string" ? profile.id.trim() : "";
          if (!profileId) {
            return {
              status: "invalid",
              reason: `${profilePath}.id must be a non-empty string`
            };
          }
          const normalizedProfileId = profileId.toLocaleLowerCase("en-US");
          if (seenProfileReferences.has(normalizedProfileId)) {
            return {
              status: "invalid",
              reason: `${loginPath}.profiles must not reference profile ID '${profileId}' more than once`
            };
          }
          seenProfileReferences.add(normalizedProfileId);
          if (!knownMonitorProfileIds.has(profileId)) {
            return {
              status: "invalid",
              reason: `${profilePath}.id references unknown monitor profile '${profileId}'`
            };
          }
        }
      }
      const loginAssetError = validateTesttakersJsonAssetAssignments(
        login.assetAssignment,
        `${loginPath}.assetAssignment`
      );
      if (loginAssetError) {
        return { status: "invalid", reason: loginAssetError };
      }
      const viewSettingsError = validateTesttakersJsonViewSettings(
        login.viewSettings,
        `${loginPath}.viewSettings`
      );
      if (viewSettingsError) {
        return { status: "invalid", reason: viewSettingsError };
      }
      loginNames.push(loginName);
    }
    groups.push({ groupId, loginNames });
  }
  return {
    status: "valid",
    document: {
      structure: { groups },
      bookletIds: [...bookletIds]
    }
  };
};

export const readTesttakersJsonRosterDocument = (
  sourceDocument: string
): TesttakersJsonRosterDocument | null => {
  const inspection = inspectTesttakersJsonRosterDocument(sourceDocument);
  return inspection.status === "valid" ? inspection.document : null;
};
