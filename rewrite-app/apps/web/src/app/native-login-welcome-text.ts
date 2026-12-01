import { mergeParticipantCustomTextScopes, resolveParticipantCustomText } from '@testcenter-rewrite-app/contracts';

type CustomTexts = Readonly<Record<string, string>>;

export function resolveNativeLoginWelcomeText(globalTexts: CustomTexts, loginTexts?: CustomTexts) {
  const texts = mergeParticipantCustomTextScopes(globalTexts, loginTexts, undefined);
  return {
    title: resolveParticipantCustomText(texts, 'login_sidepanel_title'),
    subtitle: resolveParticipantCustomText(texts, 'login_sidepanel_subtitle')
  };
}
