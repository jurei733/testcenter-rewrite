import { readXmlAttribute, readXmlChildText } from "./xml-content-fields.js";

export const readXmlUnitEntryKey = (
  unitAttributes: Record<string, string>,
  unitContent: string
): string =>
  String(
    readXmlAttribute(
      unitAttributes,
      "unitKey",
      "alias",
      "unitId",
      "identifier",
      "key",
      "id",
      "ref",
      "identifierref",
      "identifierRef",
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
      "name"
    ) ??
      readXmlChildText(
        unitContent,
        "unitKey",
        "alias",
        "unitId",
        "identifier",
        "key",
        "id",
        "ref",
        "identifierref",
        "identifierRef",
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
        "name"
      ) ??
      ""
  ).trim();

export const readXmlUnitEntryIdentity = (
  unitAttributes: Record<string, string>,
  unitContent: string
): string =>
  String(
    readXmlAttribute(
      unitAttributes,
      "unitId",
      "identifier",
      "key",
      "id",
      "ref",
      "identifierref",
      "identifierRef",
      "resourceId",
      "moduleId",
      "taskId"
    ) ??
      readXmlChildText(
        unitContent,
        "unitId",
        "identifier",
        "key",
        "id",
        "ref",
        "identifierref",
        "identifierRef",
        "resourceId",
        "moduleId",
        "taskId"
      ) ??
      ""
  ).trim();
