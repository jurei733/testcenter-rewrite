# Paired performance checks

Use this before and after refactoring a running path. Use the same driver for both checkouts. Build from two clean worktrees with the pinned Node version, `npm ci` and `npm run build`. Use the default schema cache. Install the pinned Chromium with Playwright, start local Docker and provide a clean IQB 19.2.0 sample directory through its checkout root. The fixture reader verifies the upstream file hashes.

Run in `rewrite-app` on an otherwise idle machine. Use a fresh private output directory outside both checkouts. The lab accepts no remote credentials or server addresses. It starts two processes, each serving its own browser build on loopback, and creates two databases on one temporary PostgreSQL 16 container. Keep at least 3 GB of Docker memory available for the database and data files alone.

```sh
# First compare the same build with itself. Repeat against the preceding
# accepted change and against the fixed starting commit.
npm run performance:compare -- --iqb "$IQB192" --reference "$BEFORE" --candidate "$BEFORE" --out "$RESULTS/control"
npm run performance:compare -- --iqb "$IQB192" --reference "$BEFORE" --candidate "$AFTER" --out "$RESULTS/comparison"
```

`BEFORE` and `AFTER` point at built `rewrite-app` directories. The command records Git and build identities, runtime versions, web chunk sizes, sample and archive hashes, raw pairs including warmups, content checks and statistics. It rechecks build identity on completion. Use a fresh installation and build to exclude stale compiler output. Never compare a series run under concurrent test load against a quiet reference.

## Workload

- Both sizes use the original 11 samples. The large import adds 130 files to the same workspace. The measured large upload excludes staging the first 11. The lab compares upload reports, catalogs and downloaded file bytes and verifies the workspace is gone before reuse.
- Each HTTP or browser session owns a different code. The HTTP flow includes a second write and read-back. The browser uses the actual player, waits for confirmation, visits the next unit and returns. New logins and both CSV and JSON must agree with the confirmed values. The default serial-only run (`--groups 0`) has 26 HTTP and 14 browser targets including warmups.
- JSON and CSV runs use the deterministic HTTP population before the browser sessions, both directly and after loading the overview. The monitor comparison checks the profile-specific identity fields. Browser cold time uses a fresh context. Navigation within a session retains its cache.
- Each group contributes one observation. Server CPU, event loop active time, process peak RSS and SQL call and row deltas are diagnostic. SQL includes concurrent work in the same private database. Individual client timings are in `pairs.jsonl`. Browser bytes refer to the top-level performance timeline. No production timer or buffering setting changes.

## Selection and interpretation

Defaults are `--http 24 --reports 12 --web 12 --imports 6 --groups 3` for each of 11 and 141. Use `--size 11` or `--size 141` for one. Zero disables a series. Parallel widths are 1, 2, 4 and 8 for HTTP and 1, 2 and 4 for browser sessions. For long runs split by `--group http-8`, `--group browser-4`, etc. Each workspace has at most 900 three-digit codes. Keep all options identical within a comparison.

```sh
# Example follow-up for export variance at a fixed population
npm run performance:compare -- --iqb "$IQB192" --reference "$BEFORE" --candidate "$AFTER" --out "$RESULTS/export" \
  --size 11 --http 24 --reports 100 --web 0 --imports 0 --groups 0
```

Retain failed attempts. A successful process exit by default means completed data collection and successful functional assertions. `review.json` lists timed measurements that need more evidence. Set `REQUIRE_PERFORMANCE_EVIDENCE=true` for a nonzero exit on any unresolved timing in the selected scenarios. Never use a selection as proof of the complete matrix.

The first two pairs (one for import) warm the systems. Alternating balanced blocks reduce order bias. In `summary.json` each time series has the two medians and the paired median relative loss. The tail compares the ratio of 90th percentiles. Positive values are worse. Throughput is inverted before analysis. Whole pairs are resampled 2,000 times with a repeatable seed. The 5th and 95th percentiles are one-sided bounds. Below 48 pairs for median or 100 for tail the result is insufficient. An upper bound of 2% or more for median or 5% or more for tail remains inconclusive. A positive lower bound flags a slowdown even below those levels.

Repeat adverse signals independently, including against the unchanged control. Investigate requests, memory, SQL, build size and event-loop activity separately. Stop on any reproducible loss or integrity failure. Resolve excess noise before claiming parity. Avoid pooling different sizes, loads, machines or input populations.
