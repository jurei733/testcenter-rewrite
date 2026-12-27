import { compileBookletRuntimePolicy } from "@testcenter-rewrite-app/contracts";
import type {
  BookletLeaveRestriction,
  BookletRootRestrictions,
  BookletStateCondition,
  BookletStateVariableSource,
  ContentReleaseRuntimeSnapshot,
  SourcePackageContentStructure,
  SourcePackageSystemCheckEntry,
  SourcePackageTestletEntry,
  SourcePackageUnitEntry
} from "@testcenter-rewrite-app/domain";
import {
  normalizeManifestLabel,
  normalizeRuntimeDocument,
  normalizeUnitAttachmentRequests,
  normalizeUnitCodingScheme,
  normalizeUnitContent
} from "./content-normalization.js";
import { normalizeManifestToken } from "./workspace-references.js";

export const normalizeSourcePackageUnitEntry = (
  unitEntry: SourcePackageUnitEntry,
  preserveExplicitEmptyLabel = false
): SourcePackageUnitEntry | null => {
  const unitKey = normalizeManifestToken(unitEntry.unitKey);
  if (!unitKey) {
    return null;
  }
  const description = normalizeUnitContent(unitEntry.description);
  const originalUnitId = normalizeManifestToken(unitEntry.originalUnitId);
  const shortLabel = normalizeManifestToken(unitEntry.shortLabel);
  const content = normalizeUnitContent(unitEntry.content);
  const playerKey = normalizeManifestToken(unitEntry.playerKey);
  const unitDefinition = normalizeRuntimeDocument(unitEntry.unitDefinition);
  const unitDefinitionType = normalizeManifestToken(
    unitEntry.unitDefinitionType
  );
  const codingScheme = normalizeUnitCodingScheme(unitEntry.codingScheme);
  const requestedAttachments = normalizeUnitAttachmentRequests(
    unitEntry.requestedAttachments
  );
  return {
    unitKey,
    ...(originalUnitId && originalUnitId !== unitKey
      ? { originalUnitId }
      : {}),
    displayLabel: normalizeManifestLabel(
      unitEntry.displayLabel,
      "Unit",
      unitKey,
      preserveExplicitEmptyLabel
    ),
    ...(shortLabel ? { shortLabel } : {}),
    ...(Array.isArray(unitEntry.testletPath) && unitEntry.testletPath.length > 0
      ? {
          testletPath: unitEntry.testletPath
            .map(normalizeManifestToken)
            .filter(Boolean)
        }
      : {}),
    ...(description ? { description } : {}),
    ...(content ? { content } : {}),
    ...(playerKey ? { playerKey } : {}),
    ...(unitDefinition ? { unitDefinition } : {}),
    ...(unitDefinitionType ? { unitDefinitionType } : {}),
    ...(codingScheme ? { codingScheme } : {}),
    ...(requestedAttachments.length > 0 ? { requestedAttachments } : {})
  };
};

