import assert from "node:assert/strict";
import test from "node:test";
import { readZipEntries } from "./archive/zip-directory.js";
import { decodeZipFileName } from "./archive/zip-file-name.js";
import { parseVeronaPlayerReferenceForMetadata } from "./verona/verona-player.js";

test("the archive encoding flag distinguishes UTF-8 from CP437 without substituting invalid bytes", () => {
  const name = Buffer.from([0x84, 0x2e, 0x78, 0x6d, 0x6c]);
  assert.equal(decodeZipFileName(name, 0), "ä.xml");
  assert.equal(decodeZipFileName(name, 0x0800), null);
  assert.equal(decodeZipFileName(Buffer.from("ä.xml", "utf8"), 0x0800), "ä.xml");
});

test("an empty ZIP directory is distinct from a missing or incomplete one", () => {
  const bytes = Buffer.alloc(22);
  bytes.writeUInt32LE(0x06054b50, 0);
  assert.deepEqual(readZipEntries(bytes), []);
  assert.equal(readZipEntries(bytes.subarray(0, 21)), null);
  assert.equal(readZipEntries(Buffer.alloc(22)), null);
});

test("legacy version suffixes use the declared player identifier and preserve explicit versions", () => {
  assert.deepEqual(parseVeronaPlayerReferenceForMetadata("PLAYER-2.1", "player"),
    { id: "player", moduleVersion: "2.1" });
  assert.deepEqual(parseVeronaPlayerReferenceForMetadata("PLAYER-2.1@3.4", "player"),
    { id: "PLAYER-2.1", moduleVersion: "3.4" });
  assert.deepEqual(parseVeronaPlayerReferenceForMetadata("PLAYER-2.1", "other"),
    { id: "PLAYER-2.1", moduleVersion: null });
});
