import { readBookletConfigValues } from "@testcenter-rewrite-app/contracts";
import type {
  ContentReleaseRuntimeSnapshot,
  SourcePackageBookletStateEntry,
  SourcePackageContentStructure,
  SourcePackageTestletEntry
} from "@testcenter-rewrite-app/domain";
import {
  normalizeManifestLabel,
  normalizeRuntimeDocument,
  normalizeUnitCodingScheme,
  normalizeUnitContent
} from "./content-normalization.js";
import { normalizeContentStructure } from "./content-structure.js";
import { normalizeManifestToken } from "./workspace-references.js";
import { resolveXmlManifestPath } from "../xml/xml-manifest-resources.js";

const collectJsonPlayerEntries = (
  parsed: unknown
): NonNullable<SourcePackageContentStructure["playerEntries"]> => {
  const asPlayerObject = (value: unknown): Record<string, unknown> | null =>
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : null;
  const root = asPlayerObject(parsed);
  if (!root) {
    return [];
  }
  const rawPlayers = root.playerEntries ?? root.players ?? root.playerResources;
  const entries = Array.isArray(rawPlayers)
    ? rawPlayers.map((value, index) => [String(index), value] as const)
    : Object.entries(asPlayerObject(rawPlayers) ?? {});

  return entries.flatMap(([fallbackKey, rawPlayer]) => {
    if (typeof rawPlayer === "string") {
      return rawPlayer.trim()
        ? [{ playerKey: fallbackKey, html: rawPlayer }]
        : [];
    }
    const player = asPlayerObject(rawPlayer);
    if (!player) {
      return [];
    }
    const playerKey = String(
      player.playerKey ??
        player.playerId ??
        player.identifier ??
        player.key ??
        player.id ??
        fallbackKey
    ).trim();
    const html = normalizeRuntimeDocument(
      player.html ?? player.srcDoc ?? player.sourceDocument ?? player.content
    );
    return playerKey && html ? [{ playerKey, html }] : [];
  });
};

