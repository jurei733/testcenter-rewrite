import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Each fixture owns its browser, API and database. A failed child must stop
// the suite even if earlier Players already produced successful reports.
function run(name, ...args) {
  const entry = fileURLToPath(new URL('./smoke-' + name + '.mjs', import.meta.url));
  execFileSync(process.execPath, [entry, ...args], { stdio: 'inherit' });
}

for (const major of [2, 3, 4, 5, 6]) run('native-simple-players', '--api-' + major);
run('native-publisher-players');
run('ib-player');
run('native-official-eva');
run('native-official-eva', '--altered-player');
for (const release of ['--testbed', '--release-3.0', '--release-3.1']) run('native-official-dan', release);
