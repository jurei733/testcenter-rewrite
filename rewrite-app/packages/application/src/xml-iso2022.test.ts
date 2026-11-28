import assert from "node:assert/strict";
import test from "node:test";
import { decodeIso2022XmlBytes } from "./xml-iso2022.js";

test("ISO-2022-KR preserves a long shifted segment and its ASCII continuation", () => {
  const characterCount = 30_000;
  const bytes = Buffer.concat([
    Buffer.from("<Label>\x1b$)C\x0e", "ascii"),
    Buffer.alloc(characterCount * 2, Buffer.from([0x30, 0x21])),
    Buffer.from("\x0f</Label>", "ascii")
  ]);
  assert.equal(decodeIso2022XmlBytes(bytes, "kr"), "<Label>" + "가".repeat(characterCount) + "</Label>");
});
