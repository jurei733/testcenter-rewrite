import assert from "node:assert/strict";
import test from "node:test";
import { createControllerInput } from "./controller-player-input.mjs";

const fixture = ({ prepare, paint, childPaint, check, next } = {}) => {
  const calls = [];
  const page = { locator: selector => {
    assert.equal(selector, "#participantVeronaPlayerFrame");
    return { scrollIntoViewIfNeeded: async (...options) => {
      assert.deepEqual(options, [], "Viewport preparation must not force or synthesize input.");
      calls.push("prepare-start");
      await prepare?.();
      calls.push("prepare-done");
    }, screenshot: async (...options) => {
      assert.deepEqual(options, [], "Render confirmation must not supply style or input overrides.");
      calls.push("paint-start");
      await paint?.();
      calls.push("paint-done");
    } };
  } };
  const frame = {
    locator: selector => {
      if (selector === '[data-cy="TestController-radio1-Aufg1"]') return {
        evaluate: async (render, ...options) => {
          assert.deepEqual(options, []);
          calls.push("child-paint-start");
          await childPaint?.();
          await render();
          calls.push("child-paint-done");
        },
        check: async (...options) => {
          assert.deepEqual(options, [], "Keep the native checked-state assertion without force or bypass options.");
          calls.push("native-radio-check");
          await check?.();
        }
      };
      assert.equal(selector, "#next-page");
      return { click: async (...options) => {
        assert.deepEqual(options, []);
        calls.push("native-next-page-click");
        await next?.();
      } };
    },
    getByText: (text, options) => {
      assert.equal(text, "Presentation complete");
      assert.deepEqual(options, { exact: true });
      return { waitFor: async options => {
        assert.deepEqual(options, { timeout: 15_000 });
        calls.push("presentation-complete");
      } };
    }
  };
  return { calls, run: () => createControllerInput(page, callback => {
    calls.push("child-frame"); queueMicrotask(callback);
  }).completeOriginalControllerUnit(frame) };
};
const childRender = ["child-paint-start", "child-frame", "child-frame", "child-paint-done"];

test("Controller input waits for the exact frame's viewport render before the unchanged native check", async () => {
  let finishPreparation, finishPaint, beginPaint, finishChildPaint, beginChildPaint;
  const preparation = new Promise(resolve => { finishPreparation = resolve; });
  const painting = new Promise(resolve => { finishPaint = resolve; });
  const paintStarted = new Promise(resolve => { beginPaint = resolve; });
  const childPainting = new Promise(resolve => { finishChildPaint = resolve; });
  const childStarted = new Promise(resolve => { beginChildPaint = resolve; });
  const { calls, run } = fixture({ prepare: () => preparation, paint: () => { beginPaint(); return painting; },
    childPaint: () => { beginChildPaint(); return childPainting; } });
  const completing = run();
  assert.deepEqual(calls, ["prepare-start"]);
  finishPreparation();
  await Promise.race([paintStarted, completing.then(() => {
    throw new Error("Native input completed without waiting for the viewport render.");
  })]);
  assert.deepEqual(calls, ["prepare-start", "prepare-done", "paint-start"]);
  finishPaint();
  await childStarted;
  assert.deepEqual(calls, ["prepare-start", "prepare-done", "paint-start", "paint-done", "child-paint-start"]);
  finishChildPaint();
  await completing;
  assert.deepEqual(calls, ["prepare-start", "prepare-done", "paint-start", "paint-done", ...childRender, "native-radio-check",
    "native-next-page-click", "presentation-complete"]);
});

test("an unavailable browser render fails before native input instead of falling back to a blind click", async () => {
  const error = new Error("frame cannot be rendered");
  const { calls, run } = fixture({ paint: () => { throw error; } });
  await assert.rejects(run(), value => value === error);
  assert.deepEqual(calls, ["prepare-start", "prepare-done", "paint-start"]);
});

test("a missing or unscrollable Controller frame fails before any native input", async () => {
  const error = new Error("frame unavailable");
  const { calls, run } = fixture({ prepare: () => { throw error; } });
  await assert.rejects(run(), value => value === error);
  assert.deepEqual(calls, ["prepare-start"]);
});

test("a failed native radio check remains a failure without retry, bypass or page advancement", async () => {
  const error = new Error("Clicking the checkbox did not change its state");
  const { calls, run } = fixture({ check: () => { throw error; } });
  await assert.rejects(run(), value => value === error);
  assert.deepEqual(calls, ["prepare-start", "prepare-done", "paint-start", "paint-done", ...childRender, "native-radio-check"]);
});

test("a failed native page click cannot claim completed presentation", async () => {
  const error = new Error("next page is blocked");
  const { calls, run } = fixture({ next: () => { throw error; } });
  await assert.rejects(run(), value => value === error);
  assert.deepEqual(calls, ["prepare-start", "prepare-done", "paint-start", "paint-done", ...childRender, "native-radio-check", "native-next-page-click"]);
});

test("a stalled embedded render fails within its deadline without native input", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const {calls,run}=fixture({childPaint:()=>new Promise(()=>{})});
  const result=run(), rejected=assert.rejects(result,/Original Player did not render/);
  await new Promise(done=>setImmediate(done));
  t.mock.timers.tick(1999);assert.equal(calls.includes("native-radio-check"),false);
  t.mock.timers.tick(1);await rejected;
  assert.deepEqual(calls,["prepare-start","prepare-done","paint-start","paint-done","child-paint-start"]);
});
