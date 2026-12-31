# IQB clients and the Rewrite API

Use the published IQB 19.2.0 contract for integrations targeting that release.
Keep 19.0.0 as a separately tested profile. The two profiles share the Rewrite
services, data and transaction boundaries. A second PHP writer would have to
coordinate page ownership, field clocks, delivery receipts and workspace scope
with every storage adapter.

## Choose the contract by client

| Consumer | Contract | What to verify |
|---|---|---|
| Existing IQB tools | Public native routes and `AuthToken`. Use the export for the selected tag. | Check the selected report rows and their order. A successful response to an old write can leave the stored value unchanged. |
| IQB client with later session fields | Negotiate `X-Testcenter-Client-Version: 19.2+` on participant session requests. | The participant response includes `loginMode` only on request. The admin representation can include a null mode. |
| 19.2 monitor | Set `FIRST_SLICE_ORIGINAL_UI_VERSION=19.2` on the server for this profile. | The setting controls monitor identity fields, profile behavior and connection timing. With the version unset the client header can select newer monitor fields. Check both snapshots and WebSocket frames. |
| Rewrite participant | Native routes with the state, unit and page protocols below. | Keep the local journal and verify acknowledgments, reload and exports. A stock IQB server cannot provide these receipts. |
| Rewrite management | `/api/v1` with the corresponding credentials, including Bearer tokens for protected administration. | Keep explicit group selections, workspace filtering, archive generation and read-only access. |

The upstream snapshot `916041cf` omits `baseUrl` from the system configuration
schema and adds an optional nullable `loginMode` to the session. Both tags
still document `baseUrl`. Keep the release export pinned. A comparison against
a branch cannot change the published contract.

## Routing

* The site's `/` serves the web application. Preserve `/api/` for the native
  version response and preserve `/api/v1/…` for the Rewrite. For an IQB client
  using `/api/…`, strip the prefix on the remaining native routes, for example
  `/api/session/login` to `/session/login`. Keep the HTTP method, request body,
  path encoding, query and access headers. System aliases alone do not proxy
  all IQB routes. Set `FIRST_SLICE_PUBLIC_NATIVE_API_BASE_URL` to the actual
  public API origin and prefix if the native caller uses a reverse proxy.
* Where the client expects `/bs/public/ws`, proxy the upgrade to `/ws` on the
  enabled native WebSocket service. Preserve the subscription ticket, public
  host and origin. A successful HTTP snapshot alone does not establish a subscription.
* `/list/routes` describes the public catalogue. Broadcast cleanup stays
  internal. Do not expose a `/flush-broadcasting-service` route through the proxy.
* Keep the authenticated report selection extensions separate from the tag's
  GET requests. The five selected `/api/v1` result downloads accept read-only
  POST with `groupKeys` or, for system checks, `checkIds`. They keep the GET
  download type and name. The owner is `http/route-patterns.ts` under `apps/api/src`.
  Data and permissions stay scoped to the current tenant and workspace even
  when two studies reuse the same group name. Anonymous system check keys
  stay redacted in admin JSON.

## Saving and disconnects

1. Read `GET /test/{id}` with `X-Native-State-Protocol: 1` and
   `X-Native-Connection-Page: 1`. Keep the returned `X-Native-State-Base` and
   page receipt with this tab. The server issues a new receipt on a new opening.
2. Request `X-Native-Unit-Protocol: 1` on unit reads. Compare `nativeClocks`
   separately for individual answer parts and state fields when recovering.
   Equal clocks preserve the stored value. A first state clock starts at zero.
   A first answer part can use a signed timestamp.
3. Send `AuthToken` and the current `X-Native-Connection-Page` with
   `POST /test/{id}/connection-lost`. In a saving 19.2 run, a missing token
   gives 401 and an absent page receipt with a valid token gives 400.
   A retired tab gets 200 without changing the new tab's connection.
   The current receipt records `LOST`. Poll with the new page receipt
   after reopening and verify `POLLING` in both the monitor and the log.
4. An unmodified client sending an anonymous beacon may therefore have fewer
   connection log entries. Adapt that caller if these entries are required.
   A proxy cannot safely manufacture page ownership. Do not infer a successful
   save from navigation or a connection event.

## Reproduce the checks

After `npm ci` and `npm run build`, use clean local IQB checkouts.
The optional third directory is checked by specification digest and remains
excluded from the release exporter. No code from those directories is executed
by the offline verification.

```sh
node scripts/verify-original-openapi.mjs /path/to/19.0.0 /path/to/19.2.0 /path/to/916041cf
node --test scripts/export-original-openapi.test.mjs scripts/result-export-routes.test.mjs
node --test scripts/native-websocket.test.mjs scripts/native-unit-restore.test.mjs
npm run smoke:ui:participant-presence:built
```

For an isolated IQB server at `916041cf`, use the same local-only setup and
password variables as in the paired sample study. The PHP server still
advertises 19.2.0. Verify the source revision separately and supply the
unmodified 19.2.0 sample archive. Set the Rewrite UI profile to 19.2.

```sh
node scripts/compare-iqb-snapshot.mjs --disposable --source "$IQB192" --version 19.2.0 \
  --reference "$SNAPSHOT_API" --rewrite "$REWRITE_API"
```

This creates two new sample workspaces per installation. The first run
requires the six known missing `loginMode` fields and checks every other
compared field. The second sends the client header on Rewrite session calls
and requires equality at all 150 steps. This check is separate from the
released 19.0 and 19.2 comparisons. It does not convert an unmodified IQB
browser into a client with page receipts.

Use the [paired sample study](IQB-STUDY-COMPARISON.md) for running servers
and [paired performance tests](PAIRED-PERFORMANCE.md) for runtime comparisons.
The specification check covers methods and route templates, including known
catalogue-only entries. It cannot certify every request or every external client.
