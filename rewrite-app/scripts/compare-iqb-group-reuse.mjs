import assert from 'node:assert/strict';

// IQB AdminDAO::getTestSessionsWithState in 19.0 and 19.2 joins on
// group_name only. Every saved booklet then has one row per label. Require
// exactly that observation on the reference, one own row on the Rewrite.
// The two labels for the same test have no defined relative order.
export function verifyGroupDetails(actual, own, otherLabel, reference) {
  const size = reference ? 2 : 1;
  assert.ok(own.length > 0);
  assert.equal(actual.length, own.length * size);
  const byLabel = (a, b) => a.groupLabel.localeCompare(b.groupLabel, 'en');
  for (const [index, row] of own.entries()) {
    assert.notEqual(row.groupLabel, otherLabel);
    const expected = reference ? [row, {...row, groupLabel: otherLabel}] : [row];
    const observed = actual.slice(index * size, (index + 1) * size);
    assert.deepEqual(observed.sort(byLabel), expected.sort(byLabel), 'Group detail or booklet order changed');
  }
  return {observed: actual.length, own: own.length};
}

const label = 'Second Sample Group';

export function reusePrimaryGroup(xml, prefix, previous) {
  const id = 'id="' + prefix + '-sample_group"';
  const original = 'label="Primary Sample Group"';
  for (const value of [id, original]) assert.equal(xml.split(value).length, 2);
  return xml.replace(id, 'id="' + previous + '-sample_group"').replace(original, 'label="' + label + '"');
}

export async function stageGroupReuse({request, id, login, logout, openWorkspace, admin, ws, group,
  next, reference, observedTime, opened, steps}) {
  const roster = 'Testtakers/SAMPLE_TESTTAKERS.XML';
  const retired = await request('retire-roster', ws + '/files', 'DELETE', 207, admin, {f: [roster]});
  assert.deepEqual(retired, {deleted: [roster], did_not_exist: [], not_allowed: [], was_used: [],
    incorrect_path: [], error: []});
  const firstDetails = steps['reopened-details'].value[group];
  assert.equal(firstDetails.length, 3);
  const owner = firstDetails[0].groupLabel;
  const second = await openWorkspace(next.prefix, next.fixture, 'next-');
  assert.notEqual(ws, second);
  const person = await login('test', next.fixture, 'next-');
  const bookletName = 'BOOKLET.SAMPLE-1';
  const testId = await id('next-start', '/test', person, {bookletName});
  assert.ok(!opened.has(testId));
  const test = '/test/' + testId;
  const run = await request('next-run', test, 'GET', 200, person);
  assert.equal('/workspace/' + run.workspaceId, second);
  run.workspaceId = '<next-workspace>';
  const originalUnitId = 'UNIT.SAMPLE';
  const unit = test + '/unit/' + originalUnitId;
  const timeStamp = 1770000100000;
  const content = 'Second workspace Ω';
  const responseType = 'iqb-standard@1.2';
  await request('next-test-state', test + '/state', 'PATCH', 200, person, [
    {key: 'CURRENT_UNIT_ID', content: originalUnitId, timeStamp},
    {key: 'CONTROLLER', content: 'RUNNING', timeStamp}
  ]);
  await request('next-unit-state', unit + '/state', 'PATCH', 200, person, {
    originalUnitId, newState: [{key: 'PLAYER', content: 'RUNNING', timeStamp}]
  });
  await request('next-answer', unit + '/response', 'PUT', 201, person, {
    originalUnitId, dataParts: {a: content}, timeStamp, responseType
  });
  await logout('next-person', person);

  const read = (key, path) => request(key, path, 'GET', 200, admin, undefined, 'application/json');
  const answers = '/report/response?dataIds=' + group;
  const details = '/responses/detailed';
  const observations = {};
  async function checkRows(key, path, rows, otherLabel, grouped) {
    const data = await read(key, path + details);
    observations[key] = verifyGroupDetails(data[group], rows, otherLabel, grouped && reference);
    // Compare the entire common result after independently checking the
    // exact extra reference rows. Retain the observed counts in the receipt.
    data[group] = rows;
    return data;
  }
  const totals = await read('archived-totals', ws + '/results');
  for (const row of totals) row.lastChange = observedTime(row.lastChange);
  assert.deepEqual(totals.filter(row => row.groupName === group), steps['reopened-totals'].value);
  await checkRows('archived-details', ws, firstDetails, label, true);
  assert.deepEqual(await read('archived-answers', ws + answers), steps['responses-json'].value);

  const loginName = next.prefix + '-test';
  const expected = [{loginName, groupName: group, groupLabel: label, code: 'xxx', nameSuffix: 'xxx',
    bookletName, bookletLabel: 'Sample booklet'}];
  let originalTime;
  const inspectNext = async (phase, grouped) => {
    const summary = await read(phase + '-totals', second + '/results');
    originalTime ??= summary[0].lastChange;
    assert.equal(summary[0].lastChange, originalTime, 'Active workspace time changed after archived results were deleted');
    summary[0].lastChange = observedTime(originalTime);
    assert.deepEqual(summary, [{groupName: group, groupLabel: label, bookletsStarted: 1,
      numUnitsMin: 1, numUnitsMax: 1, numUnitsTotal: 1, numUnitsAvg: 1, lastChange: summary[0].lastChange}]);
    const data = await checkRows(phase + '-details', second, expected, owner, grouped);
    assert.deepEqual(data, {[group]: expected});
    const response = await read(phase + '-answers', second + answers);
    assert.deepEqual(response, [{groupname: group, loginname: loginName, code: 'xxx', bookletname: bookletName,
      unitname: originalUnitId, originalUnitId, laststate: '{"PLAYER": "RUNNING"}',
      responses: [{id: 'a', content, ts: timeStamp, responseType}]}]);
  };
  await inspectNext('next', true);
  return async () => {
    const remaining = await read('retained-details', ws + details);
    assert.ok(!Object.hasOwn(remaining, group));
    const prior = {...steps['archived-details'].value};
    delete prior[group];
    assert.deepEqual(remaining, Object.keys(prior).length ? prior : [], 'Other archived results changed');
    await inspectNext('preserved', false);
    return observations;
  };
}
