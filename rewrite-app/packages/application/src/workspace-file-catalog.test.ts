import assert from 'node:assert/strict';
import test from 'node:test';
import type { SourcePackage, WorkspaceActivityEvent } from '@testcenter-rewrite-app/domain';
import { buildWorkspaceFileCatalog, createWorkspaceUploadProjector, literalResourceUnits, selectCurrentWorkspaceFiles,
  workspaceFileReplacementIdentity, type WorkspaceCatalogInput } from './workspace-file-catalog.js';

import {workspaceFileReportErrors} from './original-workspace-file-report.js';

const stamp = '2026-10-22T10:00:00.000Z';

test('one upload reuses only identical physical resources and keeps native metadata profiles separate', () => {
  const document = (id: string) => '<html><meta charset="UTF-8"><script type="application/ld+json">' +
    JSON.stringify({type: 'PLAYER', id, specVersion: '6.0', version: '3.2.0', metadataVersion: '3.1',
      name: [{lang: 'de', value: 'Modul'}]}) + '</script><title>Alt</title>' + ' '.repeat(5000) + '</html>';
  const source: SourcePackage = {tenantId: 't', workspaceId: 'w', sourcePackageId: 'resource',
    fileName: 'Resource/example-3.2.0.html', mediaType: 'text/html', status: 'accepted', uploadedAt: stamp,
    sourceDocument: document('first'), contentStructure: null};
  let calls = 0;
  const read = ({sourcePackageId, fileName, status, uploadedAt, sourceDocument}: SourcePackage): WorkspaceCatalogInput => {
    calls++;
    return {sourcePackageId, fileName, status, uploadedAt, fileType:'Resource', resourceIdentifier:null,
      sourceText:sourceDocument, fileSizeBytes:sourceDocument!.length, sourceBytes:Buffer.from(sourceDocument!)};
  };
  const project = createWorkspaceUploadProjector(read);
  const cached = project(source);
  assert.equal(project({...source}), cached);
  assert.equal(workspaceFileReplacementIdentity(cached).identifier, 'FIRST-3.2');
  assert.equal(buildWorkspaceFileCatalog([cached], {nativeCatalogVersion:'19.0'}).items[0]!.metadata.label, 'Alt');
  assert.equal(buildWorkspaceFileCatalog([cached], {nativeCatalogVersion:'19.2'}).items[0]!.metadata.label, 'Modul');
  assert.equal(calls, 1);
  source.sourceDocument = document('other');
  assert.equal(workspaceFileReplacementIdentity(project(source)).identifier, 'OTHER-3.2');
  assert.equal(calls, 2);
  for (const change of [{fileName:'Resource/other.html'}, {status:'rejected' as const},
    {mediaType:'text/plain'}, {uploadedAt:'2026-10-22T10:01:00.000Z'}, {sourcePackageId:'second'}]) {
    const before = project(source);
    assert.notEqual(project({...source, ...change}), before);
  }
  assert.notEqual(createWorkspaceUploadProjector(read)(source), project(source));
});

const file = (id: string, type: WorkspaceCatalogInput['fileType'], size: number, source: string | null,
  extra: Partial<WorkspaceCatalogInput> = {}): WorkspaceCatalogInput => ({ sourcePackageId: id,
  fileName: id + (type === 'Resource' ? '.html' : '.xml'), fileType: type, status: 'uploaded',
  uploadedAt: stamp, fileSizeBytes: size, sourceText: source, resourceIdentifier: null, ...extra });
const xml = (type: string, id: string, body = '', metadata = '') =>
  `<${type}><Metadata><Id>${id}</Id>${metadata}</Metadata>${body}</${type}>`;
