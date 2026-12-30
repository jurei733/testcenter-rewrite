import type { SourcePackageContentStructure } from "@testcenter-rewrite-app/domain";
import { normalizeManifestToken } from "../source/workspace-references.js";
import { parseXmlAttributes, readXmlAttribute, readXmlChildText } from "./xml-content-fields.js";
import { collectXmlManifestResources } from "./xml-manifest-resources.js";
import type { XmlManifestResource } from "./xml-manifest-resources.js";

type XmlManifestItemNode = {
  attributes: Record<string, string>;
  children: XmlManifestItemNode[];
  contentStart: number;
  contentEnd: number;
};

const collectXmlManifestItems = (sourceDocument: string): XmlManifestItemNode[] => {
  const root: XmlManifestItemNode = {
    attributes: {},
    children: [],
    contentStart: 0,
    contentEnd: sourceDocument.length
  };
  const stack: XmlManifestItemNode[] = [root];

  for (const match of sourceDocument.matchAll(
    /<(\/)?((?:[a-zA-Z_][\w.-]*:)?item)\b([^>]*?)(\/?)>/gi
  )) {
    if (match[1]) {
      const current = stack.pop();
      if (current && current !== root) {
        current.contentEnd = match.index ?? current.contentEnd;
      }
      if (stack.length === 0) {
        stack.push(root);
      }
      continue;
    }

    const node: XmlManifestItemNode = {
      attributes: parseXmlAttributes(match[3] ?? ""),
      children: [],
      contentStart: (match.index ?? 0) + match[0].length,
      contentEnd: (match.index ?? 0) + match[0].length
    };
    stack.at(-1)?.children.push(node);

    if (!match[4]) {
      stack.push(node);
    }
  }

  return root.children;
};

const collectXmlOrganizationItemSourceDocuments = (
  sourceDocument: string
): string[] => {
  const organizationItemSourceDocuments: string[] = [];

  for (const organizationsMatch of sourceDocument.matchAll(
    /<((?:[a-zA-Z_][\w.-]*:)?organizations)\b([^>]*?)>([\s\S]*?)<\/\1>/gi
  )) {
    const organizationsAttributes = parseXmlAttributes(
      organizationsMatch[2] ?? ""
    );
    const defaultOrganizationKey = normalizeManifestToken(
      readXmlAttribute(
        organizationsAttributes,
        "default",
        "defaultOrganization",
        "defaultOrganisation",
        "defaultOrganizationId",
        "defaultOrganisationId",
        "defaultOrg"
      )
    );
    const organizationMatches = [
      ...(organizationsMatch[3] ?? "").matchAll(
        /<((?:[a-zA-Z_][\w.-]*:)?organization)\b([^>]*?)>([\s\S]*?)<\/\1>/gi
      )
    ];
    if (organizationMatches.length === 0) {
      continue;
    }

    const selectedOrganizationMatches = defaultOrganizationKey
      ? organizationMatches.filter(organizationMatch => {
          const organizationAttributes = parseXmlAttributes(
            organizationMatch[2] ?? ""
          );
          return (
            normalizeManifestToken(
              readXmlAttribute(
                organizationAttributes,
                "identifier",
                "id",
                "key",
                "organizationId",
                "organisationId"
              )
            ) === defaultOrganizationKey
          );
        })
      : organizationMatches;

    organizationItemSourceDocuments.push(
      ...selectedOrganizationMatches.map(
        organizationMatch => organizationMatch[3] ?? ""
      )
    );
  }

  return organizationItemSourceDocuments;
};

