import { originalUiVersion } from './native-participant/original-participant-bookmark';
import { customTextDefaults } from './native-participant/shared/objects/customTextDefaults';

type Texts = Readonly<Record<string, string>>;

/** IQB 19.0 hard-codes these labels. A 19.2 participant can override the
 * global values with Testtakers texts. Admin pages supply only their own scope. */
export function resolveNativeEntryTexts(globalTexts: Texts, loginTexts?: Texts) {
  const authored = originalUiVersion() === '19.2';
  const text = (key: string) => {
    const fallback = customTextDefaults[key].defaultvalue;
    return authored ? loginTexts?.[key] ?? globalTexts[key] ?? fallback : fallback;
  };
  return {
    greeting: text('login_starterGreeting'),
    prompt: text('login_starterPrompt'),
    title: text('login_logoutDialogTitle'),
    message: authored ? text('login_logoutDialogText') : null,
    confirm: text('login_logoutDialogConfirmButtonLabel'),
    cancel: text('booklet_stayButtonLabel')
  };
}
