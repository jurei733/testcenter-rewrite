import assert from "node:assert/strict";
import { scryptSync } from "node:crypto";
import test from "node:test";
import { hashPassword, hashRosterEntries, verifyPassword } from "./password-hash.js";

test("roster batches preserve order, missing passwords and the persisted credential format", async () => {
  const values = ["one", "", "eins", "one", null, undefined, "Ää  42", "two"];
  const entries = values.map((value, id) => ({value, id}));
  const results = await hashRosterEntries(entries, entry => entry.value);
  assert.deepEqual(results.map(item => item.entry), entries);
  const salts = new Set<string>();
  for (const {entry, passwordHash} of results) {
    if (!entry.value) {
      assert.equal(passwordHash, null);
      continue;
    }
    assert.ok(passwordHash);
    assert.match(passwordHash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    const [, salt, key] = passwordHash.split("$");
    assert.ok(salt && !salts.has(salt));
    salts.add(salt);
    assert.equal(key, scryptSync(entry.value, salt, 64).toString("hex"));
    assert.ok(verifyPassword(entry.value, passwordHash));
    assert.equal(verifyPassword(entry.value + "x", passwordHash), false);
  }
  assert.ok(verifyPassword("eins", hashPassword("eins")));
  assert.deepEqual(await hashRosterEntries([], () => "unused"), []);
});
