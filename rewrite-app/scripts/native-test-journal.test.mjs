import assert from 'node:assert/strict';
import test from 'node:test';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const exports={};new Function('exports',ts.transpileModule(readFileSync(new URL('../apps/web/src/app/native-participant/native-test-journal.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(exports);
const {NativeTestJournal,parseNativeTestStateBase}=exports,base={version:1,revision:7,controlEpoch:2};
const state=(content,timeStamp=123)=>[{key:'CURRENT_UNIT_ID',content,timeStamp}];
const turn=()=>new Promise(done=>setImmediate(done));
function fixture(options={}){
 const values=new Map(),active=new Set(),opened=[];
 const storage={failing:false,get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:key=>values.get(key)??null,
  setItem(key,value){if(this.failing)throw Error('owned quota failure');values.set(key,value);},removeItem(key){if(this.failing)throw Error('owned quota failure');values.delete(key);}};
 const locks={async request(key,options,callback){assert.equal(options.ifAvailable,true);if(active.has(key))return callback(null);active.add(key);try{return await callback({name:key});}finally{active.delete(key);}}};
 const open=async(token='private-capability-never-persist',testId='9007199254740993',writeBase=base)=>{const journal=await NativeTestJournal.open({storage,locks,crypto:webcrypto,base:writeBase,token,testId,...options});opened.push(journal);return journal;};
 return{storage,values,active,open,close(){for(const journal of opened)journal.close();}};
}
test('native Test snapshots retain monotone revisions, causal bases and a final sealed log after earlier state ACKs',async t=>{
 const mirrored=[],sealed=[],f=fixture({mirror:(key,text)=>mirrored.push({key,doc:JSON.parse(text)}),seal:(key,text)=>sealed.push({key,doc:JSON.parse(text)})});t.after(()=>f.close());const a=await f.open();
 a.captureState(state('first'));const packet=a.freeze('state',state('first'));a.acknowledge(packet);const log=a.freeze('log',[{key:'command executed',content:'terminate',timeStamp:123}]);assert.deepEqual(sealed,[]);a.close();
 assert.deepEqual(mirrored.map(row=>row.doc.revision),[1,2,3,4]);assert.equal(sealed.length,1);assert.equal(sealed[0].doc.revision,4);assert.equal(sealed[0].doc.entries[0].id,log.id);assert.equal(sealed[0].doc.entries[0].payload,log.payload);
});
test('pre-buffer Test state survives reload with every Source entry, captured base and exact signed-int64 Run ownership',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('first',200),200);a.captureState(state('second',100),100);
 assert.ok(!JSON.stringify([...f.values]).includes('private-capability-never-persist'));a.close();await turn();
 const b=await f.open(),[packet]=b.recoveries();assert.deepEqual(JSON.parse(packet.payload),[...state('first',200),...state('second',100)]);assert.deepEqual(packet.base,base);assert.equal(packet.phase,'ready');
 b.acknowledge(packet);assert.equal(f.storage.length,0);
});
test('normal Source grouping freezes bytes once; old acknowledgement retains a later staged packet and its causal predecessor',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('old'));const grouped=[...state('old'),{key:'FOCUS',content:'HAS',timeStamp:124}],sent=a.freeze('state',grouped);
 a.captureState(state('new',125));grouped[0].content='mutation after freeze';a.acknowledge(sent);a.close();await turn();
 const b=await f.open(),[pending]=b.recoveries();assert.notEqual(pending.id,sent.id);assert.deepEqual(pending.base,{...base,previousDeliveryId:sent.id});assert.equal(JSON.parse(pending.payload)[0].content,'new');
});
test('a lost reply recovers the same ready state identity and base; tampered ACK cannot erase it',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('retained'));const sent=a.freeze('state',state('retained'));a.close();await turn();
 const b=await f.open(),[pending]=b.recoveries();assert.equal(pending.id,sent.id);assert.equal(pending.payload,sent.payload);assert.deepEqual(pending.base,sent.base);
 assert.throws(()=>b.acknowledge({...pending,base:{...base,revision:8}}));assert.equal(b.recoveries().length,1);b.acknowledge(pending);b.acknowledge(pending);assert.equal(f.storage.length,0);
});
test('causal recovery precedes descendants even if the client clock moved backwards',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('first'),200);const first=a.freeze('state',state('first'));
 a.captureState(state('second'),100);const second=a.freeze('state',state('second'));a.captureState(state('third'),50);a.close();await turn();
 const b=await f.open(),packets=b.recoveries();assert.deepEqual(packets.slice(0,2).map(packet=>packet.id),[first.id,second.id]);assert.equal(packets[2].base.previousDeliveryId,second.id);
});
test('a live peer retains its own window; actor and neighboring int64 Test IDs cannot recover private data',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('private A'));const peer=await f.open();assert.deepEqual(peer.recoveries(),[]);
 a.close();await turn();const foreign=await f.open('other-actor'),neighbor=await f.open(undefined,'9007199254740992');assert.deepEqual(foreign.recoveries(),[]);assert.deepEqual(neighbor.recoveries(),[]);
 const owner=await f.open();assert.equal(JSON.parse(owner.recoveries()[0].payload)[0].content,'private A');
});
test('storage failure preserves the prior staged data and never acknowledges an unpersisted packet',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('retained'));const before=[...f.values];f.storage.failing=true;
 assert.throws(()=>a.captureState(state('rejected')));assert.throws(()=>a.freeze('state',state('rejected')));assert.deepEqual([...f.values],before);
 f.storage.failing=false;const sent=a.freeze('state',state('retained'));f.storage.failing=true;assert.throws(()=>a.acknowledge(sent));f.storage.failing=false;
 a.close();await turn();const b=await f.open();assert.equal(b.recoveries()[0].id,sent.id);
});
test('size limits retain prior state and corrupt documents fail visibly without eviction',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.captureState(state('retained'));const before=[...f.values];assert.throws(()=>a.captureState(state('x'.repeat(4_500_000))));assert.deepEqual([...f.values],before);
 a.close();await turn();const key=f.storage.key(0);f.storage.setItem(key,'{broken');await assert.rejects(f.open());assert.equal(f.storage.getItem(key),'{broken');assert.equal(f.active.size,0);
});
test('logs survive retirement with exact timestamps and bytes, independently of state chains',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open(),body=[{key:'command executed',content:'terminate Ω',timeStamp:123}],sent=a.freeze('log',body);a.close();await turn();
 const b=await f.open(),[packet]=b.recoveries();assert.equal(packet.id,sent.id);assert.equal(packet.base,undefined);assert.deepEqual(JSON.parse(packet.payload),body);b.acknowledge(packet);assert.equal(f.storage.length,0);
});
test('fresh authoritative bases are accepted before input, never used to rebase captured or dispatched stale packets',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open();a.useFreshBase({...base,revision:10,controlEpoch:3});a.captureState(state('captured'));assert.throws(()=>a.useFreshBase({...base,revision:11}));
 const sent=a.freeze('state',state('captured'));assert.equal(sent.base.revision,10);a.acknowledge(sent);assert.throws(()=>a.useFreshBase({...base,revision:12}));
 for(const invalid of [null,{},'bad',{...base,revision:-1},{...base,revision:1},{...base,previousDeliveryId:'bad'},{...base,unknown:true}])assert.throws(()=>parseNativeTestStateBase(invalid));
});
test('a command ACK authorizes only subsequent entries while preserving one exact Source grouped body through reload',async t=>{
 const f=fixture();t.after(()=>f.close());const a=await f.open(),old=state('before command'),fresh=state('after command',124);
 a.captureState(old);a.useCommandBase({...base,revision:10,controlEpoch:4});a.captureState(fresh);
 const body=[{key:'CONTROLLER',content:'LOADING',timeStamp:1},...old,...fresh],packet=a.freeze('state',body);
 assert.equal(packet.payload,JSON.stringify(body));assert.deepEqual(packet.base,{...base,segments:[{start:2,revision:10,controlEpoch:4}]});
 a.close();await turn();const b=await f.open(),[recovered]=b.recoveries();assert.deepEqual(recovered.base,packet.base);assert.equal(recovered.payload,packet.payload);
});

