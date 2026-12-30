import { localDateTimeToIso } from "./local-time.js";

export const DEFAULT_PARTICIPANT_ACCESS_TIME_ZONE = "Europe/Berlin";

const unicodeDecimalDigitPattern = /^\p{Nd}$/u;

const normalizeXmlSchemaDecimalDigits = (value: string): string =>
  [...value]
    .map(character => {
      if (!unicodeDecimalDigitPattern.test(character)) {
        return character;
      }

      const codePoint = character.codePointAt(0);
      if (codePoint === undefined) {
        return character;
      }
      let precedingDecimalDigits = 0;
      for (let candidate = codePoint - 1; candidate >= 0; candidate -= 1) {
        if (!unicodeDecimalDigitPattern.test(String.fromCodePoint(candidate))) {
          break;
        }
        precedingDecimalDigits += 1;
      }
      return String(precedingDecimalDigits % 10);
    })
    .join("");

export const normalizeParticipantAccessBoundary = (
  value: string | null | undefined,
  timeZone = DEFAULT_PARTICIPANT_ACCESS_TIME_ZONE
): string | null => {
  const normalizedValue = value?.trim();
  if (!normalizedValue) {
    return null;
  }
  if (/(?:z|[+-]\d{2}:?\d{2})$/i.test(normalizedValue)) {
    const timestampMs = Date.parse(normalizedValue);
    return Number.isFinite(timestampMs) ? new Date(timestampMs).toISOString() : null;
  }

  const originalMatch = normalizeXmlSchemaDecimalDigits(normalizedValue).match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\D+(\d{1,2}):(\d{2})$/
  );
  const localIsoMatch = normalizedValue.match(
    /^(\d{4})-(\d{2})-(\d{2})[t ](\d{2}):(\d{2})(?::(\d{2}))?$/i
  );
  const parts: [number, number, number, number, number, number] | null =
    originalMatch
      ? [
          Number(originalMatch[3]) < 100
            ? Number(originalMatch[3]) + (Number(originalMatch[3]) <= 69 ? 2000 : 1900)
            : Number(originalMatch[3]),
          Number(originalMatch[2]),
          Number(originalMatch[1]),
          Number(originalMatch[4]),
          Number(originalMatch[5]),
          0
        ]
      : localIsoMatch
        ? [
            Number(localIsoMatch[1]),
            Number(localIsoMatch[2]),
            Number(localIsoMatch[3]),
            Number(localIsoMatch[4]),
            Number(localIsoMatch[5]),
            Number(localIsoMatch[6] ?? 0)
          ]
        : null;
  if (!parts) {
    return null;
  }
  try {
    return localDateTimeToIso(parts, timeZone);
  } catch {
    return null;
  }
};
