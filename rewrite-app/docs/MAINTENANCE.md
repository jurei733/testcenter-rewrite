# Where to change a rule

Paths below start in `rewrite-app/`. Use the existing public entry points so that a focused change stays local. Run commands from this directory after installing the locked dependencies with Node 22. Rebuild after changing TypeScript. The `:built` commands read existing build output.

## Trace a request

Start with the HTTP method and the path in `packages/contracts/src/api-routes.ts`. Look up the route constant in `apps/api/src/http/`. The order of the calls in `apps/api/src/index.ts` determines which handler gets the first chance to reply.

For example, `handleApplicationSettingsHttp` in `http/application-settings.ts` handles the settings read. It returns `true` after sending the response and `false` to let another handler match. Keep authentication, decoding, validation and the first visible error in their current order. When adding a parameterized route, check `http/route-patterns.ts` and `http/route-metrics.ts` so that a session ID or token never becomes a metric label.

Follow the service through `createFirstSliceServices` in `packages/application/src/index.ts`. Look for its implementation and nearby `.test.ts` file. Service contracts and repository types live in `packages/application/src/ports/`. Pass the operations a service uses. Keep concrete connections and transaction ownership inside the store.

## Choose a starting point

| Change | Open first | Keep covered |
|---|---|---|
| Group monitor status | `packages/contracts/src/monitor-super-state.ts` | Status priority, the time boundary, filtering and the native group monitor |
| Monitor data and exports | `packages/application/src/monitor-read.ts` and `monitor-rows.ts` | Workspace access, timer updates, ordering, filters and CSV |
| Testtakers monitor profile | `packages/application/src/xml/testtakers/monitor-profiles.ts` | Version gates, missing profile, duplicate definitions and the first reported error |
| Other XML diagnostics | `packages/application/src/xml/xml-source-validation.ts`, then `xml/unit.ts`, `xml/booklet/` or `xml/system-check.ts` | Document order and the original diagnostic location. Use `xml-validation.test.ts` for a check without a server |
| Local warning expiry | `packages/application/src/native-app-config.ts` and `local-time.ts` | Missing and empty hours, invalid local dates, timezone transitions and the original precision of stored values |
| Database row decoding | `packages/store-shared/src/` and the calling adapter | Missing and null values, booleans, timestamps and JSON. Keep SQL, locks, retries and migrations in each driver |
| Operator state | `apps/web/src/app/rewrite-app-shell.persistence-fields.ts` and `rewrite-app-shell.storage.ts` | Defaults for old snapshots, excluded credentials, session changes and logout. New fields start out local |
| Reviews and entry links | `apps/web/src/app/participant-review-editor.ts`, `participant-review-actions.ts` and `runtime-entry-links.ts` | Ownership of a delayed response, editor state, link order and route selection |
| Operations, content and study monitor | `apps/web/src/app/admin-role-input.ts`, `source-document-preview.ts` and `study-monitor-responses.ts` | Role scope, document display and response formatting |
| Unit navigation, pause and pending saves | `apps/web/src/app/native-participant/test-controller/util/` under `unit-navigation.util.ts`, `timer-entry.util.ts` and `buffer-receipts.util.ts` | Keep subscriptions, request ordering and the active player in `services/test-controller.service.ts`. A closed buffer and a completed save are different events |
| Response part conflicts | `packages/contracts/src/participant-response-field-timestamps.ts` | Compare `packages/application/src/original-unit-record.ts` and `apps/web/src/app/native-participant/native-unit-restore.ts`. A stored part wins a tie. State fields have a separate clock |

## Test a small change

```sh
npm run ci:focus -- --list
npm run build
node --test --test-name-pattern='unit definitions' packages/application/dist/packages/application/src/xml-validation.test.js
node --test packages/application/dist/packages/application/src/monitor-read.test.js
node --test --test-name-pattern='monitor commands stay hidden' scripts/native-monitor-lifecycle.test.mjs
node --test scripts/shell-lifecycle.test.mjs scripts/operator-run-links.test.mjs
node --test scripts/participant-controller-timer-reference.test.mjs scripts/native-unit-restore.test.mjs
```

Choose the relevant line. Confirm that a name filter ran the intended test. A zero exit status alone can also mean that it matched nothing.

`apps/api/src/integration.test.ts` owns registration order, server lifetime and shared setup. Search for the existing test title there, then follow the imported function into `apps/api/src/integration/`. Booklet inputs and checks live under `integration/booklets/`. Preserve repetitions, case order and separate legacy and original modes when moving a test.

```sh
node --test --test-concurrency=1 --test-name-pattern='original Testcenter compatibility corpus imports the real Aspect player' apps/api/dist/apps/api/src/integration.test.js
npm run test:integration:memory:built
```

Use a fresh shell with no store overrides for the in-memory example. The SQL integration scripts need disposable databases. Follow the [integration test matrix](../README.md#integration-test-matrix) for isolation and prerequisites.

For controller input, start with `scripts/controller-player-input.test.mjs`. For attachments, start with `scripts/smoke-native-attachment-manager.mjs` and `scripts/run-attachment-camera-smoke.mjs`. Keep both camera directions in the verification run.

Before integration run the [application regression plan](APPLICATION-PARITY.md), the [paired study](IQB-STUDY-COMPARISON.md) and the project CI checks on a clean build. Preserve the existing case names, assertions and evidence markers. When investigating a mismatch, use unchanged inputs on the preceding verified revision and on the candidate. Keep both logs.
