import { FirstSliceError } from "../first-slice-error.js";

export const normalizeSourcePackageText = (
  value: unknown,
  fieldName: string,
  errorCode: string
): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new FirstSliceError(400, errorCode, `${fieldName} is required.`);
  }

  return value.trim();
};

const ORIGINAL_SOURCE_PACKAGE_FILE_NAME_MAX_BYTES = 120;

export const normalizeSourcePackageFileName = (value: unknown): string => {
  const fileName = normalizeSourcePackageText(
    value,
    "fileName",
    "source_package_file_name_required"
  );
  const baseName = fileName.split(/[\\/]/).at(-1) ?? fileName;
  const byteLength = Buffer.byteLength(baseName, "utf8");
  if (byteLength > ORIGINAL_SOURCE_PACKAGE_FILE_NAME_MAX_BYTES) {
    throw new FirstSliceError(
      400,
      "source_package_file_name_too_long",
      `Source package file names must not exceed ${ORIGINAL_SOURCE_PACKAGE_FILE_NAME_MAX_BYTES} UTF-8 bytes.`,
      {
        maximumBytes: ORIGINAL_SOURCE_PACKAGE_FILE_NAME_MAX_BYTES,
        actualBytes: byteLength
      }
    );
  }
  return fileName;
};

export const normalizeOptionalSourcePackageFileName = (
  value: unknown
): string | undefined => {
  if (value === undefined) {
    return undefined;
  }
  return normalizeSourcePackageFileName(value);
};

export const normalizeOptionalSourcePackageText = (
  value: unknown,
  fieldName: string,
  errorCode: string
): string | undefined => {
  if (value === undefined) {
    return undefined;
  }

  return normalizeSourcePackageText(value, fieldName, errorCode);
};

export const normalizeOptionalSourceDocument = (
  value: unknown
): string | null | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (typeof value === "object") {
    return JSON.stringify(value, null, 2);
  }

  if (typeof value !== "string") {
    throw new FirstSliceError(
      400,
      "source_document_invalid",
      "sourceDocument must be a string, JSON object, or JSON array when provided."
    );
  }

  return value.trim() === "" ? null : value;
};
