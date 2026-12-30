// Only optional columns may recover from malformed JSON. Required columns
// use the readers directly so that the original parsing error reaches the caller.
export type JsonReader = (value: unknown) => unknown;

export const readJsonText: JsonReader = value => JSON.parse(String(value));
export const readJsonValue: JsonReader = value =>
  typeof value === "string" ? JSON.parse(value) : value;

export function optionalObject(
  value: unknown,
  read: JsonReader = readJsonText
): Record<string, unknown> {
  try {
    const parsed = read(value ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

export function stringMap(
  value: unknown,
  read: JsonReader = readJsonText
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(optionalObject(value, read)).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

export function optionalArray(
  value: unknown,
  read: JsonReader = readJsonText
): unknown[] {
  try {
    const parsed = read(value ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
