import { nativeMonitorDefaultTexts } from "./native-monitor/native-monitor-default-texts";
import { originalUiVersion } from "./native-participant/original-participant-bookmark";
import { customTextDefaults } from "./native-participant/shared/objects/customTextDefaults";

const current = Object.entries(customTextDefaults).map(([key, text]) => ({
  key,
  label: text.label,
  defaultValue: text.defaultvalue,
  group: key.split("_")[0]!,
}));

// The server pins one UI version for the lifetime of the document. Use
// the same catalog for display, change detection and restoring a default.
function original190Catalog() {
  const laterKeys = new Set([
    "login_starterGreeting", "login_starterPrompt", "login_starterSearchPlaceholder", "login_starterSearchNoResults",
    "login_logoutDialogTitle", "login_logoutDialogText", "login_logoutDialogConfirmButtonLabel",
    "booklet_warningEndTestTitle", "booklet_stayButtonLabel", "booklet_warningLeaveCancelButtonLabel",
    "booklet_sessionerrormessage", "booklet_widgetClose", "booklet_widgetLoading", "booklet_widgetStarting",
    "booklet_widgetError", "booklet_widgetUnavailable", "booklet_widgetTitleCalculator", "booklet_widgetTitlePeriodicTable",
    "booklet_widgetTitleMoleculeEditor", "booklet_calculatorPeekTitle", "booklet_calculatorPeekClose",
    "gm_col_code", "gm_col_nameSuffix", "gm_search_testtaker", "gm_filter_target_loginName", "gm_filter_target_personLabel"
  ]);
  return current.filter(({key}) => !laterKeys.has(key)).flatMap(entry => {
    switch (entry.key) {
      case "booklet_errormessage":
        return [{...entry, label: "Nachricht an die Testperson, wenn ein schwerer Fehler aufgetreten ist"}];
      case "gm_col_personLabel":
        return [{...entry, label: "Spalte: Teilnehmer", defaultValue: "Teilnehmer"}];
      case "gm_control_unlock":
      case "gm_control_unlock_tooltip":
        return [{...entry, defaultValue: nativeMonitorDefaultTexts[entry.key]!}];
      case "gm_control_goto_unlock_blocks_confirm_headline":
        return [entry, {
          key: "gm_control_unlock_success_warning",
          label: "Wird angezeigt, wenn Tests entsperrt wurden",
          defaultValue: nativeMonitorDefaultTexts["gm_control_unlock_success_warning"]!,
          group: "gm"
        }];
      default:
        return [entry];
    }
  });
}

export const originalSettingsCustomTextCatalog = originalUiVersion() === "19.0" ? original190Catalog() : current;
