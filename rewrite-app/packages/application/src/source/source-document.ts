import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { decodeSourceBase64 } from "../source-base64.js";

const decodePercentEncodedDataUrlPayload = (payload: string): Buffer | null => {
  const chunks: Buffer[] = [];
  let literalStart = 0;
  let cursor = 0;
  while (cursor < payload.length) {
    if (payload[cursor] !== "%") {
      cursor += 1;
      continue;
    }
    if (literalStart < cursor) {
      chunks.push(Buffer.from(payload.slice(literalStart, cursor), "utf8"));
    }
    const encodedBytes: number[] = [];
    while (payload[cursor] === "%") {
      const hexByte = payload.slice(cursor + 1, cursor + 3);
      if (!/^[0-9a-f]{2}$/i.test(hexByte)) {
        return null;
      }
      encodedBytes.push(Number.parseInt(hexByte, 16));
      cursor += 3;
    }
    chunks.push(Buffer.from(encodedBytes));
    literalStart = cursor;
  }
  if (literalStart < payload.length) {
    chunks.push(Buffer.from(payload.slice(literalStart), "utf8"));
  }
  return Buffer.concat(chunks);
};

export const decodePersistedSourceDocument = (
  sourcePackage: SourcePackage
): { mediaType: string; bytes: Buffer } | null => {
  const sourceDocument = sourcePackage.sourceDocument;
  if (sourceDocument === null) {
    return null;
  }

  const dataUrlMatch = sourceDocument.match(
    /^data:([^,]*?)(;base64)?,([\s\S]*)$/i
  );
  if (!dataUrlMatch) {
    return {
      mediaType: sourcePackage.mediaType,
      bytes: Buffer.from(sourceDocument, "utf8")
    };
  }

  const mediaType = dataUrlMatch[1]?.trim() || sourcePackage.mediaType;
  const payload = dataUrlMatch[3] ?? "";
  if (dataUrlMatch[2]) {
    const bytes = decodeSourceBase64(payload);
    return bytes === null ? null : {mediaType, bytes};
  }

  const bytes = decodePercentEncodedDataUrlPayload(payload);
  return bytes ? { mediaType, bytes } : null;
};
