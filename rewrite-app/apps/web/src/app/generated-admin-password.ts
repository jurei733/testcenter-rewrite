const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function generateAdminPassword(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(20));
  return `A7-a${Array.from(bytes, value => alphabet[value & 63]).join("")}`;
}
