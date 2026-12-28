import { findZipEndOfCentralDirectoryOffset } from "./zip64.js";

export const decodeBase64ZipSourceDocument = (sourceDocument: string): Buffer | null => {
  const trimmedSourceDocument = sourceDocument.trim();
  const dataUrlMatch = trimmedSourceDocument.match(
    /^data:[^,]*;base64,([\s\S]+)$/i
  );
  const base64Payload = (dataUrlMatch?.[1] ?? trimmedSourceDocument)
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  if (!/^[A-Za-z0-9+/=]+$/.test(base64Payload)) {
    return null;
  }

  const zipBuffer = Buffer.from(base64Payload, "base64");
  return findZipEndOfCentralDirectoryOffset(zipBuffer) >= 0 ? zipBuffer : null;
};
