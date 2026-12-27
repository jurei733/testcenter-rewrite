import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { createImportDiagnostic } from "../import-diagnostic.js";

export const validateUniqueTestcenterXmlValues = (
  values: Array<{ value: string; label: string }>,
  code: string,
  sourceFileName: string
): ImportJobDiagnostic[] => {
  const seen = new Set<string>();
  const diagnostics: ImportJobDiagnostic[] = [];
  for (const item of values) {
    if (!item.value || !seen.has(item.value)) {
      if (item.value) {
        seen.add(item.value);
      }
      continue;
    }
    diagnostics.push(
      createImportDiagnostic(
        code,
        `Original Testcenter XML '${sourceFileName}' contains duplicate ${item.label} '${item.value}'.`
      )
    );
  }
  return diagnostics;
};
