import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWebModule } from "./test-web-module.mjs";

const preview = await loadWebModule(new URL("../apps/web/src/app/", import.meta.url), "source-document-preview");

test("booklet previews prefer explicit test definitions and tolerate incomplete drafts", () => {
  const count = preview.estimateSourceDocumentBookletCount;
  assert.equal(count("application/xml", "<t:booklet><testlet/><testlet/></t:booklet>"), 1);
  assert.equal(count("application/xml", "<root><testlet/><testlet/></root>"), 2);
  assert.equal(count("application/json", '{"booklets":[{},{}]}'), 2);
  assert.equal(count("application/json", '{"booklets":['), null);
  assert.equal(count("application/zip", "unavailable"), null);
});

test("source previews distinguish empty, archived and truncated content", () => {
  const render = sourceDocument => preview.createSourceDocumentPreviewItems({
    sourceDocument, fileName: "  sample  ", mediaType: "", status: "Draft", bookletCount: null, selected: false
  });
  assert.deepEqual(render("  "), []);
  const [zip] = render("data:application/zip;base64,private");
  assert.equal(zip.subline, "ZIP package source document");
  assert.doesNotMatch(JSON.stringify(zip), /private/);
  const [text] = render("X".repeat(181));
  assert.equal(text.headline, "sample");
  assert.equal(text.rows.find(row => row.label === "Preview").value, "X".repeat(177) + "...");
});
