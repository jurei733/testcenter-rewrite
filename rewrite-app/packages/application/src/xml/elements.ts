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
