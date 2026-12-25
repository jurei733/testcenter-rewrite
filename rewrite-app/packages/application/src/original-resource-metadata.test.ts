import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { inspectOriginalHtmlResource, guessOriginalResourceName, splitOriginalResourceVersion } from './original-resource-metadata.js';
import { buildWorkspaceFileCatalog, normalizeWorkspacePlayerResourceId, type WorkspaceCatalogInput } from './workspace-file-catalog.js';
import { readWorkspaceFileReport } from './original-workspace-file-report.js';
import { projectOriginalWorkspaceFileDigests } from './original-workspace-files.js';
const root = resolve('test-fixtures/original-testcenter/source-workspace-results/native-workspace-zip-reports-http');
const inputs = JSON.parse(readFileSync(resolve(root, 'inputs.json'), 'utf8')) as Array<{
    label: string;
    entries: Array<{
        name: string;
        base64: string;
    }>;
}>;
const observations = JSON.parse(readFileSync(resolve(root, 'observations.json'), 'utf8'));
const reference = observations.rows.find((row: {
    label: string;
}) => row.label === 'metadata-files').value.Resource as Array<{
    name: string;
    id: string;
    report: {
        warning?: string[];
        info?: string[];
    };
    info: {
        label: string;
        description: string;
        veronaVersion?: string;
        version?: string;
    };
}>;
test('actual pinned Source HTML file catalog retains all six identities, fallback labels and notice channels', () => {
    assert.equal(observations.sourceCommit, 'eedae41840cbe90e5547c0211da818bdf620f5aa');
    const files = inputs.find(row => row.label === 'metadata-forms')!.entries.filter(row => row.name.endsWith('.html'));
    const rows: WorkspaceCatalogInput[] = files.map(row => ({ sourcePackageId: row.name, fileName: 'Resource/' + row.name, fileType: 'Resource', status: 'accepted',
        uploadedAt: '2026-11-06T00:00:00Z', fileSizeBytes: Buffer.from(row.base64, 'base64').length,
        sourceText: Buffer.from(row.base64, 'base64').toString(), resourceIdentifier: 'OLD-UNTRUSTED-INDEX-9.9' }));
    const catalog = buildWorkspaceFileCatalog(rows);
    for (const input of rows) {
        const expected = reference.find(row => row.name === input.sourcePackageId)!;
        const file = catalog.items.find(row => row.sourcePackageId === input.sourcePackageId)!;
        assert.equal(file.metadata.identifier, expected.id, input.fileName);
        assert.equal(file.metadata.label, expected.info.label, input.fileName);
        assert.equal(file.metadata.description, expected.info.description, input.fileName);
        assert.equal(file.metadata.veronaVersion, expected.info.veronaVersion ?? null, input.fileName);
        assert.equal(file.metadata.moduleVersion, expected.info.version ?? null, input.fileName);
        for (const level of ['warning', 'info'] as const) {
            assert.deepEqual(file.validationDiagnostics?.filter(row => row.severity === level).map(row => row.message) ?? [], expected.report[level] ?? [], input.fileName + ' ' + level);
            assert.deepEqual(readWorkspaceFileReport(input)[level] ?? [], expected.report[level] ?? [], input.fileName + ' upload ' + level);
        }
    }
    assert.equal(rows.length, 6);
});
test('bundled HTML with a stray noscript end tag retains the first actual JSON-LD player and its declared encoding', () => {
    const script = (id: string) => '<script id="verona-metadata" type="application/ld+json">' + JSON.stringify({
        $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
        type: 'player', id, version: '5.0.0', specVersion: '5.0', name: [{lang: 'de', value: 'Skripte für Übungen'}]
    }) + '</script>';
    const html = '<!doctype html><html lang="de" data-beasties-container><head><meta charset="utf-8">' +
        '<!-- ' + script('comment') + ' --><script>window.unused = "<meta name=application-name>"</script>' +
        '<style>.form {margin:0;}</style>' + script('actual') + '<style>body{display:block}</style></noscript></head>' +
        '<body>' + script('second') + '</body></html>';
    const result = inspectOriginalHtmlResource('actual-5.0.html', html);
    assert.equal(result.identifier, 'ACTUAL-5.0');
    assert.equal(result.moduleVersion, '5.0.0');
    assert.equal(result.veronaVersion, '5.0');
    assert.equal(result.label, 'Skripte für Übungen');
    assert.deepEqual(result.warnings, []);
});
test('malformed JSON-LD does not suppress later legacy metadata, titles or charset declarations', () => {
    const html = '<html><head><script type="application/ld+json">{bad}</script></noscript>' +
        '<title>Übung &amp; Text</title><meta name="application-name" content="legacy" data-version="1.2.3" ' +
        'data-api-version="2.1" data-description="Köln"><meta charset="UTF-8"></head></html>';
    const result = inspectOriginalHtmlResource('legacy-1.2.html', html);
    assert.equal(result.identifier, 'LEGACY-1.2');
    assert.equal(result.label, 'Übung & Text');
    assert.equal(result.description, 'Köln');
    assert.deepEqual(result.warnings, ['Metadata in meta-tag is deprecated!']);
});
test('IQB catalogs read literal HTML closing tags and JSON-escaped slashes differently without rewriting the player', () => {
    const metadata = {
        $schema: 'https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json',
        type: 'PLAYER', id: 'notes', specVersion: '6.0', version: '1.2.0', model: 'normal',
        name: [{lang: 'de', value: '<strong>F<em>orm</em></strong>.'}],
        description: [{lang: 'en', value: '<code>form</code>-content &amp; </3 > <b>abc</b  > <i>x</i>'}]
    };
    const json = JSON.stringify(metadata).replace('</i>', '<\\/i>');
    const sourceText = '<html><meta charset="UTF-8"><script type="application/ld+json">' + json + '</script></html>';
    const sourceBytes = Buffer.from(sourceText);
    const file: WorkspaceCatalogInput = {sourcePackageId: 'player', fileName: 'notes-1.2.html', fileType: 'Resource',
        status: 'accepted', uploadedAt: '2026-12-25T00:00:00Z', fileSizeBytes: sourceBytes.length,
        sourceText, sourceBytes, resourceIdentifier: null};
    for (const nativeCatalogVersion of ['19.0', '19.2'] as const) {
        const catalog = buildWorkspaceFileCatalog([file], {nativeCatalogVersion});
        const {metadata: info} = catalog.items[0]!;
        assert.equal(info.identifier, 'NOTES-1.2');
        assert.equal(info.label, '<strong>F<em>orm.');
        assert.equal(info.description, '<code>form-content &amp; </3 > <b>abc <i>x</i>');
        assert.equal(info.veronaModuleType, nativeCatalogVersion === '19.2' ? 'player' : 'PLAYER');
        const digests = projectOriginalWorkspaceFileDigests(catalog);
        assert.ok(!Array.isArray(digests));
        assert.deepEqual(digests.Resource?.[0]?.info, {label: info.label, description: info.description,
            veronaModuleType: info.veronaModuleType, veronaVersion: '6.0', version: '1.2.0',
            ...(nativeCatalogVersion === '19.2' ? {veronaModel: 'normal'} : {})});
    }
    const canonical = buildWorkspaceFileCatalog([file]).items[0]!.metadata;
    assert.equal(canonical.label, metadata.name[0]!.value);
    assert.equal(canonical.description, metadata.description[0]!.value);
    assert.equal(canonical.veronaModuleType, undefined);
    assert.equal(canonical.veronaModel, undefined);
    assert.equal(sourceBytes.toString(), sourceText);
});
test('only the explicit 19.0 catalog and upload report fall back to filename and title for metadata 3.x', () => {
    const schemaV3 = 'https://raw.githubusercontent.com/verona-interfaces/verona-module-metadata/master/verona-module-metadata.schema.json';
    for (const $schema of [undefined, schemaV3, 'local-private-schema']) {
        const metadata = { $schema, type: 'PLAYER', id: 'example', specVersion: '6.0',
            version: '3.2.0', metadataVersion: '3.1', name: [{lang: 'de', value: 'Neues Modul'}] };
        const sourceText = '<html><meta charset="UTF-8"><script type="application/ld+json">' +
            JSON.stringify(metadata) + '</script><title>Altes Modul</title></html>';
        const file: WorkspaceCatalogInput = {sourcePackageId: 'player', fileName: 'example-3.2.0.html', fileType: 'Resource',
            status: 'accepted', uploadedAt: '2026-12-25T00:00:00Z', fileSizeBytes: sourceText.length, sourceText, resourceIdentifier: null};
        const legacy = buildWorkspaceFileCatalog([file], {nativeCatalogVersion: '19.0'}).items[0]!;
        assert.equal(legacy.metadata.identifier, 'EXAMPLE-3.2');
        assert.equal(legacy.metadata.label, 'Altes Modul');
        assert.equal(legacy.metadata.veronaModuleType, undefined);
        assert.equal(legacy.metadata.veronaVersion, null);
        assert.ok(!JSON.stringify(legacy).includes('local-private-schema'));
        const message = $schema ? 'Wrong metadata-schema: ' + $schema : 'Could not read metadata: $schema missing';
        assert.equal(readWorkspaceFileReport(file, {nativeCatalogVersion: '19.0'}).warning?.[0], message);
        if ($schema !== 'local-private-schema') assert.equal(legacy.validationDiagnostics?.[0]?.message, message);
        for (const nativeCatalogVersion of [undefined, 'default', '19.2'] as const) {
            const current = buildWorkspaceFileCatalog([file], {nativeCatalogVersion}).items[0]!;
            assert.equal(current.metadata.label, 'Neues Modul');
            assert.equal(current.metadata.veronaVersion, '6.0');
        }
    }
});
test('IQB 19.2 normalizes current Verona module types and retains legacy context spelling', () => {
    const inspect = (data: object) => inspectOriginalHtmlResource('sample-2.0.html',
        '<html><script type="application/ld+json">' + JSON.stringify(data) + '</script></html>', undefined, '19.2');
    const widget = inspect({metadataVersion: '3.1', id: 'sample', type: 'WIDGET', specVersion: '1.0',
        version: '2.0.0', model: 'TASK'});
    assert.equal(widget.moduleType, 'widget');
    assert.equal(widget.widgetModel, 'TASK');
    assert.equal(widget.veronaModel, 'TASK');
    const legacy = inspect({'@context': 'https://w3id.org/iqb/verona-modules', '@id': 'sample',
        '@type': 'PLAYER', apiVersion: '3.0', version: '2.0.0'});
    assert.equal(legacy.moduleType, 'PLAYER');
    assert.equal(legacy.veronaModel, undefined);
});
test('unknown metadata schemas cannot publish raw schema values, script bodies or object coercion through the catalog', () => {
    const secret = 'private-player-body-and-schema';
    for (const value of [secret, { toString: secret }, [secret], null]) {
        const html = '<html><script type="application/ld+json">' + JSON.stringify({ $schema: value, id: 'ignored', version: '1.0.0' }) + '</script><script>' + secret + '</script></html>';
        const parsed = inspectOriginalHtmlResource('fallback-2.3.html', html);
        assert.equal(parsed.identifier, 'FALLBACK-2.3');
        assert.equal(parsed.label, 'fallback-2.3.0');
        assert.ok(!JSON.stringify(parsed.catalogWarnings).includes(secret));
        const catalog = buildWorkspaceFileCatalog([{ sourcePackageId: 'owned', fileName: 'fallback-2.3.html', fileType: 'Resource', status: 'uploaded', uploadedAt: '2026-11-06T00:00:00Z', fileSizeBytes: html.length, sourceText: html, resourceIdentifier: 'ignored' }]);
        assert.ok(!JSON.stringify(catalog).includes(secret));
    }
});
test('metadata remains inert and a legacy document title is retained before filename guessing', () => {
    const parsed = inspectOriginalHtmlResource('legacy-4.2.html', '<html><meta charset="utf-8"><title>  Authored Ω  </title><script>globalThis.ownedMetadataExecuted=true</script></html>');
    assert.equal(parsed.label, '  Authored Ω  ');
    assert.equal(parsed.identifier, 'LEGACY-4.2');
    assert.equal((globalThis as Record<string, unknown>).ownedMetadataExecuted, undefined);
    assert.deepEqual(parsed.warnings, ['No Metadata Element', 'Metadata missing. Version guessed from Filename.']);
});
test('actual pinned Source FileID and Version preserve filename rules, zero labels and exact PHP int64 boundaries', () => {
    const root = resolve('test-fixtures/original-testcenter/source-workspace-results/native-resource-version-primitives');
    const manifest = JSON.parse(readFileSync(resolve(root, 'manifest.json'), 'utf8'));
    for (const [name, sha] of Object.entries(manifest.files))
        assert.equal(createHash('sha256').update(readFileSync(resolve(root, name))).digest('hex'), sha, name);
    const reference = JSON.parse(readFileSync(resolve(root, 'observations.json'), 'utf8'));
    assert.equal(reference.sourceCommit, 'eedae41840cbe90e5547c0211da818bdf620f5aa');
    assert.equal(reference.sourceFilesMatched, true);
    assert.equal(reference.readOnlyContainer, true);
    assert.equal(reference.references.length, 12);
    assert.equal(reference.versions.length, 15);
    for (const row of reference.references) {
        const actual = guessOriginalResourceName(row.input);
        assert.equal(actual.moduleId, row.guess.module, row.input);
        for (const key of ['major', 'minor', 'patch'] as const)
            assert.equal(actual[key].toString(), row.guess[key], row.input + ' ' + key);
        assert.equal(actual.label, row.guess.label, row.input);
        const normalized = normalizeWorkspacePlayerResourceId(row.input);
        if (row.input === '' || row.input === '0')
            assert.equal(normalized, null, 'Source XML caller ignores PHP-false player attributes.');
        else
            assert.equal(normalized!.replace(/[a-z]/g, letter => letter.toUpperCase()), row.id, row.input);
    }
    for (const row of reference.versions) {
        const actual = splitOriginalResourceVersion(row.input);
        for (const key of ['major', 'minor', 'patch'] as const)
            assert.equal(actual[key].toString(), row.parts[key], row.input + ' ' + key);
        assert.equal(actual.label, row.parts.label, row.input);
        assert.equal(actual.text, row.text ?? '', row.input);
    }
});

test('Verona 3.1 widgets identify their model with or without a schema URL', async () => {
  const {inspectOriginalHtmlResource} = await import('./original-resource-metadata.js');
  const metadata = {id: 'chemistry', type: 'WIDGET', model: 'MOLECULE_EDITOR', version: '1.2.0',
    specVersion: '1.0', metadataVersion: '3.1', name: [{lang: 'de', value: 'Molekül-Editor'}]};
  for (const extra of [{}, {$schema: 'https://example.org/pinned/schema.json'}]) {
    const html = '<script type="application/ld+json">' + JSON.stringify({...metadata, ...extra}) + '</script>';
    const result = inspectOriginalHtmlResource('chemistry-1.2.html', html);
    assert.deepEqual(result.errors, []);
    assert.equal(result.widgetModel, 'MOLECULE_EDITOR');
  }
});
