import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {Client, Pool} from 'pg';
import {createFirstSliceServices,formatOriginalUnitReadJson} from '@testcenter-rewrite-app/application';
import {createInMemoryFirstSliceRepository} from '@testcenter-rewrite-app/memory-store';
import {createFileFirstSliceStorage} from '@testcenter-rewrite-app/file-store';
import {createSqliteFirstSliceStorage} from '@testcenter-rewrite-app/sqlite-store';
import {createPostgresFirstSliceStorage} from '@testcenter-rewrite-app/postgres-store';
import {prepareOriginalXmlSchemaValidator} from '../packages/application/dist/packages/application/src/original-xml-schema.js';
import {createOriginalAttachmentPort} from '../packages/application/dist/packages/application/src/original-attachment.js';

const schemaCache = resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || '.data/original-xml-schemas');
const validator = await prepareOriginalXmlSchemaValidator(schemaCache, process.env.FIRST_SLICE_XML_SCHEMA_DOWNLOAD !== 'false');
const schemas = {Unit:'unit-xml/17.6',Booklet:'testcenter-booklet-xml/18.0',Testtakers:'testcenter-testtaker-xml/18.0'};
const xml = (type, body) => `<${type} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/${schemas[type]}">${body}</${type}>`;
const group = 'experimental-attachment';
const unitId = 'OWNED.ATTACHMENT';
const directUnitId = 'Owned.Direct';
const alias = 'Page.Alias';
const image = fileName => ({fileName, mediaType:'image/png',
  dataBase64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII='});
const rejected = (status, code) => error => error.statusCode === status && error.errorCode === code;

for (const monitorGroup of [group, 'ordinary-attachment']) test(`${monitorGroup}: a physical code shared by two eligible occurrences cannot choose an attachment`, async () => {
  const scope = {tenantId:'owned-tenant',workspaceId:'owned-workspace'};
  const workspace = {...scope,tenantKey:'owned',workspaceKey:'owned'};
  const participantSessionId = 'fixture-participant';
  const contentReleaseId = 'fixture-release';
  const testRunId = 'fixture-run';
  const testNumber = '2';
  const loginKey = 'fixture-owner';
  const aliases = ['First.Page','Second.Page'];
  const attachments = aliases.map(unitKey=>({
    originalUnitId:unitId,
    attachment:{...scope,unitKey,attachmentId:'stored-'+unitKey,participantSessionId,testRunId,groupKey:monitorGroup,loginKey,
      variableId:'page',attachmentType:'capture-image',attachmentFileIds:[],lastModified:null,dataType:'missing'}
  }));
  const port = createOriginalAttachmentPort({
    auth:{read:async()=>({kind:'person',participantSession:{...scope,originalOperationalMode:'monitor-group',
      groupKey:monitorGroup,participantSessionId:'fixture-monitor'}})},
    workspace:async()=>workspace,
    inventory:async()=>({
      people:[{participantSessionId,contentReleaseId,originalLoginKey:loginKey,groupKey:monitorGroup}],
      bindings:[{loginKey,groupKey:monitorGroup}],
      runs:[{testRunId,participantSessionId,contentReleaseId,bookletName:'fixture-booklet'}],
      numbers:[{testRunId,participantSessionId,contentReleaseId,testNumber}]
    }),
    attachments:async()=>attachments, units:async()=>[], scopedOperations:()=>({})
  });
  const reference = unit => ({token:'fixture-token',attachmentId:[testNumber,unit,'page'].join(':')});
  await assert.rejects(port.get(reference(unitId)),rejected(404,'original_attachment_not_found'));
  await assert.rejects(port.get(reference(unitId.toLowerCase())),rejected(404,'original_attachment_not_found'));
  assert.deepEqual((await port.list('fixture-token')).map(row=>row.attachmentId),aliases.map(alias=>reference(alias).attachmentId));
  for (const alias of aliases) {
    const row = await port.get(reference(alias));
    if (monitorGroup === group) {
      const printed = await port.page(reference(alias));
      assert.equal(printed.attachmentId,reference(alias.toUpperCase()).attachmentId);
    } else {
      await assert.rejects(port.page(reference(alias)),rejected(403,'original_attachment_forbidden'));
    }
    assert.deepEqual(await port.get(reference(alias.toUpperCase())),row);
  }
  attachments.push(
    {originalUnitId:'OTHER.DEFINITION',attachment:{...attachments[0].attachment,unitKey:'Chapter.Page',attachmentId:'stored-chapter'}},
    {originalUnitId:'CHAPTER.PAGE',attachment:{...attachments[0].attachment,unitKey:'Separate.Page',attachmentId:'stored-separate'}}
  );
  if (monitorGroup === group) {
    await assert.rejects(port.preflight(reference('chapter.page')),rejected(404,'original_attachment_not_found'));
  } else {
    await assert.rejects(port.preflight(reference(aliases[0])),rejected(403,'original_attachment_forbidden'));
    await assert.rejects(port.pages('fixture-token'),rejected(403,'original_attachment_forbidden'));
  }
});

function archiveText(buffer, fileName) {
  for (let offset = 0; buffer.readUInt32LE(offset) === 0x04034b50;) {
    const length = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength + buffer.readUInt16LE(offset + 28);
    if (buffer.subarray(offset + 30, offset + 30 + nameLength).toString() === fileName) {
      return buffer.subarray(start, start + length).toString();
    }
    offset = start + length;
  }
  throw new Error('Missing archive entry ' + fileName);
}

const kinds = process.env.FIRST_SLICE_STORE === 'postgres' ? ['postgres'] : ['memory', 'file', 'sqlite'];
for (const kind of kinds) test(`${kind}: Original attachment writes update Unit read and result export atomically`, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'owned-original-attachment-'));
  const schema = 'owned_attachment_' + randomUUID().replaceAll('-', '');
  const url = kind === 'postgres' ? new URL(process.env.FIRST_SLICE_POSTGRES_URL) : null;
  const control = url ? new Pool({connectionString: url.toString()}) : null;
  url?.searchParams.set('options', '-c search_path=' + schema);
  let storage, services;
  let stamp = '2026-11-23T12:00:00.123Z';
  const open = async () => {
    storage = kind === 'memory' ? storage ?? {repository:createInMemoryFirstSliceRepository(), shutdown:async () => {}}
      : kind === 'file' ? await createFileFirstSliceStorage(join(folder, 'state.json'))
      : kind === 'sqlite' ? createSqliteFirstSliceStorage(join(folder, 'state.sqlite'))
      : await createPostgresFirstSliceStorage(url.toString());
    services = createFirstSliceServices({repository:storage.repository, originalXmlSchemaValidator:validator,
      xmlSchemaProfile:'original-19', now:() => stamp});
  };
  t.after(async () => {
    await storage?.shutdown();
    if (control) {await control.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await control.end();}
    await rm(folder, {recursive:true, force:true});
  });
  if (control) await control.query(`CREATE SCHEMA "${schema}"`);
  await open();
  const tenant = await services.platform.createTenant({tenantKey:'owned-attachment', displayName:'Owned attachment'});
  const workspace = await services.platform.createWorkspace({tenantKey:tenant.tenantKey, workspaceKey:'owned', displayName:'Owned attachment'});
  const scope = {tenantKey:tenant.tenantKey, workspaceKey:workspace.workspaceKey};
  const download = () => services.workspaceAdminRead.exportOriginalResultArchive({...scope, groupKeys:[group]});
  const upload = (fileName, sourceDocument, mediaType = 'application/xml') =>
    services.contentIntake.uploadWorkspaceFile({...scope, fileName, sourceDocument, mediaType});
  await upload('owned-attachment-player-1.0.html', '<html><script type="application/ld+json">' +
    JSON.stringify({id:'owned-attachment-player',version:'1.0.0',specVersion:'6.0',metadataVersion:'2.0',
      type:'player',name:[{lang:'de',value:'Owned Player'}]}) + '</script><main>Owned</main></html>', 'text/html');
  const unitXml = id => xml('Unit', `<Metadata><Id>${id}</Id><Label>Owned Unit</Label></Metadata><Definition player="owned-attachment-player@1.0.0">Owned</Definition><BaseVariables><Variable id="page" type="attachment" format="capture-image" /><Variable id="Page" type="attachment" format="capture-image" /></BaseVariables>`);
  await upload('unit.xml', unitXml(unitId));
  await upload('direct.xml', unitXml(directUnitId));
  await upload('booklet.xml', xml('Booklet', `<Metadata><Id>OWNED.ATTACHMENT.BOOK</Id><Label>Owned Booklet</Label></Metadata><Units><Unit id="${unitId}" alias="${alias}" label="Owned Alias"/><Unit id="${directUnitId}" label="Owned Direct"/></Units>`));
  await services.workspaceAdminRead.importParticipantRoster({...scope, rosterText:xml('Testtakers',
    `<Metadata/><Group id="${group}" label="Owned"><Login name="owned-test" mode="run-trial"><Booklet>OWNED.ATTACHMENT.BOOK</Booklet></Login><Login name="owned-monitor" mode="monitor-group" /></Group><Group id="experimental-other" label="Other"><Login name="other-monitor" mode="monitor-group" /><Login name="other-participant" mode="run-trial"><Booklet>OWNED.ATTACHMENT.BOOK</Booklet></Login></Group>`)});
  const authenticate = name => services.originalSession.login({name, password:''});
  const [owner, monitor, outsider] = await Promise.all(['owned-test','owned-monitor','other-monitor'].map(authenticate));
  const testNumber = await services.originalTest.create({token:owner.token, bookletName:'OWNED.ATTACHMENT.BOOK'});
  const attachmentId = [testNumber, alias, 'page'].join(':');
  const target = {token:monitor.token, attachmentId};
  const unit = {token:owner.token, testNumber, unitName:alias};
  const metadata = () => services.originalAttachments.get(target);
  const unitRead = () => services.originalUnit.read({...unit, unitName:unitId, alias, nativeUnitProtocol:'1'});
  const verifyAttachment = async (ids, effectiveTime) => {
    const current = await metadata();
    assert.deepEqual(current.attachmentFileIds, ids);
    assert.equal(current.lastModified, effectiveTime);
    const read = await unitRead();
    const entries = Object.fromEntries(read.dataParts);
    assert.equal(entries.ordinary, 'owned answer');
    const archive = await download();
    const rows = JSON.parse(archiveText(archive.body, 'responses.json'));
    const report = rows.find(row => row.unitname === alias);
    const part = report.responses.find(row => row.id === attachmentId);
    if (ids.length) {
      assert.equal(read.unitResponseType, 'iqb-standard@1.0');
      assert.deepEqual(JSON.parse(entries[attachmentId]), [{id:'page', value:ids, status:'VALUE_CHANGED'}]);
      assert.equal(read.nativeClocks.partClocks[attachmentId], effectiveTime);
      assert.deepEqual(part, {id:attachmentId, content:entries[attachmentId], ts:effectiveTime, responseType:'iqb-standard@1.0'});
      assert.ok(archiveText(archive.body, 'responses.csv').includes(attachmentId));
    } else {
      assert.equal(entries[attachmentId], undefined);
      assert.equal(part, undefined);
      assert.equal(read.nativeClocks.partClocks[attachmentId], undefined);
      assert.equal(read.unitResponseType, 'owned@1.0');
    }
  };
  await t.test('an unopened Unit rejects a valid upload without creating a file', async () => {
    const first = await unitRead();
    assert.equal(first.nativeAttachmentPending, true);
    assert.equal(JSON.parse(formatOriginalUnitReadJson(first)).nativeAttachmentPending, true);
    assert.deepEqual(first.dataParts, []);
    const legacy = await services.originalUnit.read({...unit, unitName:unitId, alias});
    assert.equal(Object.hasOwn(legacy, 'nativeAttachmentPending'), false);
    assert.equal(Object.hasOwn(JSON.parse(formatOriginalUnitReadJson(legacy)), 'nativeAttachmentPending'), false);
    assert.equal(Object.hasOwn(legacy, 'captureAttachment'), false);
    await assert.rejects(services.originalAttachments.upload(target, image('unopened.png')), rejected(404, 'original_unit_uninitialized'));
    assert.equal((await metadata()).dataType, 'missing');
    assert.deepEqual(await storage.repository.listAttachmentFilesByWorkspace(tenant.tenantId, workspace.workspaceId), []);
  });
  const requests = await services.originalAttachments.list(monitor.token);
  assert.equal(requests.length, 2);
  const originalQrTarget = {...target, attachmentId:[testNumber, unitId, 'page'].join(':')};
  const legacyRequest = requests.find(request => request.attachmentId === originalQrTarget.attachmentId);
  assert.deepEqual(legacyRequest, {
    attachmentId:originalQrTarget.attachmentId, attachmentType:'capture-image', dataType:'missing', attachmentFileIds:[], lastModified:null,
    testLabel:'Owned Booklet', unitLabel:unitId, personLabel:'Owned/owned-test', variableId:'page'
  });
  assert.deepEqual(await services.originalAttachments.get(originalQrTarget), legacyRequest);
  assert.deepEqual(await services.originalAttachments.get(target), legacyRequest);
  assert.deepEqual(await services.originalAttachments.get({...target,attachmentId:[testNumber,alias.toUpperCase(),'page'].join(':')}), legacyRequest);
  const printable = await services.originalAttachments.page(target);
  assert.equal(printable.attachmentId, originalQrTarget.attachmentId);
  assert.equal(printable.unitKey, unitId);
  assert.equal(printable.bookletKey, 'OWNED.ATTACHMENT.BOOK');
  assert.deepEqual((await services.originalAttachments.pages(monitor.token)).find(page => page.attachmentId === printable.attachmentId), printable);
  await assert.rejects(services.originalAttachments.get({...originalQrTarget,token:outsider.token}),
    rejected(404, 'original_attachment_not_found'));
  const inventory = await storage.repository.getOriginalTestAdministrationInventory(tenant.tenantId, workspace.workspaceId);
  const {testRunId} = inventory.numbers.find(row => row.testNumber === testNumber);
  const legacyId = 'att-' + Buffer.from(JSON.stringify([testRunId, alias, 'page'])).toString('base64url');
  const olderFile = {attachmentFileId:'image:previous.png', attachmentId:legacyId, tenantId:tenant.tenantId,
    workspaceId:workspace.workspaceId, ...image('previous.png'), createdAt:stamp};
  await t.test('a stored file from before response linkage remains manageable before first Unit entry', async () => {
    await storage.repository.saveAttachmentFile(olderFile);
    assert.deepEqual((await metadata()).attachmentFileIds, [olderFile.attachmentFileId]);
    assert.equal(legacyRequest.attachmentId, originalQrTarget.attachmentId);
    assert.deepEqual((await unitRead()).dataParts, []);
    await services.originalAttachments.delete({...target,attachmentFileId:olderFile.attachmentFileId});
    assert.equal((await metadata()).dataType, 'missing');
  });
  await services.originalUnit.patchState({...unit, body:{originalUnitId:unitId, newState:[{key:'CURRENT_PAGE', content:'1', timeStamp:1}]}});
  assert.equal(Object.hasOwn(await unitRead(), 'nativeAttachmentPending'), false);
  await services.originalUnit.putResponse({...unit, body:{responseType:'owned@1.0', timeStamp:2, dataParts:{ordinary:'owned answer'}}});
  await t.test('untouched legacy attachments appear in both exports and the task read without a storage write', async () => {
    await storage.repository.saveAttachmentFile(olderFile);
    const selectedRun = inventory.numbers.find(row => row.testNumber === testNumber);
    const rawBefore = await storage.repository.getOriginalUnit({...selectedRun, unitName:alias});
    const read = options => storage.repository.listOriginalUnitsByWorkspace(
      tenant.tenantId, workspace.workspaceId, [testRunId], options);
    assert.deepEqual(await read(), [rawBefore]);
    const projected = await read({includeLegacyAttachmentParts: true});
    assert.equal(projected.length, 1);
    assert.equal(projected[0].unitName, alias);
    assert.deepEqual(projected[0].parts.map(part => part.id), ['ordinary', attachmentId]);
    projected[0].parts[0].content = 'changed in caller';
    assert.deepEqual(await read(), [rawBefore]);
    const timestamp = Date.parse('2026-11-23T12:00:00Z');
    await verifyAttachment([olderFile.attachmentFileId], timestamp);
    const normalizedAlias = await services.originalUnit.read({...unit, unitName:unitId, alias:alias.toLowerCase()});
    const recovered = JSON.parse(Object.fromEntries(normalizedAlias.dataParts)[attachmentId]);
    assert.deepEqual(recovered, [{id:'page', value:[olderFile.attachmentFileId], status:'VALUE_CHANGED'}]);

    const request = {...scope,type:'response',dataIds:group,accept:'application/json',useNewVersion:true};
    const native = JSON.parse((await services.originalWorkspaceReport.read(request)).body);
    assert.ok(native.some(row => row.responses.some(part => part.id === attachmentId && part.ts === timestamp)));
    const foreignReport = await services.originalWorkspaceReport.read({...request,dataIds:'experimental-other'});
    assert.ok(!foreignReport.body.includes(olderFile.attachmentFileId));
    await assert.rejects(services.originalUnit.read({...unit,token:outsider.token,unitName:unitId,alias}),
      rejected(403, 'original_test_forbidden'));

    await storage.shutdown();
    await open();
    await verifyAttachment([olderFile.attachmentFileId], timestamp);
    assert.deepEqual(await storage.repository.getOriginalUnit({...selectedRun,unitName:alias}), rawBefore);
    assert.ok(!rawBefore.parts.some(part => part.id === attachmentId));
    await services.originalAttachments.delete({...target,attachmentFileId:olderFile.attachmentFileId});
    await verifyAttachment([], null);
  });
  if (kind === 'sqlite' || kind === 'postgres') await t.test('a failed Unit write rolls back the file insert', async () => {
    const sqlite = kind === 'sqlite' ? new DatabaseSync(join(folder, 'state.sqlite')) : null;
    const pg = url ? new Pool({connectionString: url.toString()}) : null;
    const execute = statement => sqlite ? sqlite.exec(statement) : pg.query(statement);
    if (sqlite) {
      await execute(`CREATE TRIGGER reject_native_attachment_part BEFORE UPDATE ON original_native_units
        BEGIN SELECT RAISE(ABORT, 'owned write failure'); END;`);
    } else {
      await execute(`CREATE FUNCTION reject_native_attachment_part() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'owned write failure'; END; $$;
        CREATE TRIGGER reject_native_attachment_part BEFORE UPDATE ON original_native_units
          FOR EACH ROW EXECUTE PROCEDURE reject_native_attachment_part();`);
    }
    try {
      await assert.rejects(services.originalAttachments.upload(target, image('rolled-back.png')), /owned write failure/);
      assert.deepEqual(await storage.repository.listAttachmentFilesByWorkspace(tenant.tenantId, workspace.workspaceId), []);
      await verifyAttachment([], null);
    } finally {
      await execute('DROP TRIGGER reject_native_attachment_part' + (pg ? ' ON original_native_units' : ''));
      sqlite?.close();
      await pg?.end();
    }
  });
  let originalFirst, second, third;
  await t.test('serialized writes at the same Source clock retain all files and unrelated responses', async () => {
    await storage.repository.saveAttachmentFile(olderFile);
    await services.originalAttachments.upload(originalQrTarget,image('first.png'));
    const initialIds = (await metadata()).attachmentFileIds;
    assert.equal(initialIds[0], olderFile.attachmentFileId);
    await services.originalAttachments.delete({...target,attachmentFileId:olderFile.attachmentFileId});
    [originalFirst] = (await metadata()).attachmentFileIds;
    await Promise.all(['second.png','third.png'].map(file => services.originalAttachments.upload(target,image(file))));
    const ids = (await metadata()).attachmentFileIds;
    assert.equal(ids[0], originalFirst);
    assert.equal(new Set(ids).size, 3);
    [second, third] = ids.slice(1);
    await verifyAttachment(ids, Date.parse('2026-11-23T12:00:00Z'));
    const before = await unitRead();
    await storage.repository.saveAttachmentFile(olderFile);
    assert.deepEqual(await unitRead(), before, 'A stored attachment part wins over fallback history.');
    await storage.repository.deleteAttachmentFile(olderFile.attachmentFileId);
  });
  await t.test('reopening preserves the linkage and denies a foreign monitor even with the exact file ID', async () => {
    await storage.shutdown();
    await open();
    await verifyAttachment([originalFirst, second, third], Date.parse('2026-11-23T12:00:00Z'));
    await assert.rejects(services.originalAttachments.delete({...target, token:outsider.token, attachmentFileId:second}),
      rejected(404, 'original_attachment_not_found'));
  });
  await t.test('parallel deletions remove exactly their own files and the final deletion removes the part', async () => {
    stamp = '2026-11-23T12:00:02.789Z';
    const duplicate = await Promise.allSettled(Array.from({length:2}, () =>
      services.originalAttachments.delete({...target,attachmentFileId:second})));
    assert.equal(duplicate.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(duplicate.find(result => result.status === 'rejected').reason.statusCode, 404);
    await verifyAttachment([originalFirst, third], Date.parse('2026-11-23T12:00:02Z'));
    await Promise.all([originalFirst,third].map(attachmentFileId => services.originalAttachments.delete({...target,attachmentFileId})));
    await verifyAttachment([], null);
    assert.deepEqual(await storage.repository.listAttachmentFilesByWorkspace(tenant.tenantId, workspace.workspaceId), []);
  });
  await t.test('a direct Unit uses its printed response ID and can update an older linked upload', async () => {
    const selectedRun = inventory.numbers.find(row => row.testNumber === testNumber);
    const directUnit = {...unit, unitName:directUnitId};
    const directId = [testNumber, directUnitId.toUpperCase(), 'page'].join(':');
    const oldId = [testNumber, directUnitId, 'page'].join(':');
    const directTarget = {token:monitor.token,attachmentId:directId};
    const oldFile = {...olderFile, attachmentId:'att-' + Buffer.from(JSON.stringify([testRunId,directUnitId,'page'])).toString('base64url')};
    const currentDirect = () => services.originalAttachments.get(directTarget);
    const directRead = async () => Object.fromEntries((await services.originalUnit.read(directUnit)).dataParts);
    await services.originalUnit.patchState({...directUnit,body:{originalUnitId:directUnitId,newState:[]}});
    await services.originalUnit.putResponse({...directUnit,body:{responseType:'owned@1.0',timeStamp:1,dataParts:{ordinary:'direct answer'}}});
    await storage.repository.saveAttachmentFile(oldFile);
    await services.originalUnit.putResponse({...directUnit,body:{responseType:'iqb-standard@1.0',timeStamp:2,
      dataParts:{[oldId]:JSON.stringify([{id:'page',value:[oldFile.attachmentFileId],status:'VALUE_CHANGED'}])}}});
    assert.deepEqual((await currentDirect()).attachmentFileIds,[oldFile.attachmentFileId]);
    assert.ok((await directRead())[oldId]);

    await services.originalAttachments.upload(directTarget,image('new-direct.png'));
    const ids = (await currentDirect()).attachmentFileIds;
    assert.equal(ids.length,2);
    assert.equal(ids[0],oldFile.attachmentFileId);
    assert.equal((await currentDirect()).lastModified,Date.parse(stamp.slice(0,19)+'Z'));
    assert.equal((await services.originalAttachments.get({...directTarget,attachmentId:oldId})).attachmentId,directId);
    const olderSpelling = {...directTarget,attachmentId:[testNumber,directUnitId.toLowerCase(),'PAGE'].join(':')};
    assert.deepEqual(await services.originalAttachments.get(olderSpelling),await currentDirect());
    const read = await directRead();
    assert.deepEqual(Object.keys(read),['ordinary',directId]);
    assert.equal(read.ordinary,'direct answer');
    assert.deepEqual(JSON.parse(read[directId]),[{id:'page',value:ids,status:'VALUE_CHANGED'}]);
    const persisted = await storage.repository.getOriginalUnit({...selectedRun,unitName:directUnitId});
    assert.deepEqual(persisted.parts.map(part=>part.id),['ordinary',directId]);
    const archive = await download();
    const rows = JSON.parse(archiveText(archive.body,'responses.json'));
    assert.ok(rows.some(row=>row.responses.some(part=>part.id===directId&&part.content===read[directId])));
    assert.ok(rows.every(row=>row.responses.every(part=>part.id!==oldId)));

    await storage.shutdown();
    await open();
    assert.deepEqual(await directRead(),read);
    for(const attachmentFileId of ids)await services.originalAttachments.delete({...olderSpelling,attachmentFileId});
    assert.deepEqual(await directRead(),{ordinary:'direct answer'});
  });
  await t.test('workspace unit selection is isolated, ordered and detached for two participants', async sub => {
    const peer = await authenticate('other-participant');
    const peerNumber = await services.originalTest.create({token: peer.token, bookletName: 'OWNED.ATTACHMENT.BOOK'});
    const peerUnit = {token: peer.token, testNumber: peerNumber, unitName: alias};
    await services.originalUnit.patchState({...peerUnit, body: {originalUnitId: unitId,
      newState: [{key: 'CURRENT_PAGE', content: '2', timeStamp: 3}]}});
    const delivery = {...peerUnit, deliveryId: randomUUID(), body: {responseType: 'owned@1.0', timeStamp: 4,
      dataParts: {ordinary: 'second person'}}};
    await services.originalUnit.putResponse(delivery);
    await services.originalUnit.putResponse(delivery);
    const {tenantId} = tenant, {workspaceId} = workspace;
    const empty = await services.platform.createWorkspace({tenantKey: tenant.tenantKey,
      workspaceKey: 'empty', displayName: 'No tests'});
    const read = (ids, options) => storage.repository.listOriginalUnitsByWorkspace(tenantId, workspaceId, ids, options);
    const driver = kind === 'sqlite' ? DatabaseSync.prototype : kind === 'postgres' ? Client.prototype : null;
    const spy = driver && sub.mock.method(driver, kind === 'sqlite' ? 'prepare' : 'query');
    const all = await read();
    if (spy) {
      const statements = spy.mock.calls.map(call => String(call.arguments[0])).filter(sql => /\bSELECT\b/i.test(sql));
      spy.mock.restore();
      assert.equal(statements.length, 1, 'Read all units in one query');
      assert.match(statements[0], /\boriginal_native_units\b/i);
    }
    assert.equal(all.length, 3);
    const second = all.find(unit => unit.testRunId !== testRunId);
    assert.equal(second.unitName, alias);
    assert.equal(second.parts.find(part => part.id === 'ordinary').content, 'second person');
    const own = all.filter(unit => unit.testRunId === testRunId);
    assert.deepEqual(own.map(unit => unit.unitName).sort(), [alias, directUnitId].sort());
    assert.notEqual(own[0].participantSessionId, second.participantSessionId);
    // A selected SQL read can use a different index from the unfiltered read.
    // Compare order across repetitions of the same selection and projection.
    const selected = await read([testRunId, 'unknown']);
    assert.equal(selected.length, own.length);
    for (const row of own) assert.deepEqual(selected.find(item => item.unitName === row.unitName), row);
    for (const options of [undefined, {includeLegacyAttachmentParts: true}]) {
      assert.deepEqual(await read([], options), []);
      assert.deepEqual(await read(['unknown'], options), []);
      assert.deepEqual(await read([second.testRunId, second.testRunId], options), [second]);
      assert.deepEqual(await read([testRunId, 'unknown'], options), selected);
      assert.deepEqual(await storage.repository.listOriginalUnitsByWorkspace('another-tenant', workspaceId, undefined, options), []);
      assert.deepEqual(await storage.repository.listOriginalUnitsByWorkspace(tenantId, empty.workspaceId, undefined, options), []);
      const detached = await read(undefined, options);
      assert.deepEqual(detached, all);
      for (const row of detached) {
        row.state.CURRENT_PAGE = 'mutated';
        row.parts[0].content = 'mutated';
      }
      assert.deepEqual(await read(), all);
    }
    await storage.shutdown();
    await open();
    assert.deepEqual(await read(), all);
    await services.originalUnit.putResponse(delivery);
    await assert.rejects(services.originalUnit.putResponse({...delivery, body: {...delivery.body,
      timeStamp: 5, dataParts: {ordinary: 'changed after acknowledgement'}}}),
    error => error.statusCode === 409 && error.errorCode === 'original_delivery_conflict');
    assert.deepEqual(await read(), all);
  });
});