test('one ZIP reuses XML parsing but resolves edges for each member and literal mode', () => {
  const source: SourcePackage = {tenantId:'t', workspaceId:'w', sourcePackageId:'u',
    fileName:'Unit/u.xml', mediaType:'application/xml', uploadedAt:stamp, status:'accepted',
    contentStructure:null, sourceDocument:xml('Unit', 'first', '<DefinitionRef> ref.voud</DefinitionRef>')};
  let calls = 0;
  const project = createWorkspaceUploadProjector(item => {
    calls++;
    return file(item.sourcePackageId, 'Unit', 80, item.sourceDocument, {
      fileName:item.fileName, status:item.status
    });
  });
  const unit = project(source);
  const plain = file('p','Resource',32,null,{fileName:'Resource/ref.voud'});
  const spaced = file('s','Resource',32,null,{fileName:'Resource/ ref.voud'});
  const current = (literal: boolean, ...files: WorkspaceCatalogInput[]) =>
    buildWorkspaceFileCatalog([project(source), ...files], {literalUnits:new Set(literal ? ['u'] : [])}).items.find(item => item.sourcePackageId === 'u')!;
  const initial = current(false);
  assert.equal(initial.unresolvedReferences.length, 1);
  initial.metadata.identifier = 'changed by caller';
  assert.equal(current(false,plain).metadata.identifier, 'FIRST');
  assert.equal(current(false,plain,spaced).dependencies[0]?.sourcePackageId, 'p');
  assert.equal(current(true,plain).unresolvedReferences.length, 1);
  assert.equal(current(true,plain,spaced).dependencies[0]?.sourcePackageId, 's');
  assert.equal(project(source), unit);
  assert.equal(calls, 1);
  source.sourceDocument = xml('Unit','second');
  assert.equal(current(false).metadata.identifier, 'SECOND');
  assert.equal(calls, 2);
});

test('literal Unit resource names follow the intake revision even when two files have the same size', () => {
  const units = ['legacy','created','replacement'].map(id => file(id, 'Unit', 80, xml('Unit', id,
    '<DefinitionRef> ref.voud</DefinitionRef><CodingSchemeRef> ref.voud</CodingSchemeRef>' +
    '<Dependencies><File for="player"> ref.voud</File></Dependencies>')));
  const plain = file('plain','Resource',32,null,{fileName:'Resource/ref.voud'});
  const spaced = file('spaced','Resource',32,null,{fileName:'Resource/ REF.voud'});
  const literalUnits = literalResourceUnits([
    {eventType:'source_package_created',subjectId:'legacy',details:{intakeMode:'workspace_file'}},
    {eventType:'source_package_created',subjectId:'created',details:{intakeMode:'workspace_file',literalResourceNames:true}},
    {eventType:'source_package_replaced',subjectId:'legacy',details:{replacementMode:'workspace_file',
      replacementSourcePackageId:'replacement',literalResourceNames:true}}
  ]);
  const catalog = buildWorkspaceFileCatalog([...units,plain,spaced],{literalUnits});
  for (const row of catalog.items.slice(0,3)) {
    assert.equal(row.dependencies.length,3);
    assert.ok(row.dependencies.every(edge=>edge.sourcePackageId===(row.sourcePackageId==='legacy'?'plain':'spaced')));
  }
  const missing = buildWorkspaceFileCatalog([units[1]!,plain],{literalUnits}).items[0]!;
  assert.equal(missing.dependencies.length,0);
  assert.deepEqual(missing.unresolvedReferences.map(row=>row.reference),Array(3).fill(' ref.voud'));
});
const fixture = () => [
  file('people', 'Testtakers', 512, xml('Testtakers', 'PEOPLE', '<Group><Login name="private-user" pw="private-password"><Booklet>B#level:private-state</Booklet></Login><Login name="private-monitor" mode="monitor-group"/></Group>')),
  file('booklet', 'Booklet', 1024, xml('Booklet', 'B', '<Units><Testlet><Unit id="U"/></Testlet></Units>')),
  file('booklet2', 'Booklet', 2048, xml('Booklet', 'B2', '<Units><Unit id="U"/></Units>')),
  file('check', 'SysCheck', 384, xml('SysCheck', 'CHECK', '<Config unit="U"/>')),
  file('unit', 'Unit', 1536, xml('Unit', 'U', '<Definition player="owned-player@1.2.9"><![CDATA[private-unit-definition]]></Definition>')),
  // The pinned Source uses the filename when metadata is absent. Supply real
  // current metadata here so this size-graph fixture actually defines its ID.
  file('player', 'Resource', 4096, '<html><script type="application/ld+json">'+JSON.stringify({
    $schema:'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id:'owned-player',version:'1.2.9',specVersion:'6.0',type:'player'
  })+'</script><script>private-player-body</script></html>', { resourceIdentifier: 'owned-player-1.2' })
];
const byId = (catalog: ReturnType<typeof buildWorkspaceFileCatalog>, id: string) => catalog.items.find(item => item.sourcePackageId === id)!;

