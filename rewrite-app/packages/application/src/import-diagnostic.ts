import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";

export const createImportDiagnostic = (
  code: string,
  message: string,
  severity: ImportJobDiagnostic["severity"] = "error",
  details?: Record<string, unknown>
): ImportJobDiagnostic => ({
  severity,
  code,
  message,
  ...(details ? { details } : {})
});
