import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWebModule } from "./test-web-module.mjs";

const entries = await loadWebModule(new URL("../apps/web/src/app/", import.meta.url), "runtime-entry-links");

test("runtime links preserve encoded login data and use the default workspace only for a missing key", () => {
  const entry = entries.createRuntimeEntryLink("unit study", "", {
    loginKey: 'Login "A"', groupKey: "group/a", displayName: "Ä, B", bookletKey: null, password: "discard"
  });
  const url = new URL(entry.url, "http://localhost");
  assert.equal(url.pathname, "/participant");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    tenantKey: "unit study", workspaceKey: "demo-workspace", loginKey: 'Login "A"', groupKey: "group/a"
  });
  assert.equal(entry.bookletKey, "");
  assert.equal(Object.hasOwn(entry, "password"), false);
  assert.deepEqual(entries.parseEntryLinks(JSON.stringify({ links: [entry] })), [entry]);
  assert.deepEqual(entries.parseEntryLinks("{"), []);
  assert.equal(entries.entryLinkItems([entry], { loginKey: '  Login "A"  ' })[0].selected, true);
});

test("CSV output retains quotes, newlines and generated link column order", () => {
  const csv = entries.createEntryLinksCsv([{
    loginKey: "login", groupKey: "g", bookletKey: 'A"B', url: "/participant", displayName: "x,\ny"
  }]);
  assert.equal(csv, '"loginKey","groupKey","bookletKey","url","displayName"\n"login","g","A""B","/participant","x,\ny"');
  assert.equal(entries.entryLinkCards([], { tenantKey: "", workspaceKey: " " })[1].headline, "No workspace");
});
