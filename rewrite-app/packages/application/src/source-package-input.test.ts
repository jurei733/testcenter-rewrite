import assert from "node:assert/strict";
import test from "node:test";
import { isSafeRelativeArchivePath, normalizeZipEntryPath } from "./archive/archive-input.js";
import { normalizeSourcePackageFileName } from "./source/source-package-input.js";
import { decodeSourceTextBytes } from "./source/source-text.js";
import { inspectTesttakersJsonRosterDocument } from "./roster/testtakers-json.js";

test("the source file limit counts UTF-8 bytes in the last path segment only", () => {
  const name = "ä".repeat(58) + ".xml";
  assert.equal(normalizeSourcePackageFileName("  directory/" + name + " "), "directory/" + name);
  assert.throws(() => normalizeSourcePackageFileName("directory\\" + name + "a"), {
    statusCode: 400, errorCode: "source_package_file_name_too_long"
  });
});

test("archive validation retains the distinction between paths, normalized paths and directories", () => {
  assert.equal(normalizeZipEntryPath("nested/../entry.xml"), "entry.xml");
  assert.equal(isSafeRelativeArchivePath("nested/../entry.xml", true), false);
  assert.equal(isSafeRelativeArchivePath("folder/", true), true);
  assert.equal(isSafeRelativeArchivePath("folder/", false), false);
  assert.equal(isSafeRelativeArchivePath("folder/entry.xml", false), true);
});

test("the byte order mark takes priority over an inconsistent media type", () => {
  const text = "<Unit>ÄÖÜ</Unit>";
  const bytes = Buffer.from("\ufeff" + text, "utf16le");
  assert.equal(decodeSourceTextBytes(bytes, "text/xml; charset=utf-8"), text);
});

test("a Testtakers filename changes the classification of incomplete JSON", () => {
  assert.deepEqual(inspectTesttakersJsonRosterDocument("{", "data/Testtakers-a.json"),
    { status: "invalid", reason: "the document is not valid JSON" });
  assert.deepEqual(inspectTesttakersJsonRosterDocument("{", "data/other.json"), { status: "not_testtakers" });
});