export const collectXmlOrganizationBookletEntries = (
  sourceDocument: string
): SourcePackageContentStructure["bookletEntries"] => {
  const resources = collectXmlManifestResources(sourceDocument);
  if (resources.size === 0) {
    return [];
  }

  const organizationItemSourceDocuments =
    collectXmlOrganizationItemSourceDocuments(sourceDocument);
  const itemSourceDocuments =
    organizationItemSourceDocuments.length > 0
      ? organizationItemSourceDocuments
      : [sourceDocument];

  return itemSourceDocuments
    .flatMap(itemSourceDocument =>
      collectXmlManifestItems(itemSourceDocument).map(item => ({
        item,
        itemSourceDocument
      }))
    )
    .map(item => {
      const bookletReference = normalizeManifestToken(
        readXmlAttribute(
          item.item.attributes,
          "identifierref",
          "identifierRef",
          "ref"
        )
      );
      const bookletResource = resources.get(bookletReference);
      if (
        !bookletReference ||
        !bookletResource ||
        item.item.children.length === 0
      ) {
        return null;
      }

      const bookletContent = item.itemSourceDocument.slice(
        item.item.contentStart,
        item.item.contentEnd
      );
      return {
        bookletKey: bookletResource.key,
        displayLabel: normalizeManifestToken(
          readXmlChildText(bookletContent, "title", "label") ??
            readXmlAttribute(
              item.item.attributes,
              "displayLabel",
              "label",
              "title",
              "name",
              "displayName"
            ) ??
            bookletResource.displayLabel
        ),
        unitEntries: item.item.children
          .map(unitItem => {
            const unitReference = normalizeManifestToken(
              readXmlAttribute(
                unitItem.attributes,
                "identifierref",
                "identifierRef",
                "ref"
              )
            );
            const unitResource = resources.get(unitReference);
            if (!unitReference || !unitResource) {
              return null;
            }

            const unitContent = item.itemSourceDocument.slice(
              unitItem.contentStart,
              unitItem.contentEnd
            );
            return {
              unitKey: unitResource.key,
              displayLabel: normalizeManifestToken(
                readXmlChildText(unitContent, "title", "label") ??
                  readXmlAttribute(
                    unitItem.attributes,
                    "displayLabel",
                    "label",
                    "title",
                    "name",
                    "displayName"
                  ) ??
                  unitResource.displayLabel
              )
            };
          })
          .filter(Boolean) as SourcePackageContentStructure["bookletEntries"][number]["unitEntries"]
      };
    })
    .filter(Boolean) as SourcePackageContentStructure["bookletEntries"];
};

export const collectXmlResourceDependencyBookletEntries = (
  sourceDocument: string
): SourcePackageContentStructure["bookletEntries"] => {
  const resources = collectXmlManifestResources(sourceDocument);
  if (resources.size === 0) {
    return [];
  }

  return [...resources.values()]
    .map(resource => {
      const unitEntries = resource.dependencyReferences
        .map(dependencyReference => resources.get(dependencyReference))
        .filter((dependencyResource): dependencyResource is XmlManifestResource =>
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

export const collectXmlManifestResourceContentPathCandidates = (
  sourceDocument: string
): Map<string, string[]> => {
  const resources = collectXmlManifestResources(sourceDocument);
  const candidatesByResourceKey = new Map<string, string[]>();
  const collectResourceCandidates = (
    resource: XmlManifestResource,
    visitedResourceIdentifiers: Set<string>
  ): string[] => {
    const candidates = [resource.key];

    for (const dependencyReference of resource.dependencyReferences) {
      if (visitedResourceIdentifiers.has(dependencyReference)) {
        continue;
      }

      const dependencyResource = resources.get(dependencyReference);
      if (!dependencyResource) {
        continue;
      }

      visitedResourceIdentifiers.add(dependencyReference);
      candidates.push(
        ...collectResourceCandidates(
          dependencyResource,
          visitedResourceIdentifiers
        )
      );
    }

    return candidates;
  };

  for (const [resourceIdentifier, resource] of resources) {
    const candidates = [
      ...new Set(
        collectResourceCandidates(resource, new Set([resourceIdentifier]))
      )
    ];
    candidatesByResourceKey.set(resource.key, candidates);
    candidatesByResourceKey.set(resourceIdentifier, candidates);
  }

  return candidatesByResourceKey;
};