test('polling recovery advances only future CONNECTION entries, even inside a grouped delivery', async t => {
 const f = fixture();
 t.after(() => f.close());
 const journal = await f.open();
 const old = state('captured');
 journal.captureState(old);
 for (const invalid of [-1, null, '10', 1.1, Number.MAX_SAFE_INTEGER+1])
  assert.throws(() => journal.useConnectionRevision(invalid));
 journal.useConnectionRevision(14);
 journal.useConnectionRevision(13);
 const fresh = [{key: 'CONNECTION', content: 'POLLING', timeStamp: 124}];
 const later = state('later',125);
 journal.captureState([...fresh, ...later]);
 const payload = [...old, ...fresh, ...later];
 const packet = journal.freeze('state', payload);
 assert.equal(packet.payload, JSON.stringify(payload));
 assert.deepEqual(packet.base, {...base, segments: [
  {start: 1, revision: 14, controlEpoch: base.controlEpoch},
  {start: 2, revision: base.revision, controlEpoch: base.controlEpoch}
 ]});
 journal.acknowledge(packet);
 journal.captureState(fresh);
 const second = journal.freeze('state', [...old, ...fresh, ...later]);
 assert.deepEqual(second.base, {...packet.base, previousDeliveryId: packet.id});
 journal.close();await turn();
 const recovered = await f.open();
 assert.deepEqual(recovered.recoveries()[0].base, second.base);
});

