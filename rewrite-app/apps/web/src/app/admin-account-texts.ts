type AccountTexts = Record<string, string>;
type TextCheck = { texts: AccountTexts; error?: never } | { error: string; texts?: never };

/** Match the server's UTF-8 limits and preserve authored whitespace exactly. */
export function checkAccountTexts(entries: readonly (readonly [string, unknown])[]): TextCheck {
  if (entries.length > 250) return { error: "Pro Konto sind höchstens 250 Texte möglich." };
  const encoder = new TextEncoder();
  const normalized = new Map<string, string>();
  let total = 0;
  for (const [index, [rawKey, value]] of entries.entries()) {
    const key = rawKey.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key) || key.length > 120 || typeof value !== "string") {
      return { error: `Bitte prüfen Sie die Kennung und den Text in Zeile ${index + 1}.` };
    }
    if (normalized.has(key)) return { error: `Die Kennung in Zeile ${index + 1} ist bereits vergeben.` };
    const bytes = encoder.encode(value).byteLength;
    total += encoder.encode(key).byteLength + bytes;
    if (bytes > 10_000) return { error: `Der Text in Zeile ${index + 1} überschreitet 10.000 UTF-8-Bytes.` };
    if (total > 250_000) return { error: "Kennungen und Texte dürfen zusammen höchstens 250.000 UTF-8-Bytes belegen." };
    normalized.set(key, value);
  }
  return { texts: Object.fromEntries(normalized) };
}

export function sameAccountTexts(left: AccountTexts, right: AccountTexts): boolean {
  return Object.keys(left).length === Object.keys(right).length &&
    Object.keys(left).every(key => Object.hasOwn(right, key) && left[key] === right[key]);
}
