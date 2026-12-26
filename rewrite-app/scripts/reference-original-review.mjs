import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright';
import {captureReviewStates} from './review-visual-states.mjs';
import {verifyOriginalBuild} from './original-browser-reference.mjs';
// Render the unmodified upstream frontend against owned API fixtures only.
// This proves UI states, not upstream backend behavior or authorization.
assert.ok(process.env.ORIGINAL_REVIEW_REFERENCE_ROOT, 'Set ORIGINAL_REVIEW_REFERENCE_ROOT to the built current Original browser assets');
const root = resolve(process.env.ORIGINAL_REVIEW_REFERENCE_ROOT);
const compare = process.argv[2] === '--compare-rewrite';
assert.equal(process.argv.length, compare ? 3 : 2);
const artifacts = resolve(process.env.UI_SMOKE_ARTIFACT_DIR || '.data/original-review-reference');
if (compare) await verifyOriginalBuild(root);
await mkdir(artifacts, { recursive: true });
const { localDemoSourcePackage } = await import('../apps/api/dist/apps/api/src/local-demo-bootstrap.js');
const demo = JSON.parse(localDemoSourcePackage.sourceDocument);
const player = demo.playerEntries[0].html;
const xml = '<Booklet><Metadata><Id>owned-review</Id><Label>Review Testheft</Label></Metadata><BookletConfig><Config key="toolbar_show_unit_list">FALSE</Config><Config key="toolbar_show_fullscreen_button">FALSE</Config><Config key="toolbar_show_reload_button">FALSE</Config><Config key="navbar_unit_label">HIDDEN</Config><Config key="navbar_page_label">HIDDEN</Config></BookletConfig><Units><Unit id="unit-intro" label="Review Aufgabe"/></Units></Booklet>';
const server = createServer(async (req, res) => { try {
    let path = new URL(req.url, 'http://localhost').pathname;
    let file = resolve(root, '.' + path);
    if (!extname(path))
        file = resolve(root, 'index.html');
    const bytes = await readFile(file);
    res.setHeader('content-type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' })[extname(file)] || 'application/octet-stream');
    res.end(bytes);
}
catch {
    res.statusCode = 404;
    res.end();
} });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(compare ? {
    channel: process.env.UI_SMOKE_BROWSER_CHANNEL?.trim() || undefined,
    headless: process.env.CI === 'true' && process.env.UI_SMOKE_HEADFUL !== 'true'
} : {});
const errors = [];
const metrics = {};
try {
    for (const theme of ['Primar', 'Sekundar', 'Erwachsene'])
        for (const width of [1280, 390]) {
            const context = await browser.newContext({ viewport: { width, height: width === 1280 ? 720 : 844 }, locale: 'de-DE' });
            const page = await context.newPage();
            page.on('pageerror', e => errors.push(String(e)));
            const auth = { token: 'owned-reference-participant', displayName: 'Review Person', loginName: 'review-synthetic', groupLabel: 'Review Gruppe', customTexts: {}, flags: [], claims: { test: [{ id: 'owned-review', label: 'Review Testheft', workspaceId: '1', description: '', type: 'test', flags: {} }] }, groupToken: 'owned-reference-group', viewSettings: { theme } };
            let reviews = [];
            await page.route(`${base}/api/**`, async (route) => {
                const req = route.request(), path = new URL(req.url()).pathname;
                let body;
                if (path === '/api/system/config')
                    body = { version: '19.0.0', customTexts: {}, appConfig: { themeName: theme }, veronaPlayerApiVersionMin: 2, veronaPlayerApiVersionMax: 6, iqbStandardResponseTypeMin: 1, iqbStandardResponseTypeMax: 5, xmlSchemaVersions: {}, bruteForceProtection: [], broadcastingServiceUri: '', fileServiceUri: '', passwordMinLength: 0, passwordPattern: '' };
                else if (path === '/api/sys-check-mode')
                    body = false;
                else if (path === '/api/session/login' || path === '/api/session')
                    body = auth;
                else if (path === '/api/test')
                    body = 1;
                else if (path === '/api/test/1')
                    body = { xml, mode: 'run-trial', laststate: {}, resources: { 'UNIT-INTRO': { usesPlayer: ['owned-player.html'] } }, firstStart: false, workspaceId: 1, presetBookletStates: {} };
                else if (path.startsWith('/api/test/1/unit/unit-intro/alias/'))
                    body = { state: {}, dataParts: {}, unitResponseType: 'owned', definition: demo.bookletEntries[0].unitEntries[0].unitDefinition, definitionType: 'application/vnd.testcenter.demo+json' };
                else if (path.includes('/file/'))
                    return route.fulfill({ status: 200, contentType: 'text/html', body: player });
                else if (path === '/api/test/1/unit/unit-intro/review' && req.method() === 'PUT') {
                    const value = req.postDataJSON();
                    assert.equal(value.entry, 'Eigener synthetischer Kommentar');
                    assert.equal(value.reviewer, 'Review Person');
                    assert.equal(value.categories, 'tech');
                    assert.equal(value.priority, 1);
                    reviews = [{...value, id:1, unit_name:'unit-intro', test_id:1, person_id:1,
                        reviewtime:'2026-10-08T00:00:00Z'}];
                    body = {};
                }
                else if (path.endsWith('/reviews'))
                    body = path.includes('/unit/') ? reviews : [];
                else if (req.method() !== 'GET')
                    body = {};
                else if (path.includes('assets') || path.includes('commands'))
                    body = [];
                else if (path === '/api/asset-assignments')
                    body = {};
                else {
                    console.log('UNHANDLED', req.method(), path);
                    body = {};
                }
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
            });
            await page.goto(base + '/r/login');
            await page.locator('input').first().fill('review-synthetic');
            await page.getByRole('button', { name: 'Weiter', exact: true }).click();
            await captureReviewStates({page, theme, width, metrics, artifacts});
            await context.close();
        }
    await writeFile(artifacts + '/metrics.json', JSON.stringify({ metrics, errors }, null, 2));
    console.log('REFERENCE_COMPLETE', Object.keys(metrics).length, errors);
}
finally {
    await browser.close();
    await new Promise(r => server.close(r));
}
if (compare) {
    await verifyOriginalBuild(root);
    const {compareNativeReview} = await import('./native-review-visual.mjs');
    assert.deepEqual(errors, []);
    await compareNativeReview({metrics, artifacts, demo, xml});
}
