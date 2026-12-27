import {runNativeParticipantSmoke} from './smoke-native-participant.mjs';
import {resolve} from 'node:path';
// Playwright's headless shell disables Background Sync. This diagnostic needs
// the full browser to schedule an actual retry after stopping the worker.
process.env.UI_SMOKE_BROWSER_CHANNEL ||= 'chromium';
await runNativeParticipantSmoke(resolve(process.env.UI_SMOKE_ARTIFACT_DIR||'.data/native-worker-restart-smoke'),{workerRestartOnly:true});