test('native schema reports keep known types and missing definitions without echoing unrecognized locations', () => {
  const tag = '<Unit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="';
  const makeUnit = (url:string) => file('example', 'Unit', 200, '<?xml version="1.0"?>\n<!-- before\nthe root -->\n' +
    tag + url + '"><DefinitionRef player="example@1.0">Missing.voud</DefinitionRef></Unit>');
  const unit = makeUnit('unrecognized/local/path');
  const error = {errorCode:'workspace_file_validation_failed',message:'rejected',details:{diagnostics:[
    {severity:'error',code:'testcenter_xml_schema_reference_invalid',message:'rejected'}
  ]}};
  const unitReferences = buildWorkspaceFileCatalog([unit]).items[0]!.unresolvedReferences;
  const invalid = 'XSD schema URL could not be resolved. Expected a schema URL like ' +
    '`https://w3id.org/iqb/spec/unit-xml/<version>` with major version 17 to 17.';
  assert.deepEqual(workspaceFileReportErrors(unit,error,{unitReferences}), [
    invalid, 'Resource `Missing.voud` not found'
  ]);
  const resource = file('def','Resource',80,null,{fileName:'Missing.voud',resourceIdentifier:'Missing.voud'});
  const withFile = buildWorkspaceFileCatalog([unit,resource]).items.find(item => item.fileType === 'Unit')!;
  assert.deepEqual(workspaceFileReportErrors(unit,error,{unitReferences:withFile.unresolvedReferences}),[invalid]);
  // A known foreign root uses the line number in the re-serialized XML.
  const foreign = makeUnit('https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0');
  assert.deepEqual(workspaceFileReportErrors(foreign,error),[
    'Different xsd root-tag. Expected: `SysCheck` ',
    "Error [1845] in line 4: Element 'Unit': No matching global declaration available for the validation root."
  ]);
});

test('complete grouped file metadata follows the pinned Source recursive size distinctions', () => {
  const catalog = buildWorkspaceFileCatalog(fixture());
  assert.equal(catalog.totalCount, 6); assert.equal(catalog.dependencySizesCalculated, true);
  assert.deepEqual(catalog.items.map(item => item.fileName), ['booklet.xml', 'booklet2.xml', 'check.xml', 'people.xml', 'player.html', 'unit.xml']);
  for (const [id, size] of [['people', 512], ['booklet', 6656], ['booklet2', 7680], ['check', 384], ['unit', 1536], ['player', 4096]] as const) {
    assert.equal(byId(catalog, id).totalSizeBytes, size, id);
  }
  assert.deepEqual(byId(catalog, 'people').dependencies.map(item => item.relationship), ['hasBooklet', 'containsUnit', 'usesPlayer']);
  assert.equal(byId(catalog, 'people').metadata.participantCount, 2);
  assert.equal(byId(catalog, 'unit').metadata.identifier, 'U');
  assert.equal(byId(catalog, 'player').metadata.identifier, 'OWNED-PLAYER-1.2');
});

test('Booklet import reports each missing Unit in authored order, including repeated aliases', () => {
  const booklet = file('book', 'Booklet', 128, xml('Booklet', 'BOOK',
    '<Units><Unit id="a"/><Testlet><Unit id="b"/><Unit id="a" alias="another"/></Testlet></Units>'));
  const catalog = buildWorkspaceFileCatalog([booklet]);
  const unresolvedReferences = catalog.items[0]!.unresolvedReferences;
  assert.deepEqual(unresolvedReferences.map(row => row.reference), ['a', 'b']);
  const error = {errorCode: 'workspace_file_dependencies_unresolved', message: '', details: {unresolvedReferences}};
  assert.deepEqual(workspaceFileReportErrors(booklet, error), [
    'Unit `A` not found', 'Unit `B` not found', 'Unit `A` not found'
  ]);
});

