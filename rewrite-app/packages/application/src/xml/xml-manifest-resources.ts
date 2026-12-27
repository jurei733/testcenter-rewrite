import { normalizeManifestLabel } from "../source/content-normalization.js";
import { normalizeManifestToken, normalizeManifestUriPathToken } from "../source/workspace-references.js";
import { parseXmlAttributes, readXmlAttribute, readXmlChildText } from "./xml-content-fields.js";

export const resolveXmlManifestPath = (...segments: Array<string | undefined>): string => {
  let resolvedPath = "";

  for (const segment of segments) {
    const normalizedSegment = normalizeManifestUriPathToken(segment);
    if (!normalizedSegment) {
      continue;
    }

    if (/^[a-z][a-z0-9+.-]*:/i.test(normalizedSegment)) {
      resolvedPath = normalizedSegment;
      continue;
    }

    resolvedPath = resolvedPath
      ? `${resolvedPath.replace(/\/+$/, "")}/${normalizedSegment.replace(/^\/+/, "")}`
      : normalizedSegment;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(resolvedPath)) {
    return resolvedPath;
  }

  const pathSegments: string[] = [];
  for (const pathSegment of resolvedPath.replace(/\\/g, "/").split("/")) {
    if (!pathSegment || pathSegment === ".") {
      continue;
    }

    if (pathSegment === "..") {
      pathSegments.pop();
      continue;
    }

    pathSegments.push(pathSegment);
  }

  return pathSegments.join("/");
};

export type XmlManifestResource = {
  key: string;
  displayLabel: string;
  dependencyReferences: string[];
};

const xmlManifestResourcePattern =
  /<((?:[a-zA-Z_][\w.-]*:)?resource)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;

export const collectXmlManifestResourceIdentifiers = (
  sourceDocument: string
): string[] =>
  [...sourceDocument.matchAll(xmlManifestResourcePattern)]
    .map(resourceMatch =>
      normalizeManifestToken(
        readXmlAttribute(
          parseXmlAttributes(resourceMatch[2] ?? ""),
          "identifier",
          "id",
          "key",
          "resourceId",
          "resourceIdentifier"
        )
      )
    )
    .filter((identifier): identifier is string => Boolean(identifier));

export const collectXmlManifestResources = (
  sourceDocument: string
): Map<string, XmlManifestResource> => {
  const resources = new Map<string, XmlManifestResource>();
  const manifestAttributes = parseXmlAttributes(
    sourceDocument.match(
      /<((?:[a-zA-Z_][\w.-]*:)?manifest)\b([^>]*?)(?:\/>|>)/i
    )?.[2] ?? ""
  );
  const manifestBasePath = readXmlAttribute(
    manifestAttributes,
    "xml:base",
    "base"
  );
  const resourcesAttributes = parseXmlAttributes(
    sourceDocument.match(
      /<((?:[a-zA-Z_][\w.-]*:)?resources)\b([^>]*?)(?:\/>|>)/i
    )?.[2] ?? ""
  );
  const resourcesBasePath = readXmlAttribute(
    resourcesAttributes,
    "xml:base",
    "base"
  );

  for (const resourceMatch of sourceDocument.matchAll(
    xmlManifestResourcePattern
  )) {
    const resourceAttributes = parseXmlAttributes(resourceMatch[2] ?? "");
    const identifier = normalizeManifestToken(
      readXmlAttribute(
        resourceAttributes,
        "identifier",
        "id",
        "key",
        "resourceId",
        "resourceIdentifier"
      )
    );
    if (!identifier) {
      continue;
    }

    const resourceContent = resourceMatch[3] ?? "";
    const fileMatch = resourceContent.match(
      /<((?:[a-zA-Z_][\w.-]*:)?file)\b([^>]*?)(?:\/>|>[\s\S]*?<\/\1>)/i
    );
    const fileAttributes = fileMatch ? parseXmlAttributes(fileMatch[2] ?? "") : {};
    const resourceBasePath = readXmlAttribute(
      resourceAttributes,
      "xml:base",
      "base"
    );
    const fileBasePath = readXmlAttribute(fileAttributes, "xml:base", "base");
    const rawHref =
      readXmlAttribute(
        resourceAttributes,
        "href",
        "path",
        "src",
        "uri",
        "file",
        "fileName",
        "filename"
      ) ??
        readXmlAttribute(
          fileAttributes,
          "href",
          "path",
          "src",
          "uri",
          "file",
          "fileName",
          "filename"
        ) ??
        identifier;
    const key = resolveXmlManifestPath(
      manifestBasePath,
      resourcesBasePath,
      resourceBasePath,
      fileBasePath,
      rawHref
    );
    const displayLabel = normalizeManifestLabel(
      readXmlAttribute(
        resourceAttributes,
        "displayLabel",
        "label",
        "title",
        "name",
        "displayName"
      ) ?? readXmlChildText(resourceContent, "title", "label"),
      "Resource",
      key
    );
    const dependencyReferences = [
      ...resourceContent.matchAll(
        /<((?:[a-zA-Z_][\w.-]*:)?dependency)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi
      )
    ]
      .map(dependencyMatch =>
        normalizeManifestToken(
          readXmlAttribute(
            parseXmlAttributes(dependencyMatch[2] ?? ""),
            "identifierref",
            "identifierRef",
            "ref",
            "resourceId",
            "resourceIdentifier",
            "identifier",
            "id"
          ) ??
            readXmlChildText(
              dependencyMatch[3] ?? "",
              "identifierref",
              "identifierRef",
              "ref",
              "resourceId",
              "resourceIdentifier",
              "identifier",
              "id"
            )
        )
      )
      .filter((dependencyReference): dependencyReference is string =>
        Boolean(dependencyReference)
      );

    resources.set(identifier, { key, displayLabel, dependencyReferences });
  }

  return resources;
};
