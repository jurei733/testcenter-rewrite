// Authored IQB labels, defaults and insertion order are shared with the native runtime.
import { customTextDefaults } from "./native-participant/shared/objects/customTextDefaults";

export const originalSettingsCustomTextCatalog = Object.entries(customTextDefaults).map(([key, text]) => ({
  key,
  label: text.label,
  defaultValue: text.defaultvalue,
  group: key.split("_")[0]!,
}));
