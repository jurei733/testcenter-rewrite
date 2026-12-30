import assert from "node:assert/strict";
import test from "node:test";
import { createRunMutationQueue } from "./participant/run-mutation-queue.js";

function barrier() {
  let open!: () => void;
  const wait = new Promise<void>(resolve => { open = resolve; });
  return { open, wait };
}

test("a failed mutation releases the next two writes in submission order", async () => {
  const write = createRunMutationQueue();
  const gate = barrier();
  const events: string[] = [];
  const first = write("same", async () => {
    events.push("begin");
    await gate.wait;
    events.push("rollback");
    throw new Error("failed change");
  });
  const rejected = assert.rejects(first, /failed change/);
  const second = write("same", async () => events.push("second"));
  const third = write("same", async () => events.push("third"));
  await Promise.resolve();
  assert.deepEqual(events, ["begin"]);
  gate.open();
  await rejected;
  assert.deepEqual(await Promise.all([second, third]), [3, 4]);
  assert.deepEqual(events, ["begin", "rollback", "second", "third"]);
});

test("a pending mutation belongs only to its run and service instance", async () => {
  const write = createRunMutationQueue();
  const independent = createRunMutationQueue();
  const gate = barrier();
  const events: string[] = [];
  const held = write("a", async () => {
    await gate.wait;
    events.push("released");
  });
  await Promise.all([
    write("b", async () => events.push("other run")),
    independent("a", async () => events.push("other instance"))
  ]);
  assert.deepEqual(events, ["other run", "other instance"]);
  gate.open();
  await held;
  assert.equal(events.at(-1), "released");
});
