// One process per build. Resolve the production code from *that build*, not the driver.
import {once} from 'node:events';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {monitorEventLoopDelay, performance} from 'node:perf_hooks';

const entry = pathToFileURL(resolve('apps/api/dist/apps/api/src/index.js'));
const {createProductionApiServer} = await import(entry.href);
const server = await createProductionApiServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const loop = monitorEventLoopDelay({resolution: 10});
loop.enable();
process.on('message', message => {
  if (message === 'snapshot') {
    const {user, system} = process.cpuUsage();
    process.send({cpuMs: (user + system) / 1000, busyMs: performance.eventLoopUtilization().active,
      peakKiB: process.resourceUsage().maxRSS, loopSamples: loop.count,
      loopP99Ms: loop.count ? loop.percentile(99) / 1e6 : 0, loopMaxMs: loop.max / 1e6});
    loop.reset();
  }
});
process.on('disconnect', () => server.close(() => process.exit(0)));
process.send({port: server.address().port});
