import type { ServerResponse } from "node:http";
import { MAX_PARTICIPANT_RESOURCE_BYTE_RANGES } from "../original-file-byte-ranges.js";
import { endResponse } from "./responses.js";

// Sandboxed Verona players have an opaque origin and may legitimately embed
// participant-scoped runtimes or widgets. Keep the other defenses while
// allowing those resources to be framed by the player.
export const participantResourceSecurityHeaders = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(self), geolocation=(), microphone=()"
};

// Capability resources can still render inside the opaque Verona player. Keep
// that opacity even if a media iframe navigates directly to a Resource URL.
export const systemCheckMediaResourcePolicy = "sandbox allow-scripts allow-forms allow-modals allow-downloads allow-popups";

export const sendParticipantResourceAsset = (
  response: ServerResponse,
  statusCode: number,
  contentType: string,
  body: Buffer,
  additionalHeaders: Record<string, string> = {}
): void => {
  response.writeHead(statusCode, {
    ...participantResourceSecurityHeaders,
    "content-type": contentType,
    "cache-control": "private, no-store",
    ...additionalHeaders
  });
  endResponse(response, body);
};

type ResolvedByteRange = {
  start: number;
  end: number;
};

export const resolveByteRanges = (
  rangeHeader: string,
  resourceSize: number
): ResolvedByteRange[] | null => {
  const match = /^bytes=(.+)$/i.exec(rangeHeader.trim());
  if (!match || resourceSize <= 0) {
    return null;
  }

  const rangeTexts = (match[1] ?? "").split(",");
  if (
    rangeTexts.length === 0 ||
    rangeTexts.length > MAX_PARTICIPANT_RESOURCE_BYTE_RANGES
  ) {
    return null;
  }

  const resourceSizeBigInt = BigInt(resourceSize);
  const ranges: ResolvedByteRange[] = [];
  for (const rangeText of rangeTexts) {
    const rangeMatch = /^(\d*)-(\d*)$/.exec(rangeText.trim());
    if (!rangeMatch) {
      return null;
    }

    const startText = rangeMatch[1] ?? "";
    const endText = rangeMatch[2] ?? "";
    if (!startText && !endText) {
      return null;
    }

    try {
      if (!startText) {
        const suffixLength = BigInt(endText);
        if (suffixLength <= 0n) {
          continue;
        }
        const boundedSuffixLength = suffixLength > resourceSizeBigInt
          ? resourceSizeBigInt
          : suffixLength;
        ranges.push({
          start: resourceSize - Number(boundedSuffixLength),
          end: resourceSize - 1
        });
        continue;
      }

      const start = BigInt(startText);
      if (start >= resourceSizeBigInt) {
        continue;
      }
      const requestedEnd = endText
        ? BigInt(endText)
        : resourceSizeBigInt - 1n;
      if (requestedEnd < start) {
        return null;
      }
      const end = requestedEnd >= resourceSizeBigInt
        ? resourceSizeBigInt - 1n
        : requestedEnd;
      ranges.push({
        start: Number(start),
        end: Number(end)
      });
    } catch {
      return null;
    }
  }

  return ranges.length > 0 ? ranges : null;
};

export const createMultipartByteRangeBody = (input: {
  boundary: string;
  contentType: string;
  resourceBody: Buffer;
  byteRanges: ResolvedByteRange[];
}): Buffer => {
  const contentType = input.contentType.replace(/[\r\n]/g, "");
  const parts: Buffer[] = [];
  for (const byteRange of input.byteRanges) {
    parts.push(
      Buffer.from(
        `--${input.boundary}\r\n` +
          `Content-Type: ${contentType}\r\n` +
          `Content-Range: bytes ${byteRange.start}-${byteRange.end}/${input.resourceBody.byteLength}\r\n` +
          "\r\n",
        "utf8"
      ),
      input.resourceBody.subarray(byteRange.start, byteRange.end + 1),
      Buffer.from("\r\n", "utf8")
    );
  }
  parts.push(Buffer.from(`--${input.boundary}--\r\n`, "utf8"));
  return Buffer.concat(parts);
};
