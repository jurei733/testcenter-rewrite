# Paired performance checks

Use this before and after refactoring a running path. Use the same driver for both checkouts. Build from two clean worktrees with the pinned Node version, `npm ci` and `npm run build`. Use the default schema cache. Install the pinned Chromium with Playwright, start local Docker and provide a clean IQB 19.2.0 sample directory through its checkout root. The fixture reader verifies the upstream file hashes.

Run in `rewrite-app` on an otherwise idle machine. Use a fresh private output directory outside both checkouts. The lab accepts no remote credentials or server addresses. It starts two processes, each serving its own browser build on loopback, and creates two databases on one temporary PostgreSQL 16 container. Keep at least 3 GB of Docker memory available for the database and data files alone.

```sh
# First compare the same build with itself. Repeat against the preceding
# accepted change and against the fixed starting commit.
npm run performance:compare -- --iqb "$IQB192" --reference "$BEFORE" --candidate "$BEFORE" --out "$RESULTS/control"
npm run performance:compare -- --iqb "$IQB192" --reference "$BEFORE" --candidate "$AFTER" --out "$RESULTS/comparison"
```

`BEFORE` and `AFTER` point at built `rewrite-app` directories. The command records the driver digest, Git and build identities, runtime and Docker versions and resources, web chunk sizes, sample and archive hashes, raw pairs including warmups, content checks and statistics. It rechecks driver and build identities on completion. Use a fresh installation and build to exclude stale compiler output. Never compare a series run under concurrent test load against a quiet reference.

## Workload

- Both sizes use the original 11 samples. The large import adds 130 files to the same workspace. The measured large upload excludes staging the first 11. `ms` goes through the first catalog response. `uploadMs` and `catalogMs` separate the two requests. Outside that interval the lab checks the report, file order, every downloaded file against its input bytes and all three sample booklet starts. It requests a unit definition with the player protocol header, then verifies workspace removal.
- Each HTTP or browser session owns a different code. The HTTP flow includes a second write and read-back. The browser uses the actual player, waits for confirmation, visits the next unit and returns. New logins and both CSV and JSON must agree with the confirmed values. The default serial-only run (`--groups 0`) has 26 HTTP and 14 browser targets including warmups.
- JSON and CSV runs use the deterministic HTTP population before the browser sessions, both directly and after loading the overview. For the same answers `/api/v1` GET and read-only POST must produce identical bytes within a build. Independent databases issue different session IDs. Read the session and test run for each participant independently via PostgreSQL or the roster API. Check the owning code, run, booklet, unit, part, field, status and value before comparing normalized records. The HTTP monitor requires a unique combination of group, login, code, suffix and booklet. It compares all row fields except the local person and test IDs and timestamp. After both timed requests, `monitor-<size>-pair-<index>.json` retains the ordered reference rows and field differences, including missing or extra rows. Negative indices identify warmups. The browser monitor comparison checks identity fields and the row order after the descending, clear and ascending header clicks. Clearing leaves the last order intact.
- Each group contributes one observation. Server CPU, event loop active time, sampled loop delay (10 ms timer, zero samples when too short), process peak RSS and SQL execution time, call and row deltas are diagnostic. SQL includes concurrent work in the same private database. Individual client timings are in `pairs.jsonl`. Browser bytes refer to the top-level performance timeline. For browser groups, `ms` ends at the slowest observed interaction (`sessionMs`). The driver waits for the final position receipt before closing each context. SQL and process diagnostics include teardown. Do not mix group durations from older drivers with this definition. The separate immediate-close test never waits for the receipt.
- A fresh context measures cold loading to login readiness. `loginMs` runs from password submission through entering a code and opening the player. `startMs` starts at the booklet click. Navigation within a session retains its cache. `queueMs` is the interval from the player input to the matching PUT request, including the configured buffering delay. `saveMs` continues through confirmation. `blockedMs` sums top-level long task time in excess of 50 ms per task. Check unit reads, response PUT counts, requests and bytes separately.

## Recheck concurrent writes

