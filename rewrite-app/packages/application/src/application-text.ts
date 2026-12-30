import { FirstSliceError } from "./first-slice-error.js";

const MAX_APPLICATION_CONTENT_HTML_BYTES = 100_000;

export const normalizeApplicationContentHtml = (
  value: unknown,
  field:
    | "intro"
    | "legal_notice"
    | "privacy_notice"
    | "accessibility_notice"
): string => {
  const html = String(value ?? "").trim();
  if (Buffer.byteLength(html, "utf8") > MAX_APPLICATION_CONTENT_HTML_BYTES) {
    throw new FirstSliceError(
      400,
      `application_${field}_html_too_large`,
      `Application ${field.replaceAll("_", " ")} HTML must not exceed ${MAX_APPLICATION_CONTENT_HTML_BYTES} UTF-8 bytes.`,
      { maxBytes: MAX_APPLICATION_CONTENT_HTML_BYTES }
    );
  }
  return html;
};

const MAX_APPLICATION_CUSTOM_TEXT_COUNT = 250;

const MAX_APPLICATION_CUSTOM_TEXT_BYTES = 250_000;

const MAX_APPLICATION_CUSTOM_TEXT_VALUE_BYTES = 10_000;

export const normalizeApplicationCustomTexts = (
  value: unknown,
  previous?: Record<string, string>,
  allowReset = false
): Record<string, string> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new FirstSliceError(
      400,
      "application_custom_texts_invalid",
      "Application custom texts must be a key-value object."
    );
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_APPLICATION_CUSTOM_TEXT_COUNT) {
    throw new FirstSliceError(
      400,
      "application_custom_texts_too_large",
      `Application custom texts must not contain more than ${MAX_APPLICATION_CUSTOM_TEXT_COUNT} keys.`
    );
  }
  const customTexts = new Map(Object.entries(previous ?? {}));
  let totalBytes = 0;
  for (const [rawKey, rawValue] of entries) {
    const key = rawKey.trim();
    if (
      !/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key) ||
      key.length > 120 ||
      (typeof rawValue !== "string" && !(allowReset && rawValue === null))
    ) {
      throw new FirstSliceError(
        400,
        "application_custom_texts_invalid",
        `Application custom text key '${rawKey || "missing"}' or its value is invalid.`
      );
    }
    if (rawValue === null) {
      // The native reset selects the default by removing the saved override.
      customTexts.delete(key);
      continue;
    }
    const valueBytes = Buffer.byteLength(rawValue, "utf8");
    totalBytes += Buffer.byteLength(key, "utf8") + valueBytes;
    if (
      valueBytes > MAX_APPLICATION_CUSTOM_TEXT_VALUE_BYTES ||
      totalBytes > MAX_APPLICATION_CUSTOM_TEXT_BYTES
    ) {
      throw new FirstSliceError(
        400,
        "application_custom_texts_too_large",
        "Application custom texts exceed the supported size limit."
      );
    }
    customTexts.set(key, rawValue);
  }
  const result = Object.fromEntries(customTexts);
  return previous ? normalizeApplicationCustomTexts(result) : result;
};

export const normalizeGlobalWarningText = (value: unknown): string | null => {
  const text = String(value ?? "").trim();
  if (!text) {
    return null;
  }
  if (text.length > 4_000) {
    throw new FirstSliceError(
      400,
      "application_warning_text_invalid",
      "Global warning text must not exceed 4,000 characters."
    );
  }
  return text;
};

export const normalizeGlobalWarningExpiration = (value: unknown): string | null => {
  const expiration = String(value ?? "").trim();
  if (!expiration) {
    return null;
  }
  const timestamp = Date.parse(expiration);
  if (!Number.isFinite(timestamp)) {
    throw new FirstSliceError(
      400,
      "application_warning_expiration_invalid",
      "Global warning expiration must be a valid ISO timestamp."
    );
  }
  return new Date(timestamp).toISOString();
};
