// The IQB snapshot after 19.2 still identifies itself as 19.2.0. Use its
// server with the pinned 19.2.0 sample archive on disposable installations.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compareStudies, prepareStudy, runStudy} from './compare-iqb-study.mjs';

const loginModes = {
  'auth-test': 'run-hot-return',
  'auth-test-person': 'run-hot-return',
  'auth-test-study-monitor': 'monitor-study',
  'auth-test-group-monitor': 'monitor-group',
  'auth-test-review': 'run-review',
  'auth-test-trial': 'run-trial'
};

export function checkSessionNegotiation(original, rewrite, negotiated) {
  const expected = structuredClone(original);
  for (const [step, mode] of Object.entries(loginModes)) {
    assert.equal(expected[step].value.loginMode, mode, 'Unexpected reference login mode in ' + step);
    if (!negotiated) {
      assert.ok(!Object.hasOwn(rewrite[step].value, 'loginMode'), 'Unexpected default login mode in ' + step);
      delete expected[step].value.loginMode;
    }
  }
  const steps = compareStudies(expected, rewrite);
  const differences = negotiated ? [] : Object.keys(loginModes);
  return {checks: steps.length, identical: steps.length - differences.length, missingLoginMode: differences, steps};
}

async function main() {
  const results = [];
  for (const negotiated of [false, true]) {
    const {version, prefix, fixture, sampleSha256, sides: [original, rewrite]} = await prepareStudy();
    assert.equal(version, '19.2.0', 'Use the 19.2.0 sample data with the IQB snapshot');
    const before = await runStudy(original.base, original.password, version, prefix, fixture, true);
    const after = await runStudy(rewrite.base, rewrite.password, version, prefix, fixture, false, undefined, negotiated);
    const comparison = checkSessionNegotiation(before.steps, after.steps, negotiated);
    assert.equal(comparison.checks, 150, 'Review any change in study coverage');
    results.push({negotiated, sampleSha256, ...comparison});
  }
  console.log(JSON.stringify(results, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Never print credentials or failed response bodies.
    console.error(error instanceof assert.AssertionError && !error.generatedMessage
      ? error.message.slice(0, 170) : 'Unexpected response or comparison input');
    console.error(error.stack?.split('\n').filter(line => /^\s+at /.test(line) &&
      /compare-iqb-(snapshot|study)\.mjs:/.test(line)).join('\n'));
    process.exitCode = 1;
  });
}