```sh
node scripts/performance/paired-writes.mjs --iqb "$IQB192" --reference "$BEFORE" --candidate "$AFTER" --out "$RESULTS/writes" --pairs 50 --size 11
```

Run again with reversed builds in a fresh directory. Include a same-build control. Each block creates two databases, verifies the same files, initializes two participants per database and vacuums both. Every paired observation writes new answers concurrently for both codes with unique delivery IDs. Verify every value by reading it back. Check the final export and both participants after signing in again. The test measures repeated writes for the same two sessions, excluding login, player debounce, navigation and verification. Use full browser sessions to assess perceived wait time. The 141-file variant uses the same primary booklet with additional workspace content.

Compare `putMs` (slower request), `ms` (group), `sqlExecMs` (sum of PostgreSQL statement execution times), `calls` and `rows`. SQL time may overlap across sessions. Report the two warmup pairs separately. When pooling blocks, put the same build on the same side, check block effects and retain both build hashes. A single block of 50 pairs is insufficient for a p90 verdict.

## Selection and interpretation

Defaults are `--http 24 --reports 12 --web 12 --imports 6 --groups 3` for each of 11 and 141. Use `--size 11` or `--size 141` for one. Zero disables a series. `--monitor-web` defaults to the smaller of `--web` and `--reports`. Reports and the monitor browser check need a non-empty `--http` population. Parallel widths are 1, 2, 4 and 8 for HTTP and 1, 2 and 4 for browser sessions. For long runs split by `--group http-8`, `--group browser-4`, etc. Each workspace has at most 900 three-digit codes. Keep all options identical within a comparison.

```sh
# Example follow-up for export variance at a fixed population
npm run performance:compare -- --iqb "$IQB192" --reference "$BEFORE" --candidate "$AFTER" --out "$RESULTS/export" \
  --size 11 --http 24 --reports 100 --web 0 --imports 0 --groups 0
```

For long import series `--stored-bytes` still downloads every file during initial setup. For each additional import it checks every file against the SHA-256 digest of the bytes committed to PostgreSQL using an independent connection. This fixture stores its individual source documents as base64 data URLs. Missing, duplicate or unrecognized files fail the check. The HTTP catalog, report and booklet checks still run for each archive. Use the same verification mode on both sides and across repetitions.

Retain failed attempts. A successful process exit by default means completed data collection and successful functional assertions. `review.json` lists timed measurements that need more evidence. Set `REQUIRE_PERFORMANCE_EVIDENCE=true` for a nonzero exit on any unresolved timing in the selected scenarios. Never use a selection as proof of the complete matrix.

The first two pairs (one for import) warm the systems. Alternating balanced blocks reduce order bias. In `summary.json` each time series has the two medians and the paired median relative loss. The tail compares the ratio of 90th percentiles. Positive values are worse. Throughput is inverted before analysis. Whole pairs are resampled 2,000 times with a repeatable seed. The 5th and 95th percentiles are one-sided bounds. Below 48 pairs for median or 100 for tail the result is insufficient. An upper bound of 2% or more for median or 5% or more for tail remains inconclusive. A positive lower bound flags a slowdown even below those levels.

Repeat adverse signals independently, including against the unchanged control. Investigate requests, memory, SQL, build size and event-loop activity separately. Stop on any reproducible loss or integrity failure. Resolve excess noise before claiming parity. Avoid pooling different sizes, loads, machines or input populations.

## Rollback rehearsal

```sh
node scripts/performance/rollback.mjs --iqb "$IQB192" --reference "$BEFORE" --candidate "$AFTER" > "$RESULTS/reopen.jsonl"
```

This creates one private dataset per persistent adapter. The candidate imports 11 files and saves an answer twice. The reference opens the same data after shutdown, checks the last confirmed value after login and in both export APIs, then writes a second participant's answer. The candidate restarts and checks both. All steps check the original file bytes. The file, SQLite and PostgreSQL stores have independent scratch storage and are discarded. Process-local memory has no on-disk restart contract.
