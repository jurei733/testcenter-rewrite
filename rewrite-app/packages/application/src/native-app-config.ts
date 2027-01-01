import { resolveWarningHour } from "@testcenter-rewrite-app/contracts/warning-hour";
import type { ApplicationSettings } from "@testcenter-rewrite-app/domain";
import { normalizeApplicationTheme } from "./application-theme.js";
import { FirstSliceError } from "./first-slice-error.js";
import type { ApplicationSettingsPort } from "./ports/administration-contracts.js";
import { localDateTimeToIso, readTimeZoneParts } from "./local-time.js";

export type ApplicationSettingsPatch = Omit<
  Parameters<ApplicationSettingsPort["patchOriginalApplicationSettings"]>[0],
  "sessionToken" | "customTexts" | "assetAssignmentIds" | "expectedAssetAssignmentIds"
> & { customTexts?: unknown };

const nativeAppConfigTextKeys = [
  "appTitle", "legalNoticeHtml", "privacyNotice", "accessibilityNotice", "globalWarningText"
] as const;

function nativeWarningExpiration(
  day: unknown, hour: unknown, previous: string | null, timeZone: string
): string | null | undefined {
  if (day === undefined && hour === undefined) return undefined;
  const invalid = () => new FirstSliceError(400, "application_warning_expiration_invalid",
    "Warning expiration requires a valid local calendar day and an hour from 00 to 23.");
  const previousTimestamp = Date.parse(previous ?? "");
  const previousParts = Number.isFinite(previousTimestamp) ? readTimeZoneParts(previousTimestamp, timeZone) : null;
  if (hour != null && (typeof hour !== "string" || !/^(?:[01]?\d|2[0-3])?$/u.test(hour))) throw invalid();
  if (day === "" || day === null) return null;

  let date = previousParts?.slice(0, 3);
  const wallHour = resolveWarningHour(hour, previousParts?.[3]);
  if (typeof day === "string") {
    const localDay = /^(\d{4}-\d{2}-\d{2})(T00:00:00)?$/u.exec(day);
    if (localDay) {
      date = localDay[1]!.split("-").map(Number);
      // Echoing the native projection must keep the exact stored instant, including
      // sub-hour precision and the chosen instant in a repeated DST hour.
      if (localDay[2] && hour !== "" && hour !== null && previousParts?.[3] === wallHour &&
          date.every((part, index) => part === previousParts[index])) return undefined;
    } else {
      // Angular's native datepicker serializes a Date as a UTC ISO timestamp.
      const timestamp = new Date(day);
      if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString() !== day) throw invalid();
      date = readTimeZoneParts(timestamp.getTime(), timeZone).slice(0, 3);
    }
  } else if (day !== undefined) {
    throw invalid();
  }
  if (!date) {
    if (hour) throw invalid();
    return null;
  }
  const expiration = localDateTimeToIso([date[0]!, date[1]!, date[2]!, wallHour, 0, 0], timeZone);
  if (!expiration) throw invalid();
  return expiration;
}

export function nativeAppConfigPatch(
  body: Record<string, unknown>, previous: ApplicationSettings, timeZone: string
): ApplicationSettingsPatch {
  const patch: ApplicationSettingsPatch = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === "globalWarningExpiredDay" || key === "globalWarningExpiredHour") continue;
    if (key === "themeName") {
      patch.themeName = normalizeApplicationTheme(value);
      continue;
    }
    const field = nativeAppConfigTextKeys.find(candidate => candidate === key);
    if (!field || typeof value !== "string") {
      throw new FirstSliceError(400, "original_app_config_invalid", "Invalid native application setting.");
    }
    patch[field] = value;
  }
  patch.globalWarningExpiresAt = nativeWarningExpiration(
    body.globalWarningExpiredDay, body.globalWarningExpiredHour, previous.globalWarningExpiresAt, timeZone
  );
  return patch;
}
