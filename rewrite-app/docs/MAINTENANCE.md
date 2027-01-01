# Where to change a rule

Paths below start in `rewrite-app/`. Use the existing public entry points so that a focused change stays local. Run commands from this directory after installing the locked dependencies with Node 22. Rebuild after changing TypeScript. The `:built` commands read existing build output.

## Trace a request

Start with the HTTP method and the path in `packages/contracts/src/api-routes.ts`. Look up the route constant in `apps/api/src/http/`. `apps/api/src/index.ts` owns the server lifecycle and the request outcome. `apps/api/src/http/dispatch.ts` orders the handlers and access checks. `http/original-routes.ts` adapts the IQB routes. `http/operator-routes.ts` and `http/participant-routes.ts` group the remaining application routes. Keep route-specific decisions in the owning handler. `http/request-body.ts` enforces byte limits, `http/request-failure.ts` maps errors, and `http/route-access.ts` enforces the shared access rules.

Startup settings and service construction live in `apps/api/src/api-runtime.ts`. Keep private settings out of public diagnostics. Storage setup and shutdown belong in `runtime-storage.ts`, request counts and timing in `runtime-metrics.ts`.

For example, `handleApplicationSettingsHttp` in `http/application-settings.ts` handles the settings read. It returns `true` after sending the response and `false` to let another handler match. Keep authentication, decoding, validation and the first visible error in their current order. When adding a parameterized route, check `http/route-patterns.ts` and `http/route-metrics.ts` so that a session ID or token never becomes a metric label.

Follow the service through `createFirstSliceServices` in `packages/application/src/index.ts`. Look for its implementation and nearby `.test.ts` file. Service contracts and repository types live in `packages/application/src/ports/`. Pass the operations a service uses. Keep concrete connections and transaction ownership inside the store.

## Choose a starting point

| Change | Open first | Keep covered |
|---|---|---|
| Group monitor status | `packages/contracts/src/monitor-super-state.ts` | Status priority, the time boundary, filtering and the native group monitor |
| Monitor data and exports | `packages/application/src/monitor-read.ts` and `monitor-rows.ts` | Workspace access, timer updates, ordering, filters and CSV |
| Testtakers monitor profile | `packages/application/src/xml/testtakers/monitor-profiles.ts` | Version gates, missing profile, duplicate definitions and the first reported error |
| Other XML diagnostics | `packages/application/src/xml/xml-source-validation.ts`, then `xml/unit.ts`, `xml/booklet/` or `xml/system-check.ts` | Document order and the original diagnostic location. Use `xml-validation.test.ts` for a check without a server |
| Local warning expiry | `packages/contracts/src/warning-hour.ts`, then `packages/application/src/native-app-config.ts` and `local-time.ts` | Missing and empty hours, invalid local dates, timezone transitions and the original precision of stored values |
| Database row decoding | `packages/store-shared/src/` and the calling adapter | Missing and null values, booleans, timestamps and JSON. Keep SQL, locks, retries and migrations in each driver |
| Operator state | `apps/web/src/app/rewrite-app-shell.persistence-fields.ts` and `rewrite-app-shell.storage.ts` | Defaults for old snapshots, excluded credentials, session changes and logout. New fields start out local |
| Reviews and entry links | `apps/web/src/app/participant-review-editor.ts`, `participant-review-actions.ts` and `runtime-entry-links.ts` | Ownership of a delayed response, editor state, link order and route selection |
| Operations, content and study monitor | `apps/web/src/app/admin-role-input.ts`, `source-document-preview.ts` and `study-monitor-responses.ts` | Role scope, document display and response formatting |
| Unit navigation, pause and pending saves | `apps/web/src/app/native-participant/test-controller/util/` under `unit-navigation.util.ts`, `timer-entry.util.ts` and `buffer-receipts.util.ts` | Keep subscriptions, request ordering and the active player in `services/test-controller.service.ts`. A closed buffer and a completed save are different events |
| Response part conflicts | `packages/contracts/src/participant-response-field-timestamps.ts` | Compare `packages/application/src/original-unit-record.ts` and `apps/web/src/app/native-participant/native-unit-restore.ts`. `keepStoredAnswerPart` retains a tie. `acceptUnitStateField` compares state fields against zero if missing. The server alone persists initial clocks |

## Trace an answer

