import assert from 'node:assert/strict';
import test from 'node:test';
import {
 createOriginalUnitRecord, patchOriginalUnitParts, patchOriginalUnitState
} from '../packages/application/dist/packages/application/src/original-unit-record.js';
import {loadWebModule} from './test-web-module.mjs';

const {restoreNativeUnit:restore} = await loadWebModule(
 new URL('../apps/web/src/app/', import.meta.url), 'native-participant/native-unit-restore'
);

const value=()=>({state:{same:'server same',newer:'server newer',untouched:'server only'},dataParts:{same:'server same',newer:'server newer',untouched:null},unitResponseType:'server/type',definition:'{intentionally opaque large definition}',definitionType:'owned',nativeClocks:{version:1,stateClocks:{same:10,newer:20},partClocks:{same:10,newer:20,untouched:1}}});
const entry=(kind,body,originalUnitId='ORIGINAL')=>({kind,originalUnitId,payload:JSON.stringify(body)});
test('pending answers and state use the same independent clocks as the server, including equality, missing fields and null',()=>{
 const server=value(),before=structuredClone(server),pending=[entry('state',{newState:[{key:'same',content:'equal local',timeStamp:10},{key:'newer',content:'older local',timeStamp:19},{key:'new',content:'pending state',timeStamp:11},{key:'zero',content:'not accepted at initial clock',timeStamp:0}]}),entry('response',{timeStamp:10,dataParts:{same:'equal local',newer:'older local',new:null},responseType:'pending/type'})];
 const result=restore(server,pending,'original');assert.deepEqual(result.state,{same:'server same',newer:'server newer',untouched:'server only',new:'pending state'});assert.deepEqual(result.dataParts,{same:'server same',newer:'server newer',untouched:null,new:null});assert.equal(result.unitResponseType,'pending/type');assert.equal(result.definition,server.definition);assert.deepEqual(server,before);assert.equal(Object.hasOwn(result,'nativeClocks'),false);
});
test('an old pending response cannot replace the response type or answer from a newer remote edit',()=>{
 const result=restore(value(),[entry('response',{timeStamp:9,dataParts:{same:'old'},responseType:'old/type'})],'ORIGINAL');assert.equal(result.dataParts.same,'server same');assert.equal(result.unitResponseType,'server/type');
});
test('missing response fields admit signed clocks as on the server and prototype-shaped keys remain ordinary data',()=>{
 const body=JSON.parse('{"timeStamp":-1,"dataParts":{"__proto__":"exact Ω"},"responseType":"signed"}');const result=restore(value(),[entry('response',body)],'ORIGINAL');assert.equal(Object.getPrototypeOf(result.dataParts),Object.prototype);assert.equal(Object.getOwnPropertyDescriptor(result.dataParts,'__proto__').value,'exact Ω');assert.equal(result.unitResponseType,'signed');
});
test('foreign original Unit packets are ignored and unsupported/malformed clocks fail instead of guessing',()=>{
 const packet=entry('response',{timeStamp:30,dataParts:{same:'foreign'},responseType:'foreign'},'OTHER');assert.equal(restore(value(),[packet],'ORIGINAL').dataParts.same,'server same');
 for(const nativeClocks of [undefined,{version:2,stateClocks:{},partClocks:{}},{version:1,stateClocks:{a:NaN},partClocks:{}}])assert.throws(()=>restore({...value(),nativeClocks},[],'ORIGINAL'),/clocks unavailable/);
});

test('server writes and browser recovery agree per answer part, independently of state clocks', () => {
 const input = {
  testRunId:'run', participantSessionId:'person', tenantId:'tenant',
  workspaceId:'workspace', contentReleaseId:'release', unitName:'unit'
 };
 const original = createOriginalUnitRecord(input, 'ORIGINAL');
 const first = {timeStamp:0, dataParts:{retained:null, edited:'server'}, responseType:'server'};
 const initial = patchOriginalUnitParts(original, first);
 const wire = {
  state:{}, definition:'{opaque', dataParts:first.dataParts, unitResponseType:'server',
  nativeClocks:{version:1, stateClocks:{}, partClocks:{retained:0, edited:0}}
 };
 const before = structuredClone(wire);
 for (const timeStamp of [-1, 0, 1]) {
  const update = {
   timeStamp, responseType:'updated',
   dataParts:{retained:'changed', edited:null, independent:'Ω\r\n', ['__proto__']:null}
  };
  const state = {newState:[{key:'progress', content:'confirmed', timeStamp}]};
  const server = patchOriginalUnitParts(initial, update);
  const storedState = patchOriginalUnitState(input, initial, state).unit.state;
  const local = restore(wire, [entry('response', update), entry('state', state)], 'original');
  const expected = {
   retained:timeStamp > 0 ? 'changed' : null,
   edited:timeStamp > 0 ? null : 'server',
   independent:'Ω\r\n', ['__proto__']:null
  };
  assert.deepEqual(Object.fromEntries(server.parts.map(part => [part.id,part.content])), expected);
  assert.deepEqual(local.dataParts, expected);
  assert.deepEqual(local.state, timeStamp > 0 ? {progress:'confirmed'} : {});
  assert.deepEqual(local.state, storedState);
  assert.equal(local.unitResponseType, 'updated');
  assert.equal(local.definition, '{opaque');
  assert.equal(Object.hasOwn(local, 'nativeClocks'), false);
  assert.deepEqual(wire, before);
 }
});