test('a delayed command ACK cannot move future journal entries back to an older server revision', async t => {
 const f = fixture();
 t.after(() => f.close());
 const initial = {version: 1, revision: 4, controlEpoch: 2};
 const latePause = {version: 1, revision: 5, controlEpoch: 3};
 const resume = {version: 1, revision: 6, controlEpoch: 3};
 const newState = {version: 1, revision: 7, controlEpoch: 3};
 const nextControl = {version: 1, revision: 8, controlEpoch: 4};
 const journal = await f.open(undefined, undefined, initial);
 const before = state('before command');
 const connection = (content, timeStamp) => [{key: 'CONNECTION', content, timeStamp}];
 const afterResume = connection('WEBSOCKET', 124);
 const afterLatePause = connection('POLLING', 125);
 const afterNewState = connection('WEBSOCKET', 126);
 const afterNextControl = connection('POLLING', 127);

 journal.captureState(before);
 journal.useCommandBase(resume);
 journal.captureState(afterResume);
 journal.useCommandBase({...resume});
 journal.useCommandBase(latePause);
 journal.captureState(afterLatePause);
 journal.useCommandBase(newState);
 journal.captureState(afterNewState);
 journal.useCommandBase(nextControl);
 journal.captureState(afterNextControl);

 const body = [...before, ...afterResume, ...afterLatePause, ...afterNewState, ...afterNextControl];
 const packet = journal.freeze('state', body);
 assert.equal(packet.payload, JSON.stringify(body));
 assert.deepEqual(packet.base, {
  ...initial,
  segments: [
   {start: 1, revision: 6, controlEpoch: 3},
   {start: 3, revision: 7, controlEpoch: 3},
   {start: 4, revision: 8, controlEpoch: 4}
  ]
 });
 journal.close();
 await turn();
 const reopened = await f.open(undefined, undefined, nextControl);
 const [recovered] = reopened.recoveries();
 assert.equal(recovered.id, packet.id);
 assert.equal(recovered.payload, packet.payload);
 assert.deepEqual(recovered.base, packet.base);
});

function exhaust(storage) {
  const write = storage.setItem;
  storage.setItem = () => { throw new DOMException('Full test storage', 'QuotaExceededError'); };
  return () => { storage.setItem = write; };
}

