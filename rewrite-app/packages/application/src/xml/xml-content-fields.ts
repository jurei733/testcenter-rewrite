import { decodeXmlAttributeValue, decodeXmlTextContent } from "../source/testcenter-identity.js";

export const xmlNonElementSection = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>/;

const xmlTagBody = /(?:[^<>"']|"[^"]*"|'[^']*')*/;

export const decodeXmlBookletLabel = (value: string): string =>
  decodeXmlAttributeValue(
    value
      .replace(
        new RegExp(`${xmlNonElementSection.source}|<${xmlTagBody.source}>`, "g"),
        // Escape CDATA ampersands so the shared entity decoder leaves them literal.
        (_markup, cdata: string | undefined) =>
          cdata === undefined ? " " : cdata.replace(/&/g, "&amp;")
      )
      .replace(/\s+/g, " ")
      .trim()
  );

export const parseXmlAttributes = (rawAttributes: string): Record<string, string> => {
  const attributes: Record<string, string> = {};

  for (const match of rawAttributes.matchAll(
    /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  )) {
    attributes[match[1]] = decodeXmlAttributeValue(match[2] ?? match[3] ?? "");
  }

  return attributes;
};

export const readXmlAttribute = (
  attributes: Record<string, string>,
  ...candidateNames: string[]
): string | undefined => {
  for (const candidateName of candidateNames) {
    const exactValue = attributes[candidateName];
    if (exactValue !== undefined) {
      return exactValue;
    }
  }

  const normalizedEntries = Object.entries(attributes).map(([key, value]) => [
    key.toLowerCase(),
    value
  ]);
  for (const candidateName of candidateNames) {
    const normalizedName = candidateName.toLowerCase();
    const match = normalizedEntries.find(([key]) => {
      const localName = key.split(":").at(-1) ?? key;
      return key === normalizedName || localName === normalizedName;
    });
    if (match) {
      return match[1];
    }
  }

  return undefined;
};

export const readXmlChildText = (
  content: string,
  ...candidateTagNames: string[]
): string | undefined => {
  for (const tagName of candidateTagNames) {
    const match = content.match(
      new RegExp(
        `<((?:[a-zA-Z_][\\w.-]*:)?${tagName})\\b[^>]*>([\\s\\S]*?)<\\/\\1>`,
        "i"
      )
    );
    const value =
      match?.[2] === undefined ? undefined : decodeXmlTextContent(match[2]);
    if (value) {
      return value;
    }
  }
  return undefined;
};

export const readXmlProjectedChildText = (
  content: string,
  candidateTagNames: string[],
  {
    matchableContent = content,
    decode = decodeXmlTextContent,
    preserveEmpty = true
  } = {}
): string | undefined => {
  for (const tagName of candidateTagNames) {
    const pairedRange = matchableContent.match(
      new RegExp(
        `<((?:[a-zA-Z_][\\w.-]*:)?${tagName})\\b${xmlTagBody.source}>([\\s\\S]*?)<\\/\\1>`,
        "id"
      )
    )?.indices?.[2];
    if (pairedRange) {
      const value = decode(content.slice(...pairedRange));
      if (value || preserveEmpty) {
        return value;
      }
    }
    if (
      preserveEmpty &&
      new RegExp(
        `<(?:[a-zA-Z_][\\w.-]*:)?${tagName}\\b${xmlTagBody.source}/>`,
        "i"
      ).test(matchableContent)
    ) {
      return "";
    }
  }
  return undefined;
};