test('state clocks start at zero and accept only strictly newer per-key updates on write and recovery', () => {
  const input = {
    testRunId: 'run', participantSessionId: 'person', tenantId: 'tenant', workspaceId: 'workspace',
    contentReleaseId: 'release', unitName: 'unit'
  };
  const initial = createOriginalUnitRecord(input, 'ORIGINAL');
  const body = {newState: [
    {key: 'zero', content: 'ignored', timeStamp: 0},
    {key: 'negative', content: 'ignored', timeStamp: -1},
    {key: 'answer', content: 'old', timeStamp: 1},
    {key: 'answer', content: 'accepted', timeStamp: 2},
    {key: 'answer', content: 'tie', timeStamp: 2},
    {key: 'answer', content: 'older', timeStamp: 1}
  ]};
  const {unit} = patchOriginalUnitState(input, initial, body);
  assert.equal(initial.stateInitialized, false);
  assert.equal(unit.stateInitialized, true);
  assert.deepEqual(unit.state, {answer: 'accepted'});
  assert.deepEqual(unit.stateClocks, {zero: 0, negative: 0, answer: 2});
  const wire = {state: {}, dataParts: {}, nativeClocks: {version: 1, stateClocks: {}, partClocks: {}}};
  assert.deepEqual(restore(wire, [entry('state', body)], 'ORIGINAL').state, unit.state);
});

const {listDetailedResponsesForWorkspace} = await import(
  '../packages/application/dist/packages/application/src/reporting/workspace-responses.js'
);

async function detailedResponses({unitKey, duplicate = false, foreign = false, distinct = false} = {}) {
  const workspace = {tenantId: 'tenant', workspaceId: 'workspace'};
  const person = {...workspace, participantSessionId: 'person', contentReleaseId: 'release', loginKey: 'login'};
  const run = {...person, testRunId: 'run', bookletKey: 'book', status: 'running',
    unitResponses: {'z': 'legacy only', 'task': 'previous', 'b': 'prior', 'c': 'retained'}};
  const record = unitName => createOriginalUnitRecord({...run, unitName}, 'AUTHORED');
  const native = unitName => patchOriginalUnitParts(record(unitName), {
    timeStamp: 3, dataParts: {text: 'new answer', empty: null, literal: 'null'}, responseType: 'native'
  });
  const units = [native('Task'), {...native('b'), unknownHistory: true}, record('c')];
  if (duplicate) units.push(native('TASK'));
  if (foreign) units[0].workspaceId = 'another';
  const unitEntries = (distinct ? ['task', 'Task'] : ['TASK']).map(unitKey => ({unitKey}));
  const repository = {
    async listParticipantSessionsByWorkspace() { return [person]; },
    async listParticipantRosterEntriesByWorkspace() { return []; },
    async listTestRunsByWorkspace() { return [run]; },
    async listOriginalUnitsByWorkspace(tenant, workspace, ids, options) {
      assert.deepEqual([tenant, workspace, ids, options], ['tenant', 'workspace', ['run'], {includeLegacyAttachmentParts: true}]);
      return units;
    },
    async getContentReleaseById(id) {
      assert.equal(id, 'release');
      return {...workspace, runtimeSnapshot: {bookletEntries: [{bookletKey: 'book', unitEntries}]}};
    }
  };
  const before = structuredClone({run, units});
  try {
    return await listDetailedResponsesForWorkspace(repository, workspace, {
      tenantKey: 't', workspaceKey: 'w', unitKey
    }, async release => release);
  } finally {
    assert.deepEqual({run, units}, before, 'A read must not rewrite either response model');
  }
}

test('the result list projects both models once, including state-only and unknown history', async () => {
  const rows = await detailedResponses();
  assert.deepEqual(rows.map(row => row.unitKey), ['b', 'c', 'TASK', 'z']);
  assert.deepEqual([rows[0].response, rows[1].response, rows[3].response], ['prior', 'retained', 'legacy only']);
  const response = JSON.parse(rows[2].response);
  assert.equal(response.kind, 'verona_unit_state');
  // Serialized parts use strings. Their type map preserves JSON null vs literal text.
  assert.deepEqual(response.unitState.dataParts, {text: 'new answer', empty: 'null', literal: 'null'});
  assert.deepEqual(response.dataPartValueTypes, {text: 'string', empty: 'json', literal: 'string'});
  assert.equal(response.unitState.unitStateDataType, 'native');
  assert.equal(rows[2].responseLength, rows[2].response.length);
  for (const key of ['task', 'TASK']) {
    const filtered = await detailedResponses({unitKey: key});
    assert.deepEqual(filtered, [{...rows[2], unitKey: key}]);
  }
  assert.deepEqual(await detailedResponses({unitKey: 'absent'}), []);
  const separate = await detailedResponses({distinct: true});
  assert.equal(separate.find(row => row.unitKey === 'task').response, 'previous');
  assert.equal(separate.find(row => row.unitKey === 'Task').response, rows[2].response);
});

test('a duplicate canonical Unit or a foreign parent cannot publish a misleading result', async () => {
  await assert.rejects(detailedResponses({duplicate: true}),
    error => error.statusCode === 409 && error.errorCode === 'original_unit_ambiguous');
  await assert.rejects(detailedResponses({foreign: true}), error => error.statusCode === 409);
});