Use `packages/application/src/reporting/unit-response.ts` for the native response parts, response type, state presence and legacy conversion. Both the participant read and reports use these projections. Never infer ownership from a response value. The native store records individual clocks and delivery receipts. The legacy format carries a serialized player response with a record timestamp. Keep those write paths distinct. When adding a field, cover the live read, state-only row, legacy value, both result exports and a new login. A missing history is different from an explicitly empty state.

The controller reports a changed unit via the existing journal before mounting the next player. The navigation listener subscribes before the close signal runs in a microtask. Saved barriers still allow pending callbacks their turn. Two consecutive position-only writes may send the second packet before the first receipt returns. The server requires the preceding delivery ID before applying it. If that delivery is missing, HTTP 425 keeps the second packet pending and retries wait for the predecessor. Mixed state, recovery and ordinary writes remain ordered. An ordinary state change still uses the buffer. For a length-delimited native position or Unit state packet, `nativeTestBodyReader` retains up to 8 KiB during authorization, subject to the applicable JSON or Unit progress limit. Response uploads and logs keep their existing readers. The route still authorizes the participant before parsing the packet, and the service verifies the owner before changing state. Test an immediate close separately from a navigation with a confirmed receipt. Closing before any bytes arrive cannot guarantee persistence.

## Trace a visible action

Start at `apps/web/src/app/app.routes.ts`, including lazy routes and bookmark guards.
The older URLs `/participant`, `/runtime`, `/workspace` and `/content` redirect to
`/native-start/dispatch`, `/native-start/starter` and (for both administrative URLs)
`/operator-start`. A class referenced in a test need not be the class used by that page.
Check the web build statistics and the actual browser route before retiring older code.

Build with `npm run build:core` and `npm run build:web -- --stats-json`. Set `UI_SMOKE_ARTIFACT_DIR` to a fresh directory, then run `node scripts/inspect-former-views.mjs`. The anonymous browser test follows four former paths, their destinations and direct or bookmarked sign-in. It checks the visible form, final URL and V8 coverage of the downloaded scripts against the matching build. Module membership in an executed chunk is not proof every class ran.

Participant entry keeps the controller module and its synchronous dependencies together. They used to arrive through the error dialog. Deferring them until the first booklet click affects `startMs` and `loginMs`. Check each timing separately with the [paired browser run](PAIRED-PERFORMANCE.md). The route inspection checks that only participant sign-in loads this code. The run injector, host view and booklet routes stay lazy. Only an authorized start may create a Test and a player. The error dialog obtains the existing controller instance from the active run.

For operations, start with `ops-diagnostics.ts` or `ops-access-matrix.ts`. The façade coordinates actions and exposes the current state. The view functions accept that state explicitly. For the older views, see `runtime-actions.ts`, `runtime-review.ts`, `content-actions.ts`, `workspace-actions.ts` and `study-monitor-participant.ts`. The player separates entry and unit navigation from the rest of the view.

The four former `*-view.facade.ts` files for runtime, participant, workspace and content were absent from the production build at `02ee7222`. Keep them pending review. The participant facade still supports older component sources and save tests. The others have direct consumers in `monitor-goto-selection.test.mjs`, `custom-text-value-reference.test.mjs` or `operator-run-links.test.mjs`. Check each test for an equivalent live-path replacement and confirm external use before proposing removal. The service worker still processes participant save messages independently of route redirects. Keep the public bookmarks and the worker storage format stable.

