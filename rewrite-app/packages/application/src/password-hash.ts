import { randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";

const PASSWORD_HASH_KEY_LENGTH = 64;

const deriveAsync = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, PASSWORD_HASH_KEY_LENGTH, (error, key) => {
    if (error) reject(error);
    else resolve(key);
  });
});
const newSalt = () => randomBytes(16).toString("hex");
const formatHash = (salt: string, key: Buffer) => `scrypt$${salt}$${key.toString("hex")}`;

// Limit pending work even for very large rosters. Three concurrent derivations
// leave a slot on Node's default worker pool for other work during an import.
export async function hashRosterEntries<T>(
  entries: readonly T[], passwordOf: (entry: T) => string | null | undefined
) {
  const batchSize = 3;
  const results: Array<{entry: T; passwordHash: string | null}> = [];
  for (let at = 0; at < entries.length; at += batchSize) {
    const batch = entries.slice(at, at + batchSize);
    results.push(...await Promise.all(batch.map(async entry => {
      const password = passwordOf(entry);
      if (!password) return {entry, passwordHash: null};
      const salt = newSalt();
      const key = await deriveAsync(password, salt);
      return {entry, passwordHash: formatHash(salt, key)};
    })));
  }
  return results;
}

export const hashPassword = (password: string): string => {
  const salt = newSalt();
  const derivedKey = scryptSync(password, salt, PASSWORD_HASH_KEY_LENGTH);
  return formatHash(salt, derivedKey);
};

export const verifyPassword = (password: string, passwordHash: string): boolean => {
  const [scheme, salt, expectedHash] = passwordHash.split("$");
  if (scheme !== "scrypt" || !salt || !expectedHash) {
    return false;
  }

  const expected = Buffer.from(expectedHash, "hex");
  const actual = scryptSync(password, salt, expected.length);
  if (actual.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(actual, expected);
};
