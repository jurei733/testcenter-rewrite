import type { ApplicationSettings } from "@testcenter-rewrite-app/domain";
import { optionalObject, stringMap, type JsonReader } from "./json-columns.js";

export function applicationSettingsFromRow(
  row: Record<string, unknown> | undefined,
  readAssets: JsonReader
): ApplicationSettings | null {
  if (!row) return null;
  return {
    appTitle: String(row.app_title),
    mainLogo: row.main_logo == null ? "app-icon.svg" : String(row.main_logo),
    themeName: row.theme_name === "Sekundar" || row.theme_name === "Erwachsene"
      ? row.theme_name
      : "Primar",
    introHtml: row.intro_html == null ? "" : String(row.intro_html),
    legalNoticeHtml: row.legal_notice_html == null ? "" : String(row.legal_notice_html),
    privacyNotice: row.privacy_notice == null ? "" : String(row.privacy_notice),
    accessibilityNotice: row.accessibility_notice == null ? "" : String(row.accessibility_notice),
    // Custom texts are stored as text even when the asset column is already decoded.
    customTexts: stringMap(row.custom_texts_json),
    assetAssignments: optionalObject(row.asset_assignments_json, readAssets) as ApplicationSettings["assetAssignments"],
    globalWarningText: row.global_warning_text == null ? null : String(row.global_warning_text),
    globalWarningExpiresAt: row.global_warning_expires_at == null ? null : String(row.global_warning_expires_at),
    updatedAt: row.updated_at == null ? null : String(row.updated_at),
    updatedByAdminUserId: row.updated_by_admin_user_id == null ? null : String(row.updated_by_admin_user_id)
  };
}
