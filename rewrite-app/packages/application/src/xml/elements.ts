import type { Element as XmlElement } from "@xmldom/xmldom";

export const xmlElementLocalName = (element: XmlElement): string =>
  element.localName || element.nodeName.split(":").at(-1) || element.nodeName;

export const xmlChildElements = (element: XmlElement): XmlElement[] => {
  const children: XmlElement[] = [];
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index);
    if (child?.nodeType === 1) {
      children.push(child as XmlElement);
    }
  }
  return children;
};

export const xmlChildrenNamed = (element: XmlElement, name: string): XmlElement[] =>
  xmlChildElements(element).filter(child => xmlElementLocalName(child) === name);

export const xmlUnsupportedAttributeNames = (
  element: XmlElement,
  allowedAttributeNames: ReadonlySet<string>
): string[] => {
  const unsupportedAttributeNames: string[] = [];
  for (let index = 0; index < element.attributes.length; index += 1) {
    const attribute = element.attributes.item(index);
    if (
      !attribute ||
      attribute.name === "xmlns" ||
      attribute.name.startsWith("xmlns:")
    ) {
      continue;
    }
    if (!allowedAttributeNames.has(attribute.name)) {
      unsupportedAttributeNames.push(attribute.name);
    }
  }
  return unsupportedAttributeNames;
};

export const xmlDescendantsNamed = (element: XmlElement, name: string): XmlElement[] => {
  const matches: XmlElement[] = [];
  const descendants = element.getElementsByTagName("*");
  for (let index = 0; index < descendants.length; index += 1) {
    const descendant = descendants.item(index);
    if (descendant && xmlElementLocalName(descendant) === name) {
      matches.push(descendant);
    }
  }
  return matches;
};

export const xmlElementText = (element: XmlElement | undefined): string =>
  String(element?.textContent ?? "").trim();

export const xmlElementDirectText = (element: XmlElement): string => {
  const textParts: string[] = [];
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index);
    if (child?.nodeType === 3 || child?.nodeType === 4) {
      textParts.push(String(child.nodeValue ?? ""));
    }
  }
  return textParts.join("").trim();
};