test('quota on a new Test journal keeps its packets in this tab across reload and preserves causal order',async t=>{
  const tab = fixture(), sealed = [];
  const f = fixture({tabStorage:tab.storage, seal:(key,text)=>sealed.push([key,JSON.parse(text)])});
  t.after(()=>f.close());
  const a = await f.open(), restore = exhaust(f.storage);
  a.captureState(state('a'));
  const first = a.freeze('state',state('a'));
  a.captureState(state('b'));
  const second = a.freeze('state',state('b'));
  const log = a.freeze('log',[{key:'test',content:'x',timeStamp:123}]);
  assert.equal(first.bucket,second.bucket);
  assert.equal(second.base.previousDeliveryId,first.id);
  assert.equal(a.hasTabOnlyWrites,true);
  assert.equal(f.storage.length,0);
  assert.equal(tab.storage.length,1);
  assert.ok(!JSON.stringify([...tab.values]).includes('private-capability-never-persist'));
  const peer = await f.open();
  assert.deepEqual(peer.recoveries(),[]);
  assert.equal(peer.hasTabOnlyWrites,false);
  peer.close();
  a.close();
  assert.equal(sealed.length,1);
  assert.equal(sealed[0][1].entries.length,3);
  await turn();
  const other = await f.open('other');
  assert.deepEqual(other.recoveries(),[]);
  other.close();
  const b = await f.open();
  assert.equal(b.hasTabOnlyWrites,true);
  const ready = b.recoveries();
  assert.ok(ready.findIndex(p=>p.id===first.id)<ready.findIndex(p=>p.id===second.id));
  for (const original of [first,second,log]) {
    const packet=ready.find(p=>p.id===original.id);
    assert.deepEqual(packet,original);
  }
  restore();
  b.acknowledge(first);
  assert.equal(b.hasTabOnlyWrites,true);
  assert.equal(f.storage.length,0,'a live packet never changes its storage location');
  b.acknowledge(second);
  b.acknowledge(log);
  assert.equal(b.hasTabOnlyWrites,false);
  assert.equal(tab.storage.length,0);
  b.captureState(state('c'));
  assert.equal(f.storage.length,1,'the next new packet prefers durable storage again');
  assert.equal(tab.storage.length,0);
});

test('a Test journal never replaces a durable packet or masks other storage errors with tab storage',async t=>{
  const tab = fixture(), f = fixture({tabStorage:tab.storage});
  t.after(()=>f.close());
  const a = await f.open();
  a.captureState(state('retained'));
  const prior = [...f.values];
  const restore = exhaust(f.storage);
  assert.throws(()=>a.captureState(state('later')), /nicht lokal/);
  assert.throws(()=>a.freeze('state',state('retained')), /nicht lokal/);
  assert.deepEqual([...f.values],prior);
  assert.equal(tab.storage.length,0);
  const b = await f.open();
  const release = exhaust(tab.storage);
  assert.throws(()=>b.captureState(state('no space')), /nicht lokal/);
  assert.equal(b.hasTabOnlyWrites,false);
  release();
  restore();
  f.storage.failing=true;
  assert.throws(()=>b.captureState(state('disabled')), /nicht lokal/);
  f.storage.setItem=()=>{throw new DOMException('Not permitted','SecurityError');};
  assert.throws(()=>b.freeze('log',[]), /nicht lokal/);
  assert.equal(tab.storage.length,0);
  assert.deepEqual([...f.values],prior);
});

