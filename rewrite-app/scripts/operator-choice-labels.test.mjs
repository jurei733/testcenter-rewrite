import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const compiled = ts.transpileModule(
  readFileSync(new URL("../apps/web/src/app/operator-choice-labels.ts", import.meta.url), "utf8"),
  {compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext}}
).outputText;
const {distinctOperatorLabels} = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

test("operator menus preserve unambiguous labels and only consider their own destinations", () => {
  const rooms = [{tenantKey: "north", workspaceKey: "a", label: "Raum"}];
  assert.strictEqual(distinctOperatorLabels(rooms), rooms);
  assert.deepEqual(distinctOperatorLabels([...rooms, {...rooms[0], tenantKey: "south"}]).map(x => x.label),
    ["Raum (north / a)", "Raum (south / a)"]);
  assert.strictEqual(distinctOperatorLabels(rooms), rooms);
  assert.equal(rooms[0].label, "Raum");
});

test("operator labels distinguish equivalent visible names without changing rights, identity or order", () => {
  const inputs = [
    {tenantKey: "t", workspaceKey: "2", label: "Süd   I", workspaceId: "b", mode: "RO"},
    {tenantKey: "t", workspaceKey: "1", label: "Su\u0308d i", workspaceId: "a", mode: "RW"},
    {tenantKey: "u", workspaceKey: "1", label: "Nord", workspaceId: "c", mode: "RO"}
  ];
  const output = distinctOperatorLabels(inputs);
  assert.deepEqual(output, [
    {...inputs[0], label: "Süd   I (t / 2)"},
    {...inputs[1], label: "Su\u0308d i (t / 1)"},
    inputs[2]
  ]);
  assert.strictEqual(output[2], inputs[2]);
});

test("tenant menus reserve existing names that already look qualified", () => {
  const choices = ["Nord", "Nord", "Nord (a)", "Nord (a) [2]"].map((label, index) => ({
    label, tenantKey: "abcd"[index]
  }));
  assert.deepEqual(distinctOperatorLabels(choices).map(x => x.label),
    ["Nord (a) [3]", "Nord (b)", "Nord (a)", "Nord (a) [2]"]);
});
