import { postgresDiagnosticCode } from "@testcenter-rewrite-app/postgres-store";

type RuntimeErrorDetails = {
  name?: string;
  message: string;
  code?: string;
  sqliteCode?: number;
  sqliteDescription?: string;
};

/** PostgreSQL failures can expose data in their messages, including errors without a driver code. */
export const runtimeErrorDetails = (error: unknown, redactPostgres = false): RuntimeErrorDetails => {
  if (redactPostgres) {
    const code = postgresDiagnosticCode(error);
    const message = "Error details withheld.";
    return code === undefined ? { message } : { message, code };
  }

  if (!(error instanceof Error)) return { message: String(error) };
  const details: RuntimeErrorDetails = { name: error.name, message: error.message };
  const driver = error as Error & { code?: unknown; errcode?: unknown; errstr?: unknown };
  const code = driver.code;
  if (typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code)) details.code = code;
  if (code === "ERR_SQLITE_ERROR") {
    if (typeof driver.errcode === "number" && Number.isSafeInteger(driver.errcode) && driver.errcode >= 0) details.sqliteCode = driver.errcode;
    if (typeof driver.errstr === "string" && driver.errstr.length <= 512) details.sqliteDescription = driver.errstr;
  }
  return details;
};