test('Testtakers import reports missing Booklets for each code and the group monitor, in Source order', () => {
  const roster = file('people', 'Testtakers', 256, xml('Testtakers', 'GROUP',
    '<Group><Login name="test"><Booklet>ALL</Booklet><Booklet codes="x y">FIRST</Booklet></Login>' +
    '<Login name="monitor" mode="monitor-group" pw="set"/></Group>'));
  const unresolvedReferences = buildWorkspaceFileCatalog([roster]).items[0]!.unresolvedReferences;
  const error = {errorCode: 'workspace_file_dependencies_unresolved', message: '', details: {unresolvedReferences}};
  assert.deepEqual(workspaceFileReportErrors(roster, error, {requireLoginPassword:true}), [
    'Booklet `FIRST` not found for login `test`', 'Booklet `ALL` not found for login `test`',
    'Booklet `FIRST` not found for login `test`', 'Booklet `ALL` not found for login `test`',
    'Login `test` has no password, but passwords are required on this instance',
    'Booklet `FIRST` not found for login `monitor`', 'Booklet `ALL` not found for login `monitor`'
  ]);
});

test('catalog output excludes roster credentials, authored State values, Player bodies and Unit definitions', () => {
  const result = JSON.stringify(buildWorkspaceFileCatalog(fixture()));
  for (const secret of ['private-user', 'private-monitor', 'private-password', 'private-state',
    'private-unit-definition', 'private-player-body', 'sourceText', 'sourceDocument']) assert.ok(!result.includes(secret), secret);
});

test('XML metadata preserves authored labels, description whitespace, CDATA and entities', () => {
  const catalog = buildWorkspaceFileCatalog([file('padded', 'Unit', 100,
    xml('Unit', '  mixed-id  ', '', '<Label>  Ω &amp; Titel  </Label><Description><![CDATA[  <b>Text</b>\n  ]]></Description>'))]);
  assert.deepEqual(catalog.items[0]!.metadata, { identifier: 'MIXED-ID', label: '  Ω & Titel  ',
    description: '  <b>Text</b>\n  ', participantCount: null, veronaVersion: null, moduleVersion: null });
});

test('Source identifier casing changes ASCII letters while preserving valid Unicode ID distinctions', () => {
  const result = buildWorkspaceFileCatalog([
    file('book', 'Booklet', 10, xml('Booklet', 'heft-ä', '<Units><Unit id="aufgabe-ä"/><Unit id="AUFGABE-Ä"/></Units>')),
    file('unit', 'Unit', 20, xml('Unit', ' aufgabe-ä '))
  ]);
  const booklet = byId(result, 'book');
  assert.equal(booklet.metadata.identifier, 'HEFT-ä');
  assert.equal(byId(result, 'unit').metadata.identifier, 'AUFGABE-ä');
  assert.equal(booklet.dependencies.length, 1);
  assert.equal(booklet.totalSizeBytes, 30);
  assert.equal(booklet.unresolvedReferences[0]!.reference, 'AUFGABE-Ä');
});

test('shared descendants count once per target/relationship, retaining Source distinct-relation semantics', () => {
  const inputs = fixture();
  inputs[1]!.sourceText = xml('Booklet', 'B', '<Units><Unit id="U"/><Unit id="U2"/><Unit id="U"/></Units>');
  inputs.push(file('unit2', 'Unit', 100, xml('Unit', 'U2', '<Definition player="owned-player-1.2"/>')));
  assert.equal(byId(buildWorkspaceFileCatalog(inputs), 'booklet').totalSizeBytes, 6756);
  inputs[4]!.sourceText = xml('Unit', 'U', '<CodingSchemeRef>scheme.json</CodingSchemeRef><Dependencies><File>scheme.json</File><File for="controller">ignored.json</File></Dependencies>');
  inputs.push(file('scheme', 'Resource', 10, null, {fileName: 'scheme.json'}));
  const unit = byId(buildWorkspaceFileCatalog(inputs), 'unit');
  assert.equal(unit.totalSizeBytes, 1556, 'Distinct usesScheme and usesPlayerResource rows each contribute Source bytes');
  assert.deepEqual(unit.dependencies.map(item => item.relationship), ['usesScheme', 'usesPlayerResource']);
});

