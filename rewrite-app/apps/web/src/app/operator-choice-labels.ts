type OperatorChoice = {label: string; tenantKey: string; workspaceKey?: string};

function visibleName(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("de");
}

// Each list contains only the destinations visible to this operator in this menu.
// Keep the names of all unambiguous destinations, even if they look like a suffix.
export function distinctOperatorLabels<T extends OperatorChoice>(choices: T[]): T[] {
  const reserved = new Set<string>();
  const ambiguous = new Set<string>();
  for (const {label} of choices) {
    const name = visibleName(label);
    if (reserved.has(name)) ambiguous.add(name);
    reserved.add(name);
  }
  if (!ambiguous.size) return choices;
  return choices.map(choice => {
    if (!ambiguous.has(visibleName(choice.label))) return choice;
    const scope = choice.workspaceKey
      ? `${choice.tenantKey} / ${choice.workspaceKey}`
      : choice.tenantKey;
    const qualified = `${choice.label} (${scope})`;
    let label = qualified;
    for (let index = 2; reserved.has(visibleName(label)); index++) {
      label = `${qualified} [${index}]`;
    }
    reserved.add(visibleName(label));
    return {...choice, label};
  });
}
