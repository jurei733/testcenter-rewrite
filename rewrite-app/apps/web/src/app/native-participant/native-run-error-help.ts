const supervisingRoles = ['workspaceAdmin', 'superAdmin', 'testGroupMonitor', 'studyMonitor', 'attachmentManager'];

/** IQB 19.2 distinguishes a participant from a supervisor previewing the same booklet. */
export function nativeRunErrorHelp(
  claims: object | undefined,
  expired: boolean,
  customText: (key: 'booklet_errormessage' | 'booklet_sessionerrormessage') => string
): string {
  if (claims && !supervisingRoles.some(role => Object.hasOwn(claims, role))) {
    return customText(expired ? 'booklet_sessionerrormessage' : 'booklet_errormessage');
  }
  return expired
    ? 'Die Sitzung ist nicht mehr gültig, zum Beispiel weil mit denselben Zugangsdaten eine Anmeldung auf einem anderen Gerät erfolgt ist. Beim Schließen erfolgt die Abmeldung.'
    : 'Es ist ein Fehler aufgetreten. Eine mögliche Ursache ist eine unterbrochene Internetverbindung. Tritt der Fehler nach dem Neuladen erneut auf, kann die zuständige Administration weiterhelfen.';
}
