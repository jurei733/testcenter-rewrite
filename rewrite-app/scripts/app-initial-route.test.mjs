import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const readSource = name => readFileSync(new URL(`../apps/web/src/${name}`, import.meta.url), "utf8");
const source = ts.createSourceFile("main.ts", readSource("main.ts"), ts.ScriptTarget.Latest, true);
const normalize = source.statements
  .filter(ts.isVariableStatement)
  .flatMap(statement => [...statement.declarationList.declarations])
  .find(declaration => declaration.name.getText(source) === "normalizeOriginalEntry");
assert.ok(normalize);

const compiled = ts.transpileModule(
  readSource("app/native-participant/original-participant-bookmark.ts"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
  }
).outputText;
const bookmarks = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const entryScript = ts.transpileModule(`const ${normalize.getText(source)}; normalizeOriginalEntry();`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 }
}).outputText;
const normalizeEntry = new Function(
  "window", "originalParticipantBookmark", "originalMissingRouteBookmark", "prepareOriginalResultsEntry",
  entryScript
);

for (const [incoming, expected] of [
  ["/", null],
  ["/app", null],
  ["/app/", null],
  ["/app/native-start/login", null],
  ["/app/attachment-capture", null],
  ["/app/ops?ui=rewrite", null],
  ["/app/#/r/login", "/app/native-start/login"],
  ["/app/#/owned%20login", "/app/native-start/direct?name=owned+login"],
  ["/app/?ui=rewrite&returnUrl=%2Fcontent#/r/admin-login", "/app/ops?ui=original&legacyLogin=1"],
  ["/app/#/r/check-starter", "/app/r/check-starter"],
  ["/app/#/check/3/owned/w", "/app/check/3/owned/w"],
  ["/app/#/admin/3/files", "/app/admin/3/files?legacyBookmark=1&ui=original"],
  ["/app/#/unrecognized/path", "/app/native-start/not-found?path=%2Funrecognized%2Fpath"]
]) {
  test(`initial entry normalizes ${incoming}`, () => {
    const origin = "http://owned.invalid";
    const state = { navigationId: 1 };
    const calls = [];
    const window = {
      location: new URL(incoming, origin),
      history: { state, length: 1, replaceState: (...args) => calls.push(args) },
      sessionStorage: { getItem: () => null }
    };
    normalizeEntry(window, bookmarks.originalParticipantBookmark,
      bookmarks.originalMissingRouteBookmark, bookmarks.prepareOriginalResultsEntry);
    assert.deepEqual(calls, expected ? [[state, "", new URL(expected, origin)]] : []);
  });
}
