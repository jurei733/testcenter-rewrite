import assert from 'node:assert/strict';
import test from 'node:test';
import {workspaceZip} from './workspace-zip-fixture.mjs';
import {extractXmlManifestFromZipSourceDocument} from '../packages/application/dist/packages/application/src/archive/zip-manifest.js';
import {readZipEntryBuffer} from '../packages/application/dist/packages/application/src/archive/zip-entry.js';
import {validateZipXmlEntries} from '../packages/application/dist/packages/application/src/archive/zip-xml-validation.js';
import {quarantineInvalidZipEntryGraphs} from '../packages/application/dist/packages/application/src/archive/zip-entry-acceptance.js';
import {buildRuntimeSnapshot} from '../packages/application/dist/packages/application/src/source/runtime-snapshot.js';

const context = {profile: 'legacy-compatibility'};
const roster = id => `<Testtakers><Metadata/><Group id="G.${id}" label="Group"><Login name="student-${id}" mode="run-review"><Booklet>BOOK.${id}</Booklet></Login></Group></Testtakers>`;
const booklet = id => `<Booklet><Metadata><Id>BOOK.${id}</Id><Label>Book ${id}</Label></Metadata><Units><Unit id="UNIT.${id}" label="Unit ${id}"/></Units></Booklet>`;
const good = [
  ['Roster.xml', roster('GOOD')],
  ['Booklet.xml', booklet('GOOD')],
  ['binary.bin', Buffer.from([0, 254, 1, 128, 13])],
  ['units/Unit.xml', '<Unit><Metadata><Id>UNIT.GOOD</Id><Label>Valid</Label></Metadata><Definition player="">Text ü</Definition></Unit>']
];
const invalid = [
  ['Orphan.xml', roster('LOST')],
  ['Missing.xml', booklet('LOST')],
  ['Invalid.xml', 'INVALID']
];
function inspect(entries, deflate = false) {
  const bytes = workspaceZip(entries, {deflate});
  const sourceDocument = 'data:application/zip;base64,' + bytes.toString('base64');
  const extracted = extractXmlManifestFromZipSourceDocument(sourceDocument);
  assert.equal(extracted.status, 'found');
  const full = validateZipXmlEntries(extracted, context);
  const kept = quarantineInvalidZipEntryGraphs(extracted, context);
  const result = buildRuntimeSnapshot({fileName: 'exam.zip', mediaType: 'application/zip', sourceDocument}, context);
  return {full, kept, result, bytes};
}

const missingUnit = booklet('LOST').replace('<Booklet>', '<Booklet xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-booklet-xml/18.0">');
const multiple = [
  ['imsmanifest.xml', '<manifest><resources><resource identifier="A"/><resource identifier="a"/></resources></manifest>'],
  ['Testtakers.json', '{'],
  ['Missing.xml', missingUnit],
  ['Orphan.xml', roster('GONE')],
  ['Other.xml', roster('GONE').replace('student-GONE', 'student-B').replace('G.GONE', 'G.B')],
  ['Invalid.xml', 'INVALID'],
  ...good
];

const malformed = "Source package 'Invalid.xml' contained malformed XML: fatalError: missing root element";
const error = (code, message) => ({severity: 'error', code: 'source_document_' + code, message});
const warning = (code, message) => ({...error(code, message), severity: 'warning'});

test('manifest, references and documents retain their complete error order and first source', () => {
  const {full, result} = inspect(multiple);
  assert.deepEqual(full, [
    error('manifest_resource_id_duplicate', "Source package manifest 'imsmanifest.xml' declares duplicate case-insensitive resource identifiers 'A' and 'a'."),
    error('testtakers_json_invalid', "Testtakers JSON ZIP entry 'Testtakers.json' is structurally invalid: the document is not valid JSON."),
    error('testtakers_booklet_missing', "Testtakers ZIP entry 'Orphan.xml' references missing Booklet ID 'BOOK.GONE'."),
    error('booklet_unit_missing', "Booklet ZIP entry 'Missing.xml' (BOOK.LOST) references missing Unit ID 'UNIT.LOST'."),
    error('xml_malformed', malformed)
  ]);
  assert.equal(result.runtimeSnapshot, null);
  assert.deepEqual(result.diagnostics, full);
});

test('a wholly rejected graph cannot be published as a partial success', () => {
  const {kept, result} = inspect(invalid);
  assert.deepEqual(kept.rejectedEntryPaths, invalid.map(([name]) => name));
  assert.deepEqual(kept.acceptedEntryPaths, []);
  assert.equal(result.runtimeSnapshot, null);
  assert.deepEqual(result.diagnostics, [error('xml_malformed', malformed)]);
});

for (const deflate of [false, true]) {
  for (const partial of [false, true]) {
    test(`accepted ZIP members retain names, raw bytes and playable contents (deflate=${deflate}, partial=${partial})`, () => {
      const entries = partial ? [...invalid, ...good] : good;
      const {kept, result, bytes} = inspect(entries, deflate);
      const accepted = good.map(([name]) => name);
      assert.deepEqual(kept.acceptedEntryPaths, accepted);
      assert.deepEqual(kept.rejectedEntryPaths, partial ? invalid.map(([name]) => name) : []);
      assert.deepEqual(result.acceptedZipEntryPaths, accepted);
      assert.deepEqual(result.diagnostics, partial ? [
        warning('xml_malformed', malformed),
        warning('booklet_unit_missing', "Booklet ZIP entry 'Missing.xml' (BOOK.LOST) was rejected because Unit ID 'UNIT.LOST' is unavailable after validating the archive."),
        warning('testtakers_booklet_missing', "Testtakers ZIP entry 'Orphan.xml' was rejected because Booklet ID 'BOOK.LOST' is unavailable after validating the archive.")
      ] : []);
      const filtered = kept.manifestExtraction;
      assert.deepEqual(filtered.zipBuffer, bytes);
      assert.deepEqual(validateZipXmlEntries(filtered, context), []);
      for (const [index, [path, content]] of good.entries()) {
        const entry = filtered.entries[index];
        assert.equal(entry.fileName, path);
        assert.deepEqual(readZipEntryBuffer(filtered.zipBuffer, entry, 1024), Buffer.from(content));
      }
      assert.deepEqual(result.runtimeSnapshot, {bookletEntries: [{
        bookletKey: 'BOOK.GOOD', displayLabel: 'Book GOOD',
        unitEntries: [{unitKey: 'UNIT.GOOD', displayLabel: 'Unit GOOD', description: 'Valid',
          content: 'Text ü', unitDefinition: 'Text ü'}]
      }]});
    });
  }
}
