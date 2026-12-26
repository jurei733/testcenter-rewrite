// Read the release tests as data. Never load a Cypress plugin or run code
// from the supplied directory. The digests cover paths as well as file bytes.
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import ts from 'typescript';
import {applicationTargets} from './application-parity-targets.mjs';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const targets = new Set(applicationTargets.map(([id]) => id));

const releases = {
  '19.0.0': {
    commit:'c35cff81383949b4664e0fdffa3ba1154d144d9d',
    digest:'bedb786bd90e7696e9c6a0e10a13c48e100311fe3be7683fe6038ec7262a303e',
    files:49, declarations:321, cases:420, skipped:101
  },
  '19.2.0': {
    commit:'1f3a866639a9d6cf0d52a767c85892692e546f4a',
    digest:'c9217135bcbdd244e728e0121312bb71e886dda859d8aa39642cb94a273e0c42',
    files:54, declarations:343, cases:442, skipped:143
  }
};

// Target references describe the relevant product behaviour. They do not
// grant a passing result, even if the corresponding Rewrite suite passed.
const booklet = {
  'ask-for-fullscreen':39, browserBehaviour:22, 'force-presentation-complete':29,
  'force-response-complete':30, header_content:38, header_hidden:38, lock_test_on_termination:41,
  navbar_backward_button:35, navbar_forward_button:35, navbar_page_controls_hidden:34,
  navbar_page_label:34, navbar_unit_controls_hidden:35, navbar_unit_label:35,
  restore_current_page_on_return:26, silent_mode:42, toolbar_show_fullscreen_button:39,
  toolbar_show_reload_button:25, toolbar_show_time_left:27, toolbar_show_unit_list:36,
  toolbar_show_unit_title:37, toolbar_unit_label:37
};

const fixed = {
  'Session-Management/time-limited-access':[7],
  'Session-Management/testtakers-content':[58,65],
  'Test-Controller/custom-texts':[10],
  'Test-Controller/leave-block-restriction':[31],
  'Test-Controller/regression-test-last-unit-state':[23,24],
  'Test-Controller/widget_calc':[20,23],
  'Test-Controller/widget_mol':[20,23],
  'Test-Controller/widget_per':[20,23],
  'Workspace-Admin/misc':[102],
  'Load-Player/aspect':[20],
  'Load-Player/speed':[20,27],
  'study-monitor':[18,53]
};

// File-local declaration order is stable inside the pinned releases.
const byIndex = {
  'Group-Monitor/monitor-functionality': [17,43,48,49,50,51,52],
  'Group-Monitor/testtaker-behavior': [43,48,49,50,51,52],
  'Session-Management/login-possibilities': [2,2,3,1,1,4,4,4,[1,4]],
  'Super-Admin/settings':[106,105,105],
  'Super-Admin/user-management':[98,98,101,101,100,100,102,102,98],
  'Super-Admin/workspace-management':[99,99,100,100,99,99],
  'Sys-Check/sys-check':[87,89,[88,91,92,93,94,95],[93,95],90,87],
  'Workspace-Admin/results':[67,68,71],
  'Workspace-Admin/files':[61,62,[62,63],62,59,64,60,[56,63],[56,59],[57,63],[58,63],
    [57,64],[57,65],57,57,65,65]
};

function related(file, title, index, version) {
  const name = title.at(-1);
  if (file.startsWith('Booklet-Config/')) return [booklet[file.split('/')[1]]];
  if (Object.hasOwn(fixed, file)) return fixed[file];
  if (Object.hasOwn(byIndex, file)) return [byIndex[file][index]].flat();
  switch (file) {
    case 'Session-Management/login-sink':
      return [[97],[2],[8]][index] ?? [];
    case 'Session-Management/hot-restart-mode':
    case 'Session-Management/hot-return-mode': {
      const mode = file.includes('restart') ? 13 : 12;
      if (name.includes('response')) return [mode,67];
      return name.includes('continue') ? [mode,6] : [mode];
    }
    case 'Group-Monitor/profiles-and-filter':
      return [44, version === '19.0.0' ? [17,46,47,45,46,47,45,45][index]
        : [17,46,47,45,17,46,47,45,45][index]];
    case 'Load-Player/stars':
      return [20, [14,11,12][index]];
    case 'Test-Controller/adaptivity':
      return name.includes('state selection') ? [32,33] : [32];
    case 'Test-Controller/nav-restriction-bklt-config':
    case 'Test-Controller/nav-restriction-testlet':
      return [name.includes('presentation') ? 29 : null, name.includes('response') ? 30 : null].filter(Boolean);
    case 'Test-Controller/hot-restart':
    case 'Test-Controller/hot-return': {
      const mode = file.endsWith('restart') ? 13 : 12;
      if (name.includes('response')) return name.includes('logs') ? [mode,67,68] : [mode,67];
      if (name.includes('password') || name.includes('incorrect')) return [mode,28];
      if (name.includes('Complete') || name.includes('last answer')) return [mode,23];
      if (name.includes('block')) return [mode,27,31];
      return [mode,22];
    }
    case 'Test-Controller/time-restrictions':
      return name.includes('check leave') ? [27,31] : [27];
    case 'Test-Controller/demo':
      return name.includes('code word') ? [11,28] : name.includes('presentation/response') ? [11,29,30] : [11];
    case 'Test-Controller/review':
      if (name.includes('booklet comment')) return [14,73,75];
      if (name.includes('unit comment')) return [14,73,74];
      if (name.includes('comment in response')) return [14,69,77];
      if (name.includes('comment')) return [14,73,76];
      if (name.includes('code word')) return [14,28];
      return name.includes('presentation/response') ? [14,29,30] : [14];
    default: throw Error('Unmapped spec ' + file);
  }
}