| Entry | Follow from the component to the decision | First check after building |
|---|---|---|
| Monitor sort | `native-monitor/group-monitor/test-session-manager/session-comparator.ts` chooses the column and the order within a login. `TestSessionManager.sortSessions` sorts the filtered array in place and owns selection. | `node --test --test-name-pattern='monitor sorts|Booklet-state values' scripts/native-monitor-lifecycle.test.mjs` |
| Group monitor, commands | `native-monitor/group-monitor/group-monitor.component.ts` loads a profile. Its template reads `hiddenControls` only after a successful load. | `node --test scripts/native-monitor-lifecycle.test.mjs`, then `npm run smoke:ui:monitor-profile-upload:built` |
| Test booklet, navigation | `native-participant/test-controller/util/unit-completeness.util.ts` decides which reasons block a move. `TestControllerService` retains navigation, time and save barriers. | `node --test --test-name-pattern='unit completeness' scripts/participant-controller-timer-reference.test.mjs` and `npm run smoke:ui:test-controller:built` |
| Active and terminal errors | `native-participant/native-run-runtime.service.ts` binds `NATIVE_ERROR_DIALOG_CONTROLLER` to the current controller. A terminal dialog reads only the handoff after the run has closed. | `node --test scripts/owned-error-routing.test.mjs` and `npm run smoke:ui:original-runtime-error-contract:built` |
| Importing a ZIP | `archive/zip-xml-validation.ts` owns error order. `archive/zip-reference-validation.ts` checks the complete graph. `archive/zip-entry-acceptance.ts` rechecks dependent documents after each exclusion. | `node --test scripts/zip-validation.test.mjs`, then the integration test matching `isolates invalid ZIP members` |
| Test booklet, pending input | Follow `native-unit-restore.ts` and `original-unit-record.ts` through the independent clocks. Confirm in response exports after a new login. | `node --test scripts/native-unit-restore.test.mjs`, then `npm run smoke:ui:native-answer-export:built` |
| Administration, warning | `original-application-settings-controller.ts` sends only edited fields. The compatible configuration endpoint also accepts wall-clock components through `native-app-config.ts`. | `node --test scripts/original-settings-controller.test.mjs` |
| Administration, login | `ops-view.component.ts` and `original-admin-login.component.ts` call `original-admin-sign-in.ts` through `ops-view.facade.ts`. `RewriteAppOpsService` owns the only session. The form stays busy through navigation and only credential errors belong in the form. | `node --test scripts/original-admin-login.test.mjs`, then `npm run smoke:ui:original-admin-login:built` |
| Stored units | `WorkspaceUnitReader` in `packages/application/src/ports/repository-contracts.ts` reads one workspace. Memory and file adapters use `readWorkspaceUnitCollection`. SQL adapters decode rows in `packages/store-shared/src/original-units.ts` inside their existing transactions. | `node --test scripts/original-attachment-response.test.mjs` and repeat with `FIRST_SLICE_STORE=postgres` on a disposable database. |
| Results, response export | `apps/api/src/http/route-patterns.ts` matches the five read-only downloads for metrics, access and dispatch. `result-exports.ts` reads group keys, `system-checks.ts` reads check IDs. See `packages/application/src/reporting/workspace-responses.ts` for projection and `scripts/result-export-routes.test.mjs` for HTTP behavior. | `npm run test:original-results:built` |

For changes to these paths, [compare complete builds in pairs](PAIRED-PERFORMANCE.md).
Keep both the original starting commit and the last verified commit as references.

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

### Answer recovery across browsers

After `npm run build`, point `FIRST_SLICE_POSTGRES_URL` at a disposable PostgreSQL database and set `UI_SMOKE_ARTIFACT_DIR` to a fresh directory. Install the three browsers from the pinned Playwright version. Run `npm run smoke:ui:native-answer-matrix:built` for both profiles on SQLite and PostgreSQL. Pass a browser and store to the script directly to repeat a subset. Also run the online close check for each store.

```sh
node scripts/smoke-native-answer-export.mjs --browser webkit --store sqlite --retry-on-close
node scripts/smoke-native-answer-export.mjs --browser webkit --store postgres --retry-on-close
```

`unsent` stops before dispatch. `sent` holds the first write above the API handler. WebKit can deliver a final retry after its page observer has stopped. The interruption cases cut WebKit transport before the edit or after the held attempt, respectively. The separate online check requires that retry to reach the real handler and compares the new value with the database, both exports and the player after a fresh login. WebKit can deliver writes from the old tab over a second after its context closes. Before either export the test drains pending handlers and requires a quiet interval after the last write (2 seconds on WebKit, 300 ms elsewhere). A write during the two exports or the independent database check fails the test. The interval is a test observation bound. It does not change application timeouts or guarantee delivery of unconfirmed edits. See each fixture's `result.json` for the local journal and observed browser acknowledgements. A completed server write alone does not establish that the client saw the reply.

For `untouched` the browser can close before even the first automatic state update. Record `firstStored` separately. An absent unit requires an existing test number, no confirmed state or response on that unit, no exported row, no edited value and a blank reopened field. When the unit exists, compare every stored part with both exports, including automatic data on an untouched unit. The missing-row and duplicate controls run with `node --test scripts/native-answer-snapshot.test.mjs`.

Before integration run the [application regression plan](APPLICATION-PARITY.md), the [paired study](IQB-STUDY-COMPARISON.md) and the project CI checks on a clean build. Preserve the existing case names, assertions and evidence markers. When investigating a mismatch, use unchanged inputs on the preceding verified revision and on the candidate. Keep both logs.