test('missing and ambiguous typed IDs stay explicit without choosing a filename or unrelated type', () => {
  const inputs = fixture();
  inputs.push(file('duplicate', 'Unit', 5, xml('Unit', 'U')));
  const catalog = buildWorkspaceFileCatalog(inputs), booklet = byId(catalog, 'booklet');
  assert.deepEqual(booklet.dependencies, []);
  assert.deepEqual(booklet.unresolvedReferences[0]!.candidateSourcePackageIds, ['unit', 'duplicate']);
  inputs[1]!.sourceText = xml('Booklet', 'B', '<Units><Unit id="unit.xml"/><Unit id="PEOPLE"/><Unit id="missing"/></Units>');
  const unresolved = byId(buildWorkspaceFileCatalog(inputs), 'booklet').unresolvedReferences;
  assert.deepEqual(unresolved.map(item => item.reference), ['unit.xml', 'PEOPLE', 'missing']);
  assert.ok(unresolved.every(item => item.candidateSourcePackageIds.length === 0));
});

test('exact Source 1,000-file boundary computes sizes; 1,001 files remain fully listed with uncomputed sizes', () => {
  const inputs = Array.from({length: 1000}, (_, i) => file('resource-' + i, 'Resource', 1, null));
  const boundary = buildWorkspaceFileCatalog(inputs);
  assert.equal(boundary.totalCount, 1000); assert.equal(boundary.dependencySizesCalculated, true);
  assert.ok(boundary.items.every(item => item.totalSizeBytes === 1));
  inputs.push(file('resource-more', 'Resource', 1, null));
  const above = buildWorkspaceFileCatalog(inputs);
  assert.equal(above.totalCount, 1001); assert.equal(above.items.length, 1001);
  assert.equal(above.dependencySizesCalculated, false);
  assert.ok(above.items.every(item => item.totalSizeBytes === null && item.dependencies.length === 0));
});
test('runtime dependency resolution remains complete above the file-view size threshold',()=>{
  const inputs=Array.from({length:1000},(_,i)=>file('resource-'+i,'Resource',1,null));
  inputs.push(file('unit','Unit',10,xml('Unit','U','<Definition player="missing-player@1.0.0"/>')));
  inputs.push(file('booklet','Booklet',10,xml('Booklet','B','<Units><Unit id="U"/></Units>')));
  assert.equal(buildWorkspaceFileCatalog(inputs).dependencySizesCalculated,false);
  const runtime=buildWorkspaceFileCatalog(inputs,{requireDependencies:true});
  assert.deepEqual(byId(runtime,'booklet').dependencies.map(value=>value.sourcePackageId),['unit']);
  assert.deepEqual(byId(runtime,'unit').unresolvedReferences.map(value=>value.reference),['missing-player-1.0']);
});

test('rejected, malformed and entity-declaring documents remain listable and cannot load external data', () => {
  const catalog = buildWorkspaceFileCatalog([
    file('bad', 'Unit', 20, '<Unit><Metadata>private-malformed', {status: 'rejected'}),
    file('entity', 'Unit', 25, '<!DOCTYPE Unit [<!ENTITY private SYSTEM "file:///private-owned-path">]><Unit><Metadata><Label>&private;</Label></Metadata></Unit>'),
    file('archive', 'Package', 30, 'private-archive-document')
  ]);
  assert.equal(byId(catalog, 'bad').status, 'rejected');
  assert.equal(byId(catalog, 'entity').metadata.label, '');
  assert.equal(byId(catalog, 'archive').fileType, 'Package', 'Uploaded containers are not silently hidden or relabeled as Source files');
  assert.ok(!JSON.stringify(catalog).includes('private-'));
});