export function parseSpec(file, source, version) {
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  if (ast.parseDiagnostics.length) throw Error('Unreadable TypeScript in ' + file);
  const stem = file.slice(0, -'.cy.ts'.length);
  const scenarios = [];
  let declarations = 0;
  let unitCount;
  function visit(node, parents = [], skipped = false) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'TOTAL_UNITS' &&
        node.initializer && ts.isNumericLiteral(node.initializer)) unitCount = Number(node.initializer.text);
    if (ts.isCallExpression(node)) {
      const call = node.expression.getText(ast);
      if (/^(describe|context|it|specify)\.only$/.test(call)) throw Error('Focused spec ' + file);
      const match = /^(describe|context|it|specify)(\.skip)?$/.exec(call);
      if (match) {
        const label = node.arguments[0];
        if (!label) throw Error('Missing scenario title in ' + file);
        const literal = ts.isStringLiteralLike(label);
        const name = literal ? label.text : label.getText(ast);
        const disabled = skipped || Boolean(match[2]);
        if (match[1] === 'describe' || match[1] === 'context') {
          return ts.forEachChild(node, child => visit(child, [...parents, name], disabled));
        }
        const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
        const id = version.slice(0, -2) + '/' + stem + ':' + line;
        const refs = related(stem, [...parents, name], declarations++, version)
          .map(number => 'P' + String(number).padStart(3, '0'));
        if (!refs.length || refs.some(ref => !targets.has(ref))) throw Error('Unmapped case ' + id);
        const stars = stem === 'Load-Player/stars' && name === 'id';
        const speed = stem === 'Load-Player/speed' && name === "'speed-' + id";
        if (!literal && !((stars && unitCount === 28) || (speed && unitCount === 7))) {
          throw Error('Unexpected computed title or repeat count at ' + id);
        }
        const sha = sha256(node.getText(ast));
        for (let ordinal = 1; ordinal <= (literal ? 1 : unitCount); ordinal++) {
          const leaf = literal ? name : (stars ? 'unit-' : 'speed-unit-') + ordinal;
          scenarios.push({key:id + (literal ? '' : ':' + ordinal), file, line, ordinal,
            title:[...parents, leaf], sha, skipped:disabled, targets:refs});
        }
        return;
      }
    }
    ts.forEachChild(node, child => visit(child, parents, skipped));
  }
  visit(ast);
  return {declarations, scenarios};
}

export async function collectInventory(version, checkout) {
  if (!Object.hasOwn(releases, version)) throw Error('Expected IQB release 19.0.0 or 19.2.0');
  if (!checkout) throw Error('Expected an IQB source directory');
  const pin = releases[version];
  const base = join(resolve(checkout), 'e2e', 'src', 'e2e');
  const files = (await readdir(base, {recursive:true})).filter(file => file.endsWith('.cy.ts'))
    .map(file => file.replaceAll('\\', '/')).sort();
  const sources = new Map();
  for (const file of files) sources.set(file, await readFile(join(base, file)));
  const digest = sha256(Array.from(sources, ([file, bytes]) =>
    sha256(bytes) + '  ' + file + '\n').join(''));
  if (digest !== pin.digest) throw Error('IQB spec set does not match ' + version + ' (received ' + digest + ')');
  let declarations = 0;
  const scenarios = [];
  for (const [file, bytes] of sources) {
    const result = parseSpec(file, bytes.toString('utf8'), version);
    declarations += result.declarations;
    scenarios.push(...result.scenarios);
  }
  if (files.length !== pin.files || declarations !== pin.declarations || scenarios.length !== pin.cases ||
      scenarios.filter(row => row.skipped).length !== pin.skipped ||
      new Set(scenarios.map(row => row.key)).size !== scenarios.length) throw Error('Incomplete mapping for ' + version);
  return {version, source:{...pin}, scenarios};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inventory = await collectInventory(process.argv[2], process.argv[3]);
  console.log(JSON.stringify(inventory, null, 2));
}
