import type { Element as XmlElement } from "@xmldom/xmldom";
import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";

/** Root checks run first. Each document validator appends its diagnostics in source order. */
export type XmlValidationInput = {
  root: XmlElement;
  sourceFileName: string;
  schemaLocation: string;
  diagnostics: ImportJobDiagnostic[];
};

export type XmlValidationWithMetadata = XmlValidationInput & {
  metadata: XmlElement | undefined;
  metadataId: string;
};