test('a Test journal rejects conflicting copies and retains tab data if a write or an ACK fails',async t=>{
  const tab = fixture(), f = fixture({tabStorage:tab.storage});
  t.after(()=>f.close());
  const a = await f.open();
  exhaust(f.storage);
  a.captureState(state('kept'));
  const packet = a.freeze('state',state('kept'));
  const original = [...tab.values];
  tab.storage.failing=true;
  assert.throws(()=>a.captureState(state('lost')), /nicht lokal/);
  assert.throws(()=>a.acknowledge(packet), /nicht lokal/);
  assert.equal(a.hasTabOnlyWrites,true);
  assert.deepEqual([...tab.values],original);
  tab.storage.failing=false;
  a.close();
  await turn();
  f.values.set(packet.bucket,tab.storage.getItem(packet.bucket));
  await assert.rejects(f.open(), /nicht lokal/);
  assert.deepEqual([...tab.values],original);
  assert.deepEqual([...f.values],original);
});

function capGrowth(storage) {
  const write=storage.setItem;
  storage.setItem=(key,value)=>{
    if (value.length>(storage.getItem(key)?.length??0)) throw new DOMException('Full','QuotaExceededError');
    write.call(storage,key,value);
  };
  return ()=>{ storage.setItem=write; };
}
for(const phase of ['staged','ready'])test('a '+phase+' first Test state can grow to include the adaptive route after local space runs out',async t=>{
  const tab=fixture(),mirrors=[],f=fixture({tabStorage:tab.storage,mirror:(_key,text)=>mirrors.push(text)});
  t.after(()=>f.close());
  const a=await f.open(),location=state('result'),choice=[{key:'BOOKLET_STATES',content:'{"route":"bonus"}',timeStamp:125}];
  a.captureState(location);
  const first=phase==='ready'?a.freeze('state',location):null;
  const before=[...f.values][0],restore=capGrowth(f.storage);
  a.captureState(choice);
  const second=a.freeze('state',first?choice:[...location,...choice]);
  assert.equal(second.bucket,before[0]);
  assert.equal(second.base.previousDeliveryId,first?.id);
  assert.deepEqual(JSON.parse(second.payload),first?choice:[...location,...choice]);
  assert.equal(f.storage.length,1);
  assert.ok(f.storage.getItem(second.bucket).length<=before[1].length);
  assert.equal(tab.storage.length,0);
  assert.ok(mirrors.every(text=>JSON.stringify(JSON.parse(text))===text));
  if(first) a.acknowledge(first);
  a.close();
  await turn();
  const resumed=await f.open(),[packet]=resumed.recoveries();
  assert.deepEqual(packet,second);
  resumed.acknowledge(packet);
  assert.equal(f.storage.length,0);
  restore();
});

test('a small Test state still uses remaining durable space and an oversized update cannot damage it',async t=>{
  const tab=fixture(),f=fixture({tabStorage:tab.storage});
  t.after(()=>f.close());
  const write=f.storage.setItem;
  f.storage.setItem=(key,value)=>{
    if(value.length>800)throw new DOMException('Short of space','QuotaExceededError');
    write.call(f.storage,key,value);
  };
  const a=await f.open();
  a.captureState(state('intro'));
  const prior=[...f.values];
  assert.equal(prior.length,1);
  assert.equal(tab.storage.length,0);
  assert.throws(()=>a.captureState(state('x'.repeat(8000))),/nicht lokal/);
  assert.deepEqual([...f.values],prior);
  assert.equal(tab.storage.length,0);
  const packet=a.freeze('state',state('intro'));
  a.acknowledge(packet);
  assert.equal(f.storage.length,0);
});

test('Test-state growth space respects the shared journal budget and leaves another actor untouched',async t=>{
  const f=fixture();
  t.after(()=>f.close());
  const peer=await f.open('other-actor');
  peer.captureState(state('a'.repeat(4_498_000)));
  const [key,prior]=[...f.values][0];
  const a=await f.open();
  a.captureState(state('intro'));
  const packet=a.freeze('state',state('intro'));
  assert.ok(f.storage.getItem(packet.bucket).length<4096);
  assert.ok(f.storage.getItem(packet.bucket).length+prior.length<=4_500_000);
  assert.equal(f.storage.getItem(key),prior);
  a.acknowledge(packet);
  assert.equal(f.storage.length,1);
  assert.equal(f.storage.getItem(key),prior);
});