test('Player metadata prefers German, then English, then authored first entry and ignores commented scripts', () => {
  const metadata = {$schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
    id: 'owned-player', version: '1.2.9', specVersion: '6.0', type:'player',
    name: [{lang: 'fr', value: 'français'}, {lang: 'en', value: 'English'}, {lang: 'de', value: 'Deutsch'}],
    description: [{lang: 'fr', value: 'Premier'}]};
  const html = '<!-- <script type="application/ld+json">{"name":"private-imposter"}</script> -->' +
    '<html><script type="application/ld+json">' + JSON.stringify(metadata) + '</script></html>';
  const result = buildWorkspaceFileCatalog([file('player', 'Resource', 500, html, {resourceIdentifier: 'owned-player-1.2'})]).items[0]!.metadata;
  assert.equal(result.label, 'Deutsch'); assert.equal(result.description, 'Premier');
  assert.equal(result.veronaVersion, '6.0'); assert.equal(result.moduleVersion, '1.2.9');
  const legacy = buildWorkspaceFileCatalog([file('old', 'Resource', 90,
    '<html><title>Alter &amp; Titel</title><meta name="application-name" content="old" data-version="1.0.1" data-api-version="3" data-description="Alt"></html>')]);
  assert.equal(legacy.items[0]!.metadata.label, 'Alter & Titel'); assert.equal(legacy.items[0]!.metadata.veronaVersion, '3');
});

test('current-file selection retains immutable originals until a present non-rejected replacement exists', () => {
  const source = (id: string, status: SourcePackage['status'] = 'uploaded'): SourcePackage => ({
    sourcePackageId: id, tenantId: 'tenant', workspaceId: 'workspace', fileName: id, mediaType: 'text/plain',
    contentStructure: null, sourceDocument: 'owned', status, uploadedAt: stamp
  });
  const event = (id: string, replacement: string, type: WorkspaceActivityEvent['eventType'] = 'source_package_replaced'): WorkspaceActivityEvent => ({
    activityEventId: id, tenantId: 'tenant', workspaceId: 'workspace', subjectType: 'source_package', subjectId: id,
    eventType: type, occurredAt: stamp, actorId: null, summary: 'owned', details: {replacementSourcePackageId: replacement}
  });
  const sources = [source('old'), source('new'), source('failed-old'), source('failed', 'rejected'), source('absent-old'), source('assembly')];
  const events = [event('old', 'new'), event('failed-old', 'failed'), event('absent-old', 'absent'), event('assembly', '', 'source_package_assembled')];
  assert.deepEqual(selectCurrentWorkspaceFiles(sources, events).map(item => item.sourcePackageId), ['new', 'failed-old', 'failed', 'absent-old']);
  assert.equal(sources.length, 6); assert.equal(events.length, 4);
});

test('a deleted physical replacement cannot resurrect its predecessor before a deletion event is recorded', () => {
  const old = {sourcePackageId: 'old', status: 'accepted' as const};
  const unrelated = {sourcePackageId: 'unrelated', status: 'accepted' as const};
  const event = {eventType: 'source_package_replaced' as const, subjectId: 'old',
    details: {replacementSourcePackageId: 'deleted-current', replacementMode: 'workspace_file'}};
  assert.deepEqual(selectCurrentWorkspaceFiles([old, unrelated], [event]), [unrelated]);
  // Rejected generic imports have not published a new physical file.
  assert.deepEqual(selectCurrentWorkspaceFiles([old, unrelated], [{...event,
    details: {replacementSourcePackageId: 'never-published'}}]), [old, unrelated]);
});


test('a deleted failed replacement keeps its predecessor unless that replacement later completed', () => {
  const old = {sourcePackageId: 'old', status: 'accepted' as const};
  const link = {eventType: 'source_package_replaced' as const, subjectId: 'old',
    details: {replacementSourcePackageId: 'deleted-target', replacementMode: 'workspace_file', importJobId: 'failed-job'}};
  const failed = {eventType: 'import_job_failed' as const, subjectId: 'failed-job',
    details: {sourcePackageId: 'deleted-target'}};
  const completed = {eventType: 'import_job_completed' as const, subjectId: 'successful-retry-job',
    details: {sourcePackageId: 'assembled-source', rootSourcePackageId: 'deleted-target'}};
  assert.deepEqual(selectCurrentWorkspaceFiles([old], [link, failed]), [old]);
  assert.deepEqual(selectCurrentWorkspaceFiles([old], [completed, link, failed]), []);
  assert.deepEqual(selectCurrentWorkspaceFiles([old], [link, {...failed, details: {sourcePackageId: 'different-target'}}]), []);
});