export const normalizeContentStructure = (
  contentStructure: SourcePackageContentStructure,
  preserveExplicitEmptyLabels = false
): ContentReleaseRuntimeSnapshot | null => {
  const systemCheckEntriesById = new Map<string, SourcePackageSystemCheckEntry>();
  for (const entry of contentStructure.systemCheckEntries ?? []) {
    const checkId = normalizeManifestToken(entry.checkId);
    if (!checkId || systemCheckEntriesById.has(checkId.toUpperCase())) {
      continue;
    }
    const normalizeSpeed = (
      speed: SourcePackageSystemCheckEntry["uploadSpeed"] | undefined
    ): SourcePackageSystemCheckEntry["uploadSpeed"] => {
      const normalizeInteger = (value: unknown): number => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
      };
      return {
        min: normalizeInteger(speed?.min),
        good: normalizeInteger(speed?.good),
        maxDevianceBytesPerSecond: normalizeInteger(
          speed?.maxDevianceBytesPerSecond
        ),
        maxErrorsPerSequence: normalizeInteger(speed?.maxErrorsPerSequence),
        maxSequenceRepetitions: normalizeInteger(
          speed?.maxSequenceRepetitions
        ),
        sequenceSizes: (speed?.sequenceSizes ?? []).flatMap(value => {
          const size = Number(value);
          return Number.isFinite(size) && size > 0 ? [size] : [];
        })
      };
    };
    const validQuestionTypes = new Set([
      "string",
      "select",
      "header",
      "check",
      "text",
      "radio"
    ]);
    const questionIds = new Set<string>();
    const questions = (entry.questions ?? []).flatMap(question => {
      const id = normalizeManifestToken(question.id);
      const type = normalizeManifestToken(question.type).toLowerCase();
      if (!id || questionIds.has(id) || !validQuestionTypes.has(type)) {
        return [];
      }
      questionIds.add(id);
      return [{
        id,
        type: type as SourcePackageSystemCheckEntry["questions"][number]["type"],
        prompt: normalizeUnitContent(question.prompt) ?? "",
        required: Boolean(question.required),
        options: (question.options ?? [])
          .map(option => String(option).trim())
          .filter(Boolean)
      }];
    });
    const unitEntry = entry.unitEntry
      ? normalizeSourcePackageUnitEntry(
          entry.unitEntry,
          preserveExplicitEmptyLabels
        )
      : null;
    systemCheckEntriesById.set(checkId.toUpperCase(), {
      checkId,
      displayLabel: normalizeManifestLabel(
        entry.displayLabel,
        "System Check",
        checkId,
        preserveExplicitEmptyLabels
      ),
      ...(normalizeUnitContent(entry.description)
        ? { description: normalizeUnitContent(entry.description) }
        : {}),
      ...(normalizeManifestToken(entry.unitKey)
        ? { unitKey: normalizeManifestToken(entry.unitKey) }
        : {}),
      ...(unitEntry ? { unitEntry } : {}),
      ...(normalizeManifestToken(entry.saveKey)
        ? { saveKey: normalizeManifestToken(entry.saveKey) }
        : {}),
      skipNetwork: Boolean(entry.skipNetwork),
      uploadSpeed: normalizeSpeed(entry.uploadSpeed),
      downloadSpeed: normalizeSpeed(entry.downloadSpeed),
      customTexts: Object.fromEntries(
        Object.entries(entry.customTexts ?? {})
          .map(([key, value]) => [key.trim(), String(value)] as const)
          .filter(([key]) => Boolean(key))
      ),
      questions
    });
  }
  const playerEntriesByKey = new Map<
    string,
    NonNullable<ContentReleaseRuntimeSnapshot["playerEntries"]>[number]
  >();
  for (const playerEntry of contentStructure.playerEntries ?? []) {
    const playerKey = normalizeManifestToken(playerEntry.playerKey);
    const html = normalizeRuntimeDocument(playerEntry.html);
    if (playerKey && html && !playerEntriesByKey.has(playerKey)) {
      playerEntriesByKey.set(playerKey, { playerKey, html });
    }
  }
  const bookletEntriesByKey = new Map<
    string,
    ContentReleaseRuntimeSnapshot["bookletEntries"][number]
  >();
  const unitKeysByBookletKey = new Map<string, Set<string>>();

  for (const bookletEntry of contentStructure.bookletEntries) {
    const bookletKey = normalizeManifestToken(bookletEntry.bookletKey);
    if (!bookletKey) {
      continue;
    }

    const normalizedBooklet: ContentReleaseRuntimeSnapshot["bookletEntries"][number] =
      bookletEntriesByKey.get(bookletKey) ??
      {
        bookletKey,
        displayLabel: normalizeManifestLabel(
          bookletEntry.displayLabel,
          "Booklet",
          bookletKey,
          preserveExplicitEmptyLabels
        ),
        unitEntries: []
      };
    const customTexts = Object.fromEntries(
      Object.entries(bookletEntry.customTexts ?? {})
        .map(([key, value]) => [key.trim(), String(value)] as const)
        .filter(([key]) => Boolean(key))
    );
    if (Object.keys(customTexts).length > 0) {
      normalizedBooklet.customTexts = {
        ...(normalizedBooklet.customTexts ?? {}),
        ...customTexts
      };
    }
    if (bookletEntry.config && Object.keys(bookletEntry.config).length > 0) {
      normalizedBooklet.policy = compileBookletRuntimePolicy(bookletEntry.config);
    }
    const normalizeLeaveRestriction = (
      value: unknown
    ): BookletLeaveRestriction | undefined => {
      switch (String(value ?? "").trim().toLowerCase()) {
        case "always":
          return "always";
        case "on":
        case "forward":
          return "forward";
        case "off":
          return "off";
        default:
          return undefined;
      }
    };
    const rootTimeMaxMinutes = Number(
      bookletEntry.rootRestrictions?.timeMax?.minutes
    );
    const rootTimeMaxLeave = bookletEntry.rootRestrictions?.timeMax?.leave;
    const rootDenyPresentation = normalizeLeaveRestriction(
      bookletEntry.rootRestrictions?.denyNavigationOnIncomplete?.presentation
    );
    const rootDenyResponse = normalizeLeaveRestriction(
      bookletEntry.rootRestrictions?.denyNavigationOnIncomplete?.response
    );
    const rootRestrictions: BookletRootRestrictions = {
      ...(Number.isFinite(rootTimeMaxMinutes) && rootTimeMaxMinutes > 0
        ? {
            timeMax: {
              minutes: rootTimeMaxMinutes,
              leave:
                rootTimeMaxLeave === "forbidden" ||
                rootTimeMaxLeave === "allowed"
                  ? rootTimeMaxLeave
                  : "confirm"
            }
          }
        : {}),
      ...(rootDenyPresentation || rootDenyResponse
        ? {
            denyNavigationOnIncomplete: {
              ...(rootDenyPresentation
                ? { presentation: rootDenyPresentation }
                : {}),
              ...(rootDenyResponse ? { response: rootDenyResponse } : {})
            }
          }
        : {})
    };
    if (Object.keys(rootRestrictions).length > 0) {
      normalizedBooklet.rootRestrictions = rootRestrictions;
    }
    const normalizeVariableSource = (
      source: BookletStateVariableSource
    ): BookletStateVariableSource | null => {
      const type = source?.type;
      const variableKey = normalizeManifestToken(source?.variableKey);
      const unitKey = normalizeManifestToken(source?.unitKey);
      return (type === "Code" ||
        type === "Value" ||
        type === "Status" ||
        type === "Score")
        ? {
            type,
            variableKey,
            unitKey,
            defaultValue: String(source.defaultValue ?? "0")
          }
        : null;
    };
    const normalizeCondition = (
      condition: BookletStateCondition
    ): BookletStateCondition | null => {
      const expressionType = condition?.expression?.type;
      if (
        expressionType !== "equal" &&
        expressionType !== "notEqual" &&
        expressionType !== "greaterThan" &&
        expressionType !== "lowerThan"
      ) {
        return null;
      }
      const source = condition?.source;
      let normalizedSource: BookletStateCondition["source"] | null = null;
      if (
        source?.type === "Code" ||
        source?.type === "Value" ||
        source?.type === "Status" ||
        source?.type === "Score"
      ) {
        normalizedSource = normalizeVariableSource(source);
      } else if (
        source?.type === "Sum" ||
        source?.type === "Median" ||
        source?.type === "Mean"
      ) {
        const sources = (source.sources ?? []).flatMap(item => {
          const normalized = normalizeVariableSource(item);
          return normalized ? [normalized] : [];
        });
        normalizedSource = { type: source.type, sources };
      } else if (source?.type === "Count") {
        normalizedSource = {
          type: "Count",
          conditions: (source.conditions ?? []).flatMap(item => {
            const normalized = normalizeCondition(item);
            return normalized ? [normalized] : [];
          })
        };
      }
      return normalizedSource
        ? {
            source: normalizedSource,
            expression: {
              type: expressionType,
              value: String(condition.expression.value ?? "")
            }
          }
        : null;
    };
    const stateKeys = new Set<string>();
    const stateEntries = (bookletEntry.stateEntries ?? []).flatMap(stateEntry => {
      const stateKey = normalizeManifestToken(stateEntry.stateKey);
      if (!stateKey || stateKeys.has(stateKey)) {
        return [];
      }
      const optionKeys = new Set<string>();
      const options = (stateEntry.options ?? []).flatMap(option => {
        const optionKey = normalizeManifestToken(option.optionKey);
        if (!optionKey || optionKeys.has(optionKey)) {
          return [];
        }
        optionKeys.add(optionKey);
        return [{
          optionKey,
          displayLabel: normalizeManifestLabel(
            option.displayLabel,
            "Option",
            optionKey
          ),
          conditions: (option.conditions ?? []).flatMap(condition => {
            const normalized = normalizeCondition(condition);
            return normalized ? [normalized] : [];
          })
        }];
      });
      if (options.length === 0) {
        return [];
      }
      stateKeys.add(stateKey);
      return [{
        stateKey,
        displayLabel: normalizeManifestLabel(
          stateEntry.displayLabel,
          "State",
          stateKey
        ),
        options
      }];
    });
    if (stateEntries.length > 0) {
      normalizedBooklet.stateEntries = stateEntries;
    }
    const testletEntriesByKey = new Map(
      (normalizedBooklet.testletEntries ?? []).map(testletEntry => [
        testletEntry.testletKey,
        testletEntry
      ])
    );
    for (const testletEntry of bookletEntry.testletEntries ?? []) {
      const testletKey = normalizeManifestToken(testletEntry.testletKey);
      if (!testletKey || testletEntriesByKey.has(testletKey)) {
        continue;
      }
      const displayLabel = normalizeManifestLabel(
        testletEntry.displayLabel,
        "Block",
        testletKey
      );
      const parentTestletKey = normalizeManifestToken(
        testletEntry.parentTestletKey
      );
      const code = normalizeManifestToken(
        testletEntry.restrictions?.codeToEnter?.code
      );
      const showStateKey = normalizeManifestToken(
        testletEntry.restrictions?.show?.stateKey
      );
      const showOptionKey = normalizeManifestToken(
        testletEntry.restrictions?.show?.optionKey
      );
      const prompt = normalizeUnitContent(
        testletEntry.restrictions?.codeToEnter?.prompt
      );
      const timeMaxMinutes = Number(
        testletEntry.restrictions?.timeMax?.minutes
      );
      const timeMaxLeave = testletEntry.restrictions?.timeMax?.leave;
      const denyPresentation = normalizeLeaveRestriction(
        testletEntry.restrictions?.denyNavigationOnIncomplete?.presentation
      );
      const denyResponse = normalizeLeaveRestriction(
        testletEntry.restrictions?.denyNavigationOnIncomplete?.response
      );
      const restrictions: NonNullable<
        SourcePackageTestletEntry["restrictions"]
      > = {
        ...(showStateKey && showOptionKey
          ? {
              show: {
                stateKey: showStateKey,
                optionKey: showOptionKey
              }
            }
          : {}),
        ...(code
          ? {
              codeToEnter: {
                code,
                prompt: prompt || "Enter the block code."
              }
            }
          : {}),
        ...(Number.isFinite(timeMaxMinutes) && timeMaxMinutes > 0
          ? {
              timeMax: {
                minutes: timeMaxMinutes,
                leave:
                  timeMaxLeave === "forbidden" || timeMaxLeave === "allowed"
                    ? timeMaxLeave
                    : "confirm"
              }
            }
          : {}),
        ...(denyPresentation || denyResponse
          ? {
              denyNavigationOnIncomplete: {
                ...(denyPresentation ? { presentation: denyPresentation } : {}),
                ...(denyResponse ? { response: denyResponse } : {})
              }
            }
          : {}),
        ...(testletEntry.restrictions?.lockAfterLeaving
          ? { lockAfterLeaving: testletEntry.restrictions.lockAfterLeaving }
          : {})
      };
      testletEntriesByKey.set(testletKey, {
        testletKey,
        displayLabel,
        parentTestletKey: parentTestletKey || null,
        ...(Object.keys(restrictions).length > 0 ? { restrictions } : {})
      });
    }
    if (testletEntriesByKey.size > 0) {
      normalizedBooklet.testletEntries = Array.from(testletEntriesByKey.values());
    }
    const unitKeys =
      unitKeysByBookletKey.get(bookletKey) ?? new Set<string>();

    const rawUnitEntries = Array.isArray(bookletEntry.unitEntries)
      ? bookletEntry.unitEntries
      : [];
    for (const unitEntry of rawUnitEntries) {
      const normalizedUnitEntry = normalizeSourcePackageUnitEntry(
        unitEntry,
        preserveExplicitEmptyLabels
      );
      if (!normalizedUnitEntry || unitKeys.has(normalizedUnitEntry.unitKey)) {
        continue;
      }
      normalizedBooklet.unitEntries.push(normalizedUnitEntry);
      unitKeys.add(normalizedUnitEntry.unitKey);
    }

    if (normalizedBooklet.unitEntries.length > 0) {
      bookletEntriesByKey.set(bookletKey, normalizedBooklet);
      unitKeysByBookletKey.set(bookletKey, unitKeys);
    }
  }

  const bookletEntries = Array.from(bookletEntriesByKey.values());

  const systemCheckEntries = Array.from(systemCheckEntriesById.values());
  if (bookletEntries.length === 0 && systemCheckEntries.length === 0) {
    return null;
  }

  const playerEntries = Array.from(playerEntriesByKey.values());
  return {
    bookletEntries,
    ...(playerEntries.length > 0 ? { playerEntries } : {}),
    ...(systemCheckEntries.length > 0 ? { systemCheckEntries } : {})
  };
};