export const normalizeParsedJsonContentStructure = (
  parsed: unknown
): ContentReleaseRuntimeSnapshot | null => {
  if (
    !Array.isArray(parsed) &&
    (typeof parsed !== "object" || parsed === null)
  ) {
    return null;
  }

  const asObject = (value: unknown): Record<string, unknown> | null =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  const splitManifestListText = (value: string): string[] =>
    value
      .split(/[,\n;]+/)
      .map(item => item.trim())
      .filter(Boolean);
  const readEntries = (...values: unknown[]): unknown[] => {
    for (const value of values) {
      if (Array.isArray(value)) {
        return value;
      }
      if (typeof value === "string") {
        const entries = splitManifestListText(value);
        if (entries.length > 0) {
          return entries;
        }
      }
      if (asObject(value)) {
        return [value];
      }
    }
    return [];
  };
  const hasAnyField = (
    value: Record<string, unknown>,
    candidateNames: string[]
  ): boolean => {
    const normalizedKeys = new Set(
      Object.keys(value).map(key => key.toLowerCase())
    );
    return candidateNames.some(candidateName =>
      normalizedKeys.has(candidateName.toLowerCase())
    );
  };
  const readKeyedMapEntries = (
    value: unknown,
    options: {
      keyFieldName: string;
      listFieldName?: string;
      singleEntryFieldNames: string[];
    }
  ): unknown[] => {
    if (Array.isArray(value)) {
      return value;
    }

    if (typeof value === "string") {
      return splitManifestListText(value);
    }

    const objectValue = asObject(value);
    if (!objectValue) {
      return [];
    }

    if (hasAnyField(objectValue, options.singleEntryFieldNames)) {
      return [objectValue];
    }

    return Object.entries(objectValue).map(([entryKey, entryValue]) => {
      const entryObject = asObject(entryValue);
      if (entryObject) {
        return { [options.keyFieldName]: entryKey, ...entryObject };
      }

      if (Array.isArray(entryValue)) {
        return {
          [options.keyFieldName]: entryKey,
          [options.listFieldName ?? "items"]: entryValue
        };
      }

      if (typeof entryValue === "string") {
        return {
          [options.keyFieldName]: entryKey,
          displayLabel: entryValue
        };
      }

      return { [options.keyFieldName]: entryKey };
    });
  };
  const readBookletEntries = (...values: unknown[]): unknown[] => {
    for (const value of values) {
      const entries = readKeyedMapEntries(value, {
        keyFieldName: "bookletKey",
        listFieldName: "unitEntries",
        singleEntryFieldNames: [
          "bookletKey",
          "bookletId",
          "testletKey",
          "testletId",
          "assessmentTestKey",
          "assessmentTestId",
          "assessmentSectionKey",
          "assessmentSectionId",
          "sectionKey",
          "sectionId",
          "identifier",
          "key",
          "id",
          "alias",
          "code",
          "displayLabel",
          "label",
          "title",
          "name",
          "displayName",
          "unitEntries",
          "units",
          "unitRefs",
          "items",
          "resources",
          "assessmentItemRefs",
          "assessmentItems"
        ]
      });
      if (entries.length > 0) {
        return entries;
      }
    }
    return [];
  };
  const readUnitEntries = (value: unknown): unknown[] =>
    readKeyedMapEntries(value, {
      keyFieldName: "unitKey",
      singleEntryFieldNames: [
        "unitKey",
        "unitId",
        "identifier",
        "key",
        "id",
        "unitRef",
        "ref",
        "identifierref",
        "identifierRef",
        "alias",
        "code",
        "path",
        "src",
        "uri",
        "file",
        "fileName",
        "filename",
        "resourceId",
        "moduleId",
        "taskId",
        "href",
        "name",
        "displayLabel",
        "label",
        "title",
        "displayName",
        "description",
        "summary",
        "instructions",
        "content",
        "prompt",
        "question",
        "body",
        "itemBody",
        "item-body",
        "definition",
        "codingScheme",
        "codingSchemeDefinition",
        "text",
        "stimulus",
        "markdown",
        "html"
      ]
    });
  const readExplicitBookletEntries = (value: Record<string, unknown>): unknown[] =>
    readBookletEntries(
      value.bookletEntries,
      value.booklets,
      value.testlets,
      value.booklet,
      value.testlet
    );
  const readAssessmentTestEntries = (value: Record<string, unknown>): unknown[] =>
    readBookletEntries(
      value.assessmentTests,
      value.assessmentTest,
      value["assessment-tests"],
      value["assessment-test"]
    );
  const readAssessmentSectionEntries = (
    value: Record<string, unknown>
  ): unknown[] =>
    readBookletEntries(
      value.assessmentSections,
      value.assessmentSection,
      value["assessment-sections"],
      value["assessment-section"],
      value.sections,
      value.section
    );
  const readStringValue = (
    value: Record<string, unknown>,
    ...candidateNames: string[]
  ): string => {
    for (const candidateName of candidateNames) {
      const candidateValue = value[candidateName];
      if (candidateValue !== undefined) {
        return normalizeManifestToken(candidateValue);
      }
    }

    const normalizedEntries = Object.entries(value).map(([key, entryValue]) => [
      key.toLowerCase(),
      entryValue
    ] as const);
    for (const candidateName of candidateNames) {
      const normalizedName = candidateName.toLowerCase();
      const match = normalizedEntries.find(([key]) => key === normalizedName);
      if (match) {
        return normalizeManifestToken(match[1]);
      }
    }

    return "";
  };
  const readStringRecord = (value: unknown): Record<string, string> => {
    const record = asObject(value);
    if (!record) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(record).flatMap(([key, entryValue]) =>
        typeof entryValue === "string" && key.trim()
          ? [[key.trim(), entryValue] as const]
          : []
      )
    );
  };
  type JsonManifestResource = {
    key: string;
    displayLabel: string;
    dependencyReferences: string[];
  };
  const readResourceEntries = (value: unknown): unknown[] =>
    readKeyedMapEntries(value, {
      keyFieldName: "identifier",
      listFieldName: "files",
      singleEntryFieldNames: [
        "identifier",
        "id",
        "key",
        "resourceId",
        "resourceIdentifier",
        "href",
        "path",
        "src",
        "uri",
        "file",
        "fileName",
        "filename",
        "files",
        "dependencies",
        "dependency",
        "dependencyReferences",
        "dependencyReference",
        "displayLabel",
        "label",
        "title",
        "name",
        "displayName"
      ]
    });
  const readOrganizationEntries = (value: unknown): unknown[] =>
    readKeyedMapEntries(value, {
      keyFieldName: "identifier",
      listFieldName: "items",
      singleEntryFieldNames: [
        "identifier",
        "id",
        "key",
        "items",
        "item",
        "children",
        "childItems",
        "displayLabel",
        "label",
        "title",
        "name",
        "displayName"
      ]
    });
  const readDependencyEntries = (value: unknown): unknown[] =>
    readKeyedMapEntries(value, {
      keyFieldName: "identifierref",
      singleEntryFieldNames: [
        "identifierref",
        "identifierRef",
        "ref",
        "resourceId",
        "resourceIdentifier",
        "identifier",
        "id",
        "key"
      ]
    });
  const collectJsonManifestResources = (
    value: unknown
  ): Map<string, JsonManifestResource> => {
    const resources = new Map<string, JsonManifestResource>();
    const visit = (candidate: unknown, inheritedBasePath = ""): void => {
      if (Array.isArray(candidate)) {
        candidate.forEach(item => visit(item, inheritedBasePath));
        return;
      }

      const objectValue = asObject(candidate);
      if (!objectValue) {
        return;
      }
      const manifestBasePath = resolveXmlManifestPath(
        inheritedBasePath,
        readStringValue(objectValue, "xml:base", "base")
      );

      for (const rawResource of [
        ...readResourceEntries(objectValue.resources),
        ...readResourceEntries(objectValue.resource)
      ]) {
        const resource = asObject(rawResource);
        if (!resource) {
          continue;
        }

        const identifier = readStringValue(
          resource,
          "identifier",
          "id",
          "key",
          "resourceId",
          "resourceIdentifier"
        );
        if (!identifier) {
          continue;
        }

        const fileCandidates = readEntries(resource.files, resource.file);
        const firstFile =
          fileCandidates.find(file => typeof file === "string" || asObject(file)) ??
          null;
        const firstFileObject = asObject(firstFile);
        const fileKey =
          typeof firstFile === "string"
            ? normalizeManifestToken(firstFile)
            : firstFileObject
              ? readStringValue(
                  firstFileObject,
                  "href",
                  "path",
                  "src",
                  "uri",
                  "fileName",
                  "filename",
                  "name"
                )
              : "";
        const rawKey =
          readStringValue(
            resource,
            "href",
            "path",
            "src",
            "uri",
            "file",
            "fileName",
            "filename"
          ) ||
          fileKey ||
          identifier;
        const resourceBasePath = readStringValue(resource, "xml:base", "base");
        const fileBasePath = firstFileObject
          ? readStringValue(firstFileObject, "xml:base", "base")
          : "";
        const key = resolveXmlManifestPath(
          manifestBasePath,
          resourceBasePath,
          fileBasePath,
          rawKey
        );
        const displayLabel = normalizeManifestLabel(
          readStringValue(
            resource,
            "displayLabel",
            "label",
            "title",
            "name",
            "displayName"
          ),
          "Resource",
          key
        );
        const dependencyReferences = [
          ...readDependencyEntries(resource.dependencies),
          ...readDependencyEntries(resource.dependency),
          ...readDependencyEntries(resource.dependencyReferences),
          ...readDependencyEntries(resource.dependencyReference)
        ]
          .map(rawDependency => {
            if (typeof rawDependency === "string") {
              return normalizeManifestToken(rawDependency);
            }

            const dependency = asObject(rawDependency);
            if (!dependency) {
              return "";
            }

            return readStringValue(
              dependency,
              "identifierref",
              "identifierRef",
              "ref",
              "resourceId",
              "resourceIdentifier",
              "identifier",
              "id"
            );
          })
          .filter((dependencyReference): dependencyReference is string =>
            Boolean(dependencyReference)
          );

        resources.set(identifier, { key, displayLabel, dependencyReferences });
      }

      for (const container of readNestedManifestContainers(objectValue)) {
        visit(container, manifestBasePath);
      }
    };

    visit(value);
    return resources;
  };
  const readJsonOrganizationItems = (
    value: Record<string, unknown>
  ): unknown[] => {
    const items: unknown[] = [];
    const defaultOrganizationKey = readStringValue(
      value,
      "defaultOrganization",
      "defaultOrganisation",
      "defaultOrganizationId",
      "defaultOrganisationId",
      "defaultOrg",
      "default"
    );
    const organizationEntries = [
      ...readOrganizationEntries(value.organizations),
      ...readOrganizationEntries(value.organization),
      ...readOrganizationEntries(value.orgs),
      ...readOrganizationEntries(value.org)
    ];
    const selectedOrganizationEntries = defaultOrganizationKey
      ? organizationEntries.filter(organization => {
          const organizationObject = asObject(organization);
          return (
            organizationObject &&
            readStringValue(
              organizationObject,
              "identifier",
              "id",
              "key",
              "organizationId",
              "organisationId"
            ) === defaultOrganizationKey
          );
        })
      : [];

    for (const organization of selectedOrganizationEntries.length > 0
      ? selectedOrganizationEntries
      : organizationEntries) {
      const organizationObject = asObject(organization);
      if (organizationObject) {
        items.push(...readEntries(organizationObject.items, organizationObject.item));
      }
    }
    items.push(...readEntries(value.organizationItems, value.organizationItem));
    return items;
  };
  const collectJsonOrganizationItems = (value: unknown): unknown[] => {
    if (Array.isArray(value)) {
      return value.flatMap(item => collectJsonOrganizationItems(item));
    }

    const objectValue = asObject(value);
    if (!objectValue) {
      return [];
    }

    const directItems = readJsonOrganizationItems(objectValue);
    if (directItems.length > 0) {
      return directItems;
    }

    return readNestedManifestContainers(objectValue).flatMap(container =>
      collectJsonOrganizationItems(container)
    );
  };
  const collectJsonOrganizationBookletEntries = (
    value: unknown
  ): SourcePackageContentStructure["bookletEntries"] => {
    const resources = collectJsonManifestResources(value);
    if (resources.size === 0) {
      return [];
    }

    return collectJsonOrganizationItems(value)
      .map(rawItem => {
        const item = asObject(rawItem);
        if (!item) {
          return null;
        }

        const bookletReference = readStringValue(
          item,
          "identifierref",
          "identifierRef",
          "ref",
          "resourceId",
          "resourceIdentifier"
        );
        const bookletResource = resources.get(bookletReference);
        const rawUnitItems = readEntries(
          item.items,
          item.item,
          item.children,
          item.childItems
        );
        if (!bookletReference || !bookletResource || rawUnitItems.length === 0) {
          return null;
        }

        return {
          bookletKey: bookletResource.key,
          displayLabel: normalizeManifestLabel(
            readStringValue(
              item,
              "displayLabel",
              "label",
              "title",
              "name",
              "displayName"
            ) || bookletResource.displayLabel,
            "Booklet",
            bookletResource.key
          ),
          unitEntries: rawUnitItems
            .map(rawUnitItem => {
              const unitItem = asObject(rawUnitItem);
              if (!unitItem) {
                return null;
              }

              const unitReference = readStringValue(
                unitItem,
                "identifierref",
                "identifierRef",
                "ref",
                "resourceId",
                "resourceIdentifier"
              );
              const unitResource = resources.get(unitReference);
              if (!unitReference || !unitResource) {
                return null;
              }

              return {
                unitKey: unitResource.key,
                displayLabel: normalizeManifestLabel(
                  readStringValue(
                    unitItem,
                    "displayLabel",
                    "label",
                    "title",
                    "name",
                    "displayName"
                  ) || unitResource.displayLabel,
                  "Unit",
                  unitResource.key
                )
              };
            })
            .filter(Boolean) as SourcePackageContentStructure["bookletEntries"][number]["unitEntries"]
        };
      })
      .filter(Boolean) as SourcePackageContentStructure["bookletEntries"];
  };
  const collectJsonResourceDependencyBookletEntries = (
    value: unknown
  ): SourcePackageContentStructure["bookletEntries"] => {
    const resources = collectJsonManifestResources(value);
    if (resources.size === 0) {
      return [];
    }

    return [...resources.values()]
      .map(resource => {
        const unitEntries = resource.dependencyReferences
          .map(dependencyReference => resources.get(dependencyReference))
          .filter(
            (dependencyResource): dependencyResource is JsonManifestResource =>
              Boolean(dependencyResource)
          )
          .map(dependencyResource => ({
            unitKey: dependencyResource.key,
            displayLabel: dependencyResource.displayLabel
          }));

        if (unitEntries.length === 0) {
          return null;
        }

        return {
          bookletKey: resource.key,
          displayLabel: resource.displayLabel,
          unitEntries
        };
      })
      .filter(Boolean) as SourcePackageContentStructure["bookletEntries"];
  };
  const readNestedManifestContainers = (
    value: Record<string, unknown>
  ): unknown[] =>
    readEntries(
      value.contentStructure,
      value.manifest,
      value.assessment,
      value.assessments,
      value.testcenter,
      value.packageManifest,
      value.contentPackage,
      value.package,
      value.packages,
      value.tests,
      value.test,
      value.testSuites,
      value.testSuite
    );
  const collectBookletEntries = (value: unknown, isRoot = false): unknown[] => {
    if (Array.isArray(value)) {
      if (isRoot) {
        return value;
      }
      return value.flatMap(item => collectBookletEntries(item));
    }

    const objectValue = asObject(value);
    if (!objectValue) {
      return [];
    }

    const explicitBooklets = readExplicitBookletEntries(objectValue);
    const assessmentTests = readAssessmentTestEntries(objectValue);
    if (explicitBooklets.length > 0) {
      return [...explicitBooklets, ...assessmentTests];
    }

    const assessmentSections = readAssessmentSectionEntries(objectValue);
    if (assessmentSections.length > 0) {
      return assessmentSections;
    }

    if (assessmentTests.length > 0) {
      const sectionBooklets = assessmentTests.flatMap(assessmentTest =>
        collectBookletEntries(assessmentTest)
      );
      return sectionBooklets.length > 0 ? sectionBooklets : assessmentTests;
    }

    return readNestedManifestContainers(objectValue).flatMap(container =>
      collectBookletEntries(container)
    );
  };

  const rawBooklets = collectBookletEntries(parsed, true);
  if (rawBooklets.length === 0) {
    const organizationBookletEntries =
      collectJsonOrganizationBookletEntries(parsed);
    if (organizationBookletEntries.length > 0) {
      return normalizeContentStructure({
        bookletEntries: organizationBookletEntries
      });
    }

    const dependencyBookletEntries =
      collectJsonResourceDependencyBookletEntries(parsed);
    if (dependencyBookletEntries.length > 0) {
      return normalizeContentStructure({
        bookletEntries: dependencyBookletEntries
      });
    }

    return null;
  }

  const contentStructure: SourcePackageContentStructure = {
    playerEntries: collectJsonPlayerEntries(parsed),
    bookletEntries: rawBooklets
      .map(rawBooklet => {
        if (typeof rawBooklet !== "object" || rawBooklet === null) {
          return null;
        }

        const booklet = rawBooklet as Record<string, unknown>;
        const rawUnits = [
          ...readUnitEntries(booklet.unitEntries),
          ...readUnitEntries(booklet.units),
          ...readUnitEntries(booklet.unitRefs),
          ...readUnitEntries(booklet.unitReferences),
          ...readUnitEntries(booklet.unitFiles),
          ...readUnitEntries(booklet.items),
          ...readUnitEntries(booklet.resources),
          ...readUnitEntries(booklet.files),
          ...readUnitEntries(booklet.modules),
          ...readUnitEntries(booklet.tasks),
          ...readUnitEntries(booklet.assessmentItemRefs),
          ...readUnitEntries(booklet.assessmentItemRef),
          ...readUnitEntries(booklet.assessmentItems),
          ...readUnitEntries(booklet.assessmentItem),
          ...readUnitEntries(booklet["assessment-items"]),
          ...readUnitEntries(booklet["assessment-item"]),
          ...readUnitEntries(booklet["assessment-item-refs"]),
          ...readUnitEntries(booklet["assessment-item-ref"]),
          ...readUnitEntries(booklet.itemRefs),
          ...readUnitEntries(booklet.itemRef),
          ...readUnitEntries(booklet["item-refs"]),
          ...readUnitEntries(booklet["item-ref"]),
          ...readUnitEntries(booklet.unit),
          ...readUnitEntries(booklet.unitRef),
          ...readUnitEntries(booklet.unitReference),
          ...readUnitEntries(booklet.unitFile),
          ...readUnitEntries(booklet.item),
          ...readUnitEntries(booklet.resource),
          ...readUnitEntries(booklet.file),
          ...readUnitEntries(booklet.module),
          ...readUnitEntries(booklet.task)
        ];

        return {
          bookletKey: String(
            booklet.bookletKey ??
              booklet.bookletId ??
              booklet.testletKey ??
              booklet.testletId ??
              booklet.assessmentTestKey ??
              booklet.assessmentTestId ??
              booklet.assessmentSectionKey ??
              booklet.assessmentSectionId ??
              booklet.sectionKey ??
              booklet.sectionId ??
              booklet.identifier ??
              booklet.key ??
              booklet.id ??
              booklet.alias ??
              booklet.code ??
              booklet.name ??
              booklet.title ??
              ""
          ).trim(),
          displayLabel: String(
            booklet.displayLabel ??
              booklet.label ??
              booklet.title ??
              booklet.name ??
              booklet.displayName ??
              ""
          ).trim(),
          customTexts: readStringRecord(
            booklet.customTexts ?? booklet.CustomTexts
          ),
          config: readBookletConfigValues(
            booklet.bookletConfig ??
              booklet.BookletConfig ??
              booklet.config ??
              booklet.settings
          ),
          ...(Array.isArray(booklet.stateEntries)
            ? {
                stateEntries:
                  booklet.stateEntries as SourcePackageBookletStateEntry[]
              }
            : {}),
          ...(Array.isArray(booklet.testletEntries)
            ? {
                testletEntries:
                  booklet.testletEntries as SourcePackageTestletEntry[]
              }
            : {}),
          unitEntries: rawUnits
            .map(rawUnit => {
              if (typeof rawUnit === "string") {
                return {
                  unitKey: rawUnit.trim(),
                  displayLabel: ""
                };
              }

              if (typeof rawUnit !== "object" || rawUnit === null) {
                return null;
              }

              const unit = rawUnit as Record<string, unknown>;
              const description = normalizeUnitContent(
                unit.description ?? unit.summary ?? unit.instructions
              );
              const content = normalizeUnitContent(
                unit.content ??
                  unit.prompt ??
                  unit.question ??
                  unit.body ??
                  unit.itemBody ??
                  unit["item-body"] ??
                  unit.definition ??
                  unit.Definition ??
                  unit.text ??
                  unit.stimulus ??
                  unit.markdown ??
                  unit.html
              );
              const playerKey = String(
                unit.playerKey ??
                  unit.playerId ??
                  unit.player ??
                  unit.playerRef ??
                  unit.playerReference ??
                  ""
              ).trim();
              const unitDefinition = normalizeRuntimeDocument(
                unit.unitDefinition ??
                  unit.definitionDocument ??
                  unit.definitionContent
              );
              const unitDefinitionType = String(
                unit.unitDefinitionType ??
                  unit.definitionType ??
                  unit.playerType ??
                  playerKey
              ).trim();
              const codingScheme = normalizeUnitCodingScheme(
                unit.codingScheme ??
                  unit.codingSchemeDefinition ??
                  unit.scheme
              );
              const testletPath = Array.isArray(unit.testletPath)
                ? unit.testletPath
                    .map(testletKey => String(testletKey).trim())
                    .filter(Boolean)
                : [];
              const unitKey = String(
                unit.unitKey ??
                  unit.unitId ??
                  unit.identifier ??
                  unit.key ??
                  unit.id ??
                  unit.unitRef ??
                  unit.ref ??
                  unit.identifierref ??
                  unit.identifierRef ??
                  unit.alias ??
                  unit.code ??
                  unit.path ??
                  unit.src ??
                  unit.uri ??
                  unit.file ??
                  unit.fileName ??
                  unit.filename ??
                  unit.resourceId ??
                  unit.moduleId ??
                  unit.taskId ??
                  unit.href ??
                  unit.name ??
                  ""
              ).trim();
              const originalUnitId = String(
                unit.originalUnitId ??
                  unit.originalUnitKey ??
                  unit.unitId ??
                  unit.id ??
                  ""
              ).trim();
              return {
                unitKey,
                ...(originalUnitId && originalUnitId !== unitKey
                  ? { originalUnitId }
                  : {}),
                displayLabel: String(
                  unit.displayLabel ??
                    unit.label ??
                    unit.title ??
                    unit.name ??
                    unit.displayName ??
                    ""
                ).trim(),
                ...(testletPath.length > 0 ? { testletPath } : {}),
                ...(description ? { description } : {}),
                ...(content ? { content } : {}),
                ...(playerKey ? { playerKey } : {}),
                ...(unitDefinition ? { unitDefinition } : {}),
                ...(unitDefinitionType ? { unitDefinitionType } : {}),
                ...(codingScheme ? { codingScheme } : {})
              };
            })
            .filter(Boolean) as SourcePackageContentStructure["bookletEntries"][number]["unitEntries"]
        };
      })
      .filter(Boolean) as SourcePackageContentStructure["bookletEntries"]
  };

  return normalizeContentStructure(contentStructure);
};
