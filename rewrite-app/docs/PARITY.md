# Testcenter parity checklist

## Application checks for the two 19.x profiles (2026-12-26)

Use the [application checks](APPLICATION-PARITY.md) for the current
P001–P111 mapping, its named assertions and the commands for a fresh run.
The [paired study](IQB-STUDY-COMPARISON.md) compares a running release with
the Rewrite. Older entries below describe individual revisions and runner
images. A passing result on one of them does not qualify a later build.

The local comparison for P089 used five XML files with different orders
for their filenames, identifiers, labels and uploads. With both individual
and ZIP imports, the public IQB directories consistently used filename
order. Initially the signed-in menus did too. On a second pass with the
same files, IQB 19.2.0 returned identifier order and 19.0.0 still returned
filename order. The original query has no `ORDER BY`. PostgreSQL selected
different indexes for those two installations. The Rewrite previously
returned storage order on the signed-in path. Both selectors now use the
public directory's filename order within each workspace. The browser
check covers the rendered choices and both lists in the refreshed session.
Use the workspace number and check ID for comparisons and report delivery.

The P024/P025 comparison also delays a real first Test-state request by
6.9 seconds during exit. Previously the next writes could use up all their
retries on HTTP 425 before the first request reached the server. The
participant now waits for an in-flight predecessor before dispatching its
successor. This leaves the existing retry limits, revision checks and
local journal in place.

For P022, the 19.2 router tests exercise navigation without a mounted
outlet. Angular passes a null component in this case. The Rewrite used
to fail before consulting the Unit leave check. The guard now holds a
Player only while a frame exists. A refusal still cancels navigation and
an allowed transition still waits for the save decision. The standalone
regression exercises both paths. The lifecycle suite also covers the
mounted frame, cancellation, overlapping holds and retirement.

For P023 and P025 the focused input test first confirms `AΩ` through the
API. It then inserts `β` without keyup or blur and immediately reloads
the browser. On the local Chromium run, all five published Simple
fixtures retained only `AΩ` in the previous build. After reporting the
player's own delta on trusted input, both the restored field and the
Unit read returned `AΩβ` in all five cases.

P025 covers the menu's `Neu laden` action separately from a browser
reload. The button waits for the current Player and its save receipt.
The application worker fetches its own offline shell and entry assets
again even if the HTML matches. The browser test replaces a cached
stylesheet in a disposable context. It verifies the complete new answer,
the refreshed stylesheet and an untouched independent cache.

An ordinary browser reload does not send the menu's refresh message.
Chromium, Firefox and WebKit can request scripts and styles with the
default cache mode on reload. The application worker now uses the HTTP
cache rules for those requests. With the same HTML and URLs on a local
server, all three browsers displayed the updated style and executed
the updated script on reload. A subsequent offline reload used the
last successfully stored copies.

### Exact second November runner variant (2026-11-03)

Current-head run 41640942834 correctly rejected actual `20261101.114.1` before
the Player-version and login-rate-limit tests. Two separate rejection-measurement
phases on jobs 125938960716 and 125938960659 then each passed the complete 370
native policy checks, four Debian controls, zero-vulnerability locked audit and
actual Node-mode normalization. Both actual job headers match their unchanged
native manifests; both initial inventories have SHA256
`d35c06b98bb4d11730bd2f1ad1f2a512952d45e364d971c443afc23afa95d66d`.
Raw artifacts 13235191255 and 13235420396 were independently verified by their
GitHub ZIP digests/CRC, all nine actual Debian archive digests, eight decoded
visible PNG hashes and 24 actual white frames per worker. The unchanged Source
pixel/font/browser family matches all prior cohorts exactly.

Only that exact image, inventory and native runtime graph is now manually added
as a fourth current-lock certificate. All three previous certificate records
stay byte equivalent. No validator, unknown-image rejection, browser policy,
Source oracle, timeout, input assertion or installation gate changes. Original
measurement receipts remain `measurementOnly:true, productionAdmission:false`;
the successful native phases do not turn their failed application jobs/run into
passing acceptance. The new exact-selection regression fails against the old
three-record registry. The final combined head still needs a fresh complete CI
and all normal merge gates; the full parity Goal remains active.

### Exact November runner certificate and participant entry readiness (2026-11-03)

Two independent workers in run 41634733039 measured the actual hosted image
`20261101.360.1`, with initial inventory SHA256
`2b84303175eb3b570e0e84acaa1ba8f9328f765e04abde8d29daf8b37c334b2d`.
Their initial browser routes correctly failed because this image was unknown.
The separate measurement phases each passed all 368 native policy checks,
four Debian archive controls, zero-vulnerability locked audit and actual owned
Node-mode normalization. Both measured the same native material and unchanged
Source pixel/font/browser family. Before this explicit manual certificate
addition, both raw ZIPs, manifests, all nine Debian archive hashes, and the actual
eight visible PNGs plus 24 white frames per worker were independently checked.
Artifacts 13230948407 (job 125916607651) and 13231880727 (job 125916607915)
retain the original failed-job provenance; `nativeQualification.conclusion`
describes their successful complete native measurement phases, not overall job
or application acceptance. The existing two current-lock records remain byte
equivalent. Only the exact new image, inventory and verified runtime graph are
admitted; unknown labels or altered inventory remain rejected. No historical
Source pixels, fonts, browser policy or certificate validation is changed.

The same run's participant-console owner timed out at a `networkidle` navigation
while exercising a second active participant page. The entry now waits for the
document, existing native API and actual Player controls; live runtime traffic
does not have to become idle. All subsequent command, durable-state, response,
clock, sibling and acknowledgement assertions and all deadlines remain intact.
The complete actual local Chrome loading journey passes all 43 checks. Current
local policy passes 366 checks, with four Linux-only checks skipped on macOS.
A fresh complete CI of the final combined commit is still mandatory for merge;
run 41634733039 remains failed and is not admitted as application acceptance.

### CI browser-admission ownership (2026-11-03, PR16 merge review)

Run 41634733039 rejected the non-browser SQLite shutdown owner during runtime
preparation, before its actual shutdown test. The mixed matrix passed browser
inventory/certificate selectors even for `playwright:false` rows. The retained
rejection artifact 13232055048 records that mismatch (ZIP SHA256
`dcd9a97e5e6d133be01ac31f7b0f6520dd0ab4332e74686203d4e24b133f8c79`).
The mixed matrix callers now supply the initial-inventory selector only for
browser rows and explicitly set certified routing false for non-browser rows.
Both early/late owners retain their exact shared execution context and every
one of the 122 jobs remains mandatory.

The composite runtime action is restored byte-for-byte to the qualified
implementation. Its deliberate route-only bootstrap remains available to the
independent offline qualifier, which chooses its route before performing its
own fresh installation. Run 41639413628 exposed that the initial attempt to gate
all routing on `playwright:true` omitted this owner; that attempt is superseded
by the caller correction. No browser inventory, certificate, archive, material,
Source oracle or failure predicate is relaxed. Regression controls consume the
actual matrix/caller inputs, require all eight backend rows to avoid browser
admission, require every browser row to retain routing and require the explicit
offline owner to retain route-only bootstrap. The historical whole-workflow
fingerprint stays fixed after normalizing only these two explicitly asserted
caller inputs. The local complete policy suite and actual File/SQLite shutdown
smokes pass; a fresh complete final-head CI remains mandatory.

### Opaque native workspace roles (2026-11-03, R66; UI integration remains open)

The R65 backend role-value gap is now implemented and published for review. A fresh
[233 actual production Source exchanges](../test-fixtures/original-testcenter/source-workspace-results/native-opaque-workspace-roles-http/observations.json)
prove that membership is distinct from authority: Source stores `XX`, padded
values and other strings, projects their exact values in both permission
matrices and Session claims, and rejects their actual read/write requests
with 403. Clearing a role removes membership and returns 404 for that scope.
RO may read and RW may read/write. Both matrix replacement directions are
measured through actual HTTP, not DAO stubs or seeded SQL. The same 137 pinned
Source files, 19 locked Composer packages, exact `d7045f22` image and effective
production flags are reverified before/after; the owned baseline grants are
restored and checked after capture. Test mode, static tokens/time shortcuts
and insecure password handling remain disabled.

The capture also proves first-NUL PDO binding and PostgreSQL `varchar(10)`
behavior: ten Unicode characters fit, excess U+0020 spaces are discarded,
other excess characters fail, and a NUL-only input creates a membership with
an actually stored empty role. That last case has `selected:true, role:""`;
it must not be confused with no membership. Rewrite now preserves these
distinctions across all four stores, durable reopen and native Session reads.

The internal `StoredAdminRole` includes a non-authorizing
`native_workspace_opaque` kind with its normalized raw value in existing role
metadata. Publicly assignable `AdminRole` retains its six existing values;
the regular role API rejects the internal kind. Canonical administration,
workspace, attachment, monitor and system-check policies continue to use
explicit recognized-role checks. Native access produces the measured Source
403 text, even for a stored empty role. Missing or forged opaque metadata fails
closed instead of defaulting to RW. A normal canonical workspace assignment
replaces the same opaque record and clears its raw metadata; later revocation
cannot resurrect the old membership. Audits retain the raw value and explicitly
describe opaque membership as having no access. Protected Root-role IDs and
earlier removals survive a failed replacement atomically.

The new Source contract checks and controls are mandatory imports of the native
Session suite. The old current implementation passed 12 / failed 26 of the first
Memory witness; after implementation all 38 initial checks pass. Current expanded
evidence passes 353 checks without skips, including actual File, SQLite and
PostgreSQL production HTTP, all four durable/service variants, canonical
regrant/revocation, corrupt metadata, protected-ID collision and audit semantics.
File HTTP setup transfers ownership between fixture and production server;
its single-writer exclusion is preserved. The current complete Unit run passes
5855 checks with no failures/skips. Typechecking and the production build pass;
the initial bundle is 419.53kB under the unchanged 470kB cap. The full PostgreSQL
suite passes 3929 checks with no failures or skips. Both broad suites ran before
the final seven cross-workspace controls; the final 353-check run covers those
additions. No product source changed between these executions.

No schema, dependency, browser-policy, input, visual tolerance or authorization
gate is weakened. Source's measured destructive partial effects on an invalid
write remain recorded; Rewrite preserves the required atomic rollback gate.
PR16 is ready for review under the user's explicit merge request; a merge still requires its current-head qualification and normal Entire gates.
its older Verona job 125888005853 has passed, but that does not qualify the
final combined tree. The full 49 functional / eight visual Goal remains
active. Native administration UI adoption, exact identity binding and remaining
workspace/user CRUD still require implementation and functional/visual evidence.

### Native workspace permission matrices (2026-11-03, R65; incomplete)

The native Root-only permission API now implements `GET` and `PATCH` for
`/workspace/{id}/users` and `/user/{id}/workspaces`. The actual production API
at the preceding main-equivalent tree returned404 on all four operations.
The new implementation returns the pinned Source's name-sorted matrices,
exact signed64-bit numeric identifiers, `selected` flags and `RO`/`RW` roles.
A PATCH replaces the complete explicit grant set of its selected owner;
the request's `selected` field does not determine permissions. Clearing one
workspace preserves grants in another. Root, tenant, group-monitor and hidden
workspace assignments are preserved rather than becoming native membership.

The frozen [112 actual Source HTTP exchanges](../test-fixtures/original-testcenter/source-workspace-results/native-workspace-permissions-http/observations.json)
were captured with Original `eedae418`, PHP8.3.36/PostgreSQL18.4 and the exact
`d7045f22` backend image. The independent read-only `verify.mjs` rechecks the
actual image, all137 Source files in both checkout and container, all19 locked
production Composer packages and the effective runtime configuration. Source
test mode, static tokens, static time and insecure passwords remain disabled;
XML validation and login/person protection remain enabled. The original112
exchanges are retained unchanged; revalidation does not replay their mutations.

Grant changes and audit events commit atomically in Memory, File, SQLite and
PostgreSQL. Authorization is checked again after body completion and at the
durable writer using the current clock, session, account and Root assignment.
PostgreSQL permission replacements use READ COMMITTED after the native counter
wait and hold a SHARE ROW EXCLUSIVE role-table lock through their commit. This
includes newly committed canonical grants in a complete replacement and fences
canonical Root revocation. The other native Admin actions retain their existing
REPEATABLE READ transactions and current-grant locks. The rights projection
does not decode Source-package contents or another administrator's custom text.

The mandatory native Session suites import the new regression controls. Current
focused evidence passes155 checks without skips across all four stores, real
SQLite/PostgreSQL HTTP,112 body/writer invalidation cases and five independent
PostgreSQL lock interleavings. Checks include numeric identifiers above2^53,
unknown/alias targets, full replacement, live-session revocation, protected-role
ID collisions, audit-failure rollback and durable reopen. Typechecking and the
production build pass; the entry bundle remains419.45kB under the unchanged470kB
gate. The broader Unit and PostgreSQL results are recorded separately from
these focused checks and must be bound to their actual tested state.

The broader local suites passed5627 Unit checks and3734 PostgreSQL checks,
without failures or skips. They started before the last protected-ID and
high-workspace-number test additions. The final actual native Session suite
passes290 checks, all-store permission controls pass155, and two additional
production HTTP runs prove both user and workspace IDs9007199254740993 without
rounding either adjacent ID9007199254740992. These final targeted controls
exercise the current test additions; no earlier whole-suite receipt is relabeled.

This does not close the platform/admin requirement or any of the eight broad
visual surfaces. The existing administration UI still uses canonical per-row
permission requests; native endpoint adoption, workspace CRUD and remaining
user-management operations are open. Source also accepts opaque role strings
such as `XX`; this increment rejects roles outside RO/RW, which is an explicit
remaining observable API parity gap. Source's measured partial deletion on a
failed foreign key or duplicate is recorded, while Rewrite preserves its
mandatory atomic rollback gate. The full49-functional/eight-visual scope remains.

The separate post-merge main run41617941812 failed its `publish-red` native-click
witness (zero events);120 jobs passed and acceptance failed dependently. The
smoke's readiness selector referenced outer content instead of the actual inert
frame host. It now waits on that host and also requires the click witness to
belong to the same Player document. The unchanged trusted-once assertion remains.
Actual local Chrome156.0.8078.80 passes both blue/red native clicks and the full
requested Verona smoke. A permanently inert counterexample correctly times out
in Chrome; therefore the selector defect alone is not asserted as the proven
cause of the historical CI failure. No unchanged CI rerun or browser-input bypass
is admitted, and a current qualified CI result is still required.

### Native null versus explicit empty Unit state (2026-11-01)

The unchanged production Source68 HTTP witness distinguishes Review-only NULL
from an explicit empty Unit-state write, including a rejected timestamp-zero
field. Native response JSON/CSV now retain that distinction across all four
stores and actual reopen. A private provenance marker supplements existing
state/clock evidence; truly unknown legacy empty history fails explicitly.
[Native state provenance and scope](ORIGINAL-SESSION.md).

The current paired desktop Review investigation at `36921cce` independently
repeats ten Source viewports exactly. Both Trial and Review still differ by
20 pixels while closed and 466 in each open form/list/edit state. Copying
Source root overflow or body color-scheme does not change those counts and
is rejected. Read-only Chrome layer evidence shows the preserved opaque
player's additional IFrame layer. No visual fix, isolation weakening, mask,
GPU flag or tolerance is admitted. All49 ledger rows remain in scope:
27 done /22 partial, with all eight broad visual rows open.


### Review ownership across accepted Unit changes (2026-10-31)

The Original-compatible participant Review drawer now closes when its Run or
Unit changes, matching the pinned Source panel subscription. The accepted state
transition resets the shared editor; a retired drawer cannot clear a newer draft.
Late saves, deletes, confirmations and Review reads cannot change a later owner,
and a same-Unit reopen retains its current list and draft state.

A real protected SQLite/Chrome counterexample retained the first Unit draft in
the second Unit before the fix. The corrected browser flow checks forward and
back navigation at desktop and mobile widths, verifies an empty new draft and
checks that the saved comment belongs only to its actual second Unit. All prior
24 rendered Review states and protected persistence/security checks remain.
The production-class controls pass 21/21; the full frontend state suite passes
2,298/2,298 with no skips. Typecheck and the production build pass.

The required JSON-roster journey also completes locally in headed Chrome through
its configured entry-link boundary. A trusted show-list click changes the actual
panel from form-visible to list-visible, and both diagnostic files now use the
existing imported path resolver. The preceding published CI failed 104/122:
16 browser jobs encountered the diagnostic writer's undefined `join`; the console
loading job also encountered an already-handled held Pause route. Its scoped
callback drain retains the original command-order, persistence and safety checks;
the complete protected console-loading browser run now passes locally, with the
same fatal 60-second phase and 480-second total deadlines.
The earlier e113 hidden-comment CI outcome remains retained and unexplained;
this successful local run does not establish its cause. New CI acceptance and
fresh exact-head reviews remain required. The 49-row ledger stays 27 done /
22 partial, all eight broad visual rows open. No merge or deployment.

### Native Unit read/state/response/log candidate (2026-10-26)

Literal Unit routes now connect to separate scoped Unit rows in all four stores.
Production Source41 pins five-field reads, persistent Unit clocks, independent
response parts/types, first identity and Test-lock independence. Actual HTTP,
durable rollback, migration failure, foreign/private decoder controls and
independent PostgreSQL writers extend the existing mandatory inventory. The
protected Chromium Session smoke keeps all ten prior markers and adds Unit
transport. [Scope and explicit unknown history](ORIGINAL-SESSION.md).

The predecessor [full40256061895](https://github.com/jurei733/testcenter-rewrite/actions/runs/40256061895)
is terminal **89/89 success**, accepting head `4cecdd2af7ee71906cfa1117a450312abe252122`,
tree `5a4d7ef0ef75b42d9fc64774c5b91e5cf16965a2`, with 4,390 unit/frontend,
2,626 PostgreSQL and all57 exit passes. It excludes this subsequent candidate.
Mixed production frontend/report adoption, numeric administration, remaining
native endpoints and all eight broad visual rows remain open. Ledger stays
**27 done / 22 partial**; estimate stays **4–8 engineering weeks**.

### Native Test read/state/resource candidate (2026-10-26)

Person-owned literal Test GET/PATCH and group-capability Resource delivery now
connect to all four real stores. Production Source37 evidence pins typed state,
packet clocks, exact first opening, numeric workspace identity and physical bytes.
The mandatory existing service/unit/PostgreSQL suite and protected browser smoke
include the additions; no broad CI matrix or repeated frontend build was added.
[Scope and remaining edges](ORIGINAL-SESSION.md); [validation](CI.md).

The predecessor [full run 40249520035](https://github.com/jurei733/testcenter-rewrite/actions/runs/40249520035)
is terminal **89/89 success**, with 4,360 unit/frontend and 2,585 PostgreSQL passes
and all 57 exit scenarios. It accepts head `52a2ef4f055073b300cbf041c8b1606c502a9da3`,
not this subsequent candidate. Native Unit transport, numeric administration,
production frontend/report adoption and all eight broad visual rows remain open.
Ledger stays **27 done / 22 partial**; estimate remains **4–8 engineering weeks**.

### Native unopened Test creation candidate (2026-10-26)

Literal person-authenticated `PUT /test` now creates stable decimal identities and
unopened Tests atomically on all four stores, with production Source33 evidence.
Current physical unassigned Booklets, raw lookup before normalization, first labels,
locked requests, durable retries and rollback are covered. Canonical controller
entry opens the same Test exactly once; real protected UI entry is verified.
The new suite is mandatory in complete unit/PostgreSQL and fast Original-results
CI. [Scope and limitations](ORIGINAL-SESSION.md); [validation](CI.md).

Native numeric Test reads/Unit writes, workspace/resource transport, reports and
broad visuals remain open. Hosted qualification/full acceptance of this candidate
are pending. Ledger stays **27 done / 22 partial**, all eight broad visual rows
open; estimate remains **4-8 engineering weeks**.

### Hosted cascade feedback and bounded timer follow-up (2026-10-25)

The native cascade passes [all three focused Linux jobs](https://github.com/jurei733/testcenter-rewrite/actions/runs/40200874804),
including 526 result and 361 auth controls with the complete policy/security gates.
The preceding full run 40196969583 is terminal cancelled: its timer browser leaf
stops reporting after 16 Rewrite cases, while 87 other jobs succeed. Its aggregate
fails. The follow-up keeps all scenarios/assertions and adds owned process deadlines
and phase receipts; local nine Original / 22 Rewrite timer controls and all 4,254
unit/frontend checks pass. The hosted cause is not claimed fixed. [Full evidence](CI.md).

Functional numeric Source/admin transport, production result-table/dialog adoption,
selected-Test operations, four native reports and broad paired visuals remain open.
Ledger remains **27 done / 22 partial**, all eight visual rows open, approximately
**4–8 engineering weeks** remaining. Full acceptance is still required.

### Native group/session deletion foundation (2026-10-25)

The protected versioned Original group route now deletes the current native
snapshot hierarchy and private capabilities atomically on all four stores.
Moved people/Tests, real foreign native data, canonical extensions and authored
content survive. Late result writes are fenced; fresh native authentication
cannot revive old tokens or Tests. Real SQL HTTP, final durable rollback, private
response decoder controls and independent PostgreSQL lock waits are covered.
See [exact scope and evidence](ORIGINAL-RESULT-GROUPS.md). Local qualification:
4,250 unit/frontend, 2,456 PostgreSQL and 217 targeted controls, without failures/skips.

Literal numeric Source workspace/admin transport, production table/dialog adoption,
selected-Test operations, four native reports and broad visuals remain open.
Formal ledger remains **27 done / 22 partial**, all eight visual rows open;
remaining estimate stays **4–8 engineering weeks**. Hosted acceptance is pending.

### Hosted native result-read acceptance (2026-10-25)

[Full CI 40193724586](https://github.com/jurei733/testcenter-rewrite/actions/runs/40193724586)
is terminal success, **89/89 jobs**, with 4,218 unit/frontend and 2,413 PostgreSQL
checks. The final inventory adapter layout now has independent hosted acceptance.
Focused service jobs pass in 53–88 seconds; full acceptance's observed span is
31:38. No causal whole-CI speedup is claimed. See [exact receipts](CI.md).

The native result table/actions, whole-group session cascade, four native report
wire downloads, numeric workspace/admin transport and broad visuals remain open.
Formal ledger unchanged: **27 done / 22 partial**, all eight visual rows open;
estimated remaining work stays **4–8 engineering weeks**.

### Qualified Session pipeline and native result inventory (2026-10-25)

Full CI **40189158651 passes all 89 jobs**, including 4,183 unit/frontend and
2,366 PostgreSQL checks, complete console/context browser flows, protected native
Session work and Original/reference/deployability gates. No failures/skips/cancellations.
The measured complete job span is 30:01; focused service feedback remains the
separately measured 60–99-second iteration path, without a causal full-CI speedup claim.

The next [native group-result read](ORIGINAL-RESULT-GROUPS.md) uses frozen group
labels, current Login bindings, opened-Test history, distinct saved Units and
separate group/Test clocks. One owned snapshot per adapter excludes private response
and timer payloads; SQL HTTP and decoder controls exercise the real boundary.
The literal native workspace/admin wire, result UI, selected-Test administration,
report wire and broad paired visuals remain open. Formal ledger unchanged:
**27 done / 22 partial; all eight visual rows open**, approximately **4–8 weeks**.

### Native participant HTTP and retained failed acceptance (2026-10-25)

The [native Session boundary](ORIGINAL-SESSION.md) now implements participant
AccessSets and five Source-compatible paths with encrypted, expiring, one-use,
Login-bound proof of work. Current physical labels, case-colliding code buckets,
first stored suffixes and credential-stage group labels have explicit controls.
Metadata-only Test reads preserve private answer/timer payloads. The real browser
protocol test is not production UI adoption. Native admin/operational transport,
numeric Test transport, complete results and broad paired visuals remain open.

Full CI 40183685738 ends with 87 successful jobs, a participant-console route-drain
failure and failed aggregate. Owned callback cleanup now has independent browser
controls; new hosted acceptance is still required. The unchanged formal ledger
is **27 done / 22 partial**, all eight visual rows open. Remaining effort stays
approximately **4–8 engineering weeks**.

### Current native code buckets and protected transport reference (2026-10-25)

The preceding release-free/native-browser correction is now qualified by actual
full Linux CI **40180975239, 89/89 successful jobs**, including 4,133 unit/frontend,
2,301 PostgreSQL checks and all 21 native-route/tab markers. An additional unchanged
production Source ALTCHA Oracle passes 16 groups / 32 HTTP observations with
Login/person protection enabled; its public artifacts and exact provenance are
retained and integrity-checked. Native transport must retain Rewrite's expiry,
one-use and scope/input binding despite Source's observed replay semantics.
The current runtime correction removes all-release fallback for missing native
code grants while retaining already owned Tests and Source62 zero-code continuity.
See [scope, Source evidence and outstanding HTTP work](ORIGINAL-RESULT-GROUPS.md).
This does not close a broad row: **27 done / 22 partial**, all eight visual rows
remain open. Remaining effort stays approximately **4–8 engineering weeks**.


### Native people before content and first-Test atomic binding (2026-10-25)

Internal native Login/person auth now creates coded and uncoded people without
an active content release, as Source does. The first actual Test atomically
captures a real active release together with its initial artifacts; original
person expiry, identity and credentials stay fixed. Nullable native parents,
strict canonical/Run scopes, stale saves, late durable rollback and SQLite/PG
upgrades are covered. See [scope and evidence](ORIGINAL-RESULT-GROUPS.md).
The first native browser CI prefix now waits for actual bindings after reload
and retains sanitized uploadable diagnostics; both complete browser journeys
pass locally. Previous hosted full acceptance failed that reload wait, so the
follow-up requires a new independent CI result. Native HTTP/AccessSet/ALTCHA,
result pages and all eight broad visual rows remain open. Formal ledger:
**27 done / 22 partial**; estimated remaining parity work remains **4–8 engineering
weeks**, subject to integration and visual findings.


### Native first person code and suffix foundation (2026-10-24)

Validated native XML sign-in now preserves the first requested raw code (`abc`
for assignment `AbC`) and its durable Original person suffix. Case-equivalent
reentry retains the person/Test and first spelling; restart modes create the
Source-shaped eight-character suffix. Scoped store saves preserve that identity
through group moves, upgrades and durable failures without inventing unknown
history. The required unit/PG/focused suites exercise the Rewrite behavior
against the unchanged production Source53 receipt. See [exact scope and remaining
auth/listing work](ORIGINAL-RESULT-GROUPS.md). Native two-step Login-token auth,
atomic person lookup and changed-release/mode/status semantics remain partial.
The formal ledger remains **27 done / 22 partial**, all eight broad visual rows
open; this data prerequisite does not close a broad parity row.

### Group snapshot foundation (2026-10-23)

First validated participant credentials now capture a server-owned group label
and clock before the separate person-code step, across all four stores. Later
roster imports and repeated sign-ins preserve that snapshot; invalid credentials
cannot create it. Atomic creation, Unicode comparison, durable failure and scoped
cleanup controls are covered by the focused result suite and mandatory unit/PG
gates. See [lifecycle, migrations and remaining scope](ORIGINAL-RESULT-GROUPS.md).
Native result tables, selected-Test and whole-group deletion semantics,
monitor-login creation and broad visual proof remain partial. The formal ledger
stays **27 done / 22 partial**, with all eight broad visual rows open.


### Test-row clock and saved Test state stay distinct (2026-10-23)

Actual unmodified production Source Oracle 40018466023 passes 29 HTTP groups,
including monitor lock/relock/unlock on an empty Test. These operations move the
Test-row result time without adding nonempty Test state or Unit rows; Unit-only
state/log writes do not move it. The additional pinned public receipt and reports
are in `test-fixtures/original-testcenter/source-workspace-results/lock-clock`.
The Rewrite's optional metadata now records the general Test-row clock separately
from saved-state evidence, across all four stores and atomic command/mutation
paths. Source result-group time uses Unix seconds; response-part client timestamps
use milliseconds. Native Results/Tests projections, selected-Test deletion, four
native downloads and all eight broad visual comparisons remain incomplete. The
formal ledger remains **27 done / 22 partial**.


### Original Test clocks: persisted foundation, native pages still partial (2026-10-23)

Optional server-owned evidence now separates opening a Test, saving Test-wide state
and saving a Unit. Opening/reopening records a server time without rewriting answer
clocks; response-only writes and raw logs do not move the Test-state time. A real
same-unit state write does, even when its value stays unchanged. Non-saving review
mode records opening without saved state. Client-supplied evidence is ignored;
stale controller effects, denied scope and late SQL audit failures cannot leave
partial clock updates. All four stores preserve the evidence, and both SQL schema
upgrades retain exact legacy answers without fabricating past times. Focused tests
and protected HTTP controls qualify this foundation. It is not yet a complete
Original group/result projection, selected-Test deletion, native Results/Tests UI
or paired-page visual proof. The formal ledger stays **27 done / 22 partial**,
with all eight broad visual rows open.


### Saved unanswered Units in the Original result archive (2026-10-23)

Unchanged production Source [run 40004889342](https://github.com/jurei733/testcenter-rewrite/actions/runs/40004889342)
passes 27 HTTP groups, including review-created saved Units that remain after
comment deletion. Its verified public response/log/legacy-review/enhanced-review
CSV/JSON fixtures are retained under `test-fixtures/original-testcenter/source-workspace-results/`.
The Rewrite archive correction emits empty response arrays for captured state
without data parts and includes comment-only Units with null laststate. Exact
scoped server review history preserves their identity after comment deletion and
durable reopen. Intentional empty legacy answers remain explicit response entries.
Arbitrary Unit logs, Booklet comments and foreign/mismatched journal identities
cannot initialize a report row. Reports leave stored Run/answer bytes unchanged.

This improves existing ZIP exports. Native opened-Test group statistics, exact
Unit state/time projection, four individual CSV actions, selected-Test deletion,
all four workspace tabs and paired Source/Rewrite visuals remain open. Formal
status is now **27 done / 22 partial; all eight broad visual rows open**.
The Source27 audit reopens Result group administration and Original result report
archive: their existing functionality does not yet prove complete Source semantics.

### Native Systemcheck report administration (2026-10-23)

The implemented workspace pages now provide real Files/Reports navigation.
The report page adapts pinned Source's five columns, selection controls, download
filename, deletion prompt and Material table. Its statistics read has no report
list pagination. Download uses every captured selected Check ID; the real browser
journey verifies all **504** selected reports from **505** actual saved reports.
The literal Source OS/browser name-plus-space-plus-version distributions are
additive `operatingSystemVersions` / `browserVersions` fields. Existing canonical
name-only fields retain their behavior. Matching uses Source's exact environment
labels; missing fields preserve the literal space instead of inventing `unknown`.
This matches the previously executed production Apache Source Oracle's versions.

Selection, downloads and single-use deletion confirmations own the exact login
and workspace. Logout, scope replacement and component destruction reject late
data/downloads. The protected API authorizes every deletion batch; a refusal
stops subsequent batches.
More than 100 selected Checks use bounded requests with captured IDs; a failed
batch stops subsequent writes, retains confirmed counts, and reloads real server
statistics. Matching the actual Source template, read-only users can open the
same selected-Check confirmation. Its protected DELETE returns 403, preserving
all report rows, selected IDs and workspace audit records. A rejected first
request does not refetch/clear the unchanged table; users can still export it.
Tab changes discard selection. Report code
is deferred and has an explicit missing-bundle error/reload state.

Local qualification: **3,855 unit/frontend cases** (121 / 324 / 1,361 / 2,049),
**173 complete API integrations each for Memory/File/SQLite**, and **1,950
complete PostgreSQL cases**, all without failures/skips/cancellations. The
focused suite has **25** cases, including exact version labels and missing-field
separators in all stores and authenticated HTTP. Sixteen controller cases
exercise ownership, authoritative RO/revoked-grant denial, failure/retry, exact
CSV bytes, 205-Check deletion, partial failure and concurrent zero-count writes.
The final frontend/selection group and complete report/Verona/native-navigation
journeys qualify this frontend-only correction; unchanged core/API/PostgreSQL
results are retained, rather than implying they were rerun for a template change. Typecheck and production pass; entry remains **468.39 kB**
under the unchanged 470 kB limit. Owned PostgreSQL schema/cluster are retired.
Full old native file and new report browser journeys pass independently.

This still leaves native results/answers, individual Test-Session deletion and
complete four-tab navigation open. Current canonical platform/tenant admin
inheritance is retained; Source's explicit workspace-grant projection remains
a separate gap. Six native report captures are diagnostic only: no paired
Source/Rewrite pixel proof is claimed. Formal status stays **29 done / 20
partial; all eight broad visual rows open**. A fresh complete published-head
CI remains necessary; preceding run 39990402820 exposes an unresolved native
Verona click-witness failure, separately recorded in `CI.md`.

### Complete selected Systemcheck report exports (2026-10-23)

The next native workspace pages need Source's multi-Check report download.
The preceding implementation exports only the list's default 100 reports and
ignores additional selected Check IDs. A stored 505-report regression reproduces
both errors before the correction. CSV and JSON exports now read every selected
record without injecting a list page; an explicit limit still applies after
selection. Ordinary lists retain their default 100 and explicit 1–500 bounds.

Repeated HTTP `checkId` parameters form a deduplicated, case-insensitive union
across CSV, JSON, negotiated exports, lists and statistics. At the application
port, an omitted `checkIds` means all permitted workspace reports, while an
explicit empty array means none. Malformed selectors fail; all-blank repeated
HTTP selections return 400 instead of broadening to all reports. The historical
single blank query remains an omitted filter. Unselected reports cannot add
private columns to a selected CSV.

Qualification passes **3,836 unit/frontend cases** (121 / 324 / 1,361 / 2,030),
**173 complete API integrations each in Memory, File and SQLite**, and the full
**1,949-case PostgreSQL group**, without failures/skips/cancellations. New
all-store cases include 505 stored reports, 504 selected reports, duplicate and
empty selections, post-filter limits, exact stored-data preservation and durable
reopen. Protected HTTP additionally covers negotiated formats, RO export,
unauthenticated rejection, foreign-workspace denial and rejected RO deletion.
Owned PostgreSQL schemas/cluster are retired. Build/typecheck pass; production
entry remains **468.39 kB** under the unchanged 470 kB budget. Focused iteration
uses `npm run test:system-check-reports`, with a fresh core build.

This export correction supplies the prerequisite for the native Reports page
described above. Results/answers, full four-tab navigation and selected
Test-Session deletion remain open. The separate actual Source HTTP Oracle and animation
qualification are detailed at the top of `CI.md` and `ORIGINAL-UI-PARITY.md`.
Formal status remains **29 done / 20 partial; all eight broad visual rows open**.

### Additional Booklet monitor details before start (2026-10-23)

The monitor summary already counts every assigned Booklet, but its detail lookup
used only the roster's primary Booklet. A later native Booklet therefore appears
in the summary and starter while its detail endpoint returns 404 until launch.
The detail now uses the same complete, deduplicated assignment keys as the summary.
Its roster-only Unit calculation is explicitly scoped to the selected Booklet;
a Unit shared with another assigned Booklet is not counted twice on that page.

The regression first reproduces the actual missing `LIVE.B` detail in the
Original-19 native runtime journey. It verifies summary/detail agreement before
launch, one roster expectation for a shared Unit, unchanged stored Runs, and the
transition to one existing Run after launch in every store. A protected HTTP
case covers canonical two-Booklet assignments, repeated preset variants,
primary-only assignments, excluded Review logins, unassigned-Booklet 404 and
unauthenticated 401. Unit counts include only the selected Booklet. Its owned
storage/schema avoids inheriting a demo administrator password changed by an
earlier API test. This is an application detail-consistency correction, not a
new native workspace page or complete Original backend authorization proof.

Fresh qualification passes **3,814 unit/frontend cases**, **173 complete API
integrations each in Memory, File and SQLite**, and the complete **1,941-case
PostgreSQL group**, all without failures, skips or cancellations. The native
Original-19 runtime journey passes all 27 Memory/File/SQLite cases; PostgreSQL
runs it within its complete group. Typecheck, production build and Actionlint
pass. CI policy passes 227 cases with one explicitly Linux-only GNU timeout
case skipped on macOS. Initial production entry remains 468.39 kB. The owned
PostgreSQL schema/cluster are retired. These results are local. Published CI
migration `44233b4b` subsequently passes all 89 Linux jobs in run `39977337416`;
this additional detail correction still requires its own publication qualification.

The separate participant matrix and global Unit detail still require their own
complete multi-assignment semantics. Full four-tab workspace, reports, ZIP,
revalidation/deletion and Source/Rewrite file pixels remain open. Formal status
remains **29 done / 20 partial; all eight broad visual rows open**.

### Canonical and native Syscheck boundary (2026-10-23)

The complete Linux run for `347b0746` exposes one common regression in Memory,
File, SQLite, PostgreSQL and the compatibility gate: current physical XML was
also treated as native when uploaded through the canonical package endpoint.
That changed a canonical Syscheck's returned source-package ID from its imported
artifact to its raw input. Native resolution now requires the actual native
upload/replacement audit marker. Canonical imports retain their imported ID and
pinned definition even alongside native Syschecks and later native Unit edits.
The existing official-corpus assertions stay unchanged; a new all-store mixed
workspace case catches the distinction earlier in the unit gate.

Fresh local qualification passes **3,814 unit/frontend cases** (121 / 324 /
1,361 / 2,008), **172 complete API integrations each in Memory, File and SQLite**,
and the complete **1,940-case PostgreSQL integration group**, with no failures,
skips or cancellations. The owned PostgreSQL schema/cluster are retired. A fresh
production build remains 468.39 kB. The actual Systemcheck browser prefix through
`system-check-report` and the complete native-file browser matrix pass and stop
their owned processes. Complete new-publication Linux qualification remains
required; no broad parity row closes.

### Current native runtime and CI stability checkpoint (2026-10-23)

Native Source files now resolve at runtime through one fixed workspace origin;
later edits retain participant/test identities, answers and clocks, while
canonical sessions stay pinned. Initial publication and its audit are atomic
in all four stores. Current Syschecks, private save-key replacement and protected
Resource reads are covered with real Original-19 XSD validation. The detailed
scope and remaining gaps are in `ORIGINAL-UI-PARITY.md`.

Local qualification passes **3,811 unit/frontend cases** (121 / 324 / 1,358 /
2,008), **19 owned PostgreSQL cases**, the complete production Player-exit and
native-file browser suites, typecheck, production build, Actionlint and diff
checks. CI policy passes 189 portable cases with two explicitly Linux-only
checks skipped on macOS. The owned PostgreSQL cluster and both browser/API
fixtures are stopped after qualification. Initial entry remains 468.39 kB.

Published parent `20f1fa38` finishes
[run 39961652300](https://github.com/jurei733/testcenter-rewrite/actions/runs/39961652300)
with **84 successful and 3 failed jobs**. Production-secret Compose stalls on
its first external readiness connection while internal readiness remains healthy;
Player exit passes all 36 matrix cases but loses a confirmation click in the
additional resumed-context case. Acceptance correctly fails these prerequisites.
The downloaded browser diagnostic records no trusted confirmation click and a
still-open dialog. That case now awaits Material's existing opening barrier;
the whole local production Player-exit suite passes, including the resumed gap.
Readiness polling bounds each connection/body attempt inside the unchanged
absolute deadline. Real stalled-connection recovery and fatal overall deadline
tests pass; local Docker is unavailable, so the Compose change still requires
its Linux run. No overall pipeline speedup is claimed from these fixes.

The complete goal remains active: **29 done / 20 partial**, with all eight broad
visual rows open. These bounded qualifications do not establish full Original
backend authorization or whole-product parity.

### Current settings and directory checkpoint (2026-10-21)

Published `8935ff5e` passes the complete Linux administration settings reference
in [run 39562001420](https://github.com/jurei733/testcenter-rewrite/actions/runs/39562001420),
job `119096077885`: **24 exact Source/Rewrite viewports and 24 exact independent
Source repeats** across all three themes, both widths and both tabs/scroll states.
All six headed capture controls pass. The downloaded evidence ZIP has SHA256
`3fd0715c08e9a42c88bc5ba93b191d6bc5845a49d2ed429bf98e182cacbc6c9f`;
all 72 per-image records verify the actual cleared native frame, exact root-style
restoration and three equal visible frames against their retained PNG hashes.
Capture now clears retained browser paint before restoring the unmodified view.
The final full-viewport RGBA comparison remains zero tolerance; no mask or
reference-guided image selection is used. The earlier heading/background guesses
and steady-only captures below are historical, superseded observations.

Original settings now use a dedicated protected partial-update contract, with
per-key custom-text merge against current state inside each store's write boundary.
Settings, asset validation and the matching audit commit atomically in Memory,
File, SQLite and PostgreSQL. The old endpoint retains its existing full-map and
omitted-warning semantics. Native saves no longer pre-read and replace a stale
whole settings map. Late audit/manifest rollback, combined-map limits and two
actually queued independent PostgreSQL writers are covered. The pinned Original
meta SQL executes in its own PostgreSQL oracle. The old concurrent-map warning
below describes the earlier implementation and is superseded by this contract.

The next directory change follows Source's `SuperAdminDAO` global name-ordered
queries: flatten workspaces across their actual tenant scopes, then order names;
inserted administrators/workspaces and renamed workspaces keep that initial order.
Regression cases verify the real tenant/UUID and role target after reordering,
including a saved cross-tenant permission and subsequent rename/create. Local
validation passes 23 controller cases, 1,955 frontend cases, typecheck, production
build and the full protected administration/settings browser flow. Whole-directory
pixel comparisons, locale-specific ordering, every dialog/edited/notice state,
non-platform administration and complete Original backend authorization remain
unproven. This does not close a broad visual row or certify the new directory
change's remote build. The published `8935ff5e` baseline finishes all 85 jobs
successfully, including complete acceptance; the next directory head still
requires its own full CI.

Formal status remains **29 done / 20 partial**, with all eight broad visual rows
open. The bounded settings renderer gate is now proven on Linux; that result
must not be used as complete System administration or whole-product acceptance.


### Linux settings reference qualification (2026-10-21)

Published `6f7b0239` finishes [run 39503613658](https://github.com/jurei733/testcenter-rewrite/actions/runs/39503613658)
with 79 successful jobs, including the corrected exact Player-exit checks,
PostgreSQL, deployment and the other Source families. Administration reference
and final acceptance fail. All 24 administration views complete; Linux finds
one to four differing pixels at heading ink edges in several captures, while
the local comparison is exact. The failure remains fatal. Follow-up `b5430c6d`
also fails that family in run `39542338492`, despite matching heading box models.
Its actual Linux text/layout rectangles are equal. The next change aligns the
remaining inherited color scheme and literal heading whitespace with Source;
all 24 local pairs and all 15 captured heading text/style records match. However,
`6d87316a` also fails administration in run `39543317146`. Its separate parent-box
diagnostic exactly matches desktop navigation; a Theming edge pixel remains.
The follow-up restores only the proven Source text-container box models and
moves diagnostics after the General series, before the fresh Images document.
Resolution still requires a new Linux run. No parity row is closed:
**29 done / 20 partial**, with all eight broad visual rows open.

The subsequent local capture control shows eight Source pixels changing between
its first image and the next five, without input or changed layout. A reference-
independent barrier now requires three identical complete images and unchanged
geometry before recording either build; the final RGBA comparison remains
exact. Both builds share the same native page per theme/width, with origin-
scoped fixture authentication and a real protected Rewrite sign-in. All 24
local pairs and all 48 stability records pass, as do three real-browser negative
controls, 122 policy checks, Actionlint and the protected administration/settings
flow. Source window overflow ownership and Material text boxes are aligned.
These are bounded local observations; current Linux qualification remains open.
The full parent response also exposes a separate missing-version Source reload
race (78 successful/three failed jobs overall). That reference now waits for a
new document, exact unit route and recreated frame. All twelve local version
cases pass with those witnesses; its original content/URL assertions remain.

### Paired settings pages and acknowledged exit baseline (2026-10-20)

The new required administration reference family compares 24 complete visible
settings viewports against the actual unchanged Source: both tabs, initial and
natively scrolled bottom states, all three themes and 1280/390 by 844 px. The
complete local wrapper passes with zero differing RGBA pixels and matching
hashes. Its evidence corrects early tab activation, pagination/theme-preview
box sizing, inherited button fonts and the unassigned-image placeholder. Actual
protected browser actions also clear, save and reassign the undefined slot
before checking the compatibility guard and native cascade. Every prior Source
task remains required; the reference set grows from 18 tasks/three families to
19/four, without changing the historical Linux profile.

Published parent `2878bcfc` completes [run 39496695102](https://github.com/jurei733/testcenter-rewrite/actions/runs/39496695102)
with 78 successful jobs; the Player-exit clock comparison and final acceptance
fail. Dependency audit, Source, PostgreSQL and deployment gates pass. The exit
test now observes its exact successful answer-save HTTP ACK and the client's
completed drainer before taking the immutable answer/clock baseline. A held-ACK
case proves that SQLite can already contain the answer while the client still
shows saving; no answer/clock assertions are removed. All 36 Original cases,
six Rewrite variants and missing-renderer recovery pass locally. Fresh Linux
confirmation remains required; this does not prove that the observed ordering
hole is the only possible cause of the prior intermittent failure.

Local validation also passes 1,949 frontend checks, 121 CI/reference checks,
development/production builds, Actionlint and the real protected administration/
settings gate. Initial JavaScript is 467.97 kB below the unchanged 470 kB cap.
The Source visual fixture uses read-only controlled API data; full Original
backend authorization, edited/dialog/directory states and complete-page/cross-
cutting acceptance remain open. Formal status stays **29 done / 20 partial**,
with all eight broad visual rows open. Complete publication CI is pending.

### Atomic Original assigned-image removal (2026-10-20)

The Original settings adapter now explicitly requests assigned-image removal.
The deletion, global/participant/operational bindings and audit entry commit
together in every store. A later upload of the same filename receives a new
identity without restoring old bindings; replacing a still-existing filename
retains its identity. Missing/false cascade policy preserves the old in-use
rejection. Actual pinned Source PHP and PostgreSQL DDL are verified before the
Source build, and its foreign-key cascade executes in the PostgreSQL tests.
Store/HTTP tests include authorization, orphan operational scopes, stale writes,
cross-connection PostgreSQL serialization, late audit failure and failed File
manifest commits. Original settings/controller and production-browser checks
cover the native removal action and versioned gallery refresh.

Local validation passes all 3,624 unit/frontend checks, 117 CI/reference policy
checks and 1,843 PostgreSQL integration checks in a fresh owned database. The
focused command passes 39 checks with PostgreSQL in approximately 4.2 seconds;
the production administration/settings browser gate also passes. Development
and production builds pass; initial output is 467.97 kB under the unchanged
470 kB cap. Published parent `36113122` completes all 80 jobs in
[run 39490598043](https://github.com/jurei733/testcenter-rewrite/actions/runs/39490598043).
That run qualifies the parent; this slice still needs its own remote run.

This closes the assigned-image deletion difference identified below. It does
not close concurrent whole-settings replacement, wider public/participant image
cache freshness, full Original backend authorization or complete-page visual
acceptance. The administrator row stays partial: **29 done / 20 partial**, with
all eight complete-page visual rows open. Fresh complete publication CI is
required for this change.

### Source settings audit reopens administrator parity (2026-10-20)

Direct inspection of pinned Source settings/assets revealed an
assigned-image deletion difference (addressed above) and unqualified cross-client replacement
semantics. The administrator row is reopened as partial: the authoritative
49-area matrix now has **29 done / 20 partial**. All eight complete-page visual
acceptance rows remain open. New German settings controls, 102 Source text
entries and real protected save/upload/assignment flows are implemented and
locally qualified, but do not establish the missing full equivalence. See
`ORIGINAL-UI-PARITY.md` for the exact scope and remaining image differences.


### Attachment text inheritance and literal PDF fields (2026-10-20)

Current Source remains `eedae41840cbe90e5547c0211da818bdf620f5aa` on a fresh
fetch. Published parent `d39d8d46` now has a completed successful full workflow
[`39187723764`](https://github.com/jurei733/testcenter-rewrite/actions/runs/39187723764),
including its previously failing timer and shared-flow jobs. That qualifies the
parent, not the follow-up described here.

The attachment manager and camera now read global < authenticated operator
`am_*` text, with the Original template-pipe fallback after an empty override.
Padded/multiline values survive. These runtime keys do not add invented entries
to the 102-default editor. The selected QR-page template uses the separate
direct-value rule; HTTP omits an empty template like Source's backend client,
but transmits a nonempty whitespace-only or padded value exactly. A temporary
editor override is discarded when the manager's authenticated scope changes.
Source fallbacks, HTML and PHP are byte/hash-pinned in
`current-attachment-text-reference.json`, with the existing MIT notice retained.

Original PDF `%CODE%` now substitutes the started participant's second-code
suffix (empty for an uncoded login), rather than the unrelated QR attachment ID.
The authorized attachment projection carries that suffix and its authored group
label without new storage. Replacement values containing JavaScript `$&`,
backtick/apostrophe or `$$` tokens are inserted literally as PHP `str_replace`
does. Original batch document titles list distinct authored group labels in
first-seen order. The Rewrite-specific CODE and batch-title behavior is retained.
All three PDF mismatches reproduce independently against parent `d39d8d46`.

Production/core builds pass; initial output stays 469.88 kB below the unchanged
470 kB cap. All 1,876 frontend checks and 231 focused attachment/PDF/lifecycle
checks pass. The protected attachment HTTP case, including a real coded roster,
single PDF, typed attachments and group isolation, passes separately on Memory,
File and SQLite. `smoke:ui:attachment-custom-text:built` passes 16 actual
production Chromium/SQLite cases: both interfaces at 1280/390 px with defaults,
global values, empty login overrides and padded multiline login values. Every
case signs in, verifies the scoped inventory, downloads the actual PDF and
checks its exact query, rejects a foreign group's export and opens the camera's
authored labels. The gate is included in Quick CI; source-execution regressions
run with the frontend suite. Desktop/mobile screenshots were inspected.

This is a functional text/export correction. Full Original attachment-page
layout, extended PDF glyph/markup identity, physical cameras, complete current
CI and production acceptance remain separate. The formal matrix remains 30
complete / 19 partial and all eight full-page visual acceptance rows remain open.

For the autonomous continuation requested on 2026-10-20, the planning range is
roughly 4–8 engineer-weeks to complete functional, whole-page visual and
operational acceptance, with roughly 1–2 weeks attributable to functional
qualification alone. This is a judgment range from the explicit remaining
matrix, not elapsed autonomous runtime, a commitment or the historical 94%
functional estimate. Full-page operator/workspace/monitor rendering and wider
production package, Player and storage/device qualification dominate uncertainty.

### Monitor fixture expectation and owned route diagnostics (2026-10-19)

Published `b9345905` completes workflow `39185026985` with 26 successful and
12 failed jobs. Eleven shared browser jobs reach the same obsolete imported
profile expectation: the `gm_col_personLabel` override was also expected in a
generated filter label. Both expectation sites now use the separate
`personLabel` fallback; the column override is still checked independently.
Two strict Original-19 Chromium/SQLite cases import the actual profile, sign in
with its monitor account, verify column/target independence with and without
an explicit runtime target key, and toggle/reset the real profile filter.

The separate participant-console job stops in the eighth controller-timer
case with an unhandled `route.fetch: read ECONNRESET`. Its cause remains
unproven. The unchanged four-case local Zero-Tick matrix passes, as does the
four-case observed matrix and the complete 22-case observed timer matrix.
Timer balances, saved answers, clocks, sibling/parent equality, application
counts, legacy FIFO and idempotency assertions remain unchanged.

Owned route callbacks now record failures for the scenario, preserve native
causes and record the phases where work starts and failures are observed.
Rejected routes are explicitly completed, and their callback promises are
settled after failed-scenario disposal. Successful scenarios still wait for
their handlers before closing. An injected browser assertion remains the first
reported failure while a later cleanup transport/closed-target error is retained
separately. The before witness also retained that assertion, so this does not
establish masking as the cause of the actual CI reset. No transport retries are
added and genuine route/protocol failures still fail the gate.

Six tests cover these failure/cleanup contracts, including a real truncated
HTTP body and header-free bounded artifact serialization with unchanged native
causes. All 1,781 frontend checks pass. The timer gate now writes its own API
log and structured failure JSON under a configurable diagnostics root; failed
participant-console CI retains only those two file types for seven days,
excluding its SQLite data. The workflow YAML parses, and the configured nested
artifact-root failure witness produces both files. Full exact-head CI remains
required; this is stronger diagnosis, not proof the observed reset is fixed.

### Complete published CI baseline (2026-10-19)

Published `aafa0fbe` passes all 38 jobs in workflow `39182233472`, including
PostgreSQL, the full shared browser flow, participant-console Debug/native
routes/tabs, administration and synchronization gates. The later direct
participant and monitor text corrections below pass their local/source/browser
checks and still require their own complete remote run. This green baseline
does not establish production or physical-device acceptance; formal parity
remains 30 complete / 19 partial areas.

### Monitor filter pipes and direct values (2026-10-19)

Generated filter labels now read the exact Original `gm_filter_target_*` and
`gm_filter_type_*` keys directly, falling back to their target/type identifiers
only when empty. Negation keeps an authored empty value. The target dropdown
has a different Original rule: first the column template pipe with an empty
fallback, then the filter-target pipe with the target identifier. Type options
also use their identifier as template fallback. The negation checkbox retains
the Original `Nicht` fallback, while generated labels omit empty negation.
Runtime key patterns support those non-catalog reads without adding invented
defaults to the unchanged 54-key monitor catalog or 102-default editor.

Go-to restoration titles/content and both unlock-warning paths now retain raw
direct values. The actual Original filter method, command-response method,
service and pipe are pinned/executed with their full source hashes. The 431
additional checks cover 312 generated labels, 96 dropdown options, seven toggle
cases, 14 direct confirmations/notices and both complete target/type inventories.
On the previous implementation, 201 of the complete 611 reference cases fail;
all 611 now pass. Authored user filter-name prefixes and advanced sub-value
display metadata are outside this comparison's claim.

Eight real authenticated strict Original-19 Chromium/SQLite cases create and
activate filters at 1280/390 px. They verify defaults, empty login values over
global text, padded multiline text, and a configured non-catalog column key.
All 24 exact option/generated-label assertions and negation checks pass with
no page errors. Test accounts complete the actual required password change
through the API before a new real browser sign-in. All 1,773 frontend and 156
compiled contract checks pass; core and production web builds pass with the
unchanged 469.88 kB initial bundle and 470 kB error cap. Full remote qualification
of this follow-up remains pending.

### Direct participant controller text consumers (2026-10-19)

Participant error surfaces, timer warnings, navigation-denial text, Unit/Testlet
leave confirmations and fullscreen copy now use the same direct-value semantics
as the Original controller service/component. An explicitly empty scoped value
stays empty instead of reviving template fallback copy. The lazy Starter-exit
policy receives that same direct resolver. Timer warnings replace only the
first `%s`, exactly like the actual Original `String.replace` call. Ordinary
template-pipe consumers retain their own fallback behavior.

Both full controller source files are pinned with hashes to Original
`eedae41840cbe90e5547c0211da818bdf620f5aa`. Executing the actual Original
navigation, error, timer, leave and fullscreen methods against the actual
Rewrite consumers adds 63 comparisons. Nine of the 180 text-reference cases
fail on the previous implementation and all pass after the correction. Seven
additional Starter-exit checks cover empty/padded Unit, Testlet and timer
dialogs plus an empty completeness dialog. All 1,342 frontend checks pass.

Six authenticated, strict Original-19 Chromium/SQLite scenarios verify the
visible fullscreen prompt and timed-leave dialog in both interfaces for
defaults, empty local overrides over global text, and padded multiline text.
The exact text assertions pass; opening and cancelling issue no completion or
Starter-return mutation. Error and timer-warning text have source-execution
coverage here, not an additional real-browser claim. The production initial
bundle remains 469.88 kB under the unchanged 470 kB cap.

The previous shared flow passes Original ASPECT, the sample package and the
current Booklet Config, then fails at a native radio check in the protected
Controller case. That one call now uses the same explicit frame scroll/render
barrier already used by the neighboring Controller completion helper, while
retaining native `check()` and the subsequent buffered-answer assertions. The
fresh complete shared SQLite flow passes at `292169f7`, including the entire
Controller sequence, current Unit labels, monitor operations and attachments.
The later monitor text changes above have their own focused browser gates;
their full remote qualification and the attachment text inheritance remain open.

### Player readiness and complete fixture HTTP bodies (2026-10-19)

Published `b6bf7e94` finishes with 23 successful and 15 failed CI jobs. The
complete Debug suite and all seven native-route cases pass. Fourteen shared
browser jobs stop at the obsolete `Complete Test` expectation corrected below.
The remaining participant-console job reaches the native-tabs scenario and
reads an empty Player input immediately after the iframe mounts, before the
real Ready/Start replay restores its saved answer.

A headful production Angular/SQLite witness delays only the DemoPlayer's
actual Ready notification by two seconds. The old fixture reproduces that
exact empty-versus-`First trusted Ω` failure; waiting for enabled input and the
exact restored value passes all ten tab/crash scenarios. Backend answer,
pending-command, clock and tab-owner assertions remain intact. Runtime code
does not change.

The shared fixture also discarded the response bodies of 118 status-only JSON
setup calls, including large source/release responses. Those calls now await
complete body consumption while discarding chunks rather than buffering them.
Callers that read the returned response keep their existing behavior. Real
HTTP tests prove that successful headers cannot advance past a delayed body,
and that a truncated body still rejects. Participant credential-capture errors
also retain the original protocol cause while adding the owning method/path;
a real malformed chunked response verifies that error propagation.

All 1,272 frontend checks pass. The last longer shared flow passed completion,
response advisories and the earlier Player families, then failed with
`HPE_INVALID_CHUNK_SIZE` around Original ASPECT. Its cause remains unproven:
32 subsequent transfers of the same roughly 51.9 MB current-state payload pass
through native fetch, the participant actor, node:http and raw TCP chunk
validation. Draining ignored bodies corrects a confirmed resource-management
gap; it is not proof of the cause of that framing error. A fresh complete
shared flow and next-head remote qualification remain pending.

### Default completion and leave labels in the shared browser fixture (2026-10-19)

The longer local shared flow reaches participant completion after passing the
settings, systemcheck, account, role and session stages, then searches for the
old `Complete Test` fallback. The actual button now correctly resolves the
Original `login_testEndButtonLabel` default. The browser action and remaining
unit/timed-block confirmation and response-completeness advisory expectations
now use their exact Original keys, rather than old English fallbacks. A second
full local run passes completion and reaches the response advisory; its old
English expectation is likewise replaced with the actual Original default. No API or completion guard is relaxed.

Three draft/completion hints also named the fixed `Complete Test` label even
when a project customized that button. They now describe finishing the test
without assuming its visible label; their saved-response/readiness conditions
are unchanged. The production build remains 469.88 kB and all 1,268 frontend
checks pass. The fresh full flow passes these changed labels and later fails
at the separate ASPECT transport observation recorded above. Complete shared
flow and next-head remote qualification are still pending.

### Correlated Debug fixture acknowledgements (2026-10-19)

The `c887012d` participant-console CI job reaches the paused Debug check but
counts five logs against an expected four. An earlier native `debug off` had
not committed when the fixture captured its baseline. The test also treated
any successful test-log response as acknowledgement of the new, labelled
`debug off`, so an earlier queue entry could satisfy the wrong waiter.

A real headful Angular/SQLite reproduction delays only the earlier `debug off`
request by five seconds. The unchanged fixture captures three prior logs and
then observes five, reproducing the CI error. The corrected fixture awaits the
exact earlier log, both remote commands' correlated application receipts
(including persisted execution timestamp/sequence), and the exact labelled
new log before checking its delta. The same delayed witness passes the whole
Debug browser suite. The exact one-new-row/one-label checks and full equality
of the paused Run, parent session and timers remain unchanged. This correction
changes the browser fixture only, not runtime delivery or Original console
promise semantics; the fulfilled-handler timestamp checks still pass.

The next `b6bf7e94` CI run passes the entire Debug suite, including exact log
delta and fulfilled-handler timestamp checks. Its participant-console job
later fails in the separate native-tabs readiness check recorded above; the
overall workflow remains failed.

### Systemcheck text consumers, complete editor catalog and filter copy (2026-10-19)

Systemcheck rendering now keeps the selected check's empty and authored values
when resolving global < check scopes. An empty local override selects that
specific template's fallback; it no longer revives the global override.
Unconfigured values use all seven actual Original systemcheck defaults,
including the shared participant page-navigation token. The global editor now
offers every one of the actual catalog's 102 defaults (41 participant, 54
monitor, seven systemcheck). The Original template also uses
`gm_add_custom_filter` although its catalog omits that key. Both filter-editor
entry points now honor its global/login overrides and Original fallback while
the advertised monitor default catalog correctly stays at 54 keys.

The pinned service/production pipe executes against the actual Rewrite
systemcheck method in 56 cases: eight keys by seven authored-value/scope cases.
Seven further comparisons cover the runtime-only monitor filter key. Complete
catalog/default checks and six editor checks accompany these gates. The
Original systemcheck templates are pinned as full bytes/hashes. Their literal
fallbacks match, with one deliberate copy correction: the source joins
`das` + `Sie` without a space in the password explanation; the Rewrite retains
the correctly spaced wording from the Original default catalog.

All 156 compiled contracts and 1,268 frontend checks pass. Strict Original-19,
authenticated Chromium/SQLite covers five systemcheck value/scope scenarios in
both interfaces (desktop/mobile) plus three actual monitor logins: 13 browser
cases and 26 exact rendered-text assertions, without page errors. The complete
shared browser flow passes through systemcheck report handling. The new
systemcheck contract has an independent module entry point, so the catalog
stays with its lazy consumers: the production initial bundle is 469.88 kB,
within the unchanged 470 kB cap. Full shared browser verification is running.

Published `c887012d` completes with 22 successful and 16 failed CI jobs.
PostgreSQL passes all 1,814 tests, including all four raw content-import/reopen
cases and protected global/account text mutation/reopen. Fifteen browser jobs
stop at one obsolete offline subtitle expectation (`Start or Resume Test`
instead of Original `Testauswahl`). That expectation now uses the actual
Original default; the branding gate also uses the actual Starter key's default
rather than a different Login key's override. Local shared flow passes both.
The remaining CI failure is the separately reproduced Debug fixture race
recorded below. This is a failed workflow, not full remote qualification.
Formal parity remains 30 complete / 19 partial; production acceptance remains
open.

### Content text preservation and strict package manifests (2026-10-19)

The same raw-value guarantee now reaches Booklet and SysCheck imports. Their
XML readers use untrimmed character data; structured JSON and Booklet manifest
normalizers retain empty, whitespace-only and padded strings. Other metadata,
identifiers and ordinary XML text fields retain their existing normalization.
The actual pinned Original Booklet parser and both DOM traversal methods run
in Chromium 147; the actual Original SysCheck extraction method runs on PHP
8.3.35 / libxml 2.9.14. Both return the fixture's exact empty, padded, whitespace,
CDATA/entity-literal and zero values. The SysCheck witness sets `isValid` true
to isolate extraction; HTTP fixtures separately require native Original-19 XSD
acceptance. Full source bytes and hashes accompany both witnesses.

Four HTTP gates cover structured JSON, manifest JSON Booklet text, loose
Booklet XML with its actual Unit/Player dependency assembly, and SysCheck XML.
All four pass on Memory/File/SQLite; every File/SQLite result is read again
after reopening the server. Booklet dependency assembly also exposed a strict
intake defect: its selected IMS manifest was treated as Testcenter content and
rejected for having a `manifest` root. The selected, well-formed `manifest`
now uses the existing resource-graph checks. XML parsing, DOCTYPE, encoding,
archive integrity and each content member's native XSD checks still apply.
All 305 compiled backend checks and 172 Memory HTTP tests pass.
Four invalid packaged manifests and one standalone manifest remain rejected,
including a Booklet with a misleading manifest comment and no schema reference.

The preceding published `089cffc1` completes all 38 CI jobs successfully,
including PostgreSQL and full participant/operator browser gates. Its duplicate
push run is completed/cancelled. These later content changes have local
qualification and still require fresh full remote CI. Complete parity remains
30 complete / 19 partial; remaining direct-read callsites, editor default keys,
real production-package/staging acceptance and physical-camera checks remain
open.

### Exact custom-text values through settings, accounts and rendering (2026-10-19)

Global and operator-account normalizers previously trimmed text and discarded
empty values after correct roster extraction. This could revive a global
monitor headline that an empty login override intentionally suppressed. Both
protected APIs and their Angular editors now retain authored strings exactly;
removing a key explicitly inherits the broader scope. Existing entry/key/UTF-8
byte limits still apply to all authored whitespace. The editor also rejects
primitive JSON instead of interpreting it as an empty replacement map, and
uses own-key checks for empty overrides and catalog defaults.

The pinned Original CustomtextService, production pipe and AppConfig methods
execute with actual RxJS in the regression gate. They distinguish direct reads
(empty remains empty) from template fallback (an empty value uses the supplied
template). Twenty-eight comparisons cover both participant and monitor scopes.
Eighteen further comparisons execute the actual Original TimerData getter and
notice expression: the start notice appends rounded minutes (`1 min` for 62
seconds) directly to the authored prefix. No prefix trimming or extra space is
introduced. Existing browser expectations now use that format and the actual
Original default messages.

JSON roster maps, value objects and entry arrays also retain empty and padded
text; identifier normalization is unchanged. All 156 compiled contract tests,
1,196 frontend checks and 168 Memory HTTP tests pass. Protected settings,
account creation/update, fresh sign-in, oversized-value rejection and durable
reopen pass on File and SQLite. Real authenticated Chromium/SQLite proves
that an empty imported login headline overrides a global headline, a padded
pause label survives, and a JSON roster reaches participant sign-in unchanged.
Starting its real 62-second timed block renders the exact padded prefix plus
`1 min`, without page errors. Initial bundle size is 469.79 kB under the
unchanged 470 kB error cap.

This closes these normalization/rendering paths. Booklet/SysCheck import values,
remaining direct-read callsites and runtime-only monitor keys still require
separate source-backed checks; the formatting oracle does not qualify complete
timer reentry or production operation. Formal status remains 30 complete /
19 partial. Full remote qualification of this change is pending.

### Explicit GET for the shared Booklet corpus adapter (2026-10-19)

Published `cb530787` CI completes with 24 successful and 14 failed jobs. All
14 failures are the same test-helper integration error: release detail was read
without an explicit method, so the main smoke's default-POST adapter sent POST
to a GET-only route and received 404. Earlier standalone acceptance used an
implicit GET default and could not detect this mismatch. Production routing
and authorization remain correct.

The helper now explicitly requests GET. A default-POST adapter regression fails
before this change and passes afterward. The strict, authenticated, complete
20-case Angular/SQLite fixture is also rerun through that same default-POST
contract and passes all cases. Main CI coverage remains mandatory; the adapter
fix does not weaken the API or bypass the failing corpus stage. The prior
native-route correction passes its complete participant-console CI job.

Published `089cffc1` subsequently completes all 38 workflow jobs successfully.
The preceding `cb530787` remains recorded as failed. Later local runtime
changes require qualification on their own published head.

### Original roster XML text and structural content (2026-10-19)

A self-closing `CustomText` previously consumed its next sibling and lost that
sibling's key. XML comments and CDATA could also be interpreted as real Login
markup; a commented-out participant was imported as an active roster entry.
Custom-text extraction now walks XML tokens, preserves empty/authored text,
normalizes literal XML line endings and decodes named/numeric references once.
The structural roster view removes comments/processing instructions and escapes
CDATA as literal text, while custom texts retain their original character data.
Participant and operational-login parsing use the same prepared structure.

The actual pinned Original `XMLFileTesttakers::getCustomTexts` body executes on
PHP 8.3.35 / libxml 2.9.14 with native SimpleXML. Its 14 fixtures yield 28 paired
participant/operator checks. They cover empty/self-closing fields, following
siblings, CDATA/markup, comments, instructions, references, whitespace, zero,
prototype-like keys, hidden Login examples and actual CDATA Booklet IDs. All
153 compiled contract tests pass. Three new structural checks fail before the
preparation fix and pass afterward; the earlier regex fails 16 of the first
18 native text comparisons.

Strict Original-19/native-XSD HTTP gates pass on Memory/File/SQLite: 13 valid
rosters per store retain exact text through import, operational candidates,
participant sign-in and resumed runtime reads. File/SQLite reopen retains all
13 maps. An empty CustomTexts section still fails its unchanged XSD requirement
for at least one child. HTTP fixtures add the required schema reference,
Metadata and Group label; the extraction oracle alone does not prove XSD validity.
All 167 Memory HTTP tests and 1,145 current frontend checks pass. Initial bundle
size stays 469.75 kB under the unchanged 470 kB error cap.

This qualifies roster parsing and participant delivery, not all later operator
account normalizers or full custom-text/production acceptance. Formal status
remains 30 complete / 19 partial. New-head full remote qualification is pending.

### Current fixed monitor Booklet diagnostics (2026-10-19)

Current Original `eedae418` / change `cc3fd9bc6` removes the four
`gm_booklet_error_*` custom-text keys and renders fixed diagnostics for
missing IDs/files, malformed XML and general Booklet access failures. The
Rewrite still advertised 58 monitor keys and let stored legacy overrides
replace those messages. Its catalog now exactly matches all 54 current
`gm_*` keys and defaults; the four error states use the current fixed copy.
Existing stored unknown overrides remain data but cannot alter these labels.

The complete actual Original catalog JSON and monitor template are pinned with
source hashes. Six source-reference checks pass, including every catalog key/
default and all four template messages. Four compiled catalog tests and all
1,144 frontend checks pass. A production Angular/SQLite browser witness with
real operator login and persisted legacy overrides fails against the preceding
built UI and passes all four corrected labels; only the four malformed monitor
rows are controlled response fixtures derived from a real scoped Run. Broken
rows remain unavailable for batch commands. This does not claim native
corrupt-package acceptance or a complete live Original UI comparison.

The production Initial total is 469.75 kB under the unchanged 470 kB error cap.
This section records local qualification at `1f15b6cb`; subsequent publication
and workflow results are tracked in the newer entries above.
Full parity remains 30 complete / 19 partial; production acceptance stays open.

### Bounded browser-fixture credential capture (2026-10-19)

The authenticated browser fixture's HTTP actor awaited all pending browser
JSON captures repeatedly until none remained. A regression witness shows that
an unrelated response arriving after an API call started can extend that call's
credential barrier. A continuous stream can therefore starve fixture API work.
The new test fails on the preceding helper and passes with a snapshot of the
captures already in flight when the call starts.

A body that does not finish now fails the fixture after 30 seconds with only
its pathname in the diagnostic. It does not issue a fallback request, expose
query credentials or change production authentication. Late completion still
learns the real issued credential for subsequent calls. All five focused tests
and all 1,138 frontend checks pass with zero failures/skips/cancellations.
The preceding `ui-ops` job ultimately passes; the credential-starvation witness
is an independent fixture defect, not a confirmed cause of a remote failure.
The complete `3eb48b8a` workflow finishes with 37 successful jobs and one failed
native-route fixture. No job was canceled: a cancellation request made during
the final status transition was rejected because the workflow had completed.
Complete new-head CI remains necessary.

### Native route smoke save ownership (2026-10-19)

PR CI `39170753534` at `3eb48b8a` fails in the native-route browser fixture:
the second Unit answer is absent after Goto and route reentry. The former
fixture waits for any `save-progress` reply, even though startup/focus logs use
the same endpoint. A real-browser witness satisfies that gate with a log-only
packet before any answer input. This proves the fixture cannot establish the
claimed closed-answer precondition; it does not alone identify every cause of
the remote missing answer.

The held reply now belongs to `first-2` and the exact trusted answer. A preceding
real focus explicitly exercises an unrelated save and proves it does not open
the gate. All seven local production-bundle/SQLite browser checks pass, retaining
exact answer/clock preservation, Goto-before-reply, canceled route continuations,
terminal preparation and replacement-Run isolation. Runtime behavior and final
answer assertions are unchanged. Complete remote confirmation is pending.

### Current Original 56-account Booklet Config corpus (2026-10-19)

An explicit live-source audit finds 56 Booklet Config cases in Original
`eedae41840cbe90e5547c0211da818bdf620f5aa`; the previous current package pins
51. Cases 40/41 now use modern toolbar-label keys, and 52–56 add authored short
labels and missing-short-label fallbacks for toolbar, navigation and header.
The refreshed package retains all older fixtures, adds exact current overrides
and five Units with current 17.6 schema references, and pins the complete 56-account roster.
All 63 source files (56 Booklets, five Units, Player and roster) independently
match that Original Git revision byte-for-byte. Forty-five unchanged Booklets
retain their existing source fixtures; eleven use explicit current overrides.

125 contract checks pass. The production HTTP corpus gate explicitly requires
the Original-19 profile and native XSD validation and passes on Memory, File
and SQLite: all 56 Booklets stage without diagnostics, all 56 real roster
accounts are classified, and 24 real participant sign-ins/resumes cover the
existing entry points plus all five new cases. Runtime projections preserve
the two Unit aliases, optional short labels and independent toolbar/navigation/
header policies. The strict package uses Original workspace files without an
invented IMS migration manifest; that additional manifest requires the separate
compatibility profile and initially fails strict root validation as expected.

All 20 production Angular/SQLite browser cases also pass: five exact new
Booklets × both interfaces × 1280/390 px viewports. They use the real password
roster and unchanged Player/buffer defaults, check full/short/fallback labels
independently in header, toolbar and navigation, preserve full iframe metadata,
enter a native radio answer, move through the repeated Unit alias, and restore
the same Run, response data/types/clocks and checked control after reload.
No operator token enters the participant requests and no page errors occur.
The complete browser gate now executes these cases alongside the earlier 32
synthetic native-label cases. Other current-source schema/config drift, complete
package acceptance and full production readiness remain open; formal parity
stays 30 complete / 19 partial. The preceding `3eb48b8a` CI completes with 37/38 jobs successful; its failed
native-route fixture is corrected separately. Full new-head CI remains open.

### Auxiliary deep links and full Angular camera visibility (2026-10-19)

Initial navigation can still expose `Router.url` as `/` while a camera or public
information route is being resolved. Previously the shell treated this as the
application entry and forced `/home`, discarding the requested route. Startup
now identifies only actual `/`, `/app` and `/app/` entry paths as defaults.
Eight actual-method cases fail against the previous source; all 19 pass after
correction, including camera/legal/privacy/accessibility deep links, both
transient Router URL values, normal entry defaults and legacy hash login.
All 1,136 frontend checks pass and production initial size remains 469.99 kB
under the unchanged 470 kB error cap.

The same direct camera entry now reaches its protected operator guard with
its return URL intact. After real demo authentication, an independent raw
Chrome process opens the complete built Angular camera application and starts
its synthetic camera through native UI. Actual native minimization produces
`document.hidden=true`, inactive camera, cleared video and ended old tracks.
Native restoration produces a visible, active camera and a distinct new stream
while the old tracks remain ended. The probe reads DOM/stream/native-window
state through public CDP without SDK focus emulation or visibility overrides;
it does not inject a capture host, Angular state or a decoded QR. Browser and
owned API exit cleanly. This qualifies complete Angular window pause/resume
with synthetic media; physical rear/front hardware acceptance remains open.

The preceding printed-camera head `820bf4e2` now completes its full PR workflow
with 38/38 successful jobs, including 2,639 unit/frontend checks and complete
SQLite/PostgreSQL browser gates. The newly combined head requires its own full
CI qualification. Formal parity remains 30 complete / 19 partial.

### Native component camera visibility qualification (2026-10-19)

A fresh raw Chrome process now runs the actual capture-component methods,
camera scanner and shipped QR worker with an owned synthetic video device.
It attaches directly through public CDP, without the Playwright SDK's focus
emulation or any replacement of `document.hidden`. Native UI minimization
produces an observed minimized window and hidden document: the camera becomes
inactive, video `srcObject` clears and every old track ends. Subsequent native
window restoration produces a visible document, active camera and distinct
new stream while the old tracks remain ended. Both native window states and
visibility events are retained, and the owned browser process exits cleanly.

This closes the independent native component-method visibility witness that
previous probes could not establish. The subsequent full Angular witness above additionally qualifies the built
application; physical-camera acceptance remains open. Earlier SDK timeout/startup failure logs
remain as separate failed attempts, rather than being reclassified as passes.

### Declared UTF-7 XML without transport-codec expansion (2026-10-19)

The previous runtime rejects a valid UTF-7 Booklet with
`source_document_xml_encoding_unsupported`. An isolated official PHP 8.3
Debian Bookworm runtime, matching the Original Dockerfile's PHP/distribution
family, reads its exact `Ä + 日本` label through SimpleXML and validates the
Booklet against the current Original-19 profile's 18.0 XSD. This is a native
runtime/schema witness, not execution of the complete Original application.
The cached Alpine PHP runtime does not support this encoding, so host-native
XML acceptance alone is not used as the deployment compatibility oracle.

A separate strict decoder now accepts `UTF-7`, `UTF7`, `UTF_7` and
`unicode-1-1-utf-7` in a readable leading XML declaration. It validates direct
bytes, complete UTF-16BE units, zero padding and surrogate pairs before import.
Implicit shift termination and shifted ASCII remain valid, and authored U+FFFD
is retained. Corrupt bytes, incomplete shifts and undefined Unicode fail
without publishing. Bare `+`/`+!` remain rejected under the
[RFC 2152](https://www.rfc-editor.org/rfc/rfc2152.html) grammar even though the
Debian library silently discards their shift marker. This deliberate boundary
avoids reproducing silent source-data loss. UTF-7 is absent from the generic
single-byte fallback: a MIME-only charset or an embedded XML declaration in
JSON cannot activate this decoder. BOM/declaration mismatch and decoded
DOCTYPE rejection remain enforced.

All 1,617 backend checks pass (114 lifecycle/API, 274 compiled core, 1,229
application/API groups); the existing exact camera frontend revision separately
passes 1,117 frontend tests. The focused four-store set passes 205 codec/import
checks including PostgreSQL 16, native strict XSD validation and durable reopen.
Six real HTTP corpus/ZIP cases pass across Memory, File and SQLite. They retain
the four UTF-7 alias labels and isolate a corrupt Unit and its dependent graph
from a valid UTF-7 sibling package. Whole-head CI remains a separate gate.
Text-encoding parity remains partial because other registered encodings and
production package variants still lack representative acceptance evidence.

### Capture confirmation and continuous-page lifecycle (2026-10-18)

The current Original stops the camera before confirmation, presents the
captured page beside its target/actions, and resets the target and starts the
next scan after successful upload. The Rewrite now follows that lifecycle.
Manual camera capture and selecting a device photo stop live decoding; stale
manual encoding cannot stop a replacement camera. Confirmation replaces the
camera/QR selector with the captured page. Desktop controls sit beside the
preview and mobile controls follow it, without the former duplicate inactive
camera panel. New capture clears the photo and target and restarts scanning.

Successful upload resets its completed target and starts the next scan, while
a separate three-second notice retains the upload result through camera status
changes. Failed uploads retain their exact photo/target for retry. Destruction
cancels notice timing; existing scope, target and capture-version guards still
reject obsolete callbacks. Five actual-method regressions extend the focused
camera/lifecycle set to 112 passing checks. All 1,117 frontend tests pass, and
the production build stays 469.99 kB under the unchanged 470 kB error cap.
Built image/manual, rear and front sequences pass 62/60/60 steps, including
native new-capture reset, automatic next-scan state, 1280/390 px layout and
closure of every observed worker.

The subsequent raw-Chrome native component visibility witness above now
qualifies actual minimize/hide/stop and restore/resume transitions; the later
full Angular witness above also passes. Physical-camera acceptance stays open. Earlier focus-emulated
and startup-failed probes remain failed evidence. The `820bf4e2` PR CI now finishes 38/38 successfully, including its full
image/rear/front attachment job. Its redundant push
workflow was cancelled with the full PR gate retained. Formal parity is 30/19.

### Printed A4 camera framing and QR isolation (2026-10-18)

The camera now uses one geometry for its A4 preview, encoded page and QR search.
Against `7178a463`, the native regression recognises the real printed QR but
cannot decode it from the subsequently saved centre crop. The corrected photo
retains the same selected code, so scan success alone cannot satisfy this gate.
The current Original's 210/297 mm page and 20/20/40 mm QR placement retain its
0.9/1.1 search allowance. Rear capture uses the left page; a mirrored front
preview uses the right source page, with its QR guide mirrored on screen.
Portrait input is bounded to the available frame. Encoded pixels retain their
readable orientation and positive dimensions rather than reproducing the
Original draw method's negative-destination behavior. A standalone Chromium
execution of that Original method with an owned pattern produces a reversed
rear image and transparent front image; this is a method-level witness, not
execution of the complete Original camera application.

Live decoding no longer falls back to an unrelated QR outside the printed
region. Saved QR images retain full-image decoding. The owned fake-camera
fixture places its real QR on the printed page instead of at the frame centre;
the front fixture also identifies its actual simulated facing through the
device label. A native Chromium gate executes the real scanner, shipped worker
and capture methods: both facing cases produce a nonempty 509x720 image whose
QR decodes to the selected code, and a valid outside QR causes no lookup/photo
while the camera remains active. Frame/guide proportions pass at 1280 and 390 px.

All 107 focused camera/lifecycle and 1,117 frontend checks pass; the production
build remains 469.99 kB under the unchanged 470 kB error cap. The real Angular
rear and front camera flows pass 60 steps each, including scoped lookup, capture,
confirmed upload, manager preview/deletion and worker closure. The image/manual flow passes 61 steps, including invalid/inverted QR recovery
and late native-encoding isolation. New-head full CI is qualified separately. CI now includes the full
front-camera flow as well as image and rear flows. Physical device visibility
and complete Original capture layout remain open; formal parity stays 30/19.

The preceding HTTP checkpoint `7178a463` finishes both workflows with 38/38
successful jobs, including 2,629 unit/frontend and 1,732 PostgreSQL-16 tests,
complete SQLite/PostgreSQL browser jobs and monitor-review. Its separate local
browser attempt fails at step 309 with SQLite code 14 during measured disk
pressure; the exact underlying cause is not established by that error alone.
The owned database passes a later read-only `quick_check`. Retain that failed
log independently from the complete remote qualification.

### Received but unread HTTP bodies (2026-10-18)

Both `d333c94b` workflows finish 37/38 green. The PR run passes the complete
SQLite browser suite and monitor-review; its PostgreSQL browser reaches the
unchanged server-health gate with two incoming-stream resets. Both have
`bodyComplete: true`. HTTP-parser completion does not imply application-reader
completion: asynchronous authentication may leave all received bytes buffered
when the client disconnects. A real socket regression reproduces that state
and fails against the preceding reader with `Error: aborted`.

The incoming-body boundary now checks `readableEnded` rather than `complete`,
still requiring the request's abort flag and an `ECONNRESET` thrown by that
specific incoming iterator. Resets after consumption, resets without an abort,
other stream errors and downstream failures retain their error path. A second
real production-API regression holds the native body iterator until the whole
body arrives, disconnects the client, and proves cancellation without parsing,
application validation, internal errors or leaked request metrics. The earlier
incomplete-upload and malformed-JSON checks remain.

All 26 focused checks and all 2,629 unit/frontend tests pass without failures,
skips or cancellations. Current-head remote and full PostgreSQL browser
qualification remain open. The separate `d333c94b` push monitor-review job times
out waiting for the transient timer-ended notice; the same exact revision's PR
monitor-review and full SQLite jobs pass. Preserve that failed log and inspect
fresh qualification before attributing a new timer defect or weakening the gate.
Formal parity remains 30 complete/19 partial; production acceptance is open.

### Client-aborted uploads and HTTP accounting (2026-10-18)

The `09497d51` PostgreSQL browser run reaches the final health assertion but
fails on a client-aborted `test-logs` upload logged as an internal failure.
A real partial JSON upload reproduces that same `ECONNRESET` failure before
the correction. Its closed response also leaves `activeRequests` incremented.

The incoming-body iterator now marks only a proven reset of an aborted,
incomplete upload as transport cancellation. The API does not process partial
JSON or attempt a response on that closed connection. Resets without that
body-stream proof and downstream/storage errors retain their original error
path. HTTP finish/close accounting settles exactly once, distinguishes
completed from aborted responses and exposes `abortedRequests` in JSON and
Prometheus metrics. Capability-bearing resource paths remain redacted in the
new informational abort event. Handler lifetime and storage shutdown drainage
remain independent of the closed socket; the server failure gate is unchanged.

All 23 focused checks pass, including the real socket abort, five classifier
cases, normal malformed JSON, shutdown/SSE drainage and actual SQLite internal
failures. Fresh complete unit/frontend qualification passes all 2,626 tests;
all 166 Memory HTTP checks, 43 loading/overlap groups and the 469.99 kB production
build pass. An earlier local contention-test timeout coincides with a verified
901-second host sleep; the complete rerun passes without cancelled/skipped tests.

Exact XML revision `06db6347` passes 2,620 unit/frontend, 1,732 PostgreSQL-16
tests and the complete PostgreSQL browser job. Its push is 37/38 green: the
remaining console smoke emits `Route is already handled` while fulfilling an
old held view. The probe now recognizes only a successful held read with an
explicit browser `net::ERR_ABORTED` after its accepted Resume, still requires
an actually delivered current view and every existing state/clock/log assertion,
and keeps unexpected route failures fatal with primary diagnostics.
Current-head full CI and complete browser qualification remain separate; formal
parity is still 30 complete/19 partial and production acceptance remains open.

### Authored XML replacement characters and undefined legacy bytes (2026-10-17)

Current Original `eedae41840cbe90e5547c0211da818bdf620f5aa` validates uploaded
XML with `simplexml_load_string`. Native libxml accepts a correctly encoded
U+FFFD (`�`) and rejects undefined IBM857 bytes. The Rewrite previously rejected
both through xmldom's replacement-character warning, including valid UTF-8/16
metadata. Invalid bytes were already blocked; this correction does not describe
a previously accepted corrupted import.

Raw byte validation now recognizes undefined bytes in the allowed legacy
single-byte pages and returns `source_document_xml_encoding_invalid_bytes`.
The primary XML validator and dependency/Unit projections ignore only xmldom's
exact nonfatal replacement-character heuristic. Actual parser errors, other
warnings, fatal UTF decoding, DOCTYPE and XSD guards remain enforced. Authored
characters survive Booklet metadata, Unit definitions and strict Original-19
SysCheck question/label projection.

All 72 compiled Memory/File/SQLite checks pass, including all eighteen undefined
bytes in IBM857/864/869, UTF-8/UTF-16LE/UTF-16BE, native XSD import and durable
reopen. The optional PostgreSQL suite passes all 96 four-store checks against an
owned PostgreSQL 14.24 server, which is stopped afterwards. These checks are
included in unit and PostgreSQL CI. The actual HTTP corpus adds 21 encoded cases
and preserves an authored character in the valid sibling of a damaged ZIP graph.
All 2,620 unit/frontend tests pass (1,109 frontend). Complete Memory, File and
SQLite HTTP suites pass 166 checks each (498 total), including the new encoded
cases and mixed ZIP graph. File/SQLite qualification was rerun sequentially
after the parallel attempt exhausted the host disk; its failed logs are retained.
The fresh production dependency audit has zero vulnerabilities. New-head remote
qualification remains separate.

The preceding `09497d51` browser checkpoint passes the full 548-step SQLite
suite, including all Player/recovery/label/monitor/attachment/result-deletion
flows. That run predates this XML correction; it is not new-backend browser or
PostgreSQL-16 proof. Formal parity remains 30 complete/19 partial and production
acceptance stays open.

The `09497d51` push finishes with 37/38 passing jobs. Its PostgreSQL browser run
reaches the final server-health assertion and fails on a client-aborted
`test-logs` upload (`ECONNRESET`), recorded as an internal API error. Investigate
request-abort classification and metrics without weakening the server failure
gate or treating downstream/storage failures as cancellation.

### Monitor next-block selection after asynchronous Goto (2026-10-17)

The full production-browser run passes the six STARS recovery phases, official
Player families, complete Original Test-Controller package, all 32 Unit-label
cases and bulk Pause/Resume, then exposes a real next-block selection gap. A
Goto receipt reports the dispatch-time Unit, so advancing from that field can
clear the target after jumping to the first block. Current Original
`eedae41840cbe90e5547c0211da818bdf620f5aa`,
`group-monitor.component.ts::selectNextBlock`, advances from the selected block.

Single Goto now retains its requested target through the asynchronous receipt.
Batch Goto resolves the first accepted Run's own target from the submitted
variant groups, including partial failure. Neither path treats the receipt's
old current Unit as the destination. Manual selection, last-block clearing and
fully failed batches retain their respective behavior. Six tests execute the
actual facade methods; three fail against the prior production facade and all
six pass after the correction. The full frontend suite passes 1,109 tests and
the production build stays 469.99 kB under the unchanged 470 kB cap.

The backend is unchanged from the 1,439 unit and 1,636 PostgreSQL-16 checks
qualified at `51c6d7b9`; the combined unit/frontend count is 2,548. Full browser
and current-head CI qualification remain open. The formal count remains 30
complete/19 partial, with no release or production acceptance claimed.

The same published `34d00de4` subsequently passes all 2,548 unit/frontend and
1,636 PostgreSQL-16 CI checks without failures/skips/cancellations. The complete
local browser run passes the former auto-next failure and reaches the later
result-preservation Pause, where another old fixture treats the dispatch
snapshot as the applied state. It now requires the exact command's execution
activity and the resulting paused Run/timer before retaining the snapshot for
deletion checks. A downloaded CI outbox failure contains only a newly enqueued
real FOCUS log after answer recovery; the gate now waits for the entire outbox
to drain instead of assuming an unrelated later log is already absent. Exact
restored answers and log de-duplication remain mandatory. All 33 focused monitor,
participant-credential and command HTTP cases pass; complete browser/CI reruns
remain distinct qualification.

### Player startup input and asynchronous monitor receipts (2026-10-17)

Published `26bc0965` finishes CI with 24 passing and 14 failing jobs. Downloaded
logs identify thirteen failures at the same monitor-issued history expectation
and one at rapid native Pause after a resumed Player. Monitor-issued receipts
retain their dispatch-time status with `effectsDeferred: true`; the browser
applies the command separately. The full browser fixture now checks that exact
intent snapshot, keeps its real browser-v1 receiver alive through the command
chain, and still requires the resulting durable status and Participant UI.
Bulk Pause/Resume likewise distinguish the accepted snapshot from application.
The isolated command target explicitly receives, ACKs and applies the command
through authenticated participant HTTP routes. Neither dispatch nor ACK may
change its status, Unit or lock. Termination retains the paused, locked Run and
answers with an inactive controller entry and no completion timestamp; runtime
and monitoring must show that exact state, separately from immutable history.
A focused real SQLite/HTTP run executes the actual smoke helper and passes both
Goto and Terminate plus answer/clock retention and scoped history assertions.

The Player host now blocks interaction while loading and covers the mounted
iframe with its progress surface, matching the current Original controller's
loading overlay while preserving iframe layout and startup. The local Demo
input remains disabled until Start supplies a nonempty session, after restored
data is installed. A deterministic production-browser gate holds Ready, enables
the owned fixture's control to model an early third-party input, and proves that
native click/typing cannot enter an answer. After Ready/Start, the control becomes
usable. Rapid Pause still follows new trusted input without waiting for its save;
the fixture first waits only for the previously saved answer to be restored.

Fresh validation passes all 2,542 unit/frontend tests (1,103 frontend), all 16
Debug browser groups and the production build at 469.99 kB under the unchanged
470 kB cap. Full browser/overlap and current-head remote qualification remain
separate. Formal parity remains 30 complete/19 partial; production acceptance
is open.

The held-runtime terminal probe now requires the exact terminal application
before testing its committed state: a preceding Resume may already have an
unrelated held read. Completion-route failures are collected and rethrown by
the probe, and the primary error is printed before teardown; they cannot silently
pass or replace the original failure with an unhandled cleanup rejection.

### Participant input capture, locked Starter and direct-entry rendering (2026-10-17)

The first published CI runs for `d07446f4` exposed five shared browser failure
sites. Native Pause/Goto now retain the existing 200 ms Player-input capture
interval before retiring the frame, then drain their own closed buffers without
waiting for HTTP acknowledgement. Route/Run replacement during that interval
cancels the old handler. This preserves the real Player's just-typed answer
without changing the independent command continuation documented below.

A monitor's accepted termination intent is applied by the participant and returns
to the Starter with an inactive controller entry and the requested lock. The
paused Run, answers and unset completion timestamp remain intact. The Starter
disables a locked/completed selected assignment, still permits another available
assignment, and no longer renders an orphan response editor in Rewrite mode.
The controller surface still renders a code gate or loading/error state before
there is a current Unit: only Login and Starter hide it. The full browser gate
caught and corrected an over-broad Unit-focused visibility condition.

Direct participant-link parameters also change shared workspace/header state.
Their initialization now runs after the current Angular tree check, explicitly
requests a zoneless render and cancels if the route was destroyed. The real
Angular development gate passes in both interfaces with trusted text/radio input,
reload and Unit changes, and catches the former `NG0100` logo-link failure.

The corrected browser fixtures retain their behavioral checks: local/background
outbox recovery captures distinct response data with production per-field clocks;
active-Player recapture may advance unrelated clocks but must preserve every
response value/type and nondecreasing field clocks. The development reload gate
requires exact response values/types and nondecreasing field clocks. The busy
deletion gate waits for the rendered read-only/disabled controls before asserting
input, duplicate-submit, Escape and backdrop guards. Monitor completion waits for
the actual participant application before asserting its locked Starter state.
Overlap probes distinguish the immediately projected pending Debug phase from
the exact remote command's durable application and acknowledgement, and require
those receipts before releasing held views or retiring request routes.
Starter gates require the visible entry status, cleared persisted Run identity
and removed Player instead of reading the former empty editor's status fields.
Branded/fallback entry navigation waits for DOM readiness followed by the existing
exact logo/text/loaded-image checks rather than global network silence.

Fresh local validation passes 2,542 unit/frontend tests (1,103 frontend), the
48-case actual-Original/service terminal differential, the production build and
both development-Player lifecycle scenarios. The production initial bundle stays
469.99 kB under the unchanged 470 kB hard cap. Production Chromium/SQLite passes
all 43 loading/overlap groups, 15 Debug groups, five deletion-dialog groups and
the reconnect/idle/error/recovery/pause/resume/locked-Starter monitor flow. The
complete browser suite and current remote CI remain pending at this checkpoint. Earlier
PostgreSQL/container results below describe their recorded revisions; they are
not new qualification of these report/UI changes. Formal parity remains 30
complete and 19 partial areas, with full production acceptance still open.

GitHub subsequently passes all 1,636 PostgreSQL-16 tests for published runtime
checkpoint `2d9c6c0d`, without failures, skips or cancellations. This includes the
new report-selection cases. Unit/compatibility, live monitoring, quick browser,
deployability and image checks also pass for that checkpoint. Eight downloaded
browser failures share the later 28-Unit STARS fixture's copied clocks: outer
JSON whitespace cannot create a new field update. Its six recovery phases now
capture distinct owned response data with current Run/Unit clocks, retain exact
inactive packets, and require unchanged values/types plus
nondecreasing clocks for every restored field in the active Player. Full browser/remote qualification
of that fixture correction remains open.

The shared response matcher now applies the same active-Player rule to the
outbox/reload and Unit-label gates: only valid, nondecreasing per-field capture
clocks may differ. It compares every other envelope field, raw dataPart string,
value type, page and metadata exactly; inactive packets stay byte-exact. New
unit cases reject dropped, older, nonnumeric, negative and fractional clocks,
and changed/missing/typed response data. All 32 focused real-Player label cases
pass in both interfaces at desktop/mobile widths, retaining native checked-state,
exact Run identity and complete label/metadata assertions. The entire browser
suite remains a separate qualification; a focused pass is not full acceptance.

### Unfiltered Original result archives (2026-10-17)

Original `eedae41840cbe90e5547c0211da818bdf620f5aa` changes omitted report
`dataIds` to an unfiltered read while keeping an explicit empty internal selection
empty. The Rewrite archive now follows that distinction: omitted `groupKey`
exports all groups in the authorized workspace; explicit service `groupKeys: []`,
blank-only lists and unknown groups cannot widen into all groups. Explicit
selections retain their 100-group limit; the all-groups default is not truncated
to that limit. The existing 50,000-row-per-report guard remains unchanged.

Fifteen fresh Memory/File/SQLite tests prove that every CSV and JSON member equals
the union of the per-group reports, preserves both groups and exact response/log/
review content, excludes a separate workspace, and survives durable reopen.
They also cover empty workspaces, normalized duplicate filters and 103 groups.
Five additional report cases pass against an owned PostgreSQL 14.24 instance,
including durable reopen; the combined four-store suite passes all 20 cases.
The owned server was stopped after the test. PostgreSQL 16 remains the CI target.
The protected local-demo HTTP scenario passes on each of Memory, File and SQLite,
comparing all six unfiltered report members to their explicitly selected copies.
The new focused suite is part of the unit and PostgreSQL CI commands. PostgreSQL
16 qualification for this report change remains for the current CI run; prior
PostgreSQL results describe the preceding checkpoint. No schema migration is added.

The unchanged selected-group Angular workflow remains available. Formal parity
remains 30 complete and 19 partial areas; this closes the newly observed report
default gap without claiming full functional/visual/package or production proof.

### Independent terminal continuation and closed save buffers (2026-10-15)

The held-termination counterexample below is corrected in the application and
production browser. An accepted browser-v1 termination retains its own lock and
Starter continuation after a later Pause/Resume has already finished. Its state
effect uses the current locked Run and parent, changes only the requested lock,
controller-entry departure and parent status, and preserves later answers, Unit,
timers and dispatch highwater. Receipt replay cannot close a subsequent entry.
The general stale-projection fence remains intact. Legacy command behavior is
unchanged; this is not complete mixed-version qualification.

The participant facade tracks concrete save-request acknowledgements separately
from visible/outbox entries and assigns each closed buffer to its first handler.
Original Pause/Goto close buffers without waiting for their saved events; Resume
navigates directly. Terminate waits for its own captured buffers, including Player
updates captured during the existing foreground grace interval. Later handlers
cannot steal its wait, and an earlier Pause's already-closed answer does not
become Terminate's new wait. Response-only packets may still save after locking
without navigating, resuming, unlocking or replacing the controller projection.

Fresh local evidence: all 2,518 unit/frontend tests pass without skips or
cancellations, the 48-case actual-Original/service differential passes on Memory,
File and SQLite, and all 43 production Chromium/SQLite loading/overlap groups
pass. The production build remains 469.99 kB under the unchanged 470 kB hard cap.
The root CI unit job now also executes the differential as
`test:parity:terminal-overlap:built`. All 1,616 PostgreSQL tests, 498 full HTTP
tests on Memory/File/SQLite, and 61 compatibility tests also pass without skips
or cancellations. PostgreSQL schema-59 doctor, runtime preflight and startup
pass against an owned PostgreSQL 16 instance. The current production dependency
audit reports zero vulnerabilities. These are local checks; current container,
remote CI and release acceptance are not claimed here.

The broader Chromium gates pass all 22 controller-timer cases, 15 Debug groups,
nine actual Original Worker cases, five old-context-API compatibility groups and
both native/remote completion lost-reply/reload cases. The latter now has its own
npm command in the root CI console job. The initial timer-smoke failure pinned
an obsolete native-Pause answer-wait assumption; the revised gate instead proves
Pause completes before that answer reply, retains the exact timer/data assertions,
and keeps Terminate's saved-event wait plus legacy FIFO assertions. Six native
route groups and ten crash/copied-tab groups also pass, bringing this focused
browser qualification to 112 groups. The route gate proves independent Goto
completion and cancellation of Terminate during its own saved-buffer wait. The
real browser-process crash gate retains both prepared and unprepared terminal
intents plus a prepared Resume, restores the actual crashed tab through Chromium,
and proves that a new owner cannot replay or remove the former journal. The older
unprepared-Goto assumption is replaced by the actual terminal saved-event barrier;
prepared terminal crash coverage remains intact. The protected presentation's
SHA-256 remains `7a2826bc8f1a9ffb92519a90f3784a6b1dbc27000892b21068a55a637a958a8a`.

Upstream is now `eedae41840cbe90e5547c0211da818bdf620f5aa` (2026-10-14).
All five complete Original completion-reference source files retain their pinned
SHA-256 hashes. Its intervening unfiltered-workspace-report change is covered by
the separate report checkpoint above. Formal parity remains
30 complete and 19 partial areas. Full functional/visual/package acceptance and
production-environment proof remain open.

### Held termination survives later Pause/Resume: historical counterexample (2026-10-14)

The pinned Original completion fixture now also extracts the actual `pause`,
`resume`, `setUnitNavigationRequest` and `UnitNavigationTarget` declarations. Its
five complete source-file hashes still match reference
`ee2ab9ab64bd91209ef8534bbe6005838024e46d`. Eight new cases cover initially RUNNING
and PAUSED controllers, each later Pause/Resume and termination with/without lock.
All nineteen Original completion cases pass. In the new cases, the later command
finishes while the first termination still waits for its own saved-buffer barrier.
After that barrier, the first handler still locks when requested, navigates to
`/r/starter` and logs completion after navigation. It preserves the later PAUSED
or RUNNING controller state. Original `TestDAO::changeTestLockStatus` updates the
lock flag independently of controller state and answers.

`scripts/audit-participant-terminal-overlap.mjs` reproduces the corresponding
state-effect request order against the freshly built Rewrite application on
Memory, File and SQLite, for native and deferred remote termination. All 48 cases
fail parity: the old effect leaves the controller entry active, and all 24 lock
cases also omit the requested lock. All cases preserve the later status, answers,
current Unit and dispatch highwater, and exact effect replay is idempotent. The
expected inactive entry is derived from the observed Original Starter destination;
it is not claimed as an Original metadata field. This witness controls Original
backend/router I/O and invokes Rewrite application services directly; it does not
prove full Angular navigation, HTTP, PostgreSQL or Original remote delivery.

The negative report is
`outputs/testcenter-terminal-overlap-before-5512e1cd.json` in the owning task.
The existing three-store single-command completion differential remains green;
all 53 focused logger/Original-reference tests and typecheck pass without skips.
This checkpoint changes qualification scripts and documentation only, retaining
application `9528a6b6855b`. It does not qualify a runtime correction or a new image.
The loading smoke's later-command assertion that the entry stays active is now a
known expectation mismatch, not evidence of full Original behavior.

The implementation must preserve the newer controller/data projection while
fulfilling the earlier handler's independent terminal lock and navigation, then
capture completion after that navigation. Disabling the general supersession
fence would allow stale answer/timer/Unit projections and is not a correction.
Receipt replay, selected-Run isolation and later entry changes need qualification
alongside the actual Angular continuation. Formal parity remains 30 complete and
19 partial; full production acceptance remains open.

### Native Debug fulfilled-handler timestamp (2026-10-14)

Application `9528a6b6855b` retains the immediate Debug pane/preference change and
captures its completion log in the following fulfilled-handler microtask, matching
the pinned Original `toggleDebugPane` and root `.then()` callback. Invocation scope
and arguments are copied before that continuation; a same-turn selection change
cannot relabel the log. Stopping the owned logger before continuation prevents a
late orphan entry. Existing retry IDs, fresh credentials, lifecycle status logging
and non-saving behavior remain covered.

The actual Original reference now has eleven cases, including Debug on/off with
synchronous preference effects and a later controlled completion timestamp. The
prior production logger fails the added microtask assertion (one failure); the
current logger passes. Forty-five focused logger/reference tests and all 1,055
frontend tests pass without skips/cancellations. Together with the preceding 1,397
non-frontend results, the qualified total is 2,452. Those non-frontend suites were
not rerun: all 97 backend source hashes match the previous qualified checkpoint.
The prior 1,580 PostgreSQL and 498 HTTP results retain that same boundary.

Production Angular/SQLite passes all fifteen Debug groups both headed and with
`CI=true`. The new gate changes the browser clock within one invocation: preference
changes immediately, no completion entry exists synchronously, the entry appears
in the next microtask with the later timestamp, and the exact scope/timestamp is
persisted without changing the paused Run, parent or timer. The other fourteen
Debug behavior, error and isolation groups remain intact.

A clean 930-file archive builds image
`sha256:04a075b339c5c48975e824a8d7516ab310a7ec5a80ddc8a1c054dbf329fd7997`.
All three PostgreSQL profiles, SQLite runtime and 689 read-only node tests pass.
All 169 tested/frozen/image frontend files match; the initial bundle remains
469.99 kB under the existing hard cap, with build-only resource options absent at
runtime. The 24 prior containers, immutable images, states and mounts, 86 volumes,
423 image aliases and protected files are preserved; owned containers/volumes are
removed. The broader preceding 172-group browser qualification belongs to its
prior checkpoint and is not represented as rerun here.

Normal native Debug completion timing is now locally qualified. Complete Original
mixed-command/buffer/lock/navigation ordering, cross-document behavior, remaining
functional/visual/package acceptance and production-environment proof remain open.
Formal parity stays 30 complete/19 partial; Test logs export remains partial.
No push, remote CI verification, release or production deployment occurred.

### Separate browser command completion and durable replay (2026-10-14)

Application checkpoint `38d8e7ef78ff` includes runtime `67a50b1b8157` and the
subsequent browser identity/phase assertions. Opted-in native and remote commands
now commit their state effect without prematurely publishing `command executed`.
After the client handler continuation fulfills, an independent journal captures
the completion timestamp and delivers the completion to its exact accepted Run
and command. Terminal continuations wait for their own reconciliation/navigation;
other command handlers remain independent. A rejected continuation does not
create a completion. Old clients and API replies without the marker retain their
legacy logging; that older timing is not promoted to fixed parity.

The authenticated completion endpoint verifies the native immutable payload
fingerprint or the already-executed remote receipt. Remote completion content is
captured under the original state-effect transaction in existing command JSON.
Completion log and delivery receipt commit together without changing Run data,
parent state, answers, field clocks or state revision. Concurrent duplicates and
lost replies retain the first completion timestamp; conflicting replay is refused.
Memory, File, SQLite and PostgreSQL gates cover these boundaries and reopen the
durable stores. Pending remote commands cannot be acknowledged/applied by the
completion endpoint. Saving/non-saving modes keep their logging policies. No
schema migration is added.

The browser journal stores six immutable scope fields and the completed packet,
not credentials or Run snapshots. It restores only observed participant sessions,
reads fresh credentials, validates exact acknowledgements and preserves unrelated
or uncertain storage. A stalled request times out; client-error retries use a
bounded monotonic cooldown so a temporarily older API cannot strand the packet.
Production Angular/SQLite, both headed and with `CI=true`, holds native and remote
terminal reconciliation, proves no premature completion log, releases it, loses
the already-committed completion reply, then reloads the Starter and repeats the
exact packet once without replaying the state effect or changing the Run.

All 2,447 unit/frontend tests, 1,580 PostgreSQL tests and 498 Memory/File/SQLite
HTTP tests pass with no skips or cancellations. The final frontend segment has
1,050 tests; the unchanged backend segments retain their fresh 1,397-test results.
All 163 Rewrite browser groups plus nine actual Original Worker groups pass.
The nine Original completion-reference cases retain their controlled backend,
router and non-adaptive-Unit scope; they are not whole-Original-app acceptance.
The independent held-completion witness now reports parity on Memory/File/SQLite
against the preceding immutable counterexample.

Browser qualification first exposed assertions tied to the former state-effect
log identity or immediate network persistence. The revised loading, route and
copied-tab checks retain exactly-one assertions and bind completion to its exact
native packet and timestamp. The actual browser-process crash fixture holds the
accepted effect reply until death: it now requires the committed PAUSED effect
but forbids fabricated completion and old-intent replay. Its previous failure
and the corrected ten-group run are retained. These are protocol qualification
changes; the production runtime is unchanged after `67a50b1b8157`.

A clean archive of all 930 tracked application files builds image
`sha256:a7b1fd91210368cfbc7395b04ada2c5af23c48a9bcf0cb435e3b7c6611faf23b`.
Standard, Demo and production PostgreSQL profiles, SQLite runtime and 689
transaction/API/storage tests pass as node in a read-only container. All 169
image, frozen and tested host frontend files match exactly; build-only resource
options are absent from runtime. The initial bundle remains 469.99 kB under the
unchanged 470 kB hard limit. Existing 24 containers, immutable images, states and
mounts, 86 volumes, 413 image aliases and all protected files are preserved;
owned container/volume resources are removed. Mount comparison normalizes only
Docker's non-semantic list ordering.

Deploy the accepting API before the new frontend. Complete mixed-version rollout,
native Debug timing and Original overlapping buffer/lock/navigation completion
remain open, alongside the other package, import, QR, visual, performance,
power-loss and production-environment requirements. Test logs export remains
partial: formal parity stays at 30 complete and 19 partial areas. Full functional
parity and production readiness remain unproven. This checkpoint is local and
unpushed; no release or production deployment occurred.

### Executable Original command-completion barrier (2026-10-14)

Reference checkpoint `d9e3f587` adds a source-derived controller-completion oracle.
It executes the pinned October Original's actual three buffer pipelines, chunk
and state aggregation, saved-event barrier, forced deactivation, termination,
controller-state subscription and command-completion callback. Five complete
Original files are SHA-256 verified against `ee2ab9ab64bd91209ef8534bbe6005838024e46d`.
Backend writes and router completion are controlled; this is not acceptance of
the complete Original frontend. Adaptive coding and timer internals retain their
separate qualification boundaries.

Nine fresh cases show that termination waits for every response, Unit-state and
test-state save before locking, then waits for lock and navigation completion
before writing `command executed` with its completion-time timestamp. Empty
response/state buffers, non-saving frontend behavior, a `false` navigation result,
paused termination, repeated already-terminated commands and exact chunk-string
aggregation are included. The repeated command's immediate no-op completion can
precede the first termination's eventual completion; an issuance FIFO would not
match this behavior.

An independent differential witness executes the actual Rewrite native transport
and application service with real Memory, File and SQLite adapters. With its
client application continuation held after the accepted effect, every adapter
already contains `command executed`; its timestamp is the invocation timestamp
and remains unchanged when that continuation completes. The Original has no
completion log while its navigation is held and records the later timestamp on
completion. `node scripts/audit-participant-command-completion.mjs <report.json>
--assert-parity` exits 1 for these three cases. This is a confirmed remaining gap,
not a passing production qualification. HTTP routing and the complete Angular
view are outside the witness; browser acceptance of the corrected phases is
still required.

All 2,391 unit/frontend tests pass fresh with zero failures, skips or cancellations.
At reference commit `d9e3f587`, the prior 918 qualified file hashes remain
identical; only the package test command changes. These documentation updates
follow that check, and all 306 application/package files remain unchanged. The prior
image, browser, PostgreSQL and HTTP evidence remains attached to its original
application checkpoint; none of those suites was rerun here. Protected artifacts
remain byte-identical. The newly confirmed completion-timing gap reopens Test logs export: formal
parity is now 30 complete and 19 partial areas.

The next implementation must distinguish a committed state effect from handler
completion, preserve exact completion timestamps and replay identities across
lost replies/reloads, retain legacy-client behavior, and cover native and remote
handlers including early returns and overlapping commands. Changing a timestamp
before the actual completion barrier cannot close this gap. Full functional parity
and production readiness remain unproven; this checkpoint is local and unpushed.

### Coordinated File maintenance and process termination (2026-10-14)

Application checkpoint `d3b599ec7eee` adds safe, explicit File version compaction
and closes two observed process-lifetime gaps. The runtime implementation is
`59fc9bb7b96e`; the subsequent validation changes give File-only isolated integration
fixtures their own storage paths and wait for the exact trusted Player answer
after its asynchronous handshake. They change no runtime behavior. The File adapter remains a same-host/PID-namespace, single-writer
local-development option; PostgreSQL remains the multi-process deployment path.

The new nested sidecar manifest version is 3. Existing inline, version-one and
version-two data remain readable and migrate on a successful write or explicit
migration. Older binaries cannot read version 3, so upgrade stops old accesses
and takes an offline manifest/objects backup. Unique process/namespace access
markers coordinate current readers, writers and maintenance. The API holds its
writer registration through shutdown, while direct repository operations enroll
during access. Maintenance and competing writers are refused while incompatible
processes are alive. Unknown markers, foreign namespaces and symlinked metadata
are retained/refused. Only uniquely named markers belonging to a verified dead
process in the same namespace are removed; no expiry heuristic declares a live
writer dead. These cooperative local guards are not distributed locks.

`db:compact:file:built` previews candidate count/bytes by default; explicit
`--apply` removes only unselected known versions and dead owned pending files.
Selected objects are validated and the main manifest is rechecked before
deletion. Store and namespace identifiers plus the owning PID distinguish
pending files from live work and another store in the same directory. Unknown
or malformed files and collection-directory symlinks are preserved. Active
readers defer aggregate sidecar pruning until a later successful mutation.
Process metadata and unpublished pending files are excluded from offline
backups/moves; uncertain namespace metadata needs operator investigation.

Three owned SIGKILL probes pause the actual writer before sidecar publication,
before manifest replacement and just after it. Maintenance refuses the still
live writer. After its confirmed death, reopen observes respectively the old,
old and new committed value; compaction reclaims crash debris/old versions
without changing selected data or manifest bytes. Fifty concurrent writer/
maintenance enrollment trials never grant both actors. These checks leave the
kernel/disk running and do not prove actual power-loss durability.

A real API counterexample showed its public close callback completing before
the asynchronous File writer registration was released. The callback now
awaits one shared runtime shutdown. Another injected bootstrap I/O failure
left writer ownership active in the same process; failed bootstrap now closes
storage before rethrowing, allowing a clean retry. Both before-fix probes fail
and their current counterparts pass. File storage itself releases registration
after rejected initialization and rejects access after its idempotent shutdown.

All 2,382 unit/frontend tests, 1,536 PostgreSQL tests and the 498 HTTP checks
across Memory, File and SQLite pass without skips or cancellations. Unit,
PostgreSQL and Memory HTTP validation belongs to runtime `59fc9bb7b96e`;
File/SQLite HTTP uses the final File-only fixture correction. The first File
matrix passed 160 and failed six: its nominally isolated servers inherited the
active main File path and were correctly refused as second writers. Owned
private File paths fix the fixture defect without switching adapters or weakening
writer protection; all six targeted cases and the complete matrix pass.
The first headless context run asserted an empty iframe input before restoration
finished; its failure screenshot already shows the exact trusted answer. The
probe now polls that same expected value within its existing bound, then retains
the selected-run, sibling-answer and timestamp assertions. Failure evidence is
retained; both current headed/headless context groups pass.
Migration, doctor, metadata-required preflight, startup and shutdown also pass.

A clean archive of all 919 tracked application files builds image
`2aeff9ae818e`. Standard, Demo and production PostgreSQL profiles, SQLite runtime
and 652 tests inside the read-only image as node pass. All 169 image/frozen/host
frontend files match byte for byte, and all 206 frontend source files are
unchanged. The bounded build options remain absent from the final runtime.
One fresh headed File/Angular flow passes through participant-verona-loading.
The current backend additionally passes 159 Rewrite browser groups and nine
pinned Original Worker groups, 168 total, covering context, timer interruption,
loading/commands, Debug, native routes, copied tabs and runtime errors. The
Original harness controls router/iframe wiring; this does not establish full
Original application or visual acceptance.

All 24 preexisting containers with their image IDs/states/mounts, 86 volumes,
393 prior image aliases and the three protected artifacts remain intact. Owned
test resources are removed. This checkpoint is local: no push, remote CI,
release, deployment or production acceptance is claimed. Actual power-loss,
broader operating/performance qualification, complete Original concurrency/
timer/Player and package/property/visual/camera acceptance remain open. The
earlier intermittent SQLite CANTOPEN still has no proven original cause.

### File mutation publication and real writer readiness (2026-10-14)

Application checkpoint `c4a82157fc98` fixes the three reproduced File-store
failures from the preceding SQLite checkpoint. A readable but non-writable
manifest or package directory now fails readiness through a real exclusive
write, flush and rename probe. Probes leave committed bytes unchanged and no
probe files behind. The real API retains health while readiness returns 503;
write errors expose a generic public response and safe EACCES diagnostics, then
normal readiness and sign-in recover when permissions are restored.

Generic mutations isolate collection maps and publish the live cache only after
persistence succeeds. Failed mutations restore their pending dirty-entity sets,
remain absent from live reads and cannot leak into a later independent commit.
The File adapter additionally writes new package/release contents to immutable
hash-named files. One atomic main-manifest replacement publishes all selected
versions. Failure before that replacement preserves the previous manifest and
selected sidecars and removes newly created candidate files when cleanup is
possible. Reopen therefore retains the committed package/release, rather than
observing an overwritten rejected version. A missing selected sidecar now
rejects loading instead of silently initializing an empty repository; the new
version-two sidecar manifest also detects content-hash mismatches.

Legacy inline and version-one sidecar stores remain readable and migrate on an
explicit migration or the first successful write. Owned failure fixtures prove
that a rejected migration/replacement retains version-one manifest and sidecar
bytes and can be retried after recovery. The enclosing state document and public
migration result keep formatVersion 1; the nested sidecar manifest is version 2.
Older binaries cannot read it, so the documented rollback restores the complete
pre-upgrade manifest/objects backup while the single writer is stopped. Prior
versions of live entities remain available to readers of an earlier manifest.
Guarded deletion drops the references and prunes all versions; failed cleanup
retries on the next mutation. Retention/compaction, broader failure injection
and power-loss behavior still need operating qualification.

All 2,359 unit/frontend tests and 166 fresh File HTTP integration tests pass
without skips or cancellations. The focused 29 tests include existing File
behavior, eleven new storage failure/migration/integrity cases and two real API
cases. The previous immutable image `f386eaa7dc6b` passes one and fails ten of
the eleven current storage cases, and fails both new API cases; the same scripts
pass against the current code/image. Migration, doctor, metadata-required
preflight, startup and shutdown CLI checks pass on an owned File fixture.

A clean archive of all 913 tracked application files builds fresh image
`99695362f806`. Standard, Demo and production PostgreSQL profiles, SQLite runtime
and 629 tests inside the read-only image as node pass. All 169 production
frontend files match the frozen tested frontend and host byte for byte; all 206
frontend source files are unchanged. The bounded Node/Angular build options
remain absent from runtime configuration. The earlier 1,536 PostgreSQL tests,
332 Memory/SQLite HTTP tests and 168 browser/reference groups remain explicitly
retained evidence for unchanged non-File runtime paths, not fresh current runs.

A fresh headed File/Angular browser flow passes through the requested
participant-verona-loading boundary. It covers administrator settings/accounts,
workspace/content authoring, source intake and dependency assembly, import,
activation, prompt read models, participant login/code/reentry, navigation,
response autosave, completion and Player loading. This is one bounded flow,
not the complete Original player/visual/operating acceptance matrix. The first
attempt mistakenly enabled Demo bootstrap although the harness creates its own
administrator: bootstrap returned 409 and sign-in 401. Its failure log/report
and screenshot remain retained. The corrected attempt disables only that fixture
option and passes without an application change.

All 24 preexisting containers, their image IDs/states/mounts, all 86 volumes and
383 prior image aliases at this checkpoint's start, and the three protected
artifacts remain intact. Owned test resources are removed. The current work is
local; nothing was pushed, released or deployed and remote CI is unverified.
Complete Original functional parity and production readiness remain unproven,
including broader legacy/native concurrency and timer scheduling, full
real-package/property/visual and camera/QR acceptance, measured performance,
retention/power-loss qualification and production acceptance. The earlier
intermittent SQLite CANTOPEN still has no proven original cause.

### Live SQLite readiness, safe storage shutdown and bounded builds (2026-10-14)

Application checkpoint `ca72428d7d39` strengthens the operational boundary
without changing the participant protocol or frontend. SQLite readiness now
uses the persistent writer owned by the API instead of opening another
connection. It checks the existing schema and performs real writes in a rolled
back transaction. Missing files are not created by standalone readiness checks,
and empty databases are not silently migrated. Healthy probes retain database
bytes, schema and application data; a read-only writer, replaced database path
or obstructed journal causes readiness failure. API health remains available
while readiness returns 503. Safe driver codes are retained in operational logs;
public write failures keep their generic response and do not expose credentials.
Rejected startup migrations close their connection and shutdown closes the
successful live writer exactly once.

Closing a socket does not imply that its asynchronous database work finished.
The API now includes participant and monitor SSE polls and participant lease
closure in its request lifecycle. Shutdown drains that work before closing
storage. A disconnect during initial stream registration closes the participant
lease and starts no poller; the corresponding monitor path also starts no
poller. Eight lifecycle tests execute the actual extracted stream/shutdown
methods with controlled scheduling and services. The previous source passes
three and fails the five newly added stream cases. Two separate real
SQLite/HTTP stream tests pass; the controlled cases do not replace complete
application shutdown/load qualification.

The application code at `6d0f84e7e6c1` passes 2,346 unit/frontend tests, 1,536
PostgreSQL tests and 498 HTTP tests across Memory, File and SQLite, without skips
or cancellations. Startup and shutdown CLI checks also pass. The only subsequent
application change is the Dockerfile: build processes use a 1,536 MiB Node heap
limit and two Angular workers. Those options are absent from the final runtime
environment. A clean archive of all 911 tracked application files builds image
`f386eaa7dc6b`; Standard, Demo and production PostgreSQL profiles, SQLite runtime
and 600 tests as node inside the read-only image pass. Its 169 production
frontend files match the frozen tested frontend and the host byte for byte.
Three actual SQLite API tests fail against the preceding `1e819f1c4ad6` image
and pass in the new image, including shutdown lifetime and live-writer failure
with generic public errors.

The current backend additionally passes 159 fresh Rewrite browser groups:
context selection headed/headless, timer interruption headed/headless, loading
and commands headed/headless, Debug, native routes, copied tabs/crash recovery
and runtime errors. Nine fresh groups execute the pinned Original's extracted
timer/controller/guard/Unit-host methods and real Blob Worker. Router wiring and
iframe presentation in that reference harness remain controlled. These 168
groups do not establish full Original application, visual or package acceptance.
The prior five actual older-API groups remain predecessor evidence; no fresh
complete mixed-version rollout is claimed.

The initial concurrent HTTP/PostgreSQL qualification exhausted host storage,
producing SQLite FULL/CANTOPEN and Docker overlay failures. Those trials and a
browser ENOSPC failure remain retained. A normal Docker Desktop restart restored
the daemon; only verified owned failed resources were removed. Integration runs
were repeated sequentially. A subsequent guarded container run also stopped at
low storage and its residual owned container was removed. The final bounded
build and all profiles pass under a storage guard. The earlier intermittent
CANTOPEN in the causal-context checkpoint still has no proven original cause;
these new live-writer checks and later disk exhaustion do not establish that
cause. Build resource bounds do not guarantee host headroom under every workload.

All 24 preexisting containers, their image IDs/states/mounts, 85 preexisting
volumes, 369 prior image aliases and protected artifacts are verified intact.
Observed unrelated inventory additions are recorded separately. Four closed
owned historical SQLite fixtures were losslessly compressed, reclaiming
197,197,670 bytes with verified round-trip hashes and a retained restore script;
the protected legacy tryout database is unchanged. Only verified private owned
BuildKit records were pruned; no broad image/volume prune or Docker reset occurred.

Full functional parity and production readiness remain unproven. Further work
includes exact Original Player/navigation/timer/concurrency and completion-lock
behavior, complete real-package/property/visual and camera/QR acceptance,
measured performance and broader storage/operating failure qualification.
An owned permission fixture independently reproduces a remaining File-store
readiness gap: a readable but non-writable directory passes readiness while an
actual repository write fails with EACCES and leaves persisted bytes unchanged.
The failed change nevertheless becomes visible in the live repository and an
independent later successful write persists it. The fixture was removed; this
SQLite checkpoint fixes neither File readiness nor that failed-write cache leak.
A separate owned SourcePackage replacement also fails at the manifest write
after overwriting its existing sidecar: an independently reopened repository
then observes the rejected replacement despite unchanged manifest bytes.
That on-disk partial commit requires a persistence correction as well.
Remote CI, release, deployment and production acceptance are separate outstanding
gates. This is a local checkpoint; nothing was pushed or deployed.

### Causal timer interruption after a legacy retime (2026-10-13)

Application checkpoint `0572ff28aa89` corrects an observed same-Unit race: a
restored unclocked Goto had already changed the server timer, but its reply was
held or lost. A subsequent Pause/Terminate still observed the earlier deadline.
The old timer receipt was accepted without freezing the changed timer; the
actual predecessor frontend reproduces an expired timer after acknowledgement,
with no unrelated page errors.

New timer preparations may carry the exact outstanding legacy Goto/Resume
identity and the observation timestamp. The server records a causal witness
only when that clockless command retimes a running timer on the same current
Unit. The witness binds the participant/Run, tenant/workspace, immutable
release/Booklet/assignment, delivery ID, canonical command payload hash, old
start/deadline, and the exact resulting timer fingerprint. It is retained only
while that fingerprint and scope still match. Reconciliation requires the
known old packet and timer plus an observation after its server effect and
before its new deadline, bounded by the current server time. Other Units,
subsequent timer changes, different packet bodies, later dispatches and ambiguous
observation times cannot use this path. Ordinary exact-identity preparations
retain their existing behavior. The legacy main HTTP body remains unchanged;
the optional witness uses the existing JSON timer storage without DDL or a
schema-version change.

The pinned Original's real Blob Worker additionally proves that same-block Goto
interrupts the last STEP balance and reentry emits its first STEP immediately.
Native Goto/Resume interruption now honors that STEP; a zero STEP before ENDED
can restart the authored duration. Already-paused timers retain their previous
interruption marker. Nine fresh Original Worker groups cover the earlier seven
Pause/Terminate/zero/expiry cases plus positive-balance and zero-balance Goto
reentry. This harness executes the actual extracted controller, timer service,
Worker, guards and Unit-host methods; router wiring and iframe presentation are
harness-owned, so this is not full Original router/application acceptance.

All 2,330 unit/frontend tests, 1,536 fresh PostgreSQL tests and 498 fresh
Memory/File/SQLite HTTP tests pass without skips or cancellations. The store
matrix covers all six execution modes, Pause/Terminate, positive/zero reentry,
restart before preparation and replay, exact duplicate retention, and negative
causality/clock/scope cases. The actual previous image passes 57 and fails 81
of the 138 current store tests, including failed parent groups. Seventy-two
native-transport tests and three new contract tests pass. Typecheck and the
production build pass at 469.99 kB under the unchanged 470 kB hard limit.

Twenty-two production Rewrite timer groups pass headed and headless. Ten added
groups cover already-applied legacy Goto with a held reply or a lost first reply,
live current-state updates or deliberately withheld current-state replies, and
zero-tick reentry before Pause/Terminate. Live event reception does not guarantee
a fresh snapshot before invocation: the assertions derive the exact expected
balance from the packet's observed timer identity, while deliberately stale
cases must retain the old identity. The tests hold a genuinely committed Player
answer independently, prove the early timer freeze beyond the former deadline,
then release legacy/answer/main replies and prove one legacy state effect,
retained balance and unchanged sibling, answers and response clocks. The wider
29 command/loading groups pass headed and headless, plus 14 Debug, five route,
ten copied-tab/crash, five context, 18 ERROR and five actual older-API groups.
That is 159 fresh Rewrite and nine fresh Original Worker groups, 168 in total.

A clean archive of all 908 tracked application files produces fresh image
`1e819f1c4ad6`. Standard, Demo and production PostgreSQL profiles, SQLite runtime
and 589 API/transaction tests inside the read-only image as node pass. All 169
image, tested and host production files match; the prior host frontend is
preserved. All 24 preexisting containers, immutable image IDs/states/mounts,
85 volumes, 359 prior image aliases and protected files remain intact. Ten
checkpoint aliases are added and owned containers, volumes and the clean source
archive are removed. Three closed owned development builds were removed,
reclaiming 73,809,189 bytes while retaining every frozen production frontend.

The first backend matrix found an already-paused marker regression, now fixed.
The first full browser matrix incorrectly assumed live SSE meant an already
fresh view; the corrected assertions preserve the actual snapshot distinction.
The first current-API context run also emitted SQLite `unable to open database
file` errors during save-progress/events. Its retained database passes a read-only
`quick_check`, and all five cases pass on a fresh owned database without any
source change. The cause remains unresolved; the successful rerun is not a fix
for that operational failure. Final acceptance uses the corrected matrix and
retains this separate production-readiness finding. Backend-first rollout is required:
historical already-applied packets without the server witness, different-Unit
legacy effects, broader restored/mixed-version concurrency, clock skew, exact
Worker scheduling/hidden-window behavior, buffer/completion-log and late
terminal navigation/lock ordering remain open. Global/cross-document and
post-unload ordering, full visual/property/real-package acceptance, measured
performance, remote CI, release, deployment and production acceptance also
remain unproven. This is a local checkpoint; nothing was pushed or deployed.

### Timer preparation while legacy commands wait (2026-10-13)

Application checkpoint `ed351fc1c0e6` closes the confirmed transport gap where a
restored unclocked legacy packet blocked a new timer interruption as well as new
main commands. An eligible Pause/Terminate timer receipt can now finish while
the legacy packet waits. Its exact acknowledgement is persisted before the new
command prepares answers. New answer preparation and main state application
remain behind the legacy FIFO; the legacy HTTP packet gains no dispatch or wire
metadata. Lost timer replies retry their original packet, restoration retains
an acknowledged interruption, and controller replacement aborts the preflight
without applying a late receipt. No wire or storage schema version changes.

The receipt changes the selected timer plus the Run's transaction metadata
(`stateRevision` and `updatedAt`). It does not change Run status, command dispatch
highwater, Unit, parent session, controller entry, answers or response clocks,
and does not project a returned Run snapshot. This distinction is deliberate:
timer preparation is independent of the older command's state ordering, while
its own store mutation still participates in normal revision tracking.

All seventy native-transport tests pass, including seven new cases for Pause and
Terminate behind a held legacy reply, exact lost-reply retry, restoration,
legacy settlement during an in-flight timer receipt, controller replacement,
and an unprepared legacy packet still draining its answers. The immutable
predecessor transport passes 63 and fails exactly those seven cases. All 2,247
unit/frontend tests pass fresh, including the unchanged 31 actual-Source command/
timer oracle cases. Typecheck and the production build pass at 469.99 kB under
the unchanged 470 kB hard limit, retaining existing warnings. A comment-only
clarification was rebuilt separately; all 169 production files match the earlier
frozen frontend used by the wider browser regression.

Twelve production Rewrite timer groups pass headed and headless. The two new
cases restore an owned, seeded, prepared legacy Goto journal through a real
browser reload, hold that Goto before server application, and hold a genuinely
committed Player answer independently. New Pause and Terminate freeze the
matching timer beyond its former deadline while both main effects still wait.
The Pause case loses its first timer reply and proves the exact retry is already
acknowledged before legacy release. The legacy packet is applied exactly once;
its body, sibling Run, answers and response clocks retain their required identity.
The previous immutable frontend fails with zero timer receipts at the expected
early-interruption assertion and no unrelated page errors. This uses the current
API with an old wire journal; it is not an actual older-client executable or a
complete mixed-version timing matrix.

The wider twenty-nine command/loading groups pass headed and headless, together
with fourteen Debug, five route, ten copied-tab/crash, five context, eighteen
ERROR and five actual older-API groups. That is 139 fresh Rewrite browser groups.
Seven previously verified actual-Source Worker groups remain retained evidence:
their fixture, extractor, unit oracle and Worker harness hashes are unchanged.
The resulting 146 positive groups distinguish fresh Rewrite runs from retained
Source runs. The root CI's existing timer gate executes all twelve groups, and
the normal frontend-state gate executes the seven new transport cases. Remote CI
has not run for this local, unpushed checkpoint.

Every backend, store, contract, configuration and integration-test source hash
is unchanged from `acb3e516db34`. Its 1,432 PostgreSQL and 498 Memory/File/SQLite
HTTP tests are therefore retained predecessor evidence, not fresh executions.
A clean archive of all 906 tracked application files produces a fresh image
`620db5dfc4f8`. Standard, Demo and production PostgreSQL profiles, SQLite runtime
and 511 API/transaction tests inside the read-only image as node pass fresh.
Image, tested and host frontend match in all 169 files. The former host frontend
is preserved separately. All 24 preexisting containers, their immutable image
IDs/states/mounts, 85 volumes, 349 prior image aliases and protected files remain
intact; ten checkpoint aliases are added. Owned containers, volumes and the clean
source archive are removed, with preservation rechecked after the older-API run.

Storage preparation removed exactly 65 private unused BuildKit cache records
from three verified older dependency/build lineages of this repository,
reclaiming 1.692 GB. The current dependency cache, every image alias, container
and volume remain intact. Selection was checked read-only by explicit cache IDs
and ancestry before removal; the observed cache delta contains only those IDs.
This is a targeted own-cache cleanup, not a global Docker prune or disk reset.

Browser qualification corrected the migration setup to run only in the replacement
top-level document: injecting it into sandboxed Player frames produced unrelated
storage-access errors. Failure cleanup now releases deliberately blocked routes
without waiting indefinitely for canceled handlers. An earlier failed negative
control required stopping only its verified owned browser/API; the final negative
control exits with its original timer assertion. Earlier qualification failures
are excluded from final acceptance. Final timer logs use the corrected setup and
complete without page errors.

Complete Original parity and production readiness remain unproven. Further work
includes already-applied/lost legacy replies, broader restored and mixed-version
concurrency, exact Worker scheduling and hidden-window behavior, state-buffer/
completion-log timing, late terminal lock/navigation completion, initial loading/
controller replacement, global/cross-document and post-unload ordering, full
visual/property/real-package acceptance and measured performance. Release,
deployment and production acceptance remain outstanding separate gates.

### Zero-tick timer reentry and current code gates (2026-10-13)

Application checkpoint `acb3e516db34` distinguishes an interrupted zero STEP from
actual expiry. The pinned Original Blob Worker emits zero before ENDED; a Pause
at that boundary prevents the time lock. Its real Resume, UnitActivateGuard and
Unit host restart the full authored duration. By contrast, an enforced ENDED
keeps its time lock and redirects to the next accessible Unit. Non-enforcing
preview modes can explicitly reenter the expired block and restart its duration.
The Rewrite preserves these distinctions without changing a wire or schema
version, and resumes only the selected accessible timer rather than every paused
block in the Run. Positive balances remain bounded by the authored duration;
receipt replay after a store reconnect cannot restore an old timer or snapshot.

Native and remote Resume, ordinary Run and saving-session reentry, and the
legacy monitor issuance path share the entry projection. An already leave-locked
current Unit is skipped through the Original guard rules. This exposed a second
confirmed gap: a first Unit behind a code lock is an accessible code-entry route,
but its Player and timer must wait for code release. Current-state now exposes
that current gate, the frontend suppresses the locked Player, and a valid code
starts the current Unit in place. Invalid codes leave the Run unchanged. Existing
upcoming-gate behavior remains covered; timer preparation and state-command
ordering retain their separate receipts and highwater semantics.

The Source fixture now pins seven original files, including the actual route
guard, Unit host, code submission and lock aggregation. Thirty-one unit oracle
cases execute the extracted Original command/timer paths. Seven real Chromium
Blob-Worker groups cover Pause, ordinary and ERROR forced termination, zero-tick
Pause with/without enforced time, and actual expiry with/without enforced time.
The Source browser harness stubs iframe presentation; it does not prove the full
Original router or Player application. Sixty new Memory/File/SQLite cases and
eighty cases with PostgreSQL cover all six execution modes, native/remote
application where supported, explicit entry, sibling/answer/clock retention,
code release, and receipt replay after reopening the store. PostgreSQL replay
actually shuts down and reconnects its storage pool.

Ten production-built Rewrite timer groups pass both headed and headless:
native/remote Pause and Terminate with a held committed Player answer and a held
application, a lost timer reply, four native/remote zero-Pause/Resume combinations,
and native/remote Resume into a current code gate. The preceding immutable image
`04b894492418` passes nine and fails 51 of the sixty current store cases. The
preceding frontend fails the code-entry iframe-absence assertion while the new
frontend passes it. These controls are local regression evidence, not a complete
older-API behavioral matrix. The broader twenty-nine command/loading groups pass
headed and headless, with fourteen Debug, five route, ten copied-tab/crash, five
context, eighteen ERROR and five actual older-API groups: 135 Rewrite browser
groups plus seven actual-Source Worker groups, 142 positive groups in total.

All 2,240 unit/frontend tests, 1,432 fresh PostgreSQL tests and 498 fresh
Memory/File/SQLite HTTP tests pass without skips or cancellations. Typecheck and
the production build pass at 469.99 kB under the unchanged 470 kB hard limit;
existing warnings remain. A clean archive of 906 tracked application files passes
Standard, Demo and production PostgreSQL profiles, SQLite runtime and 511
API/transaction tests inside the fresh read-only image as node. Image
`37c36b6f1a43` matches all 169 tested and host frontend files. All 24 preexisting
containers, their immutable image IDs/states/mounts, 85 volumes, 339 prior image
aliases and protected files remain intact; ten checkpoint aliases are added.
Owned profile/test containers, volumes and the clean archive are removed. The
previous host frontend remains preserved separately. Preservation is checked
again after the actual older-API run.

The initial broader integration expectation retained the leave-locked introductory
Unit on Resume. Actual Original guard execution proves the forward redirect; the
test now explicitly checks both the leave lock and the resumed code-entry Unit.
The resulting current-code-gate failure was fixed in runtime code, rather than
removing the unlock assertion. A subsequent validation-only checkpoint updates
the Debug browser case to assert no Player before inherited-code release, release
in place, and retained Unit locks/answers; runtime and image stay at `acb3e516db34`. Final browser evidence uses the newly frozen
frontend and unique logs; earlier predecessor-frontend qualification runs are not
counted as final acceptance. Existing root CI timer/Worker gates execute the
expanded ten/seven groups; the new store cases run in unit and PostgreSQL gates.
Remote CI has not run for this local, unpushed checkpoint.

Complete timer parity and production readiness remain unproven. Remaining work
includes exact Worker scheduling and hidden-window behavior, restored/legacy
concurrency, state-buffer/completion-log timing, late terminal lock/navigation
completion, initial loading/controller replacement, global/cross-document and
mixed-version ordering, worker/post-unload behavior, full visual/property/real-
package acceptance and measured performance. Release, deployment and production
acceptance remain separate outstanding gates. An extracted-transport audit
confirms that a held unclocked legacy packet currently delays a newly captured
timer-only receipt. Removing that delay while retaining legacy state-effect FIFO
is a concrete next task; this checkpoint does not claim to fix it.

### Controller timer interruption before answer preparation (2026-10-13)

Application checkpoint `e481e22720e1` captures an eligible native or accepted
remote Pause/Terminate timer interruption before answer preparation. Its scoped,
authenticated receipt freezes the exact observed timer and balance without
changing Run status, Unit, answers, response clocks, parent session, controller
entry or command highwater. The explicit interruption marker prevents current-
state reads from restarting the timer while its original command still waits.
A later application retains the prepared balance; an explicit Resume restarts
it. Receipt replays never project an old Run snapshot into the current view.
Timer identity, Unit and dispatch checks prevent stale preparations from
interrupting a replacement timer or a newer completed command. No schema version
change is needed because the existing atomic progress-delivery receipt is reused.

Native journals retain the separate timer packet and acknowledgement across
lost replies and restoration; prepared main packets and legacy packets preserve
their prior wire identity. Remote retries retain their first interruption packet.
Pause interrupts even from ERROR or TERMINATED. Forced terminal interruption
preserves the Original ERROR, missing-Unit, locked-parent and exact TERMINATED
early returns; the authenticated current-state projection now distinguishes
aggregate parent locks from a Unit's own leave lock and non-enforced expiry.
The local interrupted timer is hidden and stops generating new warnings or
expiry refreshes while its main command is pending. Its displayed/captured
seconds use the immediate Worker-tick boundary rather than rounding up.
The server accepts the authenticated controller's bounded observation; it does
not independently prove that a local Original guard ran.

The real pinned Original Blob Worker passes Pause, ordinary forced Terminate and
ERROR-bypass browser references, including worker termination and URL revocation.
It emits an immediate first STEP; on normal expiry the zero STEP and ENDED each
write a zero TESTLETS_TIMELEFT snapshot. Four production-built Rewrite cases pass
both headless and headed: native/remote Pause and Terminate, a genuinely held
committed Player answer, an independently held application, passage beyond the
original deadline, exact sibling/answer-clock retention, and a lost timer reply.
The preceding immutable frontend `32b73d7b490d` fails at the missing early timer
receipt. Its backend control fails sixteen of 99 current tests, including the
missing timer route export at API-module load; this is not an old-API behavioral
matrix. The existing twenty-nine command/loading groups pass headed and headless,
with fourteen Debug, five route, ten copied-tab/crash, five context, eighteen ERROR
and five actual older-API groups. In total, 123 Rewrite browser groups and three
actual-Source Worker groups pass. New timer and Worker gates are wired into the
root CI workflow; remote CI has not run for this local commit.

All 2,175 unit/frontend tests, 1,352 fresh PostgreSQL tests and 498 fresh
Memory/File/SQLite HTTP tests pass without skips or cancellations. Typecheck and
the production build pass at 469.99 kB under the unchanged 470 kB hard limit.
The fresh image from 905 verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 451 API/transaction tests as
node in a read-only container. All 169 image, tested and host frontend files match.
Existing build warnings remain. Earlier qualification failures caught a missing
owned-route registration, an incomplete test-host signal and a transport syntax
error before the final checks; all were repaired. The older buffer browser gate
now permits only the exact separately receipted timer mutation and continues to
compare every other Run field unchanged.

Docker stopped during a subsequent PostgreSQL preparation with an invalid storage
attachment. A normal Desktop restart recovered the daemon; the failed test volume
was absent. All 24 original containers, immutable image IDs, states and mount
fields, 85 volumes, 329 image aliases and protected files were verified unchanged
before resuming. Ten checkpoint image aliases are added. Owned profile/test
containers, volumes and the clean source archive are removed, and preservation
is rechecked after the actual older-API run.

Backend-first rollout is required for the new timer endpoint. The five older-API
groups prove their bounded existing sequential flows, not timed new-command or
complete mixed-version concurrency. Full timer parity remains unproven: zero-tick
interruption/resume, exact Worker scheduling and hidden-window behavior, restored
and legacy concurrency, state-buffer/completion-log timing, and late terminal
lock/navigation completion need further acceptance. Initial loading/controller
replacement, global/cross-document ordering, worker/post-unload behavior, full
visual/property/real-package acceptance, measured performance, remote CI,
release, deployment and production acceptance also remain open. This checkpoint
is local and unpushed.

### Timer interruption Source audit and confirmed buffer gap (2026-10-13)

A new pinned actual-Source fixture executes the complete timer start/finish/
interrupt methods, root timer-event handler, native command handler, forced
deactivation guard, and navigation helper from `ee2ab9ab64bd`. Seven reference
cases prove that Pause interrupts immediately and ordinary forced Terminate
interrupts before its awaited continuation and answer buffers. Their timers
retain the last STEP balance beyond the former expiry deadline. INTERRUPTED
clears the visible timer without setting its balance to zero or emitting a new
TESTLETS_TIMELEFT snapshot. ERROR, missing-current-Unit, locked-immediate-parent
and exact TERMINATED early returns skip that interruption. The actual ticker's
interval fallback runs under a virtual RxJS scheduler; this is not a Worker
execution or full browser lifecycle proof.

A deterministic actual-Source/application-service comparison confirms the next
runtime gap: a five-second timer paused at 2.5 seconds retains three seconds in
the Original while buffers wait until ten seconds. The current Rewrite applies
the delayed native command with zero seconds remaining, although its exact
answer and response clocks survive and the receipt remains idempotent. The audit
therefore does not claim a timer fix. Interruption must reach local countdown and
canonical expiry/navigation before answer drain, retain timer identity and Source
balance, and preserve early-return, overlapping-command, retry and legacy rules.

The seven new reference cases run in the normal frontend-state gate; all 2,148
unit/frontend tests pass fresh without skips or cancellations. Runtime code and
frontend output remain unchanged from verified application `32b73d7b490d`; its
build, 1,335 PostgreSQL, 498 HTTP, 115 browser and 438 inside-image results remain
that checkpoint's evidence and were not rerun for this reference-only audit.
Full timer/Worker timing, visual acceptance, CI, deployment and production proof
remain open. No push occurred.

### Exact terminal early returns and pending commands (2026-10-13)

Application checkpoint `32b73d7b490d` captures the pinned Original's exact
TERMINATED guard at invocation. A later Terminate while an earlier effective
Terminate waits for answer buffers logs once and returns without another buffer
wait, lock, navigation, controller-entry change or Run state effect. Its receipt
does not advance the Run dispatch highwater or finish the earlier pending phase,
so the first effective command still applies. Two calls in the same JavaScript
turn both pass the guard; TERMINATED_PAUSED also passes it and becomes TERMINATED.
The decision is not inferred from the state observed after deactivation.

Native packets preserve that decision across lost replies, retries and journal
restoration. Accepted remote terminal commands persist it with their executed
command JSON; retries with a different decision fail closed. Store invariants
allow only command-log/receipt effects for a no-op. Existing authorization,
immutable scope, access windows, completed-Run rejection and execution-mode log
filtering remain active. A retained older ERROR dialog is presentation after
successful termination; a newer trusted ERROR still interrupts the pending phase.
Pure-log no-ops can bypass a held legacy packet, while state effects preserve
legacy FIFO and prepared packets keep their original bytes. The guard decision
is reported by the authenticated controller; the server does not independently
observe the local controller phase.

All nineteen actual-Source oracle cases and 2,141 unit/frontend tests pass fresh
without skips or cancellations. Fresh PostgreSQL validation passes 1,335 tests;
the Memory/File/SQLite HTTP matrix passes 498. Typecheck and the production build
pass at 469.99 kB under the unchanged 470 kB hard limit, retaining existing warnings.
Twenty-nine command/loading groups pass headed and headless; fourteen Debug,
five route, ten copied-tab/crash, five context, eighteen ERROR and five actual
older-API groups also pass, for 115 positive groups. The preceding immutable
frontend `87be5c23dda1` fails the no-op gate after fourteen groups. Its backend
image fails 26 of 109 current contract/application tests as a negative control.
The first headed trial held an incorrect remote ACK URL; the final fixture holds
the exact acknowledgement route and passes the native lost-reply and remote
held-ACK scenarios. Every final browser run shuts down its owned API.

The fresh image from 900 verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 438 API/transaction tests as
node in a read-only container. Its 169 frontend files match the tested frontend
and aligned host output. No schema version changes. The existing backend-first
rollout remains required; the five actual older-API groups prove their bounded
sequential compatibility, not full no-op mixed-version concurrency. All 24 prior
containers, immutable image IDs, states and mount fields, 85 volumes, 315 image
aliases and protected files remain intact. Ten checkpoint image aliases are added;
four other new aliases are retained separately. Owned containers, volumes and
the clean source archive are removed.

Full Original parity and production readiness remain unproven. Timer interruption,
buffer/completion-log timing and terminal lock/navigation completion after later
commands remain open. Initial loading/controller replacement, global/cross-document
ordering, complete legacy mixed-version concurrency, worker/post-unload behavior,
full visual/property/real-package acceptance, measured performance, remote CI,
release, deployment and production acceptance are still required. This checkpoint
is local and unpushed.

### Terminal controller phases before answer buffers (2026-10-13)

Application checkpoint `87be5c23dda1` enters TERMINATED or TERMINATED_PAUSED
after the awaited forced-deactivation continuation and before answer-buffer
preparation. Native Terminate starts in that microtask, not synchronously and
not after answer preparation. A same-turn Pause can therefore precede the
terminal continuation; a command arriving later during the buffer wait gets a
newer dispatch position and controller phase. Remote terminal handlers enter
their phase before the lazy execution import, and memoize their first scoped
observation and dispatch across retries.

The phase does not forge the committed Run, answer clocks, controller entry or
navigation. It suspends new remote reception while already accepted handlers
finish. A later Pause, Resume or trusted Player ERROR survives an old terminal
receipt. Prepared native packets remain exact across retries/restoration;
restored modern or legacy packets do not replay a local phase. Scope replacement
before the native terminal continuation removes that intent before delivery.

The fifteen-case actual-source oracle includes the real forced guard and held
buffers. Four new browser groups prove early native/remote termination, later
Pause/Resume during a genuinely held committed Player answer, exact response
clocks and sibling isolation, and fresh reentry. The preceding immutable frontend
`b3ddb94b9432` fails the early terminal-phase assertion after ten passing groups.
The immutable pre-fix unit control fails nine of 186 cases; all 187 final focused
cases and all 2,105 unit/frontend tests pass without skips or cancellations.

Typecheck and production build pass at 469.99 kB under the unchanged 470 kB
hard limit. Twenty-seven command/loading groups pass headed and headless;
fourteen Debug, five route, ten copied-tab/crash, five context, five actual
older-API and eighteen ERROR groups pass. The first headed fixture cleanup
incorrectly waited for an iframe absent in Pause; the final fixture checks its
presence and awaits action/response together. Existing bundle and CommonJS
warnings remain.

The fresh image from 900 verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 388 API/transaction tests
as node in a read-only container. All 169 image, tested and restored host
frontend files match. Backend contracts, stores and schemas are unchanged;
previous PostgreSQL (1,313) and HTTP (498) results are reused only after all
90 backend source hashes match. Those two suites were not rerun. The existing
backend-first rollout boundary remains. All 24 existing containers, immutable
image IDs, states and mount fields, 85 volumes, 305 image aliases and protected
files are preserved; ten aliases are added. Owned containers and the clean
source archive are removed.

Full Original parity and production readiness remain unproven. Exact
already-TERMINATED no-op behavior, timer interruption, buffer/completion-log
timing and terminal lock/navigation completion after later commands remain open.
Initial loading/controller replacement, global/cross-document order, complete
legacy mixed-version concurrency, worker/post-unload behavior, full
visual/property/real-package acceptance, measured performance, remote CI,
release, deployment and production acceptance are also still required.
This checkpoint is local and unpushed.

### Forced terminal Source audit (2026-10-13)

Reference checkpoint `bac6840d74b9` executes the pinned Original's real
`canDeactivateUnit` together with the native root handler and `terminateTest`.
For the native force=true path, deactivation completes immediately and the
terminal phase is entered before `closeAllBuffers` waits. A Pause or Resume
arriving during that buffer wait changes the controller state; buffer completion
does not set the former terminal state again. Two new actual-source cases prove
both orders with held buffers, locking and navigation.

The preceding candidate `4a082496e30e` sampled native terminal state after answer
preparation. Its reference work was incomplete at that point:
the injected held deactivation Subject covered the generic method, not the real
forced native path. Green candidate browser/container checks therefore did not
prove Original parity. Its runtime change and the two unsupported browser
expectations are withdrawn. Candidate source, frontend and diagnostic results
are retained separately; the fixture receipt refinement `bd4f91bcf366` is also
withdrawn with that scenario. No candidate production-readiness claim is made.

The current runtime and browser harness again match accepted application
`438d1cebf5fd` byte for byte. The reference oracle now has fifteen cases, including
the two actual forced-guard cases; two additional native transport cases protect
prepared retry/restoration and unprepared legacy observations. All 2,093
unit/frontend tests pass fresh without skips or cancellations. The unchanged
runtime reuses the accepted build, browser and image evidence after source-hash
verification; those suites were not rerun for the current reference-only change.
All 169 host frontend files are restored to the accepted image's exact bytes.

All 24 existing containers, immutable IDs, states and mount fields, 85 volumes,
305 image aliases and protected files remain intact. Owned candidate container
and source-archive resources are removed; only its ten newly created image
aliases are deleted. Complete local terminal phase timing, the already-TERMINATED
guard, timer/navigation/buffer/log ordering and the other full-parity, CI, rollout,
performance and production acceptance requirements remain open. No push occurred.

### Immediate participant controller phases (2026-10-13)

Application checkpoint `438d1cebf5fd` enters PAUSED for Pause and RUNNING for
Resume/Goto within native invocation or successful remote ACK handling, before
asynchronous preparation, lazy execution imports or application replies. The
remote handler now starts in the ACK callback itself: an extra Promise
microtask previously allowed a later native invocation to overtake it. Shared
dispatch allocation observes the authenticated Run's existing highwater before
lazy execution. Native requests retain their pre-invocation controller
observation; remote terminal commands still sample state after preparation.

The local phase is independent of committed Run and navigation state. A held
application request leaves the server Run and trusted Player unchanged while
the console reports the Source-equivalent phase. Older receipts cannot restore
an earlier local phase. A later trusted Player ERROR interrupts the pending
phase and remains active after that command's late reply; a fresh Resume exits
ERROR immediately while retaining its existing dialog before the application.
Fresh entry and route destruction clear the phase. Restored legacy native
packets retain their prior delivery semantics and do not replay a new local
phase merely because their journal was restored. Startup transition logs stay
deduplicated; exact state-buffer and command-completion log timing remains open.

The pinned Original oracle now executes actual Pause, Resume, errorOut, Goto,
ACK-pipeline and handler-subscription bodies in seven cases. It proves normal
and reversed ACK overlap, Goto's RUNNING phase before invalid-target rejection,
and ERROR remaining after an earlier navigation promise resolves. The preceding
immutable frontend image `8a6110a0b7bc` fails at the held-request PAUSED gate.
A separate negative unit control reproduces remote/native start inversion.
Two additional real-browser groups cover both native and remote Pause followed
by trusted ERROR, the late receipt and a fresh native Resume. Answers, response
clocks and the sibling Run remain exact.

All 2,083 unit/frontend tests pass fresh without skips or cancellations.
Typecheck and production build pass at 469.99 kB under the unchanged 470 kB
hard limit. Twenty-three loading/command groups pass headful and with CI=true;
fourteen Debug, five route, ten copied-tab/crash, five context, five actual
older-API and eighteen ERROR groups also pass. The final isolated production
frontend's 169 files match the fresh image byte for byte. Its build preserves
all 169 frontend files used by the earlier running comparison. Existing bundle
and CommonJS warnings remain.

A fresh image from 900 hash-verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 388 transaction/API tests
in the read-only container as node. The previous 1,313 PostgreSQL and 498 HTTP
results are reused only after all 90 backend source hashes match; those suites
were not rerun here. Backend contracts, stores and schemas are unchanged, so
the previous backend-first rollout requirement still applies. All 24 existing
containers, immutable image IDs, states and mount fields, 85 volumes, 295 image
aliases and protected files remain intact; ten image aliases are added. Owned
container and clean archive resources are removed.

Full Original parity and production readiness remain unproven. Exact timer
interruption, asynchronous navigation, native terminal-state sampling after
preparation, state-buffer and command-completion log phases still need Source
comparison. Initial LOADING/controller replacement,
global/cross-document intent order, complete legacy mixed-version concurrency,
post-unload Player effects, worker upgrades, full visual/property/real-package
acceptance, measured performance, remote CI, release, deployment and production
acceptance also remain open. This is a local checkpoint and is not pushed.

### Ordered overlapping controller applications (2026-10-13)

Application checkpoint `bc7b1ad5b6fc` lets independent native requests and
successfully acknowledged remote commands apply concurrently. ACK pacing
remains unchanged. Per-controller dispatch highwaters within each Run reject
late older state effects; changed committed Run snapshots receive a separate
revision under the store lock. Late views and receipts cannot replace a newer
snapshot. Superseded commands retain execution receipts without replaying the
old reload or Starter effect. Debug replies have their own presentation fence.
This establishes overlap and final-state ordering within a controller, not a
global intent order across independent controllers.

Memory, File, SQLite and PostgreSQL persist the optional ordering metadata.
SQLite schema 65 and PostgreSQL schema 59 migrate legacy rows without changing
answers or clocks, with rollback and retry coverage. Forged projections cannot
advance stored revisions or dispatch positions. PostgreSQL Run reads preserve
the distinction between SQL NULL and explicit JSON null so corrupt entry or
dispatch metadata fails atomically. Legacy prepared native packets retain their
exact bytes and FIFO; new version-2 packets share the controller dispatch clock
with remote applications. Backend-first rollout remains required. The older
API gate proves selected context/native compatibility, not a full mixed-version
concurrency rollout.

The pinned Original oracle executes the actual ACK pipeline, component
subscription and Pause/Resume methods for normal and reversed ACK completion.
It proves independent handler starts and completion-order logs. Five additional
browser groups hold real application requests or committed receipts and verify
a later Resume applies, stale state is fenced, and trusted answers, clocks and
siblings stay exact. The immutable preceding frontend image `8d7a246f3cf9`
fails at the held-application assertion. The crash fixture now holds a real
answer receipt to keep an intent unprepared and observes its owned Chromium
storage marker on disk before crashing the browser process. Both crash cases
retain old journals without replay and accept independent fresh commands.

All 2,067 unit/frontend, 1,313 PostgreSQL and 498 Memory/File/SQLite HTTP tests
pass fresh without skips or cancellations. Typecheck and production build
pass at 469.99 kB under the unchanged 470 kB hard limit. Twenty-one loading
and command groups pass headful and with CI=true, alongside fourteen Debug,
five route, ten copied-tab/crash, five context, five actual older-API and all
eighteen ERROR groups. Existing bundle and CommonJS warnings remain.

A fresh image from 900 hash-verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 388 transaction/API tests
in the read-only container as node. All 24 preexisting containers, their
immutable image IDs, states and every mount field, 85 volumes, 285 existing
image aliases and protected files are preserved; ten image aliases are added.
Owned container, HTTP-integration, browser-profile and clean archive resources
are removed.

Full Original parity and production readiness remain unproven. In particular,
the Original changes controller status synchronously when a handler starts,
while this checkpoint still waits for application receipts; exact status,
navigation completion and command-executed log phases remain open. Initial
LOADING/controller replacement, global/cross-document intent order, complete
legacy mixed-version concurrency, post-unload Player effects, worker upgrades,
full visual/property/real-package acceptance, measured performance, remote CI,
release, deployment and production acceptance also remain open. This is a
local checkpoint and is not pushed.

### Scoped controller entry and sibling-independent reception (2026-10-12)

Application checkpoint `23af86e57514`, following persistence checkpoint
`ef01973312a5`, stores optional controller entry evidence on each Run. Entry
and termination flips advance its validated revision inside the same atomic
mutation as the selected Run and parent effects. Response-only projections and
replayed receipts preserve the current evidence. The revision orders activity
flips only; it does not establish a global order for every command or answer.
Memory, File, SQLite and PostgreSQL preserve answers and response clocks;
SQL migration failures roll back and can be retried. Legacy rows omit the field.

An already loaded terminated controller can reopen after a fresh authorized
RUNNING or PAUSED view proves a newer active entry for that same Run. Starting
a sibling cannot reopen it. Conversely, ending a sibling cannot close the
selected active Run even when the shared parent becomes signed_in. Server
stream registration, polling and atomic lease renewal follow the selected
entry; closed, expired, completed, foreign and terminated entries remain denied.
Legacy streaming still requires a launched parent. Initial LOADING context
alone still cannot open reception. Terminal reconciliation validates the exact
selected context and rejects missing, malformed or contradictory evidence.
Older replayed termination receipts cannot terminate a newer active entry.

The browser gate holds a terminal read in one actual page, resumes or pauses
through another, closes that page, then verifies the first page alone applies
a new remote command. It also launches and terminates a sibling through its
own accepted commands in the paused case. Its answers and clocks stay exact;
only that owned sibling fixture is restored before later independent groups.
The immutable preceding frontend image `03269a457d80` fails at the new paused
reception assertion. An earlier followup exposed a real server rejection after
a sibling exit; the final API, store and browser tests verify its correction.

All 2,020 unit/frontend, 1,290 PostgreSQL and 498 Memory/File/SQLite HTTP tests
were executed fresh and pass without skips or cancellations. Typecheck and
production build pass at 469.99 kB under the unchanged 470 kB hard limit.
Sixteen loading/command groups pass headful and with CI=true; fourteen Debug,
five route, ten copied-tab, five context and five actual older-API groups pass.
All eighteen ERROR variants pass headful. Existing build warnings remain.

A fresh image from 893 hash-verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 371 transaction/API tests
in the read-only container as node. All 24 preexisting containers, immutable
image IDs, states and every mount field, 85 volumes, 275 preexisting image
aliases and protected files are preserved; ten image aliases were added.
Owned runtime, database and archive resources are removed. Backend-first
rollout is required for SQLite schema 64/PostgreSQL schema 58 and the entry
semantics. Older-API tests cover context/native compatibility, not a complete
mixed-version rollout of the new server behavior.

Full Original parity and production readiness remain unproven. Source-equivalent
initial loading and controller replacement, fully overlapping command application,
global/cross-document ordering, post-unload Player effects, worker/mixed-version
rollout, real-package and visual acceptance, measured performance, remote CI,
release, deployment and production acceptance remain open. This checkpoint is
local and not pushed.

### Reception after external controller reentry (2026-10-12)

Application checkpoint `1e839d66419d` restores command reception when a fresh,
authorized full view confirms that another controller resumed the same Run:
the selected Run is running and its parent session is launched. A launched
parent with a still-paused selected Run leaves that controller terminated.
An older running view captured before termination cannot reopen reception.
Answers, response clocks and sibling Runs remain unchanged.

The browser gate uses two actual pages sharing the selected Run. It holds the
first page's terminal runtime read, resumes through the second page, closes
that page and verifies a new remote Pause is applied by the first page alone.
The immutable preceding frontend image `0399c6ad4fda` fails exactly at the new
reception assertion; the negative unit control also reproduces the defect.
Released Goto view handlers now finish within a bounded wait before routes are
removed, followed by two animation frames before checking late-view fencing.
An earlier trial stalled before the new case and is not a negative control.

All 1,978 unit/frontend tests pass without skips or cancellations, including
96 focused context, execution and ERROR tests. Typecheck and production build
pass at 469.99 kB under the unchanged 470 kB hard limit. Fifteen loading/command
groups pass headful and with CI=true; fourteen Debug, five route, ten copied-tab,
five context and five actual older-API groups pass. All eighteen ERROR variants
pass headful. Existing bundle and CommonJS warnings remain.

A fresh image from 892 hash-verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and 340 transaction/API tests
in the read-only container as node. All 24 existing containers, their immutable
image IDs, states and every mount field, 85 volumes, 255 preexisting image
aliases and protected files are preserved. Owned runtime and archive resources
are removed. Backend, contracts, schemas, manifests and workflow are unchanged
from `56cc13512b02`: its 1,269 PostgreSQL and 498 HTTP tests are reused only after
89 backend source hashes match; those suites were not rerun in this checkpoint.
The prior backend-first rollout requirement still applies.

Full Original parity and production readiness remain unproven. A paused Run
with a launched parent cannot yet distinguish external same-Run Pause reentry
from sibling activation. Per-Run controller state and ordering, source-equivalent
initial loading and controller replacement, fully overlapping application,
post-unload Player effects, mixed-version and worker rollout, real-package and
visual acceptance, measured performance, remote CI, release, deployment and
production acceptance remain open. This checkpoint is local and not pushed.

### Terminal presentation and received-command lifecycle (2026-10-12)

Application checkpoint `56cc13512b02` finishes verified native and remote
terminal effects independently of the later Starter runtime read. New reception
stops immediately while already accepted receipts survive. An accepted Pause,
Resume or Goto of an already loaded controller can reopen reception before its
next Unit view arrives. A lightweight initial LOADING context still cannot do so.
Transient presentation failures retry independently; abort and scope replacement
end recovery, and permanent access or scope failures remain closed.

The backend now reactivates the parent session atomically with an accepted Pause,
Resume or Goto, matching the native command path. Replaying an older application
cannot reactivate it again. Exact answers, response clocks and sibling Runs remain
unchanged. An identical ordinary Run refresh no longer fences a confirmed command;
changed answers, selection or state still do. Terminal reconciliation leaves a
newer local receipt in control of its own Unit refresh.

All 1,975 unit/frontend tests, 1,269 PostgreSQL tests and 498 Memory/File/SQLite
HTTP tests pass without skips or cancellations. Typecheck and production build
pass at 469.99 kB under the unchanged 470 kB hard limit. Fourteen loading/command
groups pass headful and with CI=true; fourteen Debug, five route, ten copied-tab,
five context and five actual older-API groups pass. All eighteen ERROR variants
pass headful. The previous production frontend `6b4ae9daa478` fails the held
terminal-presentation assertion; its backend fails the three new parent
reactivation cases. A separate negative unit control reproduces the identical-view
Goto failure before the fix.

A fresh image from 892 hash-verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and all 340 transaction/API tests
in the read-only container as node. Existing 24 containers including image IDs,
state and every mount field, 85 volumes, 245 preexisting image aliases and the
protected files are preserved. Owned database, container and archive resources
are removed. Contracts, schemas, manifests and workflow are unchanged; backend
semantics changed. Backend-first rollout remains required. Older-API checks prove
the existing context/native entry contracts, not the new remote parent behavior.

Full Original parity and production readiness remain unproven. Open work includes
initial loading and controller replacement activation, fully overlapping command
application and global Run ordering, post-unload Player delivery and cross-document
effects, complete mixed-version/worker rollout, real-package/visual acceptance and
measured performance. Remote CI, release, deployment and production acceptance
are outstanding. This checkpoint is local and has not been pushed.

### Accepted commands while the next Unit view loads (2026-10-12)

Application checkpoint `6b4ae9daa478` projects a verified remote application
receipt before fetching its next full Unit view. An already accepted Pause,
Resume or Goto therefore does not wait behind an older held view. The transport
validates all six immutable Run scope fields and the actual returned status;
local view generations fence superseded replies. A terminal runtime reply is
re-read when a newer native entry arrived while it was pending, retaining that
entry instead of closing it with the older receipt. Existing ERROR presentation
and its scoped recovery behavior remain covered by the original regression gates.

When the confirmed selection and loaded Unit metadata differ, the old Player is
retired without remounting it. Its existing scoped listener can still process
already queued reports; a new Player waits for the target metadata. Text drafts
and Save remain disabled during that mismatch. Durable response-only delivery
now finishes independently of its subsequent view refresh, so a held refresh
cannot strand a later foreground answer drain or termination. The browser gate
uses actual input in the authenticated former frame while the native Goto receipt
is held, then verifies its final answer, termination and absence of any fabricated
target-Unit answer. It does not claim post-unload message delivery.

The pinned Original `ee2ab9ab64bd` dispatches acknowledged commands without
awaiting the previous component handler. Its fresh LOADING state does not open
reception, whereas an already open endpoint survives LOADING. This checkpoint
addresses the accepted-receipt/view boundary; it does not infer permission to
start a remote channel from a merely running canonical Run.

All 1,952 unit/frontend tests, 1,266 PostgreSQL tests and 498 Memory/File/SQLite
HTTP tests pass without skips or cancellations. Typecheck and production build
pass at 469.99 kB under the unchanged 470 kB initial hard limit. Twelve loading
and command groups pass both headful and with CI=true; fourteen Debug, five
route, ten copied-tab/crash and five context groups also pass. Five compatibility
groups pass against the actual older API image `9b099ecc69ee`. All eighteen ERROR
variants pass headful, including the native theme/viewport cases and accepted
Pause with a held older answer. The preceding production frontend `1fd4aa257c28`
fails the new held-view Pause projection assertion.

A fresh image from 892 hash-verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and all 337 transaction/API tests
in the read-only container as node. Existing 24 containers, all mount fields,
85 volumes, 235 preexisting image aliases and protected files are preserved;
dependency installation layers are reused. The owned clean archive is removed
after verification. API, schemas, manifests and workflow are unchanged here.
The prior backend-first entry-capability rollout requirement still applies;
older-API checks do not prove new startup-log semantics or full mixed-version rollout.

This is a local checkpoint. Source-equivalent early reception, controller
replacement activation, post-unload Player delivery, cross-document late effects
and global Run ordering remain open. Terminal runtime reconciliation can still
delay following received commands. Actual frontend upgrades, complete visual and
real-package acceptance, measured performance, mixed-version rollout, remote CI,
release, deployment and production proof remain separate work. Full Original
parity and production readiness are not established.

### Initial controller lifecycle buffering (2026-10-12)

Application checkpoint `1fd4aa257c28` records LOADING and the initial ready,
paused or failed state without requiring a loaded Unit, a response or the answer
outbox. The pinned Original loader sets LOADING before awaiting test data and its
root component subscribes controller changes to the independent test-state buffer.
The new browser advertises `controllerLifecycle: browser-v1` on all three entry
paths; the API suppresses only the synthetic entry RUNNING log for this client.
Clients without this field retain their existing entry behavior. Timer, activation,
audit, response and field-clock transactions are unchanged.

The initial log journal binds all six authorized scope fields, retains exact event
IDs and timestamps across retry/reload, uses fresh credentials without storing them,
and leaves other scopes and unrelated storage untouched. Native receipts and the
existing durable Player log path suppress duplicate status entries. After the first
full view, those established paths own later transitions. Non-saving modes do not
persist these logs. No INIT event is fabricated from the Original subscription,
whose pre-test emissions are filtered by its test-state buffer.

All 1,926 unit/frontend tests, 1,266 PostgreSQL tests and 498 Memory/File/SQLite
HTTP tests pass without skips or cancellations. Typecheck and production build
pass; the initial bundle remains 469.99 kB under the unchanged 470 kB hard limit.
Eight loading groups pass both headful and with CI=true, including pre-Unit ERROR
and lost-receipt replay across a real reload with one server entry per original ID.
Fourteen Debug, five route, ten copied-tab/crash and five context-fallback groups
also pass. The prior production frontend fails the new initial-loading assertion
with actual RUNNING / expected LOADING. Five compatibility groups pass against
the actual older API image `9b099ecc69ee`.

A fresh image built from 892 verified tracked files passes Standard, Demo and
production PostgreSQL profiles, SQLite runtime and all 337 transaction/API tests
in the read-only container as node. Existing 24 containers, 85 volumes, image
aliases and protected files are preserved; both dependency installation layers
are reused. The owned clean archive is verified and removed after validation.
Deploy the accepting API before the frontend: old-API compatibility checks cover
existing context/native contracts, not the new startup-log semantics.

This remains a local checkpoint. Remote early-loading reception, replacement
activation and late effects, complete visual/real-package/performance acceptance,
mixed-version rollout, remote CI, release, deployment and production proof remain
open. Full Original parity and production readiness are not established.

### Native LOADING observations and transition logs (2026-10-12)

Native terminal packets now distinguish an authorized controller still in LOADING
from a server Run that is already running. Debug and command observation use the
same loading projection, retaining the existing ERROR and PAUSED precedence.
The prepared packet keeps its exact status, timestamp and delivery identity across
reload and retry. The API accepts LOADING and logs a real transition to RUNNING
for early Resume even when the canonical Run was already running; an already
committed server pause still controls the paused termination variant. Execution
modes retain their response/log filtering. Answers, field clocks, immutable scope,
sibling Runs and the remote queue remain protected by the existing transaction.

A new protected browser case holds both the initial full view and the resumed view,
observes LOADING on the actual HTTP request, checks the single RUNNING transition
and command log, then releases the real Player. It fails against the preceding
production bundle with actual RUNNING / expected LOADING. The final loading gate
passes all seven groups headful and with CI=true, including the full observed
LOADING/PAUSED/RUNNING/ERROR command sequence. The fourteen Debug, five route,
ten copied-tab/crash and five context-fallback groups also pass. All 1,897 local
unit/frontend tests, 1,252 PostgreSQL tests and 498 Memory/File/SQLite HTTP tests
pass without skips or cancellations. Typecheck and the production build pass;
the initial bundle remains 469.99 kB under the unchanged 470 kB hard limit.
Five further browser groups pass with the actual older API image `9b099ecc69ee`,
covering its authenticated context fallback and existing native status values.

Application checkpoint `bfc07884cd23` additionally passes Standard, Demo and
production PostgreSQL container profiles, SQLite runtime and all 326 transaction/API
tests in the read-only image as `node`. Its clean archive contains 892 hash-verified
tracked files without host dependencies or the protected presentation. The image
build reuses both dependency installation layers. Existing 24 containers and all
85 volumes are retained; the final preservation report verifies their mount fields,
existing image tags and protected file hashes separately. This is local evidence;
remote CI, publication, release, deployment and production remain unverified.

Remaining Original controller lifecycle acceptance includes initial buffering,
remote early-loading reception, replacement activation and late effects.
New LOADING packets require
the updated API; deploy the accepting backend before the frontend. Existing
RUNNING/PAUSED/ERROR packets and their receipt fingerprints remain supported.
The older-API context fallback does not prove support for new LOADING packets.
Full visual/property/real-package acceptance, actual frontend upgrades, measured
performance, remote CI, release, deployment and production acceptance remain open.

### Native commands after a browser-process crash (2026-10-12)

The pinned Original `CommandService.commandFromTerminal` creates an ephemeral
command and publishes it directly; it does not persist or restore terminal
commands. The Rewrite therefore does not automatically replay an unproven
pre-crash native intent. Reentry reads the authenticated, explicitly selected
Run. A command already committed on the server remains effective, even if its
receipt was lost. Fresh commands use the new document owner and delivery ID;
unowned journal rows are preserved without authority to execute or delete them.
This policy is separate from recovery of participant answers through the outbox.

The existing required tab gate now also crashes two complete Chromium processes
with `Browser.crash`, relaunches each persistent profile and restores its real
tab through the [browser session API](https://developer.chrome.com/docs/extensions/reference/api/sessions).
One case leaves a prepared terminate-with-lock and an unprepared Goto queued;
the other commits Pause while holding its response. Both verify no `pagehide`,
no old native replay on reentry/online reception, exact selected Run, unchanged
answers and nonempty captured field clocks, expected command log counts, retained
unowned journal bytes, an empty remote command queue and working fresh commands.
The Player must actually receive its restored answer after its asynchronous start.

The browser must persist its open-session preference as well as its DOM store
before the crash. An owned extension with only the `sessions` permission invokes
Chromium's real restore operation; it never injects application storage. Its
profile, including credentials, is removed after each case. In the observed
Chromium path the restored tab does **not** retain the old `sessionStorage`.
Restoration paths that retain that namespace, and interrupted actual frontend
upgrades, remain separate acceptance work; they are not inferred from this gate.

Four new crash groups and the six existing copied-tab groups pass locally both
headful and with `CI=true`; 55 focused native transport/Original-reference tests
also pass. The existing non-optional CI command already invokes the extended gate;
remote CI remains unverified. Application sources, manifests, lockfile, build
configuration and Dockerfile are unchanged from `0e8538d10915`, so its 1,890 tests,
typecheck, production build and image validation are reused predecessor evidence,
not fresh broad executions. Only the regression gate and these acceptance notes
change. No push, release, deployment, full parity or production claim is made.

The preceding storage cleanup removed 70 precisely selected obsolete Testcenter
cache entries (Docker reports 4.29 GB). Existing 24 containers with all mount
fields, 85 volumes, image tags and protected file hashes remain intact. The current
install cache is retained; fresh SQLite/PostgreSQL startup, migration, preflight,
readiness and write/read checks pass. About 10.4 GB was free after that cleanup.
Sustained cache growth remains an operational concern for later changed manifests.

### Native command ownership in copied browser tabs (2026-10-12)

A new document now receives a fresh native command owner. Only a real reload
with an exact departing-document handoff restores the previous owner; an active
tab's copied `sessionStorage` cannot establish ownership. One document retains
its owner across Angular route recreation, without multiplying document listeners.
`pagehide` records the handoff, and creation or `pageshow` consumes/revokes it.
This addresses the browser's actual [opener storage copy behavior](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage),
without relying on the continued presence of `opener` or fabricated tab IDs.

The pre-fix production browser gate reproduced the shared owner. Six groups now
pass with actual copied storage before app initialization: a fresh opener copy,
removal of the opener plus its own exact reload, clone route destruction/reentry
and close preserving the source journal, the source's idempotent reload, a copied
document reloaded before bootstrap, and retained trusted answers/clocks on source
retry. The real service worker runs for the ordinary cases. Only the deliberately
interrupted uncached-bootstrap download bypasses it. Seven additional default-owner
source tests cover handoff, navigation type, denied storage, cached-document
reactivation and unproven legacy owners; no caller-supplied owner bypass is used
for those identity cases.

This is deliberately not a lossless crash/upgrade-recovery claim. Without the
handoff, existing legacy/crash journal rows remain untouched and are not
executed automatically. [`pagehide` is not guaranteed for every termination](https://developer.mozilla.org/en-US/docs/Web/API/Window/pagehide_event).
Recovery policy and full deployment acceptance for those unproven intents remain
open, along with broader remote/activation races, LOADING wire/log lifecycle,
complete Original visual/property/real-package acceptance and measured performance.

Application checkpoint `0e8538d10915` passes all 1,890 local tests, typecheck and
the 469.99 kB production build under the unchanged 470 kB hard limit, with existing
warnings. Its six tab, five actual route, fourteen Debug/native, six loading/error,
five route-contract and five actual prior-API-image groups pass. The non-optional
console CI job requires the tab gate; remote execution remains unverified.
Backend sources are unchanged: 1,244 PostgreSQL, 498 HTTP, 61 compatibility and
147 broad browser cases remain verified predecessor evidence, not fresh executions.

The current image passes Standard, Demo and production PostgreSQL profiles,
SQLite runtime and all 320 read-only transaction/API checks as `node`. All 891
tracked archive files were hash-verified and the owned archive removed. Existing
24 containers, every mount field, 85 volumes, the protected presentation and host
TypeScript hashes are preserved. The proof contains 64 hash-verified files; about
4.6 GB remains free. Sustained container cache/storage headroom needs attention
before many further images. No push, remote CI, release, deployment, full parity
or production confirmation is claimed.


### Native command lifetime on an actual route exit (2026-10-12)

Destroying the Angular participant route now removes its own pending native
command journal as well as aborting requests, retry timers and online reception.
This does not depend on another change-detection/scope observation after the
parent's destroy hook. Foreign-owner entries and unrelated storage remain intact.
A full document reload retains the exact prepared packet and owner, as verified
in the actual production browser bundle rather than by calling the destroy hook
in a reload fixture. A committed server transaction remains on its authorized
old Run; canceling its client response cannot undo it or project its late result
onto another Booklet.

Two new transport regressions failed before the fix. The actual Angular
Back/Forward gate also failed on the retained resume journal after its two reload
checks had passed. All five groups now pass: exact reload, idempotent retry after
a committed/lost receipt, cancellation across route reentry/online reception,
destruction during trusted-answer drain before dispatch, and an already committed
old-Run reply released after selection of a second saved Booklet. The document
identity is checked across the actual route destruction; trusted answers/clocks,
selected entry URL and the absence of remote command queues are asserted.

Application checkpoint `98b182dddcd4` passes all 1,883 local tests, typecheck and
the production build (469.99 kB under the unchanged 470 kB hard limit, with existing
warnings). Fourteen Debug/native, six loading/error, five route-contract and five
actual prior-API-image groups also pass. The console CI job now requires the new
route gate; remote execution remains unverified. Backend sources are unchanged:
1,244 PostgreSQL, 498 HTTP, 61 compatibility and 147 broad browser cases retain
verified predecessor evidence, without fresh execution in this checkpoint.

The current clean image passes Standard, Demo and production PostgreSQL profiles,
SQLite runtime and all 320 transaction/API checks read-only as `node`. All 890
tracked archive files were hash-verified and the owned archive removed. The
24 pre-existing containers, every mount field, 85 volumes, protected presentation
and host TypeScript hashes are preserved; about 6.4 GB remains free. The local
proof contains 52 hash-verified files and references the predecessor's already
durable broad evidence without duplicating its screenshots.

Real cloned-tab owner identity, wider remote ACK/application/activation races,
Original LOADING wire/log lifecycle, full visual/property/real-package acceptance,
measured performance, remaining mixed-version rollout and production confirmation
remain open. No push, remote CI, release, deployment or complete parity is claimed.


### Participant reentry with an older API (2026-10-12)

A new frontend now tolerates an older API without `controller-context`: only
HTTP 404 with `route_not_found` continues through the existing authenticated
current-state route. The captured participant Session and explicit Run remain in
that request. Access rejection, a missing selected Run, malformed success or another
server error cannot downgrade to a different Run or an unselected read. Six scope
fields, Session ownership and actual response data are validated before either
controller context or the full Unit view is accepted, including eager assets.
Replacement-controller and late legacy responses remain fenced. A session-only
legacy link derives its selection from the authorized server response; an explicit
link never falls back to the latest Run. The old API establishes console authority
only after its real full-state response, without fabricated loading metadata.

All 1,881 unit/frontend tests, typecheck and the production build pass, with
469.99 kB under the unchanged 470 kB hard limit and existing warnings retained.
The browser compatibility gate passes five groups for the owned unsupported-route
contract and five more against actual prior API image `9b099ecc69ee`, serving the
current frontend through a read-only mount. Two saved Booklets prove selected
reentry, trusted response/clock retention, session-only selection, missing explicit
Run rejection and closed credential rejection. All six current loading/error and
fourteen existing Debug/native groups also pass. The non-optional console CI job
includes the contract gate; remote execution and the old-image variant in remote
CI are not claimed.

Backend application/API/store source hashes remain identical to checkpoint
`7fdff889a3bd`; its 1,244 PostgreSQL, 498 HTTP and 61 compatibility checks remain
applicable predecessor evidence, without rerunning those unchanged suites.
Application checkpoint `94a7d5b42f1a` additionally passed all 147 existing
termination, save/retry, Player-exit, completeness and paused-exit browser cases.
Standard, Demo and production PostgreSQL profiles, SQLite runtime and all 320
transaction/API checks in the read-only image as `node` passed without skips or
cancellations. The clean Git archive's 889 tracked files were hash-verified and the
archive removed. All 24 existing containers, every mount field, 85 volumes and the
protected presentation/host TypeScript hashes remain intact. The proof preserves
304 verified evidence files; about 8.01 GB of host space remains. This local
checkpoint carries no push, remote CI, release, deployment or production claim.

Full mixed-schema/worker/native-DTO/deployment rollout, Original controller
lifecycle/log status, actual route/tab ownership, complete visual/property/real
package acceptance, measured performance and production confirmation remain open.

### Participant console before the first Unit view (2026-10-12)

The pinned Original command service binds its terminal methods before the root
controller awaits `loadTest`. The participant route now binds all five methods
at mount time. They cannot dispatch, open Debug or log without a server-authorized
selected Run. A participant-owned, private/no-store controller-context GET supplies
the actual Session and Run before the complete Unit view. Explicit selection keeps
all six scope identities; legacy selection uses the existing authorized selector.
The read returns no Unit definitions and changes no answers, clocks, logs, audit,
command queue or receipts. It includes the saved Run answers and is not a
constant-size payload.

Early Debug shows LOADING, PAUSED or ERROR using verified Run data. Native receipts
update reactive state immediately, while full-view refresh runs separately from
the ordered command transport. Older loading/paused/Goto replies cannot revert a
newer receipt or resurrect a terminated Player. Trusted reports tagged with the
former Unit still drain; an untouched or stale shell cannot become a new Unit
answer. Exact entry URLs synchronize before initial loading, so a failed first
load and a document reload retain the selected Run. Native Resume clears the early
error and loads that Run; termination can retain the Source lock and return to
Starter before any Player was loaded. The Original surface styles load before
the first Player, hiding technical summaries during loading; no Unit metadata is
fabricated for the presentation.

All 1,874 unit/frontend tests, 1,244 PostgreSQL tests, 498 Memory/File/SQLite HTTP
checks and 61 compatibility checks passed. Typecheck and production build passed,
with 469.99 kB under the unchanged 470 kB hard limit and existing warnings retained.
Six protected Chromium/SQLite loading groups cover held replies, early pause/resume,
trusted old-Unit drain, failed first load, reload context and locked termination.
The fourteen existing Debug/native groups and all 147 existing termination,
save/retry, Player exit, completeness and paused-exit browser cases also pass. A non-optional CI matrix job
now includes both browser gates; YAML and command resolution were checked, but
remote execution is not verified.

Application checkpoint `7fdff889a3bd` additionally passed Standard, Demo and
production PostgreSQL container profiles, SQLite runtime and all 320 transaction/API
checks in the read-only image as `node`, with no skips or cancellations. Its clean
Git archive contained 888 hash-verified tracked files and no host dependencies or
protected presentation. All 24 existing containers, every mount field, 85 volumes
and the protected presentation/host TypeScript hashes were preserved. Owned test
resources and the archive were removed; about 8.95 GB of host space remains.
The local proof contains 307 hash-verified evidence files. This is a local application
checkpoint; no remote CI, publication, release, deployment or production proof follows.

The native wire observation still has only RUNNING/PAUSED/ERROR: early LOADING log
parity is separate. The new context route currently has no old-backend fallback.
Actual route-destruction journal cancellation, cloned-tab owner identity, early
remote-command lifetime, replacement activation and late server effects remain
open. Complete live Original visual/property/real-package acceptance, measured
large-package performance, mixed-version rollout and external production acceptance
remain required. No full parity, push, remote CI, release or deployment is claimed.

### Native Resume entry guard (2026-10-12)

Native Resume now enters the same accessibility projection as Goto. An
inaccessible current Unit redirects to the next accessible authored Unit;
intermediate Unit, inherited code/leave, adaptive show and expired-time locks
are considered without clearing them. A locked final Unit retains the Original
no-alternative fallback. The first local Unit of a code-locked block remains
accessible only under the Source's own show/time/leave exceptions. Resume
interrupts the former countdown and activates only the selected target; answers,
response clocks, shared parameters, sibling/foreign Runs and immutable content
remain intact. A missing current Unit no longer fabricates an authored-first
selection. Pinned `resume`, navigation, accessibility and activation-guard methods
execute directly in the reference gate, including the Source's null FIRST target.

All 1,852 local unit/frontend tests, 1,239 PostgreSQL tests, typecheck and the
production build passed. The bundle remains 469.99 kB under the unchanged
470 kB hard limit; existing warning budgets/CommonJS notices remain. All fourteen
protected Chromium/SQLite groups passed without JavaScript errors. The new
browser group pauses the real Player, applies an owned Unit lock, resumes through
the participant HTTP route and verifies redirect, retained locks, exact answers
and clocks, no remote command queue and successful reentry. Cross-store checks
also verify repeat/restart receipts and expired/hidden countdown selection.

Application checkpoint `9b099ecc69ee` additionally passed Standard, Demo and
production PostgreSQL container profiles, SQLite runtime and all 316
transaction/API checks in the read-only image as `node`. Its clean Git archive
contained 886 hash-verified tracked files without host dependencies or the
protected presentation. All 24 existing containers, every mount field, 85
volumes and the presentation/host TypeScript hashes were preserved. Owned test
resources and the archive were removed; approximately 9.52 GB of host space
remains. The prior 147 browser, 498 HTTP and 61 compatibility checks remain
predecessor evidence; all frontend source hashes match that checkpoint. Those
three suites were not repeated for this backend guard follow-up.

The remaining frontier includes early-loading command lifetime/ERROR, late
server effects versus replacement-controller activation, complete Original
property/visual/real-package acceptance, measured performance, mixed-version
rollout, remote CI, release, deployment and production confirmation. No full
parity or production claim follows from this local guard fix.

### Native participant console commands and log-only delivery (2026-10-12)

The participant console now provides the remaining Source `pause`, `resume`,
`terminate` and `goto` methods alongside Debug. Native calls use participant
ownership and their exact selected Run/release/booklet, without operator
credentials or a remote command queue/ACK. The existing parent/Run transaction
commits effects, mode-filtered logs, audit and a stable delivery receipt together.
An identical retry returns the current Run without repeating effects; changed
arguments, controller observation or timestamp conflict. Faulted File/SQL writes
leave no partial Run, parent, artifacts or receipt.

Goto follows the actual root handler: exact aliases or a positive Unit sequence,
immediate-parent code/leave unlocks, target Unit leave unlock, cross-timer
cancellation and restoration of a recorded nonpositive parent balance from the
third argument's final word in minutes. Positive target balances remain intact.
Ancestor locks retain Source priority and inaccessible targets use the Source
next-accessible-Unit fallback. Resume activates only the selected timer; pause
interrupts it. Terminate returns to Starter, retains answers and uses exact
lowercase `lock` matching. Native console actions are available in all six modes,
including modes that do not receive remote commands. Invalid/malformed targets
reject atomically instead of reproducing the Source's partial mutation and
unchecked JavaScript errors.

The deferred browser controller orders tab-owned intents, drains trusted pending
Player reports before dispatch, and validates the complete receipt. Its journal
retains immutable packet identity through a reload without storing credentials.
Live scope/controller replacement cancels pending intents and fences late UI
responses; global method cleanup restores prior descriptors individually.
Resume/Goto clear the old error presentation and replace the Player. An untouched
empty loading shell is not saved as a new answer by a console action.

Actual browser testing also exposed existing controller/Player logs fabricating
empty answer packets. Explicit log-only packets now omit answers and response
clocks in foreground and worker delivery. They use outbox entry version 2 and a
version-2 worker message; an old worker cannot treat them as answer packets.
Legacy answer entries remain version 1 with their former identity. Real pending
answers and their logs are merged without loss; log-only entries do not replace
optimistic, ephemeral or saved diagnostic answers.

Fresh local validation passed 1,839 unit/frontend tests, 1,231 PostgreSQL tests,
typecheck and the production build (469.99 kB under the unchanged 470 kB limit),
and all thirteen protected Chromium/SQLite Debug/native groups. Pinned Original
root/restore methods and actual preparation/staging methods gate the arguments,
timer balance rules and absence of fabricated answers. Application checkpoint
`6253dd500773` also passed all 147 existing browser cases, 498 Memory/File/SQLite
HTTP checks and 61 compatibility checks. Its hash-verified clean Git archive
contained 886 tracked files; all three PostgreSQL container profiles, SQLite
runtime and 310 transaction/API checks in the read-only image as `node` passed.
All 24 existing containers, every mount field, 85 volumes, the protected
presentation and host TypeScript package were preserved. Owned test resources
and the archive were safely removed; about 10.36 GB of host space remains.

The additional owned probe at checkpoint `6253dd500773` confirmed Native
Resume retaining an inaccessible current Unit. The next-accessible-Unit guard
gap is resolved by the newer Native Resume entry-guard checkpoint above.
Full Source controller lifetime/late server effects, early-loading ERROR,
complete property/visual/real-package acceptance, measured performance, mixed
version rollout, remote CI, release, deployment and production confirmation
remain open. No push or deployment is implied. Previous sections preserve
historical checkpoint evidence.

### Effective participant Debug Testlet locks (2026-10-12)

Debug Testlet details now report all four Source lock fields and the effective
`BY ... THROUGH ...` cause. Root/ancestor locks take priority over a child's
own locks; within a node, order is show, time, code, afterLeave. Code/time badges
activate only on the Testlet causing the effective lock. Diagnostics use the
existing `requiresCode` metadata, so an empty redacted code still has an active
gate. They also show the Source root `[0]`, inherited block label/timer ID and
Unit `lockedAfterLeaving`. Local adaptive choices, cleared codes, leave locks
and the displayed countdown update the projection without changing stored
answers, timers, Run state, content, logs or audit. The Booklet clock remains
reactive with Main closed; invalid/cyclic parent references fail within the
diagnostic projection.

Twenty-eight checks execute pinned Original controller/loader methods and
compare all overlapping lock combinations, ancestor/root precedence, metadata,
cleared locks, local countdown purity, all six scope fields and actual pane
properties. Fresh validation passed all 1,773 unit/frontend tests, typecheck,
the production build (469.96 kB under the unchanged 470 kB hard limit) and all
nine Chromium/SQLite Debug groups. The expanded Booklet proves a hidden code's
own and inherited lock origins. API/core and existing test sources retain their
byte-identical hashes from the 1,199-test PostgreSQL proof at `02bce022a44a`;
that PostgreSQL suite was not repeated for this frontend-only change.
Checkpoint `fbb5f1ea4eed` also passed standard/demo/production PostgreSQL
container profiles, SQLite runtime and 286 transaction/API checks inside its
read-only image as `node`. All 879 tracked archive files were hash-verified;
the image was built without host dependencies or untracked artifacts. All 24
existing containers, every mount field, 85 volumes and the protected
presentation remain unchanged. Owned test resources and the build archive
were removed; about 11.6 GB of host space remains. Other native
console commands, early-loading ERROR, complete Original visual/property and
real-package/controller-transition acceptance, performance, remote CI and
production rollout remain open. Previous sections preserve historical evidence.

### Participant Debug and access-code visibility (2026-10-12)

The selected-run Debug workflow is implemented under `236cec382fba`; its
scope and remaining Source acceptance are described below. A follow-up fixes
raw Testlet codes leaking through the diagnostic snapshot in modes whose
participant navigation contract hides them. The server clears only the cloned
snapshot's code string for hot-return, hot-restart and simulation, including
the legacy missing-mode default. Demo, review and trial retain visible codes.
Prompts, code-gate metadata, immutable releases, selected/other Runs, parent
sessions, logs and audit remain unchanged by a diagnostic read. Both GET and
local-capture POST enforce this boundary. Browser projection keeps the gate
visible without exposing its hidden code. This intentionally preserves the
rewrite's participant visibility policy even though the Original raw Debug
properties show codes; escaping condition error text is another deliberate
diagnostic boundary.

The follow-up passed 1,745 unit/frontend tests, all 1,199 PostgreSQL integration
tests, typecheck and the production build (469.96 kB, unchanged 470 kB hard
limit). All nine protected Chromium/SQLite Debug scenario groups passed again,
including actual HTTP and expanded Booklet checks for a hidden code. The
predecessor also passed 147 existing browser cases, 498 HTTP tests, 61 Original
compatibility checks, three PostgreSQL container profiles, SQLite container
runtime and 283 transaction/API checks inside its read-only image as `node`.
Application checkpoint `02bce022a44a` also passed fresh standard/demo/production
PostgreSQL container profiles, SQLite runtime, and all 286 transaction/API
checks inside its read-only image as `node`. The image was built from a clean
Git archive with all 876 tracked files verified, without host dependencies or
untracked artifacts. PostgreSQL schema 57 remains unchanged. All 24 existing
containers, every mount field, 85 volumes and the protected presentation were
preserved; owned test resources and the build archive were removed. About
12.27 GB of host space remains after validation. Full Original visual/package
acceptance, other native commands, remote
CI, rollout, release, deployment and production confirmation remain open.
Previous sections preserve historical checkpoint evidence.

### Atomic fresh participant Run initialization (2026-10-11)

Local application checkpoint `613e2323e17c` closes the fresh-launch boundary
confirmed under `e6587f2e626c`. Actual launch and fresh resume now reserve the
assignment, start its timer, activate the current parent, and persist initial
controller/current-unit/booklet/timer logs and timer/resumed audit in one store
write. A failed initial insert returns an error without leaving a reserved Run,
activated parent or partial artifacts; the same authenticated retry creates one
complete Run. Concurrent losers reuse that Run without initializing artifacts.
Timers start after the reservation lock, against current eligibility and expiry;
late closure, expiry, participant-code or execution-mode changes reject entry.

Memory prepares and validates the complete effect before publication. File uses
its detached publication boundary, so a failed file write leaves both the cache
and restarted state unchanged. SQLite uses BEGIN IMMEDIATE; PostgreSQL locks the
parent on the transaction client. Initial logs and audit use INSERT rather than
identity-overwriting upserts. Existing locked, completed or paused Runs remain
unchanged; demo/review modes retain no initial state logs. No schema change is
required: SQLite 63 and PostgreSQL 57 remain current. Legacy low-level callers
may still reserve a row without an initializer; actual launch/resume provide one.
Historically partial initial artifacts are not reconstructed by this checkpoint.

Required unit and PostgreSQL commands include the new creation and real HTTP
resume suites. Fault injection covers Run, initial log, timer/resumed audit and
parent writes, failed File publication, immutable scope and artifact collisions.
Independent PostgreSQL creators wait on a genuinely uncommitted first initial
log; observers see no Run/log or parent activation until the winner commits.
SQLite/PostgreSQL HTTP faults verify complete rollback and same-authentication
retry, while foreign sessions remain unchanged. An owned Memory service probe
also confirms zero partial artifacts after a prepared-effect failure and complete,
idempotent retry without using the old standalone initial-log write.

Local validation passed 1,587 unit/state tests, 1,157 complete PostgreSQL tests,
166 HTTP tests for each Memory/File/SQLite store (498 total), and 61 compatibility
tests, without skips. Chromium passed all 147 reference/state cases: two received
termination/error/reentry cases, eight native input/offline/retry/reload cases,
36 player-exit states, 57 completeness/pixel references and 44 paused-exit states.
The production web build remains 469.88 kB under the unchanged 470 kB hard gate;
the 450 kB and four style warnings remain.

Browser harness checkpoint `66e1389d1171` corrects a confirmed observation race:
the old waiter could be registered after the route already held a real retry,
while a new focus packet coexisted with the previous queued status display. It
now waits for the actual failed focus-bearing request and registers the retry
waiter before either connectivity transition. The exact failed delivery ID,
response bytes, native events and same-Run reload remain asserted; timeouts and
reference fixtures were not relaxed. All eight cases passed three consecutive
runs (24 total), including four clock-skew cases per run. Failed-attempt logs,
the route/client diagnosis and screenshots remain in the evidence. Initial File
restart serialization and API error-shape fixture failures were corrected against
the real persistence/API contracts; the first evidence probe method-name error
is also retained.

A clean Git archive of application checkpoint `613e2323e17c` passed PostgreSQL
standard/demo/production-boundary checks, SQLite runtime and 254 transaction/API
tests inside its read-only image as node. Image
`testcenter-rewrite-app:completeness-613e2323e17c` has ID
`sha256:3692045ea688103d3292aea33167af786c57eb98e8b7eeb0461c5b9796121025`.
The browser harness correction was committed after that image build; it changes
only the browser test script. All 24 existing containers, every mount field and
all 85 volumes were preserved. The owned archive was removed after unlinking
its node_modules symlink, preserving host TypeScript and the protected
presentation hashes. Approximately 12.4 GiB remained after the container checks;
the earlier 2.861 GB cleanup removed recomputable Docker build cache.

Full parity and production readiness remain open. Pinned Original
`ee2ab9ab64bd91209ef8534bbe6005838024e46d` exposes the root `debug` command,
case-insensitive `off` and the persistent `tc-debug` pane; these are absent from
the rewrite command contract and root handler. Next implement that Source
behavior and audit late ACK/effect lifetime across replacement controllers.
Remaining Source acceptance, mixed-version rollout, remote CI, release and
deployment proof remain open. File evidence covers one repository owner.
Everything in this checkpoint is local; nothing was pushed or deployed.
The preceding sections below preserve historical checkpoint evidence.

### Scoped Player clocks and response-only deliveries (2026-10-11)

Local application checkpoint `e6587f2e626c` resolves the two delivery gaps
recorded under `8ae5c5253e10`. The participant facade supplies the selected Run's
stored response clocks to the lazy Player host. Active captures use an immutable
snapshot for their Unit; retired frames keep their own Run/Unit/session snapshot
when another Run loads the same Unit key. Same-Run clock refreshes update the
baseline without remounting. New capture timestamps exceed both embedded and
stored clocks even when the device clock is behind a legacy server arrival clock.
The opaque store barrier only seeds that calculation and is excluded from Player
packet metadata, preserving exact response bytes and per-field ordering.

Foreground and worker outbox deliveries now explicitly set `responseOnly: true`.
The API forwards and validates that mode. It requires an explicit response Unit
and rejects navigation or leave-confirmation changes. First delayed deliveries
can merge answers and logs while retaining current Unit, status, pause source,
locks and status-driven timer state, including monitor pauses and created Runs.
Current authorization, access checks, timer reconciliation and completion/lock
guards still apply. The fingerprint binds the new mode; an upgraded transport
can acknowledge the exact previously accepted legacy payload without replaying
it. Non-saving modes retain no answers, clocks or answer/log fingerprints.
Callers that omit the flag retain the existing explicit progress-control API;
this checkpoint does not establish a mixed-version rollout guarantee.

Validation passed 1,549 unit/state tests, 1,104 complete PostgreSQL tests,
166 HTTP tests for each Memory/File/SQLite store (498 total), and 61 compatibility
tests, without skips. Chromium passed 147 reference/state cases: two received
termination/error/reentry cases, eight native input/offline/retry/reload cases,
36 player-exit states, 57 completeness/pixel references and 44 paused-exit states.
Four native retry cases use a device clock one minute behind the server, in both
surfaces and both viewport sizes, with exact saved answers and same-Run reload.
The production build remains 469.88 kB under the unchanged 470 kB hard gate;
the 450 kB and four style warnings remain. Schemas remain SQLite 63/PostgreSQL 57.
The first native retry attempt exposed an opaque bootstrap barrier leaking into
the packet; capture metadata was corrected without weakening exact byte checks.
The first targeted timer fixture was replaced with a real monitor pause command.
Failed-attempt logs and the browser screenshot remain in the evidence.

A clean Git archive of the application checkpoint passed PostgreSQL standard,
demo and production-boundary checks, SQLite runtime, and 216 transaction/API
tests in the read-only image as node. Image `testcenter-rewrite-app:completeness-e6587f2e626c` has ID
`sha256:1f696e2f096dd436020b8a005d01557efb0f62ee4a673732c92081a7be312f62`. All 24 existing containers, every mount field and all
85 volumes were preserved. The owned build archive was removed after unlinking
its node_modules symlink; host TypeScript and the protected presentation retain
their hashes. Approximately 13.1 GiB remained available after the runs; the earlier
2.861 GB cleanup removed recomputable Docker build cache.

Full parity and production readiness remain open. An owned Memory probe through
the actual launch service now confirms the next boundary gap: injecting the first
initial-log failure rejects launch but leaves a reserved Run and an unactivated
parent. Retrying reuses that Run without writing the missing initial logs. Fresh
assignment reservation, parent activation, initial logs and timer/resumed audit
must commit together. Remaining Source acceptance, root command lifetime/debug,
mixed-version rollout, remote CI, release and deployment proof remain open.
No new remote publication or deployment was performed.

### Durable participant deliveries and response field ordering (2026-10-11)

Local application checkpoint `8ae5c5253e10` stores an immutable receipt for each
accepted progress delivery inside the same Run transaction as answers, controls,
logs, audit and any parent transition. Receipts bind Run, participant parent,
tenant, workspace and content release. Repeating an accepted request returns the
current scoped state without replaying its answer or control changes; a changed
request under the same ID returns `participant_delivery_conflict`. Current
authorization, access-window checks and timer reconciliation still apply before
acknowledging a retry, including retries after lock or completion. Non-saving
modes do not persist answers, their capture clocks or answer/log fingerprints.

Pinned Original `ee2ab9ab64bd91209ef8534bbe6005838024e46d` uses strictly newer
State and data-part timestamps. The rewrite now merges each response part and
each Unit/Player field independently, retains absent fields and preserves raw
part values. Equal or older captures cannot overwrite newer fields or satisfy
navigation/completion restrictions. Shared parameters also have per-key ordering
across Units. The Player stamps only actually reported fields, keeps its capture
clock monotonic across reload and clock rollback for captured envelopes, and carries that metadata in
the durable retry packet. Unclocked legacy packets retain arrival-based fallback;
opaque response capture times are forwarded by foreground and background saves.
Malformed ordering metadata is rejected instead of bypassing ordering through an
opaque fallback. Fully accepted packets retain their exact serialization when
no previous field or field clock needs merging; opaque barriers remain in the
store sidecar without unnecessarily rewriting the packet.

SQLite schema 63 and PostgreSQL schema 57 add response/shared-parameter clocks
and scoped delivery receipts. Upgrade tests preserve exact legacy answers and
inject failed migrations. Restart, duplicate concurrency, a genuinely uncommitted
PostgreSQL first receipt, failed File publication and SQL Run/log/audit failures
verify the combined boundary. Run/workspace deletion removes its receipts.
File evidence covers one repository owner; PostgreSQL also exercises separate
connections waiting for the first uncommitted receipt.

Validation passed 1,522 unit/state tests, 1,078 complete PostgreSQL tests, 166 HTTP
tests for each Memory/File/SQLite store (498 total), and 61 compatibility tests,
without skips. The production web build remains 469.88 kB under the unchanged
470 kB hard gate; the 450 kB and four style warnings remain. New Player capture
helpers use scoped lazy imports; the existing generic Verona parser is unchanged.
Chromium passed two received-termination/error/reentry cases, four actual
input/offline/retry/reload cases, 36 player-exit states, 57 completeness/pixel
reference cases and 44 paused-exit states (143 browser cases).

A clean archive of the application commit passed PostgreSQL standard/demo/
production-boundary checks, SQLite runtime and 196 transaction/API tests inside
the read-only image as user node. Image `testcenter-rewrite-app:completeness-8ae5c5253e10`
has ID `sha256:4b813d7bf4c13a4a2e20eb92cb71377c0fd601c8de5584539a72ccf8646f9031`.
Recomputable Docker build cache cleanup reclaimed 2.861 GB; a temporary PostgreSQL
readiness and SELECT 1 probe verified usable space before the complete runs.
All 24 existing containers, their full mount configurations and all 85 volumes
were preserved. The owned build archive was removed after unlinking its host
node_modules symlink; host TypeScript and the protected presentation remain intact.

Failed attempts remain evidence: an old policy assertion expected absent Player
fields to be deleted and was corrected against State::applyPatch; the first retry
browser exposed unnecessary opaque-barrier metadata, fixed without changing its
strict byte assertions. Initial bundle-budget failures were fixed through scoped
lazy module imports while retaining the 470 kB gate and reference fixtures.

Full parity and production readiness remain open. A second owned Memory probe
shows that a Player clock behind the server can have genuinely fresh captured
input ignored after a legacy empty answer received a server arrival timestamp.
Bootstrap Player capture clocks from the scoped stored field clocks before the
next delivery changes. This prevents mixing independent browser/server clocks
at that transition. An owned Memory probe also confirms
that a distinct older packet arriving for the first time keeps the newer answer
but can still reset current Unit and status. Response-only retry delivery or
explicit control ordering is the next priority. Original's response endpoint
writes answers without controls; its whole-test State path also documents a race,
so that path is not an ordering guarantee. Fresh Run reservation/activation and
initial artifacts still need one boundary. Remaining Source acceptance, root
command lifetime/debug, remote CI, release and deployment proof remain open.
The current GitHub CI snapshot covers older commit `143dc3e73ae8`, not this local
checkpoint. No new remote publication or deployment was performed.

### Atomic runtime transitions and monitor intent persistence (2026-10-11)

Local application checkpoint `225f0ff29ed7` extends the transaction used for
progress and timers to adaptive choices, code gates, direct resume, existing-Run
session reentry, starter preparation/return, completion and monitor commands.
The remaining ten application runtime `saveTestRun` calls have been removed.
Decisions use the current scoped Run and parent inside the store write boundary;
Run changes, test logs, activity and completion/activation parent status commit
together. Existing-Run reentry now activates its controller in that same write.

Monitor command intent is part of the projection. Deferred Source commands queue
the intent and issued-command audit together; native controls commit their Run
effect, queued intent and audit together. Memory remains synchronous, File
publishes detached maps only after persistence, SQLite uses BEGIN IMMEDIATE and
PostgreSQL locks parent before Run on one client. Schema versions remain 62/56.
File evidence covers one repository owner; SQL evidence also exercises independent
writers. Mode behavior, monitor-pause protection, transient non-saving packets,
starter confirmation ordering and the non-saving completion response are retained.

The required mutation suite now has 114 tests across Memory/File/SQLite and 158
when PostgreSQL is enabled. New cases interleave answers, locks, access expiry,
current-unit/status changes and sibling completion after the initial read; fault
injection verifies complete rollback after Run, log, command, audit and final
parent writes. Local validation passed 1,431 unit/state tests, 982 full PostgreSQL
tests and 166 HTTP tests per Memory/File/SQLite store (498 total), without skips.
The production web build passes at 469.88 kB under the existing 470 kB hard gate;
the 450 kB warning and four style warnings remain.

A clean archive of the application commit passed PostgreSQL standard/demo/
production-boundary and SQLite runtime checks, plus 125 tests inside the read-only
image `testcenter-rewrite-app:completeness-225f0ff29ed7` as user node. Its image ID
is `sha256:b8b059760d06158cb36beddd6dc2cdab6656a501859b0cddcb12b65851e80f09`.
All 24 existing containers, 85 volumes and their mount configurations
were preserved; the owned archive was removed after unlinking its node_modules
symlink. The protected presentation still hashes to
`7a2826bc8f1a9ffb92519a90f3784a6b1dbc27000892b21068a55a637a958a8a`.

Chromium passed two received-termination/error/reentry variants, four real
input/offline/retry/reload variants, 36 player-exit reference states and all 57
completeness/pixel-reference cases, plus all 44 paused-exit reference states
(143 browser state cases total).
An initial mobile retry request timeout and a six-border-pixel, one-color-level
capture difference were retained as failed-attempt evidence; the isolated reruns
passed without changing application code or Source reference fixtures.

Full parity and production readiness remain open. An owned Memory probe confirms
that replaying a previously accepted older delivery overwrites a newer same-unit
answer. Pinned Source `ee2ab9ab64bd91209ef8534bbe6005838024e46d` rejects older
response timestamps in TestDAO; durable scoped delivery receipts and response
version ordering are the next priority. Fresh Run creation/reservation plus its
initial artifacts still needs a combined boundary. Other Source acceptance,
command lifetime/debug and remote release/deployment proof remain outstanding.
The live GitHub CI snapshot is green for older commit `143dc3e73ae8`; it does not
cover this local application checkpoint.

### Atomic participant progress and timer persistence (2026-10-11)

Local application checkpoint `7037c86870cc` adds `mutateParticipantRun` to all
four stores. Progress merges answers and shared parameters, evaluates navigation,
locks and monitor-pause state, and projects timers from the current scoped Run
inside the storage write boundary. The resulting Run, test logs, activity and
any timer-completion parent status commit together. The projection performs no
asynchronous repository access. Memory projects synchronously, File publishes
its detached maps after persistence, SQLite uses BEGIN IMMEDIATE, and PostgreSQL
locks the parent before the Run on one client. Schema versions remain 62/56.

Current-state reads now calculate missing booklet-state snapshots inside the
same timer transaction. Shared timer persistence also reads the current Run
rather than writing the caller's old snapshot. Existing immutable Run identity
and parent fields are preserved; no-op projections do not write. Source behavior
was checked against the pinned controller/DAO at
`ee2ab9ab64bd91209ef8534bbe6005838024e46d`. That DAO explicitly notes a whole-test
laststate race; the reference establishes behavior, not an atomicity guarantee.

New required tests reproduce two independent service queues saving different
answers, a monitor pause applied after a progress request's initial read,
concurrent lock/expiry changes, and a current-state query overlapping a save.
They check timer completion against current sibling Runs, scope denials,
immutable fields and detached results. File persistence failure leaves cached
state unchanged; SQL failures after Run/log writes or during the completion
parent update roll back every artifact. A separate SQLite worker and independent
PostgreSQL connections prove that a blocked mutation reads the writer's committed
answer and preserves it. The new suite runs in both required local/PG gates.

All 1,345 unit/state cases (80 + 177 + 520 + 568), 863 complete real-PostgreSQL
integration cases and 166 HTTP integration cases each for Memory, File and
SQLite pass without failures or skips. Core and production web builds pass at
469.88 kB under the unchanged 470 kB error budget; existing bundle/style warnings
remain. Both received-termination/ERROR-dialog/re-entry browser cases pass, as do
four native offline/save/retry/reload cases in the Original and rewrite shells
at widths 1280/390, preserving exact answers, the selected Run and foreign-session
isolation. These are rewrite-host checks, not a new live Original backend run.

Five clean-image checks pass: PostgreSQL standard/demo/production boundaries,
SQLite startup, and 39 command-API/Run-mutation cases inside the read-only image.
Image `testcenter-rewrite-app:completeness-7037c86870cc` runs as node and has ID
`sha256:4b058272e5456a2746faebd34854d10f9d81d97fec2a62431a18ad1de597abcf`.
The tracked build archive is removed. All 24 pre-existing container IDs and
85 volumes, host dependencies and the protected presentation are preserved.
This checkpoint is local and unpushed.

Full parity and production readiness remain unproven. Other whole-Run mutation
paths still need the same atomic treatment, including resume, starter return,
completion and direct monitor operations. Delivery replay/order and ACKs arriving
after replacement-controller activation, the Source debug command, the full
Original acceptance corpus, remote CI/release/deployment and live production
proof remain open. The preceding checkpoints below are historical evidence.

### Atomic participant controller activation (2026-10-11)

Local application checkpoint `73b60bf81b8b` replaces the preceding checkpoint's
separate session read/write during launch and re-entry with
`activateParticipantController`. The repository reads the current parent and
selected Run inside its write boundary, validates tenant/workspace/session/Run
and content-release scope, checks closed/expired parent and locked/completed
Run states, and changes only the parent's status. It preserves all current
session fields and every Run field. A repeated eligible activation is read-only.
Memory uses a synchronous decision, File publishes its detached session map only
after persistence, SQLite uses BEGIN IMMEDIATE, and PostgreSQL locks the parent
before the Run on the same client. Schema versions remain 62/56.

New required tests cover scope denials, expiry and pause semantics, detached and
idempotent results, File persistence failure/cache recovery, and SQL rollback.
Independent SQLite workers hold writes while activation starts; separate
PostgreSQL pools demonstrably wait on parent/Run row locks. A concurrent close
or lock survives and activation rejects it without restoring a stale parent.
These tests run in the local unit gate and full PostgreSQL gate.

All 1,317 local unit/state tests (80 + 177 + 492 + 568) and the complete
824-case PostgreSQL integration pass without skips. Core and production web
builds pass at 469.88 kB under the unchanged 470 kB error budget. Both regular
and replacement-dialog browser termination/re-entry cases pass again, including
the same saved Run, restored SSE and unapplied acknowledged follow-up command.
The earlier eight command-overlap browser cases belong to checkpoint
`876192634bf8` below. Five new clean-image checks pass, including 11 real command
API tests inside the read-only image. Image
`testcenter-rewrite-app:completeness-73b60bf81b8b` has USER node and ID
`sha256:0ba767ebcd2dde32aeb3569c85047344f3ed4bd291854c44bf0df3c441a223ab`.
The tracked build archive is removed. All 24 original container IDs, 85 volumes,
the host dependencies and protected presentation digest are preserved. About
9.45 GiB are free; the initial warning and four style warnings remain.

Full parity and production readiness remain open: protect stale progress and
current-state writes across API servers; resolve cross-controller late ACK and
integrated multi-command ordering; implement debug; complete the Original corpus
and full-page/device acceptance. This operation protects controller activation,
not the entire launch/resume/logging transaction. Remote CI, release, deployment
and live production remain unverified. These checkpoints are local and unpushed.

### Historical command delivery after controller termination (2026-10-11, 876192634bf8)

Local application checkpoint `876192634bf8` corrects the preceding checkpoint's
redelivery of acknowledged deferred commands. Pinned Source
`ee2ab9ab64bd91209ef8534bbe6005838024e46d` filters `executed = false` in
`TestDAO::getCommands`; its ACK sets that flag before browser dispatch. Memory,
File, SQLite and PostgreSQL now deliver only commands with a null ACK. The
receiver rejects previously acknowledged records. An application failure can
still retry its accepted receipt within the current controller, and application
receipts remain durable and idempotent. A new controller does not consume old
ACKed intents or invent an execution timestamp for a discarded effect.
SQLite schema 62 and PostgreSQL schema 56 restore the corresponding partial
index without rewriting answers or command history. Both fresh stores and
failed/retried upgrades from the preceding index versions are covered.

Real browser verification also found and fixed two re-entry defects. A terminated
controller now records `view=starter` in its synchronized Router address,
so the retained error dialog's reload remains on the starter. Re-entering an
existing Run activates the current participant session, allowing its SSE stream
to reopen; launch rereads the parent before changing its status. The replacement
error dialog now has an opaque white background when its optional surface
variable is absent, with actual computed styles and a screenshot inspected.

Eight actual Chromium cases pass with regular and replacement error dialogs:
received pause/resume/terminate after ERROR, and an unreceived terminate that
stays inert until explicit reload. Received termination logs ERROR → TERMINATED,
retains the dialog over the starter, preserves the exact saved response and last
unit, and permits explicit re-entry into the same Run with a live connection.
A second resume whose ACK was held behind termination remains acknowledged but
unapplied after re-entry; it is absent from delivery and command-executed logs.
These browser cases are part of the required runtime-error smoke runner.

All 1,298 local unit/state tests (80 + 177 + 473 + 568), the complete 797-case
PostgreSQL integration and core/production web builds pass without skips.
The initial web bundle is 469.88 kB below the unchanged 470 kB error budget.
Five clean-image checks pass: PostgreSQL standard/demo/production boundaries,
SQLite startup, and 11 command API tests within the read-only image, including
the restored SSE connection. Image
`testcenter-rewrite-app:completeness-876192634bf8` has USER node, schema 62/56
and ID `sha256:6aa149bb68377a37c40501cc07b7268783eeb0e57faa90ce10372ac3eefa190c`.
The tracked build archive is removed safely; the protected presentation, all
24 original container IDs and 85 volume names are intact. About 10.07 GiB are
free. The 450 kB warning and four style warnings remain.

Full parity and production readiness remain open. Next verify ACK arrivals after
a replacement controller is already open and multiple simultaneous command
completions in real Source/Native browsers; protect session activation and
progress/current-state writes across API servers; implement debug; complete the
Original acceptance corpus and full-page/device checks. Remote CI, release,
deployment and live production are unverified. This checkpoint is local and has
not been pushed. The preceding sections document their historical revisions.

### Historical deferred participant command dispatch (2026-10-11, db4ecc666bc8)

Local application checkpoint `db4ecc666bc8` connects the atomic storage
foundation to the authenticated participant application API and real browser.
Issuing or acknowledging pause, resume, goto, complete or complete_and_lock
stores an intent/receipt without applying its Run, timer or controller effect.
Successful dispatch uses the stored command and latest Run under the repository
lock. The API ignores forged command type, target and execution timestamps.
The deep contract route is
`POST /api/v1/participant/sessions/:participantSessionId/commands/:commandId/application`.
Legacy intents retain their already-applied effects; their application is a
receipt-only operation. Direct Native lock/navigation/time extensions retain
existing behavior. The Source debug command is still missing.

New deferred commands remain pending after ACK until their execution receipt is
stored. SQLite schema 61 and PostgreSQL schema 55 update that pending index.
The receiver preserves ACK completion order through asynchronous application,
retries transient failures before its successor, and aborts view projection on
route cleanup. Application replies must match the exact accepted receipt and
Run/session scope. A duplicate receipt can restore an interrupted local view
without replaying its durable effect.

Source termination is resumable: complete returns to the starter, preserves the
last unit and saved answers, interrupts timers, and leaves the session signed_in;
complete_and_lock additionally locks the Run. The explicit participant complete
operation remains final. SSE refuses a session at the starter. Starter cleanup
also clears the serialized state fallback so rendering cannot resurrect the old
Run. Legacy optional assignment identities survive command normalization under
the immutable parent guard. A terminated resumable Run still blocks release
activation until explicitly completed.

Current checks pass core compilation and the production web build (469.88 kB,
unchanged 470 kB error limit), 1293 unit/state tests (80+177+469+567) and 791 full
PostgreSQL integration tests, with no failures or skips. Eight actual Chromium
cases pass with normal and fallback dialogs: received pause/resume after ERROR,
and unreceived pause/terminate after ERROR followed by explicit reload. The
received cases verify Source ERROR-to-PAUSED/RUNNING controller log order;
unreceived intents stay inert. Terminal reload/re-entry resumes the same saved
Run. All eight owned API processes stop and every stored browser receipt has a
server execution timestamp and execution sequence 1. The receiver/API order
checks do not substitute for a multi-command browser comparison.

Five clean-image checks pass: PostgreSQL standard/demo/production-secret
boundaries, SQLite startup, and 11 real command API tests inside the read-only
image. Image `testcenter-rewrite-app:completeness-db4ecc666bc8` uses USER node,
SQLite schema 61 and PostgreSQL schema 55; its ID is
`sha256:83f2023bb2a8db2d1525b5301c1a5503d94b9f5a33a5de184eb29c67875cc4b9`.
The tracked build archive is removed without following the host dependency
symlink. All 24 pre-existing container IDs, 85 volumes and the protected
presentation digest remain unchanged. The recovered host has about 10 GiB free.
The 450 kB initial warning and four style warnings remain unresolved.

Full parity and production acceptance remain open. Next, retire ACKed but
unexecuted intents when the Source root terminates, including late ACK/re-entry
races; prove queued terminate with its retained ERROR dialog and real browser
multi-ACK order; protect stale progress/current-state writes across API servers;
implement debug; finish the Original acceptance corpus, full-page/device and
fallback visual checks. Remote CI, release, deployment and production proof are
unverified. This checkpoint is local and has not been pushed.


### Historical atomic application foundation (2026-10-11, 6ef2057f7fb5)

Application checkpoint `6ef2057f7fb5` commits the storage infrastructure below.
The repository now commits an acknowledged command's Run effect, execution
receipt, participant logs, workspace activity and optional session status in
one operation. Memory uses a synchronous detached transform, File publishes
its cache only after persistence, SQLite uses BEGIN IMMEDIATE and PostgreSQL
locks the parent session before the Run. SQLite schema 60 and PostgreSQL schema
54 add a unique execution-order index. Older ACK records remain valid.

The first application receives a server execution timestamp and a per-Run
execution sequence. Retries do not execute the transform again or replace newer
saved answers. The transform reads the latest stored Run under the same lock;
immutable parent fields and foreign or duplicate log identities are rejected.
Failures in any associated SQL write roll back the entire operation. File
persistence failure leaves both cached and durable state unchanged for retry.

Fresh checks pass typecheck, the production web build (469.85 kB, unchanged
470 kB error budget), all 1269 unit/state checks and 787 full PostgreSQL
integration checks. The 56 targeted local command checks include real SQLite
writer processes, restart/retry, injected write failures and failed/retried
legacy migrations. PostgreSQL additionally covers independent pools and the
same transactional failures. Owned PostgreSQL resources are removed; exact
inventory retains 24 pre-existing containers and 85 volumes.

All four clean-image checks pass for this application commit: PostgreSQL
standard/demo/production-secret boundaries on schema 54 and SQLite on schema 60.
Image `testcenter-rewrite-app:completeness-6ef2057f7fb5` has USER node and ID
`sha256:4be48633796c9968efc0fda8ed21f91680b4fc97619d37d773fb2d762ef82675`.
The tracked build archive is removed after the checks, with the protected
presentation excluded and all pre-existing container and volume IDs preserved.

Four fresh browser checks at the same application commit also pass received
pause/resume with native and fallback dialogs, actual iframe lifecycle and saved
answers retained; all four owned API processes shut down. These verify the
existing transport and do not prove deferred command application or Source
PAUSED/ERROR log-order parity.

Pinned Source backend revision `ee2ab9ab64bd91209ef8534bbe6005838024e46d`
confirms the separation: MonitorController.putCommand stores and broadcasts;
TestDAO.setCommandExecuted only updates the receipt flag. Neither operation
applies a controller effect. Native must apply it following successful browser
dispatch, rather than treating the transport ACK as the effect itself.

This is repository infrastructure. Monitor issuance and the participant browser
still use the previous immediate canonical effect, so the confirmed PAUSED/ERROR
log-order mismatch remains open. Storage order tests use pinned Source fixtures
and do not prove integrated browser effect order. The next step is to connect
application through the participant API and move command effects to successful
browser dispatch, including terminal save drain. Cross-server stale progress
writes, complete Original acceptance, devices, remote CI, release and deployment
remain unproven. This checkpoint is local and has not been pushed.

### Scoped command transport and same-status resume (2026-10-11)

Application checkpoint `357eba0ffd84` connects nonterminal monitor commands
with independent IDs to authenticated selected-Run command listing and ACK
routes. SSE carries pending records; polling uses the same scoped collection.
The server derives tenant/workspace ownership and the first receipt timestamp.
An ACK changes receipt metadata without changing the Run or its saved answers.

The browser validates records and receipts before dispatch, suppresses duplicate
ACKs, spaces ACK starts by one second and dispatches in successful ACK completion
order. ERROR cuts new delivery while preserving accepted requests and scheduled
ACKs; route/session cleanup cancels both. Pending receipts also suppress opaque
SSE state refreshes, including the interval after the server persists an ACK
but before its held browser response arrives. The receiver loads lazily through
a contract subpath; the production initial bundle is 469.85 kB under the unchanged
470 kB error budget. Existing warning budgets remain exceeded.

Fresh checks pass typecheck, the production web build, 1237 unit/state checks
and 741 full PostgreSQL integration checks, including the new real command API
proof in a private schema. All 21 runtime browser cases across 16 variants pass,
including native/fallback same-status resume, accepted pause and old save replies.
Resume replaces the actual errored iframe, restores the saved answer, retains
the dialog and matches the pinned Source post-ERROR logs `ERROR, RUNNING`.
Read-only storage inspection confirms the exact persisted command receipts.
These are owned API/player fixtures, not a complete Original backend or device
acceptance proof.

All four fresh-image checks pass: PostgreSQL standard, demo and production-secret
boundaries plus SQLite. The image `testcenter-rewrite-app:completeness-357eba0ffd84`
has USER node and ID `sha256:6598630b62a1fe6a41507bf19c1041b016649ecf9f1449ba8a69b6773c6062f8`. Its build uses an archived tracked checkout;
the protected presentation is excluded. Owned test resources are removed and
exact inventory retains 24 existing containers and 85 volumes. About 8 GiB are
free after builds; the preceding targeted cleanup reclaimed about 5 GiB.

Confirmed remaining gaps: monitor issuance still changes canonical state before
browser execution, and its Run mutation and command insertion are separate writes.
In the held-pause test, Native persists `PAUSED` before `ERROR`; Source instead
records `ERROR, PAUSED` at browser execution. Pause DOM/receipt checks pass while
this log-order mismatch remains open. Integrated multi-command effects in ACK
completion order, terminal command delivery and termination/save-drain equivalence
still require work. All eight complete Original UI acceptance rows, real devices,
current-checkpoint remote CI, release, deployment and production proof remain
open. This is a local checkpoint; nothing was pushed.

### Durable command identities and receipts (2026-10-11)

Application checkpoint `5f88508c12e8` persists commands with independent IDs,
per-Run sequences and an idempotent first acknowledgement in Memory, File,
SQLite (schema 59) and PostgreSQL (schema 53). All four scope identifiers
must match the parent Run. SQL reads also check the parent in the same query;
writes serialize under a SQLite transaction or PostgreSQL Run lock. File
receipts update the cache only after durable persistence succeeds. Run and
workspace deletion remove their command history. Issuance and receipt alone
leave status, saved answers, timers and the current Unit unchanged.

Two additional pinned Source probes record pause/resume after ERROR with
normal and reversed HTTP acknowledgement completion. The effect order follows
successful acknowledgement completion, including RUNNING then PAUSED when
responses finish in reverse order. This is frontend evidence on owned
API/player fixtures, not a guarantee of execution in issuance order.
`scripts/record-original-runtime-command-order.mjs` guards the actual controller
states, command logs, DOM identity and response completion order in both cases.

Fresh validation passes typecheck, the production web build, 1216 unit checks,
733 full PostgreSQL integration checks and 32 additional command/migration
checks. These include two actual SQLite writer processes, independent
PostgreSQL pools, file write failure/recovery, selected-Run isolation,
parent deletion, restart durability and failed migrations with exact saved
answers retained after retry. The previously latest-schema-58 SQLite test
was updated for the new migration. An initial 512-MiB private tmpfs was too
small for the full corpus; the private-volume rerun passes and removes all
owned resources.

The new image `testcenter-rewrite-app:completeness-5f88508c12e8` has USER node
and ID `sha256:215ebc9da10cf2997f9f5b707ffa0078a65646463126746027903b64dca2fdfb`.
All four fresh container checks pass: PostgreSQL standard, demo and production
secret boundaries plus SQLite. Exact inventory preserves the 24 existing
containers, 85 volumes and protected presentation. Disk recovery initially
reclaimed about 5 GiB; 9.2 GiB is free after the current builds and cleanup.

This is storage infrastructure. Monitor issuance still mutates canonical
state directly; no producer, authenticated command endpoint or browser
consumer is connected to the new collection. The same-status resume regression
and termination/save-drain equivalence remain open. All eight complete Original
UI acceptance rows, remote CI for this checkpoint, real devices, release,
deployment and production proof remain open. Nothing was pushed.

### Command reception and dependency caching (2026-10-11)

Packaging checkpoint `26f74a5bd6be` installs workspace dependencies from the
root lockfile and all nine workspace manifests before copying application
sources or applying build metadata. Runtime copies retain node ownership.
A second image build in an owned archived checkout changes an API source file
and the build timestamp: both development and production npm-install layers
are CACHED, while the application rebuild and runtime preflight succeed.

Six fresh read-only Source browser probes at
`ee2ab9ab64bd91209ef8534bbe6005838024e46d` cover pending and queued
pause, terminate and resume. The recorder checks actual DOM identity:
pending replies after ERROR retain the original iframe and receive no ACK;
queued resume retains the dialog, replaces the iframe, records RUNNING and
reopens polling. Queued pause/terminate retain their existing observations.
These are unmodified Source frontend probes on owned API/player fixtures,
not a Source backend control-state equivalence claim.

An opt-in Rewrite regression (`UI_SMOKE_RUNTIME_RECEIVED_RESUME=true`)
issues a real same-status/same-Unit monitor resume, captures its resulting
current-state refresh before ERROR and delivers that response afterwards.
It currently fails the specific Source-derived DOM assertion: the errored
iframe remains connected. The failure is verified with the actual API shut
down and no page errors. This refresh is not a durable command receipt.
The regression is recorded, not fixed or enabled as a passing CI scenario;
command identity, receipt handling and already-accepted command execution
remain necessary. Clearing ERROR on an arbitrary snapshot cannot establish
that command causality.

Fresh checks pass 41 existing error-reception/save-drain tests and three
browser cases (normal runtime error, accepted pause, accepted pause with the
lazy-dialog fallback). Fresh-image Docker passes standard/demo/production-
secret PostgreSQL (schema 52) and SQLite (schema 58). The image
`testcenter-rewrite-app:completeness-26f74a5bd6be` has USER node and ID
`sha256:a387648696fad847f7e2265ca881280958607ec2342ec25214dbdc00ee46e65f`.
All owned runtime resources are removed; exact inventory retains 24 existing
containers, 85 volumes and the protected presentation hash.

Application/frontend sources are unchanged from `ef83639c4597`. Its 1192
unit checks, typecheck, production build, 56 runtime contracts and complete
Verona recovery checks below remain retained evidence, not new full-suite
runs. The new Docker builds compile the current production application.
Ordered command delivery, Source termination equivalence, all eight complete
Original UI acceptance rows, current-checkpoint remote CI, real devices,
release and deployment remain open. Nothing was pushed.



### Late save receipts and accepted control state (2026-10-11)

Application checkpoint `ef83639c4597` acknowledges successful durable Player saves
without projecting their Run snapshot into an errored controller, another
selected Run, or a state that has advanced through an applied refresh since
the request started. Receipt processing still removes the exact delivered
outbox entry and drains following packets. Unchanged active Runs retain their
ordinary save-state synchronization. Backend authorization, completion and
monitor write guards are unchanged.

A real-browser negative probe on the prior build reproduces a late paused
save receipt removing the ERROR Frame. A second probe uses only copied static
assets from the verified owned 92e0d0eaa776 image: an old running receipt
temporarily recreates the Player after an already accepted pause. The reference
container was never started and was removed immediately after extraction.
The corrected native and failed-lazy-load dialogs preserve the ERROR Frame or
the accepted paused state, retain exactly one runtime error/controller ERROR,
acknowledge the outbox, and preserve the exact incomplete response on reload.
A DOM observer rejects transient Player resurrection hidden by a later pause.
Read-only SQLite inspection confirms exact runtime-error text and one controller
ERROR for each of the four owned native/fallback cases.
Four new actual-method tests also cover ERROR, a newer state, Run switching
and normal successful receipt handling.

All 1192 unit/state checks pass (533 frontend). Typecheck and the subsequent
production build pass; initial size remains 469.41 kB under the unchanged
470 kB error budget, with existing warning budgets unchanged.
Fresh production browser checks pass the existing 17 runtime cases, the two
new accepted-pause/old-receipt cases with native/fallback dialogs, all 56
runtime contracts and the complete Verona/official-player recovery flow.
The late-save pair was additionally repeated with exact persisted error text
and controller log checks. The other browser groups from 92e0d0eaa776 remain
retained evidence; this checkpoint does not claim eight fresh browser groups.
API/store code is unchanged from bceb17b4db38; 166 memory/file/SQLite and 702
PostgreSQL integration checks remain retained evidence, not new API runs.

Fresh-image Docker passes standard/demo/production-secret PostgreSQL (schema
52) and standalone SQLite (schema 58). Image `testcenter-rewrite-app:completeness-ef83639c4597`
has USER node and revision ef83639c4597; ID `sha256:9a8b1aadc32f7bdda1f3b0718afb84008b3102555710c6392709d3348180a24f`.
All owned runtime resources are removed. Exact inventory preserves 24 existing
containers, 85 volumes and the protected presentation hash. Approximately 5.2 GiB are free.

Ordered/same-status command delivery, Source termination equivalence and all
eight complete Original UI acceptance rows remain open. Nothing was pushed;
current-checkpoint remote CI, real devices, release, deployment and overall
production readiness remain unverified.

### ERROR and accepted monitor pause overlap (2026-10-10)

Application checkpoint `92e0d0eaa776` cuts new participant channel delivery and
ordinary status refreshes on a validated ERROR from the selected running Unit.
Already accepted channel refreshes may finish. A pre-error accepted pause moves
the controller to PAUSED, removes the Player and reopens the channel, while
keeping the error dialog until reload. Ordinary late status responses and API failures
cannot replace or clear the errored Run; route/session cleanup still invalidates
in-flight responses and discards queued refreshes.

Pinned Source frontend ee2ab9ab64bd91209ef8534bbe6005838024e46d passes four
owned Primar/desktop fixtures: pending pause/terminate are ignored after ERROR,
queued pause executes and reopens command reception, and queued terminate
returns to Starter. A maintained recorder validates the four complete probes.
These are Source frontend/stub observations, not Source backend state proof.
Pinned backend MonitorController.putCommand stores and broadcasts a command;
TestDAO.getCommands reads unexecuted commands in timestamp order, and
patchCommandExecuted marks the selected test/command as acknowledged.
The current Rewrite monitor API applies canonical Run changes immediately.
Native canonical completion is not claimed equivalent to Source terminate.

The old production build reproduces the late-monitor-pause regression.
The corrected production replay passes 15 runtime cases, including native and
failed-lazy-load dialogs for late and already received pause. It verifies
retained dialog, reopened channel, exact incomplete answer/progress and reload.
All 1188 unit/state tests pass (529 frontend), including 11 new ERROR reception
cases. Typecheck and the subsequent production build pass with unchanged
469.41 kB initial size and 470 kB error budget; existing warnings remain.
Fresh browser replay also passes 56 runtime contract cases, 22 Player-version
cases, 44 pause, 43 exit, 32 header cases, Systemcheck and the complete
Verona/official-player recovery sequence.

API/store code is unchanged from bceb17b4db38. Its 166 memory/file/SQLite
and 702 PostgreSQL checks are retained evidence, not fresh API reruns.
Fresh-image Docker passes standard/demo/production-secret PostgreSQL (schema
52) and standalone SQLite (schema 58). Image `testcenter-rewrite-app:completeness-92e0d0eaa776`
has USER node, revision 92e0d0eaa776 and ID `sha256:334a95f30170f76fea2d8b7b6e800c8f99f4e8a9e7ba29bebf98a90778640a9d`.
Owned runtime resources are removed; exact inventory preserves 24 containers,
85 volumes and the protected presentation hash. Approximately 6 GiB are free.

Same-status/ordered command delivery, control-state reconciliation from late
save responses, Source termination equivalence and all eight full Original UI
acceptance rows remain open. Nothing was pushed.
Published main 143dc3e73ae8 has successful GitHub Actions run 38000558022;
that run does not validate this unpublished application checkpoint.
Remote CI, real devices, release, deployment and overall production readiness
remain unverified.

### Exact runtime error text and custom help (2026-10-10)

Application checkpoint `0e5c90b47fb5` preserves runtime message whitespace in
descriptions and logs, and keeps the Original log key for a missing code.
The guarded fallback now preserves empty descriptions, renders allowed rich
HTML through Angular sanitization, and displays multiline help with pre-wrap.
Existing diagnostic bounds and secret redaction remain in force.

The unchanged pinned Source frontend passes 28 cases: six known codes, an
unknown code, defensive missing code, empty/rich whitespace messages, and
application/login/booklet help across three themes and desktop/mobile.
Missing code is defensive behavior, not a valid optional protocol field.
A maintained recorder rejects incomplete Source probes. Source fixtures use
owned API/player stubs; they do not prove Source backend authorization or
persistence. Both probes neutralize the pointer before measuring dialogs.
An initial hover-shadow mismatch is retained as test-harness evidence.

All 56 Rewrite contract cases pass with native and failed-lazy-load dialogs:
exact description HTML/text, exact stored messages and keys, first-dialog
retention, one controller ERROR, focus trapping, and exact answer/progress/Run
recovery. Collapsed native dialog inset pixel comparison covers 28 cases
(maximum RMS 0.01357 on 0-255 RGB); outer shadows, underlying
page, expanded metadata and fallback geometry are outside that pixel scope.
The gate is included in ci:browser:quick. Negative unit/browser probes reproduce
the whitespace loss before the fix.

All 1177 unit/state checks pass (518 frontend). Typecheck and the subsequent
production rebuild pass; initial size stays 469.41 kB below the unchanged
470 kB error limit. Existing 450 kB/style warnings remain. Final production
browser replay passes runtime 11, versions 22, pause 44, exits 43, headers 32,
Systemcheck and the complete Verona/official-player recovery flow.
API/store code is unchanged from bceb17b4db38; its 166 memory/file/SQLite
and 702 PostgreSQL checks are retained evidence, not repeated API runs.

Fresh-image Compose passes standard/demo/production-secret PostgreSQL (schema
52), and standalone SQLite passes schema 58. Image `testcenter-rewrite-app:completeness-0e5c90b47fb5`
has USER node, revision 0e5c90b47fb5 and ID `sha256:3dac41aeffa4c89d4fa3c8a322e9b96a978922385b7149ee0eff6b021573ec1b`.
Owned resources are removed; exact inventory preserves 24 containers,
85 volumes and the protected presentation hash. Approximately 6.8 GiB are free.

Overlapping monitor commands and all eight full Original UI acceptance rows
remain open. Nothing was pushed; remote CI, real devices, release, deployment
and overall production readiness remain unverified.

### Durable replacement logs and recovered retry (2026-10-10)

Application checkpoint `bceb17b4db38` resolves the previous multi-unit answer
outbox recovery failure. Restoration now protects only the actual packet in
transit; a retry during the final status refresh can restore new work. A focus
log takes the durable answer rather than an older runtime draft.

Replacement answer packets retain unacknowledged logs with stable entry IDs.
The optional, validated `clientEntryId` remains scoped to the authenticated Run;
legacy callers retain the existing delivery/index IDs, and upgrading an old
outbox reproduces those IDs exactly even after batch reorder. No store migration
is required. Two new headful cases hold an old log-bearing request while a newer
answer replaces it, then let the old request either succeed or return 503.
Both preserve the latest exact answer and store each error log exactly once.
Negative state probes also reproduce the lost retry and stale focus-answer bugs
before their fixes.

All 1168 unit/state checks pass, including 509 frontend-state checks. All 166
API checks pass separately on memory, file and SQLite, and all 702 PostgreSQL
integration checks pass. The new configured-store API case verifies legacy ID
upgrade, reordered batches, distinct identical events, rejected IDs without
answer mutation, and participant/Run authorization. The worker regression keeps
the same log ID through an in-flight replacement and retry.

The final production browser replay passes all 11 runtime-error cases, 22 version
error cases, 44 pause cases, 43 exit cases (37 Original, 6 Rewrite), 32 header
cases, the broad Systemcheck flow and the complete Verona/official-player flow.
The latter includes three-Unit recovery plus STARS 28-Unit, parallel Run,
mid-drain reload, process crash, background sync and capacity checks. The initial
production bundle remains 469.41 kB under the unchanged 470 kB error limit;
450 kB and component-style warnings remain. Typecheck passes; its development
output was replaced by a fresh production build before the final browser replay.

Current-image PostgreSQL Compose passes standard, demo and production-secret
modes (schema 52), and standalone SQLite Docker passes (schema 58). Image
`testcenter-rewrite-app:completeness-bceb17b4db38`, ID `sha256:f09ebe09d48b1fb657f629863c0a7efc9c64971a3809d4644f97320c68de32dd`, has USER node, revision
bceb17b4db38 and timestamp 2026-10-10T18:57:05.043Z.
All owned container resources are removed. Exact comparison preserves all 24
preexisting container IDs, 85 volume names and the protected presentation SHA-256
`7a2826bc8f1a9ffb92519a90f3784a6b1dbc27000892b21068a55a637a958a8a`. Approximately 7.5 GiB are free.

The first file-store replay hit an HTTP timeout during a verified 902-second
macOS Maintenance Sleep (20:57:34 to 21:12:36 local time). Its complete replay
with process-scoped sleep prevention passes 166/166; the failed trace is retained.
Pinned Original master is freshly verified at
`ee2ab9ab64bd91209ef8534bbe6005838024e46d`. Source frontend fixtures do not prove
Source backend authorization/persistence. Custom help, further notification and
command overlap cases, and all eight full Original UI acceptance rows remain
open. Nothing was pushed; remote CI, real devices, release, deployment and
overall production readiness remain unverified.

### Version-specific errors and acknowledged log delivery (2026-10-10)

Application checkpoint `392692085f19` shows the pinned Original's titles and
expanded descriptions for missing and unsupported Verona Player versions,
including the actual failed-lazy-module fallback. Supported startup and the
existing legacy module-version correction are retained. The production initial
bundle remains 469.41 kB under the unchanged 470 kB error limit; the existing
450 kB and component-style warnings remain.

Twelve new unmodified Source frontend cases cover both version errors across
Primar, Sekundar and Erwachsene on desktop/mobile. The owned Rewrite cases begin
with a previously saved exact response/progress packet and retain it through
rejected startup and reload, without leave locks or timer cancellation. The new
mandatory quick-browser wrapper passes all 22 headful cases: 12 native states,
2 failed lazy-module downloads, 2 delayed saves, 2 failed saves with recovery,
2 delayed error-log deliveries after the answer was already saved, and 2 failed
such log deliveries with recovery. All 1158 unit/state checks pass, including
499 frontend-state checks. The existing nine runtime-error cases and all 44
pause cases also pass against this checkpoint. All 43 exit cases (37 Original,
6 Rewrite), 32 header cases and the broad Systemcheck flow pass. The broad
Verona regression fails in its later multi-unit answer outbox recovery check; that failure
is retained and remains unresolved at this checkpoint.

Two negative browser probes confirmed actual storage defects. Refresh could
acknowledge a log-bearing packet merely because its answer text already matched
the server; error logs emitted after a delivered answer could instead use a
detached HTTP write which reload did not await. Controller/focus logs now use
the durable answer outbox. Restoration skips an active drain and requires a
matching saved status plus an answer-only packet before inferring delivery;
a foreground answer write likewise cannot acknowledge queued logs or a different
status. Eight added save-drain tests and the delayed/failed browser cases prove
these narrow corrections.

All twelve closed-dialog interiors are pixel-identical after a 28-pixel inset.
Zero whole dialog rectangles are identical; no full-viewport or expanded-report
screenshot identity is claimed. A separate new unit probe confirms the next
open gap: replacing a same-Unit packet during its failed in-flight delivery can
lose the older packet's unacknowledged logs. That concurrent replacement is not
covered by the completed version/error cases. Custom help, further error and
command overlap cases, and all eight full Original UI acceptance rows remain open.

Current-image PostgreSQL Compose passes in standard, demo and production-secret
modes (schema 52), and standalone SQLite Docker passes (schema 58). Image
`testcenter-rewrite-app:completeness-392692085f19`, ID
`sha256:72421ecb598f4601da35681bd81d1b0b4db62ad0bd4536805f43d29549c7493b`,
has USER node, revision 392692085f19 and declared timestamp
2026-10-10T18:28:20.222Z. Owned containers/volumes are removed; exact comparison
preserves all 24 preexisting container IDs and 85 volume names, plus the protected
presentation SHA-256
`7a2826bc8f1a9ffb92519a90f3784a6b1dbc27000892b21068a55a637a958a8a`.
Approximately 9.1 GiB are free after these runs.

API/application/store code remains unchanged from checkpoint 9d9ec5754879 and
its recorded 165 SQLite API/701 PostgreSQL integration checks; these full suites
were not replayed for this frontend checkpoint. Remote Original master is freshly
verified at `ee2ab9ab64bd91209ef8534bbe6005838024e46d`. The Source references use
owned API fixtures and do not prove its backend authorization/persistence.
Nothing was pushed; remote CI, real devices, release and deployment are unverified.

### Runtime-error dialog and durable reload (2026-10-10)

Application checkpoint `d026e3f7c63f` retains the running Original Player behind
its native Material error dialog. It reproduces the help text, Fehlerdetails,
focus, non-dismissible backdrop/Escape behavior and reload action. The fixed
Source SVG and fixed en-US/local-zone date output are rendered directly, while
the native dialog and expansion panel remain deferred. The first implementation
failed the unchanged 470 kB initial budget; the final production build is
469.41 kB. The 450 kB and component-style warnings remain; no limit was raised.

Six unmodified Source frontend references and six owned SQLite browser cases
cover Primar, Sekundar and Erwachsene on desktop/mobile, incomplete responses,
and forbidden timed-block exits. A repeated error from the same callback leaves
one dialog and one CONTROLLER=ERROR, while preserving both runtime-error logs.
The reference and Rewrite share only an owned synthetic Player; the Source
frontend stays unchanged. The new mandatory quick-browser gate also proves a
failed lazy-module download, a delayed save, and failed saves followed by recovery.
These nine headful cases pass. The 44 pause cases, 43 normal exits (37 Original,
6 Rewrite), 32 header cases and the broad system-check browser flow also pass.
The broad Verona flow passes after updating its stale merged-timer exit
expectation: the timed confirmation suppresses the later leave-lock check, with
current-unit/status guards present. Cancel and accepted return preserve the exact
stored answer packet and leave unit/testlet locks empty. The new answer setup
waits for vopStart's rendered unit definition before typing.
Reload waits for the durable outbox, preserves
exact response/progress packets and the selected authorized Run, and fences
context changes while awaiting storage and Router navigation. All 1140 current
unit/state checks pass, including 481 frontend-state checks.

The six closed-dialog interiors are pixel-identical after a 28-pixel inset.
Zero complete dialog rectangles or full viewports are claimed identical: the
rounded corners expose different backgrounds (574 changed rectangle pixels on
desktop, 362–364 on mobile; maximum channel difference 155). Expanded diagnostic
content is functionally checked, without claiming complete screenshot identity.
Custom help variants, other startup/error categories and overlapping commands
remain open, as do all eight full Original UI acceptance rows.

The new image passes PostgreSQL Compose in standard, demo and production-secret
modes (schema 52), plus standalone SQLite Docker (schema 58). Image
`testcenter-rewrite-app:completeness-d026e3f7c63f` has ID
`sha256:fcd2cd7ed3fea049c3d9798e84ec78034a198dad0c4700baac01c3bdf1ea5da8`,
USER node, revision d026e3f7c63f and declared timestamp
2026-10-10T17:23:04.421Z. Owned containers/volumes are removed. Exact inventory
comparison preserves all 24 preexisting container IDs and 85 volume names; the
protected presentation remains SHA-256
`7a2826bc8f1a9ffb92519a90f3784a6b1dbc27000892b21068a55a637a958a8a`.
Approximately 9.9 GiB remain free after the runs (8.7 GiB during them).

The API/application/store implementation is unchanged from checkpoint
9d9ec5754879 and its recorded 165 SQLite API/701 PostgreSQL integration checks;
those full suites were not replayed for this frontend change. Source master is
freshly verified at `ee2ab9ab64bd91209ef8534bbe6005838024e46d`. The Source references
use owned API fixtures and do not prove Source backend authorization/persistence.
Nothing was pushed. Remote CI, real-device acceptance, release and deployment
are still unverified.

### Native pause container and startup budget (2026-10-10)

Application checkpoint `85e8e9e86fe8` uses the pinned Original's native
Material sidenav container/content, closed end drawer and white content surface
for the pause card. This clips the upper card shadow at the content boundary.
The first drawer build exceeded the unchanged 470 kB startup limit by 694 bytes.
Migrating the root template's conditional rendering to Angular control flow
removes its static NgIf dependency and lowers the production initial bundle to
469.02 kB. The existing 450 kB warning and component-style warnings remain;
no budget was increased.

Eight sequential headful browser suites pass against owned SQLite APIs: all 44
pause cases, 32 header cases, participant login/second-code cases, admin login
with and without its proof-of-work challenge, offline shell/central bug reporting,
global warning and raw-response settings, and required/voluntary password changes.
All 469 frontend state tests also pass. The API/application/store implementation
is unchanged from the preceding 9d9ec5754879 checkpoint and its recorded
1128 unit/state, 165 SQLite API and 701 PostgreSQL integration checks.

The new application image passes PostgreSQL Compose in standard, demo and
production-secret modes, plus standalone SQLite Docker. The image is
`testcenter-rewrite-app:completeness-85e8e9e86fe8`, with ID
`sha256:127a8503e58a17a4fd77db5b53751b81e80a47bc416cc1855f1e1c86b045299e`,
USER node and revision 85e8e9e86fe8. Its declared build timestamp is
2026-10-10T16:34:04.899Z. Owned test containers/volumes are removed. Exact comparison
preserves all 24 preexisting container IDs and 85 volume names, and the protected
presentation SHA-256 remains
`7a2826bc8f1a9ffb92519a90f3784a6b1dbc27000892b21068a55a637a958a8a`.
Approximately 11 GiB remain available after the runs.

A new full-PNG comparison of the 44 pause cases measures at most 0.13965% changed
pixels. The remaining differences are the header shadow and three card-edge
pixels; the maximum channel difference is 5. Zero full viewports are pixel-identical.
This improves the former upper-shadow overlap but does not close full-page UI
acceptance, remote CI, real-device, release or deployment proof.

The next confirmed gap is the Original runtime-error surface. Six unmodified
Source frontend cases (three themes, desktop/mobile, Hot Return with incomplete
presentation/response and a forbidden timed-block exit) pass in
`scripts/reference-original-runtime-error.mjs`. The Source retains its iframe,
focuses a native non-dismissible dialog, shows the default custom technical-help
text and expandable Fehlerdetails, and offers Schließen und neu laden. Escape and
backdrop clicks retain the dialog. Each case logs one Runtime Error: runtime-error
and one CONTROLLER=ERROR, then reloads through the same participant route and
sends a connection-lost beacon. Portable presentation expectations are saved in
`scripts/fixtures/original-runtime-error.json`. These are frontend references on
owned API/player fixtures, not Source backend authorization or persistence proof.
The Rewrite's retained-player/native-error-dialog implementation and broader
error, custom-text and overlapping-command acceptance remain open. The pinned
Source revision remains `ee2ab9ab64bd91209ef8534bbe6005838024e46d`, freshly verified
against remote master. All eight full Original UI acceptance rows remain open.

### Paused starter exits (2026-10-10)

Application checkpoint `9d9ec5754879` matches the pinned Original pause-status
exit. A visible pause leaves for Starter without a termination question, another
CONTROLLER write, changed response packets, timer cancellation or leave locks.
The interrupted timer and monitor pause remain intact. A forced silent pause
keeps only the ordinary end-test confirmation. Staying makes no mutation;
approval records `TERMINATED_PAUSED` and, if configured, locks the whole test.
Source's `patchLock` writes the separate `BOOKLETLOCKEDbyTESTEE` event and locked
flag, preserving the controller state; the Rewrite now does that for paused exits.

The lazy Original pause surface uses Source's native raised card, booklet title,
login and mode labels, custom pause text and retained unit toolbar. The paused
toolbar has Source's natural height and hides interrupted time. In all captured
cases card/toolbar/title/paragraph geometry agrees within 0.6 px; fonts, colors,
spacing, borders and shadows agree exactly. The shared participant controller
continues to own the Run and the ordinary interface keeps its existing surface.

Unmodified Source `ee2ab9ab64bd91209ef8534bbe6005838024e46d` passes 42 frontend
cases: Hot Return across three themes and desktop/mobile, Hot Restart in Primar
at desktop, three timer leave policies, and visible/silent pause. Two more
Source cases prove the configured termination lock. The matching 44 authenticated
Rewrite browser cases use its real SQLite API, owned operator pause commands and
trusted synthetic Verona input. Anonymous/foreign sessions, stale units/status,
exact saved packets, interrupted timers and absent leave locks are checked.
The 36 advisory, 57 completeness/visible-button and 43 normal-exit regression
cases also pass to owned API shutdown: 180 successful browser cases in total.
An extra PNG audit finds 44 exact card-body crops but zero exact full viewports;
small differences remain at the header/toolbar and upper-card shadow overlap.
Full pixel parity is therefore still open despite matching measured geometry
and computed styles.
Source frontend fixtures do not prove Source backend authorization; the pinned
PHP controller/DAO and TestLog sources independently establish the lock event.
This does not close the full Player UI row or untested navigation/custom-text
and hidden-header combinations.

Optional `expectedStatus` fences stale HTTP confirmations. Run, current unit,
view and status are also checked after lazy loading, autosave, draft saving,
preparation, confirmation and the response. A refresh observing this action's
exact server result before HTTP completes is accepted; a newer remote pause
cannot be erased by the old response. The production methods are exercised in
frontend state tests, alongside native browser flow checks.

All 1,128 unit/state tests pass (469 frontend), all 165 SQLite API tests and all
701 PostgreSQL integration tests pass. PostgreSQL uses a fresh owned container
and volume, removed afterwards. The new 44-case browser gate is mandatory in
`ci:browser:quick`; the initial bundle stays at 469.99 kB under the unchanged
470-kB limit. Existing budget warnings remain visible.

Fresh standard/demo/production-secret PostgreSQL Compose checks (schema 52) and
standalone SQLite Docker (schema 58) pass for application `9d9ec5754879`. Image
`testcenter-rewrite-app:completeness-9d9ec5754879` is
`sha256:c7190455bac4b65f100c8d304fd89582be76c9fe1fe6d3be4987f081c75f728d`,
uses `node`, and declares build time `2026-10-10T15:36:01.071Z`. All owned test
resources are removed. Exact inventories retain all 24 existing containers and
85 volumes, and the protected PPTX checksum is unchanged. Lossless compression
of one additional closed owned test database saves 106,082,263 bytes, with a
verified SHA-256 round trip. After the current image build, 11 GiB remain free.

Keep the negative evidence: 24 pre-correction memory-store pause cases failed
with forced-completeness denial. The first Source probe looked for literal
"Testpause" although Source resolves its default custom text. The first own card
used that fallback and had the wrong width. Reusing the same paused participant
across viewports then blocked a fixture's next Player load; each browser case now
uses its own workspace. The old API expectation of a termination during visible
pause caused the first SQLite/PostgreSQL replay to fail. Its replacement checks
unchanged complete test-log lists against the observed Source behavior; corrected
full replays pass. Failure logs and closed database evidence remain available.

All eight full Original UI rows, physical-device acceptance, current remote CI,
release and deployment acceptance remain open. Next establish Source's actual
Shell/error and overlapping-action behavior, then widen Player/Review acceptance.

### Starter exit advisory order (2026-10-10)

Application checkpoint `f74f3f8512a1` follows Source's order of completeness,
timer and leave-lock checks. In Demo/Review/Trial, an allowed timer is cancelled;
other non-enforced timers are interrupted before a later confirmation opens.
Cancelling that confirmation keeps the Run and current unit active, without
restarting its timer, changing saved packets or applying a leave lock. A repeated
attempt repeats the completeness notice but not the timer notice. Non-confirmed
lock notices appear immediately; confirmed lock notices appear only after consent.
A forced timed confirmation short-circuits the later leave-lock check.

The preparation endpoint authorizes the participant's selected Run and current
unit. Its effects come from stored execution policy; it cannot bypass forced
completeness/time rules or persist preview packets. Saving modes use stored
responses for completeness. Old foreground actions are fenced by Run, unit and
view at lazy loading, autosave, draft save, preparation, confirmation and response.
The optional current-unit guard on the final return request also rejects stale
HTTP confirmations while retaining compatibility for existing API callers.

Unmodified Source `ee2ab9ab` passes 36 owned frontend cases: three preview modes,
three timer leave policies, unit/testlet locks and both confirmation settings.
Their captured copy and notice order match all 36 authenticated Rewrite browser
cases with the real SQLite API and trusted synthetic Verona input. The browser
also checks anonymous/foreign-session rejection, stale units, unchanged packets
and no implicit locks after staying. A separate forced-time Source probe records
zero remaining time and termination without an additional unit leave-lock write.
These fixtures do not prove Source backend authorization or full Player UI parity.

All 1,031 local unit/state tests pass, including 444 frontend tests. All 165
SQLite API and 605 PostgreSQL integration tests pass; PostgreSQL used a fresh
owned container and volume, both removed after verification. The production
initial bundle remains 469.99 kB under the unchanged 470-kB limit. The new browser
gate is mandatory in `ci:browser:quick`.

Keep the negative evidence: the first preparation implementation let status
reads automatically resume an interrupted timer. A persisted interruption bound
to the loaded unit fixes that; status/save, repetition and explicit resume are
tested across all four stores. Native lifecycle copy initially used a UI timer
projection without its identity/duration fields; the compiler caught it and the
implementation now retains the actual current-state timer.

Fresh isolated PostgreSQL Compose checks (standard/demo/production-secret,
schema 52) and standalone SQLite Docker (schema 58) pass for application commit
`f74f3f8512a1`. Image `testcenter-rewrite-app:completeness-f74f3f8512a1` has ID
`sha256:c0304bf4c57342bafb8c69c8db21e54f273f14be2b0f8b35fbe1613d06033274`,
revision `f74f3f8512a1`, user `node` and declared timestamp
`2026-10-10T14:31:03.202Z`. All owned resources have been removed. Exact inventory
checks retain all 24 pre-existing containers and 85 volumes; the protected PPTX
checksum is unchanged. After the new image build, host availability is 12 GiB.
The 57-case completeness/visible-button and separate 43-case normal-exit
regressions both pass through owned API shutdown. Together with the new 36-case
advisory matrix, this checkpoint has 136 successful browser cases. The later
test-only refinement loads the pinned fixture before spawning its API and checks
Source's actual `UNITS_LOCKED_AFTER_LEAVE` / `TESTLETS_LOCKED_AFTER_LEAVE` keys;
all 36 captured advisory traces plus the forced-time trace have neither key.
All eight full Original UI rows, physical-device acceptance, current remote CI,
release and deployment acceptance remain open. Next compare paused exits and
Shell/error/busy races, then widen Player and Review acceptance.

### Completeness before starter exit (2026-10-10)

A forced logo exit now checks the current unit's completeness before timed-block
or leave-lock decisions. Direct return-to-starter requests cannot skip that check
with confirmation flags. The API resolves the nearest testlet/root policy and
projects it with the current unit; the frontend uses the newest local Player
report instead of an older API packet. A denial leaves saved responses, locks,
timer expiry and the running Run unchanged. Non-saving modes evaluate transient
reports without persisting them. Monitor navigation overrides keep the separate
forbidden-timer restriction.

Unmodified Source ee2ab9ab confirms the ordering in 54 presentation/response/both
cases and 18 legacy Verona 2 cases, across three themes, desktop/mobile and three
leave policies. Two additional fresh-Player probes distinguish an absent response
status from explicit incomplete progress. Source requires exactly `complete` for
presentation; `complete-and-valid` is accepted for responses. The controller,
Verona interfaces, InfoDialog and close SVG match their pinned Git blobs. These
frontend probes use owned API/Player fixtures; they do not prove Source backend
authorization or whole-page parity.

The Original UI presents the native information dialog with one close button.
The shared UI also offers only a close action. A malformed positive result cannot
approve a denied exit. Run/view fences cover lazy loading, autosave settling,
draft saving and the eventual HTTP response, so an obsolete exit cannot clear a
replacement view or stop its event stream. The lazy policy and direct contracts
subpath keep the unchanged 470-kB initial limit; the production build is 469.99 kB.

Local checks pass all 868 unit/state tests (including 419 frontend tests and 47
exit-method tests), 165 SQLite API integration tests and 421 PostgreSQL integration
tests against a fresh owned container. The mandatory 57-case browser gate uses
trusted Verona input, direct authenticated/anonymous/foreign-session HTTP calls,
exact stored packets, timer/lock precedence, native focus/close behavior and
Source dialog copy/geometry. Its visible close-button comparison uses real
locator screenshots from all 72 Source cases, including fractional positions;
off-screen transparent whole-page crops are not accepted as icon evidence.
The final 57-case visible-button replay and the separate 43-case normal-exit
regression both pass through owned API shutdown. The original animation timeout
remains recorded; its precise cause is not established by the successful retry.

Keep the negative evidence: the old API returned HTTP 200 for a forced incomplete
exit; the initial implementation invented an absent response status and failed
an existing execution-mode case. Explicit MatIconRegistry wiring and a contracts
barrel re-export exceeded the initial bundle budget. The inline SVG first sat
four pixels too low on desktop; Source's inline baseline/automatic icon height
fixes it. A generic close-button hash failed for a differently sized response
dialog; reference hashes are now captured separately for every state. A normal
exit replay timed out while waiting for animations; its retry brings the owned
page forward and preserves animation diagnostics on any repeated failure.

### Current container and storage checkpoint (2026-10-10)

Application tree ca54c32603bd passes fresh isolated standard, demo and
production-secret PostgreSQL Compose runs at schema 52, plus the same image's
standalone SQLite Docker runtime at schema 58. The local image is
`testcenter-rewrite-app:completeness-ca54c32603bd`, revision ca54c32603bd, user
`node`, image ID `sha256:09e3106f02f5f59b57718f7390c67038606b7d8374400cdb63ab2762d7407b54`.
Its declared build timestamp is 2026-10-10T13:44:39.382Z. All owned projects have
removed their containers and volumes after verification. The earlier a0f479d6
image also passed these four container executions.

Docker recovered from a stopped engine after a bounded Desktop restart. Two
completed owned SQLite artifacts were losslessly compressed and checksum-verified,
saving 212,118,099 bytes. A further 1.269 GB of unused Docker build cache was removed after the current
builds. Exact inventories retain all 24 pre-existing containers and 85 volumes;
the protected PPTX checksum is unchanged. The final measured host availability is 13 GiB. Complete Original UI rows, physical-device acceptance, remote CI,
release and deployment acceptance remain open. Continue with unforced timer/lock
advisory ordering on exit and the remaining Shell/error/busy and wider Player/
Review matrices; the visible-button and normal-exit replays are now closed.


### Earlier f099540e container execution after storage recovery (2026-10-10)

The application tree at f099540e was rebuilt in Docker after the native Player
exit changes. Its local image `testcenter-rewrite-app:readiness-f099540e` has
revision f099540e and runs as the `node` user. Fresh, isolated standard, demo and
production-secret Compose projects all pass their PostgreSQL migration,
runtime-preflight, readiness, build-metadata and applicable protected bootstrap
checks at schema 52. The same current image passes the standalone SQLite Docker
runtime gate at schema 58. These are actual container executions, not only
Compose configuration validation.

Separately, the current host API/core build passes all 233 integration tests
against a fresh owned PostgreSQL 16 container, with zero failures, skips or
cancellations (125.4 seconds). That runner uses its own labeled container and
volume; it verifies ownership and absence of remaining references before cleanup.
After all gates, the exact before/after inventories retain the original 24
containers and 85 volumes. The protected PPTX checksum is unchanged. A further
439.4 MB of unused Docker build cache was removed after the builds; measured host
headroom is 8.6 GiB. Current runtime images remain available for subsequent gates.

This closes the current local container build/start/storage checkpoint. It does
not establish complete Original UI parity, remote CI or deployment acceptance.
Historical pending check before the completeness implementation above:
`checkAndSolveCompleteness` runs first for a logo exit, while the current
`returnToStarterWithConfirmation` and application `returnToStarter` paths do not
explicitly perform that check. Reproduce the restricted incomplete response with
real API calls and an unmodified Source frontend before changing this behavior.

### Original in-player logo exit and hidden header (2026-10-10)

The optional Original Player now opens the native Material confirmation used by
unmodified Source ee2ab9ab. A saved exit asks "Sicher, dass du den Test beenden
möchtest?" without an extra saved-progress paragraph. A timed-block or leave-lock
warning is folded into that one question. Source's restriction labels reverse
the native result: "Hier bleiben" stays, "Trotzdem weiter" continues. Primar fills
the first native false-result button; Sekundar/Erwachsene retain outlined order.
A forced forbidden timer reports the Source toast and never opens a dialog.
The shared Rewrite labels/renderer and server restrictions remain in use.

Source's hidden header has a 48px positioned logo wrapper and an inline native
link, whose measured hit rectangle differs from the image. Both visible and
hidden header geometry now follow that actual DOM. Replacing an open dialog uses
Material-generated IDs and keeps the original live focus trigger; destruction
unsubscribes before closing. Weak focus references do not retain detached views.
The parent rejects old overlay results, and the exit action fences its awaited
confirmation against a changed Run or view lifecycle.

The read-only Source helper covers 36 combinations: three themes, desktop/mobile,
visible/hidden header, and plain/confirm/forbidden exit. Its API and synthetic
Player fixtures establish frontend behavior, not Source backend authorization.
The actual logo/image and 24 native dialog geometry/style/copy measurements are
pinned in scripts/fixtures/original-player-exit.json. Caller revision metadata
must still be verified against the unmodified Source build externally. Reproduce
with ORIGINAL_PLAYER_REFERENCE_ROOT, ORIGINAL_PLAYER_REFERENCE_COMMIT and a fresh
absolute UI_SMOKE_ARTIFACT_DIR, then reference:ui:original-player-exit:built.

The new mandatory ci:browser:quick gate owns its real SQLite API and credentials.
Its 36 Original cases check trusted Verona answers and exact stored packets,
modified activation, native focus trap/Escape/backdrop/stay, one confirmed exit,
cancelled timer state, and an actual forbidden-return 409. It also checks native
dialog replacement, a deliberately missing lazy bundle's guarded fallback, and
six shared Rewrite cases. Only the injected missing-bundle case models no Service
Worker in its owned top frame; the normal matrix keeps production Worker behavior
and the opaque Verona sandbox. Actual request failures stay fatal through child/stream
shutdown. The 24 production-method tests exercise scoped timer/lock copy, reversed
results, destroyed/replaced overlays, live focus ownership and changed Run/view
fences; the complete frontend suite has 396 tests. Production build/typecheck
retain the 470-kB initial limit (469.99 kB). The existing 24-state protected Review
workflow and native header/read-only Starter gate also pass. The final 43-case
exit gate succeeds through owned API shutdown. The settled broader participant
entry/leave/resume/logout slice has 1,283 requests, zero actual API failures/5xx,
and orderly shutdown at participant-entry-start-after-sign-in. This is a bounded
local replay; it does not replace the complete browser/Compose matrix.

Keep the negative observations. The initial Source forbidden check accidentally
read the older timer snackbar instead of the current toast stack; the final
helper waits for the exact denial text. The first own check exposed inherited
logo fonts/inline hit geometry. Dialog replacement exposed a real detached-focus
regression and one comparison captured the replacement's intermediate animation;
the final gate waits for settled animation. The shared single-booklet login
already starts its Player; the test must not click a disappearing Starter button.
The first bundle-failure injection was satisfied by the Worker cache and did not
block a request. Playwright's Worker-block shim then threw in the opaque iframe;
the final injection models absent Worker support only in the owned top frame and
requires an actually blocked bundle. The shared fallback passes an explicit
request context and rejects obsolete results. The broad native cancellation flow
now waits for Material dismissal before opening its next confirmation.
A broad smoke initially reused demo bootstrap credentials with a different first-
admin password; repeat on a fresh owned, non-demo database. Complete PNGs retain
Player/notification/background differences, so no complete Original UI row,
physical hardware, remote CI, new container image, deployment or production
acceptance is closed here. The protected PPTX and user stores are preserved.
This checkpoint is local and unpublished; continue remaining whole Player/Shell,
error/busy and production acceptance.

### Original native logo and authorized Starter links (2026-10-10)

The optional Original header now uses the Source's native logo link, label,
image alt text and settled Material tooltip. Primary/Enter activation on login
clears the form and returns to blank entry; Ctrl/Meta activation clears both
the originating and newly opened login tab, as independently observed on Source.
On the authenticated Starter, Source cancels modified activation; the Rewrite
preserves that behavior. Copy/open-link destinations retain only UI, workspace
scope and session ID, never credentials or a selected Run. The normal in-player
logo still uses the existing leave confirmation and server restrictions.

A separately opened Starter uses the authorized runtime-state GET. It never
loads player state, resumes/resets a Run, drains another tab's pending save
outbox or emits player-load logs. The view clears its cached player presentation
only after authorization and the lifecycle fence; existing non-saving re-entry
semantics stay separate. Both fresh and running sessions are covered in
run-hot-return, run-demo, run-review and run-simulation. Anonymous and foreign
session links remain denied. Pending own authentication also prevents a logo
reset from clearing its credentials. The default Rewrite button remains shared
with the lazy Original failure fallback.

All 48 complete initial/native-focus/Caps-Lock/rejection RGBA pairs and all
12 complete settled-tooltip pairs match unmodified Source ee2ab9ab byte-for-byte
across three themes and four widths. The Source helper separately passes twelve
participant-login, twelve admin-login and twelve Starter header cases; API
fixtures establish frontend behavior only. The own real SQLite header gate
covers 24 participant/admin entry cases and eight authorized Starter cases,
including native modified activation, no Run mutation, unchanged stored answers
and pending save outbox, and anonymous/foreign-session rejection. It is part of
ci:browser:quick and observes actual API failures through child/stream shutdown.
The protected admin gate additionally passes its 24 real challenges, HTTPS,
access-window and failed-asset/chunk cases. The 372-test frontend suite (including
66 entry/protection cases), typecheck and unchanged 470-kB production limit pass;
the initial bundle is 469.99 kB. The bounded normal entry/leave/resume/logout
flow has 1,201 requests with zero actual API failures/5xx and orderly shutdown.

Keep the negative observations: native href is #/r/login, tooltip surfaces do
not have the assumed named role, and intermediate animation geometry differs
from settled geometry. Loading an empty style host as a flex child initially
moved the logo; the final hidden style host restores all full-page comparisons.
An overlapping rebuild invalidated a previously loaded chunk in one broad
browser run; the repeat used stable assets and passed. The first fresh-session
snapshot incorrectly expected current-state GET success; a fresh session has
no Run. The final Starter reads runtime-state directly, also avoiding player
save/log side effects. No complete Original UI row, physical camera/keyboard,
remote CI, new Docker image, deployment or production acceptance is claimed.
Earlier complete Compose/full-browser evidence belongs to the preceding tree.
The protected PPTX and user data are preserved. This checkpoint is local and
unpublished; continue with remaining Shell/error/busy, hidden-header/timer and
whole-flow Original acceptance.

### Original participant login alerts and form reset (2026-10-10)

The current unmodified Source `ee2ab9ab` renders rejected credentials and Caps
Lock through `tc-alert`. The Rewrite had plain paragraphs, different error
colors, missing icons and extra margins. Its submitted template form also left
the new empty name field visibly invalid after rejection. The optional Original
component now uses the Source error/warning SVGs, inherited text color, two-pixel
alert margin and native icon shrinking; failed authentication resets the form's
submitted/touched state as well as clearing credentials. The same authorized
sign-in path, secret clearing, HTTPS blocking and existing Rewrite interface
remain in use. Text stays safely interpolated.

All 24 complete, unmasked Caps Lock/rejected-credential RGBA pairs match Source
byte-for-byte across three themes and four widths. Their notice geometry also
matches exactly; the original paragraph baseline differs in all 24 cases.
The intermediate icon-only correction retained twelve red-field differences,
which the actual form reset resolves. The HTTPS participant notice has twelve
exact geometry comparisons and eleven exact full-page images; one Primar/1280
pair differs in 25 text pixels (maximum channel delta 12). Retain that negative
observation; it does not close the entire login/Shell row. Source admin HTTPS
notices have separately measured references in all twelve theme/width cases.

The protected/headful real SQLite participant gate passes both protection
configurations, all 24 login geometry/error cases, 38 actual participant proof
challenges, real password login, saved/explicit-name reload and protected second
code. The admin gate passes all twelve normal-login cases, six Original HTTPS
notice comparisons, 24 actual browser proof challenges, unavailable/expired
accounts and failed-asset/chunk recovery. All 26 protection/admin method tests,
typecheck and the 469.44-kB production build pass under the unchanged limit.
The Source-only helper passes twelve normal focus/alert cases, twelve participant
HTTPS cases and twelve admin HTTPS cases, rejecting unknown requests/page errors.
Its fixture coordinates are local to each notice; the gates also require the
Source's exact 24px gap below the participant field. Whole-page captures remain
independent evidence rather than being cropped or position-normalized.

Keep the initial negative gate logs. Their 24px fixed-icon assumption contradicted
the newly measured Source shrinking; an empty required Material input has an
unset `aria-invalid`, not literal `false`; native focus scrolling changes absolute
page coordinates. The corrected expectations come from the unmodified Source
and actual Material binding. Pristine/untouched state, no submitted form, absence
of validation error, exact local geometry and no-request protection remain gated.
Source still probes the name once on the own insecure fixture; the Rewrite keeps
its stronger no-credential/no-challenge rule. These are Source frontend fixtures,
not Source backend, physical keyboard/camera, remote CI or production proof.
No complete Original UI row is closed, and the preceding whole-browser/Compose
proofs were run on the earlier tree. Logo-link semantics and other error/busy
states remain separate work. This change is local and unpublished.

### Native Original participant login focus (2026-10-10)

The actual current Source `ee2ab9ab` leaves initial name entry, password back
and invalid-credential return unfocused. Only its first password insertion uses
native `autofocus`; another password insertion in the same document does not
force focus again. The Rewrite's render effect had instead repeatedly focused
the name/password controls. Against unmodified Source, 24 of 36 baseline focus
states differ. The Original component now uses the same native password
attribute and has no imperative name-focus effect. Credential values, the
retained name after Back, secret clearing and shared authorization are intact.

All 72 native focus states match Source across three themes and four widths;
the 24 independently observed keyboard sequences reach logo, welcome scroll
container and name in that order. Six actual initial full-page desktop/mobile
RGBA pairs now also match byte-for-byte, without artificially focusing either
name field. The wider 12-pair capture has 11 exact images and one 113-pixel
text-rendering difference at Primar/600px; its fresh single-case replay is exact.
Both observations remain, and no deterministic whole-page row is closed.
The logo remains a Source link versus a Rewrite button; wider interaction,
error/busy rendering and all complete Original UI rows remain separate work.

The production protected/headful login gate passes all twelve theme/width
cases, 38 actual proof-of-work challenges, inaccessible-context no-request
checks, saved/explicit-name reload, second code and real authorized password
login with no persisted password. Seventeen actual protection-method tests
pass. The bounded main protected/headful SQLite entry/logout/re-entry gate
also passes with the same Run and intact answers, old-token rejection, 1,161
completed API requests and zero actual failed requests/5xx through shutdown.
Its owned port 60107 is closed. Typecheck and production build pass at 469.44 kB
under the unchanged 470-kB limit. The preceding complete browser/Compose proofs
belong to the earlier tree; this focus step has these fresh bounded checks.

The portable read-only Source helper passes all twelve cases on the unchanged,
byte-verified Source build and records its owned rejected-login fixtures,
native focus, keyboard path, screenshots and unknown-request/page-error lists.
It requires the caller to verify the supplied Source revision/build; its
`callerVerifiedReferenceCommit` field does not perform that verification.
Source frontend fixtures do not prove its backend authentication. The initial
new gate's too-short synthetic proof secret and incorrect second-Tab assumption
failed; the secret was corrected to meet the unchanged 32-character policy,
and the current Source's native welcome scroll stop was measured directly.
No gate, authentication or bundle policy was relaxed.

### Host storage recovery and container gates (2026-10-10)

The user explicitly requested space for the container runs. Docker's own host
log confirms the daemon incident: writing VM `init.log` failed with
`no space left on device`. The Mac initially had about 1.8 GiB available.
Writable npm content cache, verified untracked/inactive Angular and Nx cache
directories, unused Docker build cache and unreferenced dangling images were
removed. Root-owned or unverifiable cache directories were retained. User
working files, the protected PPTX, all 24 unrelated containers and the 85
existing volumes were preserved. Only the four containers from the aborted
owned Compose project were removed; its database volume remains.

The failed Docker Desktop did not complete a normal CLI restart. After normal
quit and termination requests, its remaining verified processes were stopped
and the application restarted. The real Docker API responds again. Host
availability reached about 12 GiB after cleanup and remains about 10–11 GiB
after the fresh image build. All three fresh Compose gates pass with their own
projects and ports: standard, demo and production-secret; PostgreSQL schema 52,
metadata-required preflight, non-root `node` runtime and the production
authentication/bootstrap checks are verified. Their generated test volumes
are removed by the existing smoke teardown. The freshly built same production
image also passes the standalone SQLite Docker runtime gate at schema 58.
The real PostgreSQL integration runner also passes 233 tests with zero
skips/cancellations, using a separately
labelled ephemeral container with its database on tmpfs; that container has
been stopped. This is local runtime evidence, not remote CI, deployment or
production acceptance. The earlier masked SQLite incident's primary cause
remains unknown; Docker's confirmed disk-full incident does not recover it.

The fresh complete protected/headful SQLite browser replay now passes the
stricter server gate through final teardown: 12,911 completed own API requests,
zero actual failed requests/5xx, normal Attachment capture/upload/preview/delete,
six observed QR-worker releases and exact 47/47 group-result log deletion.
The API port 57894 is closed and no owned test process/container remains.
The successful database, log and screenshots are retained alongside the earlier
failed-run evidence. Complete local browser acceptance is restored; all eight
complete Original UI comparisons, physical-camera/window proof, remote CI for
these unpublished commits, deployment and production acceptance remain open.

### Original login footer overflow (2026-10-10)

The mobile full-page comparison against the byte-verified current Source
`ee2ab9ab` exposed a three-pixel footer difference: Source captures 390x847,
while Rewrite clipped at 390x844. Source clips the window at html/body but
allows its footer text to extend outside the independently scrolling AppRoot.
The participant and admin entry shells now follow that hierarchy. This does
not make the Source's clipped mobile footer reachable by native window scroll.
The scoped rules cease to apply when either login surface is absent; the
participant starter has no Source footer and is unchanged.

All twelve actual full-page RGBA comparisons now match byte-for-byte: participant
and admin login, all three themes, desktop 1280x720 and mobile 390x844 viewports
(847px full-page height on mobile), with equivalent pristine focused name fields.
No masking, cropping or resizing is used. Initial participant autofocus still
differs from Source; this bounded proof does not close the complete login row.
The production browser gates measure the actual version text with a DOM Range
and reject truncation outside the inner root. The admin baseline fails that
assertion. Both corrected headful/protected SQLite gates pass all three themes
and four widths, including actual login/navigation and their existing error,
reload, entry-link and recovery cases. Production build passes at 469.44 kB
under the unchanged 470-kB limit. Full parity, physical and deployment gates
remain separate.

### SQLite failure causes and strict browser server gate (2026-10-10)

The full browser run exposed a masked storage failure: the unconditional
`ROLLBACK` in a catch block replaced the primary error when SQLite had already
aborted its transaction. A bounded real `SQLITE_FULL` and real `RAISE(ROLLBACK)`
triggers reproduce this on the unchanged store. Four of five baseline cases
fail; the regular `ABORT` case already passes. The actual original browser
incident's primary cause remains unknown; low host capacity and Docker I/O
errors do not establish it.

All ten SQLite transaction failure paths now retain the primary error after an
automatic rollback. An unexpected rollback failure reports both causes rather
than silently discarding either. Seven real-store tests pass: ordinary and
automatic rollback, bounded capacity, exact batch rollback/retry, challenge
consumption, schema migration/retry, busy COMMIT and unexpected rollback failure.
The protected real HTTP negative check returns a generic 500 without the private
storage cause, logs that original cause, persists no rejected log and accepts
an exact, idempotent retry after recovery.

The main browser gate now observes its own API's structured output and rejects
actual failed requests/5xx at normal completion, requested early exit and after
shutdown. Both output streams remain visible; the final success message follows
stream drain. Six helper cases cover expected 4xx, original-cause deduplication,
500/502/503 and split UTF-8 output. Browser-injected recovery responses do not
become exemptions for actual API failures. Replaying the earlier real server
log fails this gate, as required. All 668 unit/frontend cases and all 165 SQLite
API integration cases pass. The subsequent complete protected/headful SQLite
browser run fails at the IB-family stage: a real test-log POST returns 500 with
the now-visible primary `unable to open database file`, followed by an actual
`ENOSPC` while writing its own log. Its owned API port 54778 is no longer open;
no clean complete browser acceptance is claimed. This second incident does not
recover the primary cause of the earlier masked failure. Three completed own
synthetic databases are archived with byte-exact decompression SHA-256 checks,
recovering about 261 MiB; the failed-run database, diagnostics and screenshots
remain. No unrelated Docker resources or user data are removed. A fresh bounded
protected/headful SQLite attachment flow passes the stricter early-exit and
shutdown checks with no own API failed requests/5xx. It completes capture,
upload, preview and deletion and releases six actual QR workers. This does not
replace the complete browser, Compose, deployment or full-parity gates.

### Neutral fresh participant entry and current Source comparison (2026-10-10)

Fresh entry previously displayed the synthetic `student-ui` login and carried
`group:student-ui` before any participant input. Both initial values are now
empty. The production login gate requires blank, disabled fresh entry in both
interfaces, checks twelve saved-name/explicit-link combinations across the
three themes, and reloads each without sending an authentication request.
Explicit links still override saved names. The existing password, protection,
second-code and four-width Original geometry cases also pass. All 361 frontend
state cases pass; typecheck and production build pass at 469.44 kB under the
unchanged 470-kB limit.

The full own protected SQLite UI run completes all browser assertions, including
47/47 group deletion and six real attachment worker releases. Its log contains
one test-log POST 500 with `cannot rollback - no transaction is active`.
The original storage exception is masked by a secondary rollback failure;
exit 0 alone does not close this runtime acceptance. The primary cause remains
unconfirmed and is being investigated separately from the Docker failure.

Current Original `ee2ab9ab64bd91209ef8534bbe6005838024e46d` is freshly built
from an isolated complete frontend/common/definitions archive. All 398 tracked
files, including symlink contents, match their Git blob hashes. Its generated
untracked environment file uses the exact tracked production configuration.
Own equal frontend fixtures and a protected Rewrite SQLite API capture both
interfaces at 1280/390px with zero unknown requests or frontend errors. In the
same pristine focused-name state, all three 1280x720 full-page screenshots have
zero changed pixels. Initial focus differs, and mobile full-page image heights
are 847px in Source versus 844px in Rewrite. These differences remain recorded;
there is no image crop, mask or claim that the full Shell/login row is closed.
An earlier prototype's label click touched only the already-focused Rewrite
field and produced a different validation state. That invalid equal-state
comparison and the subsequent incorrect Source ARIA expectation are retained
separately from the corrected pristine-focus evidence.

The same freshly built, unmodified Source again fails all twelve camera initial
and native-reload/re-entry cases at `video.nativeElement`, with no video stream,
metadata lookup or unknown request. The diagnostic exits 2; it is negative
reference evidence, not a passing capture comparison.

The new local Docker image builds and passes the standalone non-root SQLite
runtime smoke with schema 58. Its metadata explicitly identifies the local
`local-3e337dfa-neutral-entry` test tree. The separate production-overlay Compose
gate fails in Docker's `overlay2` driver with actual `input/output error`; removal
of its own API container also fails, and subsequent daemon requests report
`Docker Desktop is unable to start`. Preserve `work/compose-production.log`;
do not call this an application failure or a passing release gate. Other Docker
images, containers and volumes are not pruned or reset. Only reproducible build
caches inside this chat's verified Source archive are removed. Production,
shared-environment deployment and all eight complete Original UI rows remain
open.

### Attachment capture ownership through async transitions (2026-10-10)

Fresh GitHub main is `143dc3e73ae83f379de4b2fe38edef25c7286a4a`; its actual
completed workflow `38000558022` passes 37/37 jobs. Development continues locally
from that tree on `testcenter-production-readiness`. This baseline CI result does
not verify the new local correction or establish deployment.

The actual production component has three reproduced ownership problems:
pending native PNG encoding restores an obsolete photo/status after reset;
manual target lookup retains the previous target's photo; and late image/HTTP
results can update a changed operator, tenant, workspace or target. Uploads can
also start after scope changes while reading the old photo's bytes. Against the
unmodified baseline, the initial 32 actual-method controls complete with 27
failures and five passes. A protected headful SQLite browser gate independently
fails after native reset when the real delayed canvas callback restores the old
capture status. The retained callback contains the browser's actual PNG; no
pixels, decoder result or application method is substituted.

Encoding now belongs to a specific scope, target, stream and capture generation.
Reset/retake/replacement expire earlier results. Manual and saved-QR target
lookups discard the previous photo; successful automatic QR capture keeps its
new frame. A failed encoding cannot stop the camera or start target lookup.
Lookup/upload/QR results check their original context before changing state,
and upload checks scope and write permission again after reading bytes. An old
operation cannot clear a newer operation's busy state. A current failed upload
keeps its own photo for retry.

All 54 actual-method lifecycle cases and the 601 existing regular checks pass,
as do 61 compatibility cases and 165 SQLite API cases. Typecheck and production
build pass at 469.46 kB, below the unchanged 470-kB limit. The complete protected
headful SQLite Attachment slice passes the native pending-encoding reset,
saved-QR normal/inverted/error recovery, actual capture/upload/preview/deletion,
1280/390px layout and six observed worker releases. Its separate generated live
camera gate passes real worker decoding, A4 capture, protected upload and worker
release. Fresh full-tree and server audits both report zero findings.

This correction is local until separately published; no new remote CI, release,
deployment or production acceptance is claimed. All eight complete Original UI
rows, the remaining printed/camera reference work and physical-camera/window
acceptance remain open. The protected migration presentation stays unchanged.

### Preserve the actual Quick failure evidence (2026-10-09)

Published `6221bbdd` Push workflow `37986888156` completes 36/37 jobs and
fails Quick job `114010993886`. GitHub confirms the failed `Run ui-quick`
step, but two decoded-log reads return `Transport closed`; no workflow
artifact exists. Annotation access is rejected by the connector's endpoint
allowlist. The local CLI reports an invalid token, while its concrete job-log
request returns `Forbidden` before downloading any log bytes. The exact
application assertion is unavailable and is not inferred. This is not a general
GitHub access blocker. The separate PR workflow `37986892883` completes 37/37
on its first attempt; both workflows finish before the next publication.
That independent pass does not explain the Push failure. Both complete UI gates and
both activation/native-retry gates already pass. Actual complete Push and
activation logs are retained outside Git, including exact 47/47 deletion logs,
five released Attachment workers and the four native same-delivery cases.

Only Quick now records the unchanged command's merged output to an owned runner
log and uploads it after failure. Its original command, exit status, assertions,
timeout and the 470-kB bundle gate remain unchanged; every other matrix command
keeps its original step. Three controls execute the actual extracted shell and
verify exact success/failure statuses 0/37/29, first-failure stopping and exact
stdout/stderr bytes in the captured file. Workflow YAML and all thirty existing
matrix cases remain valid. Real IPv4 loopback and child-process pipes pass after
the regular turn-scoped network grant, with no new filesystem/domain rights.
This is diagnostic retention, not a fix for an unknown application failure or
passing acceptance for the new publication. All eight complete Original-UI,
physical hardware, deployment and production-acceptance gates remain separate.

A separate protected ItemBuilder repetition initially fails before browser
launch with `401 admin_credentials_invalid`: its invocation enabled protection
without a synthetic administrator bootstrap. That invalid invocation, log and
own database are retained, not treated as a product or Quick-CI reproduction.
The unchanged helper subsequently passes Rewrite and Original on fresh owned
SQLite paths with the real secret-file bootstrap, trusted input, foreign/covered
target rejection and byte-exact reload; the command completes with exit 0.
Logs are `goal-6221-protected-ib-rewrite.log` and
`goal-6221-protected-ib-original.log`. These passes do not explain the missing
Quick assertion or certify the whole Quick sequence.

### Retained in-flight retries and selected-Run isolation (2026-10-09)

Published `ce46b960` finishes both workflows before another publication: Push
`37971006346` passes 37/37; PR `37971066257` passes 36/37 and fails
`ui-activation-blocking-runtime`, job `113957509582`. Its complete actual log
is retained outside Git. The unchanged 90-second mid-drain response predicate
fails after route recovery. An isolated complete archive of that exact head
independently passes the unchanged gate; this repetition does not explain or
fix the CI failure. No CI job is retried or assertion/deadline relaxed.

A separately reproduced production race loses an online/manual retry requested
while an older save is in flight: its later failure stops the existing drain
with the same durable packet still queued. The drain now retains one fresh retry
for the same selected Run. A second failure stops without another retry intent;
changing the selected Run expires the old intent. Delivery IDs, exact response
bytes, durable packets and foreign-Run isolation remain unchanged. Fourteen
actual-method tests pass, including five new regression/control cases; the new
retry and Run-switch regressions fail before their respective corrections.

An own protected SQLite browser fixture reproduces the lost same-delivery retry
against the exact old assets after trusted native input and offline/online
events. Corrected fixed assets pass Original/Rewrite at 1280/390px, asserting
the same delivery ID, Session/Run, two byte-exact answers, reload restoration,
foreign-Session 401 and unchanged foreign Run. This fixture specifically covers
the supported foreground fallback when the own Worker script is unavailable;
it is added after the existing activation CI gate. Full Worker and
complete browser gates remain intact. Earlier fixture attempts with a newly
generated delivery ID are invalid for this race and remain separate evidence.
The mid-drain gate also records precise mismatched Unit IDs and answer hashes
on failure without printing answers or changing its acceptance condition.

An intermediate complete SQLite invocation omits the operator-auth flag and
is not protected acceptance evidence. It actually fails the late Monitor Pause
assertion, 409 versus 200. Read-only examination of its own database proves the
same Run already completed with its 120-second timer expired. The fixture's
existing native authorized pause now runs immediately after the final running
status and CSV assertions, before unrelated detail/import/attachment work. All original
timing/status assertions remain strict; duration and timeouts are unchanged.
The later boundary additionally asserts exact Session/Run and the full identical
paused timer before retaining the exact deletion snapshot/counts. The failure,
own database and screenshot are preserved. A separate complete fixed-assets
snapshot validates this fixture correction with operator authentication enabled.
The first relocation ran before a later CSV `running` assertion and therefore
fails that unchanged predicate. Its log, screenshot and exact patch are retained
as invalid fixture-placement evidence. The pause is moved after those final
export assertions, preserving them; no expected CSV state is weakened.
That relocation passes the CSV and pause assertions, but a new state-read helper
incorrectly defaults to POST and receives the correct 404. Its full log and
screenshot remain negative evidence. The helper explicitly uses GET; endpoint,
authorization, exact identity and full timer assertions remain unchanged.

The final complete isolated archive plus this correction passes typecheck,
production build at 469.46 kB under the unchanged 470-kB limit, 601 regular
checks, 61 compatibility cases, all four new native browser cases and 24 fresh
Review states against the current rendered Source reference. Memory/File/SQLite
each pass 165 API cases. The production correction's complete protected SQLite
browser repetition passes through Attachments, five released workers, exact
47/47 deletion logs and clean shutdown. The later fixture-timing snapshot also
passes typecheck/build, 601/61 checks and four native cases; all 145 compiled
browser files are byte-identical to that fully tested production snapshot.
Its corrected complete fixture-timing repetition passes with operator auth
enabled: native pause after the unchanged running CSV, identical full paused
timer at the later boundary, Attachments, five released workers, exact 47/47
deletion logs and clean shutdown with exit 0 in
`goal-save-retry-get-hold-complete-ui.log`. Publication CI remains a separate gate
until its actual completion. This correction closes no complete Original-UI,
physical camera/window, deployment or production-acceptance row.

### Compatible lock updates and current external prerequisites (2026-10-09)

PR #4 is normally merged as `641f6f9096b7d9052f7bf3e8c07b270a8c3aedc6`,
with both parents and the verified `f161e897` tree preserved. Its PR passes
37/37 jobs. The Push completes 37/37 after bounded unchanged Compose/Quick
retries; the first negative results and unavailable Quick assertion remain
recorded separately. Fresh main `37962778150` passes all 37 jobs on its first
attempt. At that live checkpoint no PR remains open and all remote branch
changes are contained in main. These are merged/CI facts, not deployment.

From an isolated complete archive of this main tree, targeted ordinary lock
updates close the remaining 17 installed-package audit findings. Both the
fresh full audit and server `--omit=dev` audit have zero findings. Parent ranges
already allow the selected official versions, including MCP's Hono adapter
2.x and Vite's esbuild 0.28.1; Angular's builder already requires the latter.
There is no override, force installation, vendor patch or manifest change.
Angular, Material, TypeScript, Playwright and Chromium remain unchanged.
Typecheck, production build (469.46 kB under the unchanged 470-kB limit),
596 regular checks, 61 compatibility checks and 165 API cases on each of
Memory/File/SQLite pass. All 145 actual production browser files are byte-identical
to the freshly built main baseline. A fresh unmodified Source reference and
protected SQLite Review gate pass all 24 visible form/filled/list/edit states,
three themes, 1280/390px, native CRUD/retry/back, exact UTF-8, same Run reload
and foreign-Session denial. Audit results and byte equality are not substitutes
for complete browser/publication CI or production security acceptance.

Fresh negative prerequisites are retained: the existing actual insecure-context
fixture hostname receives HTTP 403 `Domain forbidden`, while the same own
protected loopback API returns 200 and its login field. The minimum missing
product support is a loopback-only exception for that existing fixture or an
equivalent real insecure-context fixture within the enforced policy. No domain,
proxy or authorization exception is introduced. Unmodified current Source
`ee2ab9ab` again fails all 12 initial/native-reload camera states with
`Cannot read properties of undefined (reading 'nativeElement')`, zero stream
and zero metadata/unknown requests; the diagnostic exits 2, not a passing
reference. A functioning current Source camera reference and real physical
camera/OS-window evidence remain external prerequisites. All eight complete
Original-UI rows, broader partial corpus requirements, deployment and production
acceptance remain open. Real Entire Cloud trace support is still unavailable.

### Maintained parser, frontend and Original toolbar controls (2026-10-09)

PR #3 is normally merged as `fe9ec21fd744fc769b7d0af49d44e27f466a4d1d`
after all 74 `d2807ed0` Push/PR jobs pass. Fresh main `37939303283` independently
passes all 37 jobs. Both parents, the exact verified tree and published history
remain intact. All published branch changes are contained and no PR is open
at that inventory checkpoint; this is merged code, not deployment.

An own malformed SysCheck XML end tag was accepted by parser 0.9.10. Official
0.9.12 correctly rejects it with `source_document_xml_malformed`, while valid
own XML remains accepted. Protected API coverage asserts 401 and persisted
accepted/rejected status. Memory/File/SQLite each pass 165 cases and PostgreSQL
233, using separate own databases. Unchanged complete own PostgreSQL and
SQLite browser gates pass through Attachments, exact 47/47 deletion logs and
clean shutdown. Earlier invalid invocations are retained in CLOUD-HANDOFF.md.

Official Angular security patches (core 21.2.25, CLI/build 21.2.26) retain the
pinned Material/CDK theme versions. The already-used modern builder becomes a
direct dependency and removes 397 unnecessary legacy packages. Compatible
tooling updates remove all critical audit findings; full audit is still
negative at 17 findings (two low, five moderate, ten high). Server omit-dev
audit has zero findings. Remaining development/browser reachability still
requires triage; no production security acceptance is claimed.

The initial update's 473.81-kB build fails the unchanged 470-kB limit. Loading
operator-only presentation components/styles with their view produces 469.46 kB
without dropping controls. Four protected native before/after captures match
Live Context content, geometry and computed styles exactly, including both
sides of the 1080px breakpoint. Typecheck, 596 regular and 61 compatibility
checks pass. Later tooling updates produce byte-identical browser assets;
fresh complete repetitions/publication CI remain independently required.

The main Player and Review pane's different MatIcon host geometries now match
their independently rendered current Source references. All 24 completed
form/filled/list/edit states compare across three themes and 1280/390px,
including native CRUD/back/new/retry, visible intended text, exact UTF-8,
same Run reload and foreign-Session denial. Eight trusted completion-navigation
cases pass on the final snapshot. Raw images still differ. All eight complete
Original-UI rows, current Source camera-reference recovery, real camera/window
visibility, deployment and production acceptance remain open.

### Verified integration and consistent host completion navigation (2026-10-09)

PR #2 is normally merged as `537bd0cb4c579cf303313b2742056eacd92ef034`, with
both parents and the exact verified `eccdf8fc` tree preserved. Its Push and PR
workflows `37920261273`/`37920266922` each pass all 37 jobs. The live inventory
has zero open PRs; all remaining remote branch changes and local `work` are
contained in main. This is merged code, not deployment or production acceptance.

Fresh main workflow `37926836911` independently fails `ui-open-run-sync` job
`113807688442` at the original 15-second `CY-Unit.Sample-102` navigation
assertion. Its full log remains retained. The fresh main workflow completes
with 36 successful jobs and this one failure, without any
cancellation. The complete metadata remains retained. The unchanged exact-main
Git archive passes independently in `goal-537bd0cb-open-sync.log`; that does
not erase the CI failure. Six deterministic actual-code failures and the own
native protected-SQLite fixture then reproduce the stale completion decision:
the enabled Player target and the host action use different response states.
The host now uses the same effective decision as the Player. Foreground answer
settlement and authoritative server policy checks remain unchanged.

Fourteen new regressions and all 596 regular/61 compatibility checks pass;
typecheck/build pass under the unchanged 470-kB limit (469.98 kB actual).
The new browser gate passes eight trusted native forward/backward cases in
Original and Rewrite modes at 1280/390px, exact answer packets and reload,
same Session/Run, foreign-Run 401 and unchanged foreign own data. Its old-main
reproduction is negative; corrected result is `goal-navigation-native-ready.log`.
Earlier invalid helper recordings are separated in `CLOUD-HANDOFF.md`.
The existing full browser script's inputs, assertions and deadlines are unchanged.
Fresh full protected SQLite browser acceptance passes through Attachments,
exact 47/47 deletion snapshots and clean shutdown in
`goal-navigation-full-sqlite.log`. Fresh publication CI is required before the
correction is integrated. No full UI, physical camera/window or production
requirement is closed by these component and lifecycle results.

### Dependency audit and production-readiness boundary (2026-10-09)

The actual read-only full dependency audit records 183 findings: 68 low,
26 moderate, 82 high and seven critical. A separate server `--omit=dev` audit
reports one high package, `@xmldom/xmldom`, with registry version 0.9.12 available.
The seven critical dependency nodes are development-only in the current
lockfile. That alone certifies neither production exploitability nor safety;
the compiled Angular frontend requires separate advisory/reachability triage.
Retained evidence is `goal-production-dependency-audit.json` and
`goal-production-server-audit.json`. These are negative audit results, not
successful security acceptance. No package or live asset was modified. Narrow
ordinary dependency updates and parser/compatibility/API/browser/CI validation
remain required before production acceptance, with the unchanged bundle limit.

### Confirmed deletion and selected Runtime context (2026-10-09)

Published `4ba6bc37` passed the recorded Cloud browser suites, but its fresh
Push and PR `local-demo` jobs independently failed waiting 15 seconds for
`Group Results Deleted` after a successful group DELETE. Actual job logs
`113763554445` and `113763573499` are retained. The unchanged owned local
reproduction also fails in `goal-4ba6-local-demo.log`: the explicit selected
Run no longer exists, so the post-deletion current-state read returns
`404 test_run_not_found` and prevents the completion feedback. These real
negative gates prevent merge; the earlier whole-flow passes do not erase them.
Both old workflows finish all 37 jobs, with 36 successes and this one failure
in each; none is cancelled by the follow-up publication.

Single and bulk deletion now clear only a selection confirmed by the server's
deleted Run IDs and affected Session IDs, while the original Workspace, Session
and Run context still matches. Run ID, current Unit and its answer draft are
cleared before subsequent reads. Session, Booklet and group selection remain;
an unrelated or changed selection retains its exact answer. Unknown/foreign Run
404s remain errors, and reads never silently substitute another Run.

The actual-code regression fails before this correction. All 32 runtime checks
now pass, including eleven deletion/retention/bulk cases. Typecheck, production
build, all 582 regular tests and 61 compatibility tests pass. The initial bundle
remains 469.98 kB under the unchanged 470-kB limit. The complete unchanged own
`local-demo` gate now passes in `goal-deleted-selection-local-demo.log`, including
its original success-message assertion and 15-second deadline.

Fresh full protected PostgreSQL and SQLite suites use separate owned databases
and the same fixed new assets; their logs are `goal-deleted-selection-full-pg.log`
and `goal-deleted-selection-full-sqlite.log`. Both now pass through Attachments,
exact 47/47 deletion logs and complete CLI shutdown. Each suite's four scoped
monitor probes return HTTP 200 on their first trusted native activation. These
are new corrected-tree Cloud results.

The corrected fixed assets additionally pass fresh protected Starter 48-state/
18-Source-toast checks and Review 24-state comparisons with current rendered
Source metrics, including native CRUD/back/retry, exact answers, same-Run reload,
foreign-Session denial and the Rewrite switch. Logs are
`goal-deleted-selection-starter.log` and `goal-deleted-selection-review.log`.

The follow-up publication waits for both `4ba6bc37` workflows to finish.
The correction requires fresh publication CI and does not
close any full Original-UI, physical camera/window or production gate.

The additional unchanged Quick suite in an archived `6153568e` snapshot fails
the Original login's 30-second native-input wait because the Cloud VM returns
`403 Domain forbidden` for the fixture's `testcenter-proof.insecure` alias.
An independent owned-server Chromium diagnosis shows the real login at
`127.0.0.1` with HTTP 200 and no page error, and the alias's actual 403/body.
Logs `goal-6153568e-quick.log` and `goal-insecure-loopback-reference.log` retain
both observations. This Cloud run is not a pass or proof of a product defect.
No VM-domain/security change or gate relaxation was made. The same unchanged
Quick gate passed in the older Push CI and must pass in fresh publication CI.

### Runtime read context and HTTP handler lifetime (2026-10-09)

The pass-through monitor-fixture PostgreSQL run failed later at
`study-monitor-booklet-detail-prepare-runtime`: an earlier Session read restored
`group:student-ui` after native preparation selected `group:entry-smoke`.
Its actual retained log is `goal-starter-routes-fixed.log`. The same fixed-asset
SQLite run passed through Attachments, exact 47/47 deletion logs and shutdown
in `goal-starter-routes-fixed-sqlite.log`. That positive SQLite result does not
erase the PostgreSQL context race or validate the subsequent production fixes.

Twenty-one regressions execute the actual runtime host, read action and
presentation functions. Before the correction all 21 fail; after it all pass.
Pending reads capture their authorization, workspace, Session, Run and form
context and immutable paths. Changed-context replies and missing-state failures
cannot restore old selections, clear new selections or issue empty-Session
requests. A selected older Run is queried explicitly and presented from its own
current state, preserving its distinct byte-exact synthetic answers rather than
switching to the Session's latest Run. Context comparison stays in memory;
credentials and answers are not logged or persisted by the guard.

A native owned HTTP abort reproduction independently proves that socket close
can precede completion of an asynchronous handler. The actual runtime shutdown
closure previously closed its repository too early; the failing assertion is
retained in `goal-aborted-handler-before.log`. The API now drains tracked HTTP
handlers before repository shutdown. Three actual-code regressions pass,
including rejection propagation and work registered during draining. Existing
CLI shutdown deadlines and authorization remain unchanged. This does not claim
that every independent background task has been separately lifetime-tested.

The combined new tree passes typecheck, production build, 571 regular checks
and 61 compatibility checks. The initial bundle remains 469.98 kB under the
unchanged 470-kB limit. Fresh complete protected PostgreSQL and SQLite browser
runs both pass against these same fixed production assets, through Attachments,
exact 47/47 deletion logs and clean CLI shutdown. Both pass the previously
failing runtime-preparation phase; all four scoped monitor probes return HTTP
200 on the first trusted native activation with no recorded browser error.
The 120-cycle
native monitor probe completed with API exit 0 and no recurrence of the prior
pool-after-end error; its 240 error/restore actions reached actual HTTP 200.
Their logs are
`goal-runtime-lifetime-final-pg.log`, `goal-runtime-lifetime-final-sqlite.log`
and `goal-runtime-lifetime-native-120.log`. Memory, File and SQLite API
integration each pass all 164 checks without skips. Publication and CI remain separate
gates; no complete Original-UI row or production acceptance is closed here.
The same fixed-asset Starter gate passes 48 geometry/state cases and 18 exact
Source toast comparisons; the protected Review gate passes all 24 states,
native CRUD/back/retry, same-Run reload, exact UTF-8 and foreign-Session denial.
The initial supplemental Starter command omitted `CI=true` and failed before
rendering without an X server. That retained invocation error is separate from
the corrected Headless gate and is not a product failure or hardware evidence.

### Later monitor reads and deletion snapshots (2026-10-09)

Published `07fcbf6f` has a retained failing Push PostgreSQL job `113705893956`
in workflow `37895524479`: the post-preparation snapshot contains 44 logs,
but deletion removes 45. All four passive scope diagnostics show trusted
activation and HTTP 200; this is not the earlier missing-scope-response failure.
A later monitor read completes between the snapshot and deletion. The log does
not contain the additional row's body, so its exact type in CI is unknown.

New deterministic service cases on Memory, File, SQLite and PostgreSQL reproduce
the remaining race class: a timer starts during preparation, then a later read
past its deadline adds exactly one `TESTLETS_TIMELEFT` entry. The earlier exact
snapshot assertion correctly fails even though preparation already finished.
The paused variant advances beyond that same deadline and verifies an unchanged
complete snapshot, including exact answers, timers, reviews and logs. All 17
targeted checks pass; the existing running-Run deletion case remains mandatory.

The whole browser fixture now pauses only its own selected Run through the real
authorized native operator action after all monitor/timing checks, before the
attachment and deletion phases. It verifies HTTP 200 and the exact Session/Run
and paused status. The retained group is not modified. Every existing exact
deletion count, Run-removal, answer/review/log retention assertion and deadline
is preserved. Production timer, monitor and deletion behavior is unchanged.
The first corrected protected PostgreSQL browser run failed earlier at the
separate `group-monitor-booklet-error-copy-restore` phase, before reaching the
new hold. Both attempts recorded trusted native clicks on the enabled scope
button, with zero matching requests and no request failure. This is a fresh
reproduction of the intermittent main observation.
A focused owned PostgreSQL fixture with a fresh authorized monitor, its real
required password change and native input passed twelve error-list/restore
cycles. That positive probe does not replace whole-flow acceptance. A fresh
empty-database full run with additional passive browser-error reporting is
passed Attachments, exact 47/47 deletion logs and shutdown; it still used the old
interception teardown, so this positive repetition alone is not a correction.
No assertion, input requirement or deadline has been relaxed.
Its initial new-helper run received HTTP 200, then failed because the assertion
omitted the response contract's `command` wrapper. That retained helper failure
is separate from the CI race; reading the documented wrapper preserves the same
identity/status assertions and requires a fresh empty owned database run.

Native repeated error-list/restore probes then reproduced an unanswered read
during interception removal after 25 and 29 completed cycles. Callback tracking
shows the new read arriving between `unroute` entry and return after the prior
mock was fulfilled; later serialized refreshes cannot pass that read. The public
`unrouteAll({ behavior: "wait" })` variant also failed after 29 cycles. The
fixture now keeps its owned route registered and forwards every post-presentation
request unchanged to the protected real API, through normal browser teardown.
That variant passes 120 native cycles. Its whole-flow SQLite run subsequently
passes; PostgreSQL exposes the separate runtime-context race recorded above.
Historical CI logs do not contain the same
callback detail, so their exact internal race is not retrospectively asserted.

The 120-cycle probe also logged `Cannot use a pool after calling end on the pool`
for an aborted read during its API teardown, despite exit code 0. Its cycle proof
is valid; that teardown is not clean-shutdown evidence. The separate
request-lifecycle correction and its new-tree validation are recorded above.

### Current upstream and integration evidence (2026-10-09)

PR #1 was normally merged as `2b22dbfe3d4fa54c52c6343d7b4997fe4282eb93`.
Its tree equals the verified `d6f5c570` parity tree; history and branches were
preserved. Main CI `37862248931` is now successful with all 37 jobs after one
targeted retry. The first PostgreSQL job `113600470480` failed at
`group-monitor-booklet-error-copy-restore did not request the scoped monitor runs.`
Its actual complete log remains retained. The unchanged complete exact-main Git
archive independently passed the protected PostgreSQL browser suite, Attachments,
44/44 result-deletion logs and shutdown before that retry. These positive results
do not establish the intermittent failure's cause. Passive native-click/request
diagnostics retain the helper's existing inputs, assertions, retries and deadlines;
no production scheduling change is claimed as a fix.

Current public Original is `ee2ab9ab64bd91209ef8534bbe6005838024e46d`. Compared
with `14c98284`, its only new commit adds an e2e test and sample setup for an
initial Unit with no short label under `UNIT_LABEL_SHORT`. Application frontend
tree `64032f00186dc287c9de3ffd63cc235fe1c9a5da` is unchanged. The owned corpus
now has eight XML configurations and 32 native browser cases across both
interfaces and 1280/390px. All 32 pass, including exact Session/Run identity,
real Controller input and byte-exact response restoration. An actual facade
regression also verifies the initial full-label fallback, default navigation and
unchanged saved state. Fresh typecheck/build, 526 normal tests and 61 compatibility
tests pass; the bundle is 469.98 kB under the unchanged 470-kB limit. The complete
new-tree protected PostgreSQL browser acceptance passes through Attachments,
exact 44/44 deletion snapshots and clean shutdown. Four monitor phases record
trusted native activation and HTTP 200 on their first attempt, including the
previously failing restore phase. Its earlier intermittent cause remains unknown.

Fresh rendered Review references from current `ee2ab9ab` and the owned protected
SQLite Rewrite comparison pass all 24 states in three themes and both widths.
The intended comment/editor value is visible before every list/edit capture.
Panel, toolbar, form, buttons, colors, list typography and header rectangles
match; native review behavior, byte-exact Unicode persistence and foreign-Session
rejection remain mandatory. Raw screenshots still differ, including clipped
header raster content despite equal geometry, so this does not establish full
pixel identity. These new-tree checks are local/Cloud evidence; a new commit's
publication and complete CI must be verified independently.

The freshly built unmodified `ee2ab9ab` Source camera again fails in all twelve
theme/viewport initial/re-entry states with the same unavailable `nativeElement`.
No stream, attachment metadata or unknown request is observed. This negative
reference is reproduced evidence, not capture acceptance. All eight complete
Original-UI rows, physical camera/window, deployment and production gates remain
open. The regular network grant is per-turn; private data and PPTX are unchanged
and not uploaded. Entire Cloud trace capture is unsupported; no old session or
invented checkpoint is substituted. `CLOUD-HANDOFF.md` records the exact current
CI, isolated assets, log paths, restoration and historical checkpoint boundary.
Earlier dated pending-publication statements below remain historical evidence.

### Integration acceptance and snapshot timing (2026-10-08)

Integration of PR #1 and the parity branch into main is explicitly authorized.
The current published `e9885ae5` passes an independent exact-tree protected
SQLite full browser run, but PR CI has a PostgreSQL result-deletion failure:
job `113556452054` in workflow `37848848880` compares 45 deleted logs against a
snapshot of 44. The full actual log is retained; monitor initialization reads
finish after the snapshot. The additional log's body is not present in that log.

A new service-level regression on all four stores reproduces the stale-snapshot
class through a real monitor timer initialization: the old exact count fails,
the post-preparation snapshot passes, and the retained group's exact data and
the selected group's raw removal remain verified. The smoke now takes its
snapshots after native preparation/exports and the existing not-busy condition.
All original equality, Run-isolation, byte-exact answer and removal assertions
remain intact. No production behavior, timeout, native input or bundle limit is
changed. The normal 525 and compatibility 61 checks pass, as do nine targeted
snapshot checks and twelve presence/deletion boundary checks across all stores.
The full corrected protected PostgreSQL browser flow passed on isolated fixed
assets and a new owned database, including Attachments, result deletion and
shutdown; both its initial and deletion inventories held 44 logs. This is
whole-flow evidence, not proof of the extra row's type in the failed CI attempt.
Fresh publication CI remains pending for the correction. The original
`e9885ae5` Push workflow `37848841718` separately completed all 37 jobs
successfully; its PR's negative PostgreSQL result remains recorded.
Earlier passing or invalid attempts are separate evidence. A merge does not
close Original-UI, physical camera/window, deployment or production gates.

### Current Source camera reference blocker — reproduced (2026-10-08)

Current public upstream and the unmodified local reference remain exactly
`14c98284590195631750bb2352cb398ca669fe7d`, freshly reverified. Actual Source
camera startup fails in all three themes at 1280/390px, both on initial entry
and on ordinary route re-entry after the native `Schließen und neu laden`
action: twelve negative observations, zero successful camera states. The
rendered page identifies Own Group and the intended capture instructions.
Native expansion of `Fehlerdetails` shows `Cannot read properties of undefined
(reading 'nativeElement')` at `runCamera` from `ngOnInit`. Each owned video has
0/0 dimensions and no stream; canvas/New Capture remain hidden. No Attachment
metadata request occurs, and the strict fixture records no unknown API calls.
This localizes the failure before QR lookup or backend authorization. It is
Source frontend evidence, not proof of Source backend authentication.

Source `CaptureImageComponent` queries video/canvas dynamically but calls
`runCamera()` in `ngOnInit`; its first scanner-construction argument reads the
unavailable `video.nativeElement`. Its visible recovery action returns to
`/#/r/starter`; ordinary authorized URL re-entry repeats the same failure.
The hidden reset cannot be used as a native recovery action. Source assets and
vendor files remain unmodified. The functioning Rewrite scanner/PDF checks do
not substitute for the missing normal Original capture reference.

Reproduce with Node 22 and prepared Chromium:

```sh
ORIGINAL_CAMERA_REFERENCE_ROOT=/path/to/unmodified/original/browser \
UI_SMOKE_ARTIFACT_DIR=/path/to/new/owned/evidence \
node scripts/diagnose-original-camera-reference.mjs
```

The diagnostic writes twelve actual screenshots/text states and structured
evidence; it deliberately exits **2** when the Source blocker is reproduced.
It is not added as a passing CI or capture gate. All data and generated camera
pixels are synthetic and owned. Login uses the visible Material label, verified
native focus and actual keyboard input. A prior helper incorrectly expected
reload to stay on the capture route, while another native input-center click
was intercepted by the mobile label; their logs remain separate from the
corrected twelve-state reproduction. No forced click, hidden-state mutation,
private scanner call, vendor patch or relaxed timeout repairs this reference.

Normal Original camera/crop comparison requires a functioning unmodified current
Original reference. Repairing the upstream lifecycle is outside this repository
and conflicts with the prohibition on patching the reference; this acceptance
blocker cannot be resolved within the current authorized scope. Physical camera/
OS visibility and deployment are additional real acceptance gates. The separate
publication boundary remains: PR `37753348696` is successful; all 30 exposed
Push `37753342686` jobs are successful, but seven and its aggregate remain
unverified by the connector. No extra access is requested or bypass used.

### Source PDF bookmark navigation — development evidence (2026-10-08)

The optional Original PDF now opens its outline pane and creates one ordered
bold blue bookmark per authorized attachment. Its label normalization, color,
XYZ destination and first-page target match actual unmodified Source output.
Overflow labels link to their first page while their QR remains on the final
page. The default Rewrite PDF retains its existing viewer mode and no outlines.
Four independently decoded Source references cover a two-attachment batch,
four-page overflow, markup/newline normalization and mathematical angle brackets.
They are retained in `scripts/fixtures/original-attachment-pdf-bookmarks.json`.
Tests verify sibling/parent links, no appended foreign/duplicate bookmark and no
script/external action, as well as the Source title/style/target values.

Fresh typecheck, production build (469.98 kB), all 522 normal tests and 61
compatibility checks pass. Scoped single/batch API checks pass on Memory, File
and SQLite, including empty and overflow labels, first-page destinations,
unauthenticated 401, foreign-group 403 and private/no-store headers. The protected
SQLite Attachment browser slice passes four native Original/Rewrite single/batch
downloads, actual saved PDF bytes, upload/preview/delete and five worker closures,
then shuts down cleanly. Twelve single/batch default/long/overflow cases have
byte-identical page content streams against the exact preceding `2c7d0516` tree
in both layouts; only Original navigation metadata changes. The preceding label
step passed the full unchanged browser suite and fresh 24-state Review matrix.
Those whole-flow checks are not relabelled as a new full bookmark-tree run.

Retained negative development logs distinguish a new test's unchecked optional
PDF title lookup (`TS2532`) from a production defect: the test now decodes its
typed title. A separate comparison helper initially used unsupported absolute
imports from a data URL (`ERR_UNSUPPORTED_RESOLVE_REQUEST`); regular file URLs
corrected that helper, and its unchanged byte-equality assertions pass. No gate,
assertion, timeout or security control was weakened.
Label substitutions, QR drawing/pixel details and wider character/markup cases
remain open. All eight complete Original-UI rows, physical camera/window proof,
deployment and production acceptance remain open. This is unpublished local/
Cloud evidence; the preceding published head's complete Push-CI result remains
unverified by the first-page connector. Real Entire Cloud capture is unavailable,
so these commits receive no invented/reused checkpoint.

### Source PDF label placement and wrapping — development evidence (2026-10-08)

The optional Original PDF now uses the actual Source's top label baseline,
serialized A4 width, 15-point line advance, unkerned Helvetica widths and cell
padding. It preserves spaces, explicit/empty lines and empty authored templates,
wraps unbreakable words and hyphens, and retains overflow pages rather than
truncating at four lines. A 55-line Source reference breaks after 50 lines and
puts the attachment QR on its final page; the Rewrite projection does likewise.
Default Rewrite content streams remain byte-identical in four single/batch and
short/long cases against the isolated `b835bc78` renderer.

Nine fixtures contain measured text/positions/pages from actual unmodified
Source `14c98284` AttachmentTemplate/Attachment classes with pinned TCPDF 6.10.0
in PHP 8.3, using only owned synthetic metadata. Regression expectations are
stored in `scripts/fixtures/original-attachment-pdf-labels.json`, independently
of the new implementation. The previous below-QR assertion described the
temporary Rewrite adaptation and fails the actual Source's five-line output;
it is replaced by exact text, position, page and QR-presence assertions, not a
weaker visual or scanning requirement. The actual Source's short and long PDFs
decode to their exact owned IDs. Both new PDF projections separately pass short
and long image and generated-video acquisition through native inputs, production
scanner/decoder and the unchanged worker, including Stop and worker closure.

Fresh typecheck/build pass (469.98 kB, unchanged 470-kB gate), as do all 517
normal tests and 61 compatibility checks. Scoped Attachment API checks on
Memory/File/SQLite pass, including fresh compiled empty/multiline single/batch
cases with exact titles/page counts and private/no-store responses. The full
unchanged protected SQLite browser suite has passed on fixed
production assets, including four native Original/Rewrite single/batch downloads,
attachment upload/preview/delete, result deletion and clean SIGTERM shutdown.
A fresh unmodified Source comparison and protected Review gate pass all 24 states
across three themes at 1280/390px, with Run/Session isolation, exact UTF-8,
save/edit/delete/retry, deletion focus and Tab containment. These are local/Cloud
development checks, not pushed CI,
deployment or physical camera acceptance. Label substitutions, PDF bookmarks,
QR drawing/pixel details and wider character/wrapping cases remain open. All
eight complete Original-UI matrix rows remain open. The published head is still
`a89d64c7`; complete Push-CI verification remains required before another push.

### Original PDF typography — development evidence (2026-10-08)

The actual unmodified Source/TCPDF output uses regular Helvetica 12, black
authored-label text and creator `IQB-Testcenter`. The optional Original PDF
projection now matches those properties and omits the Rewrite handoff caption,
repeated code and page footer. The existing default Rewrite layout is retained.
Four matching-content default Rewrite single/batch/long-label cases have
byte-identical content streams against the isolated `b835bc78` implementation.
An independent check reads font/size/creator and matching text from the actual
Source PDF, rather than deriving expected values from the new renderer.

Fresh typecheck, production build (469.98 kB), all 508 normal tests and the
protected SQLite Attachment browser slice pass. It still requires four native
single/batch downloads across both interface modes, HTTP 200/private-no-store,
actual saved PDF bytes, upload/preview/delete and worker release. The current
PDFs also pass owned image and generated-video camera decoding with the
production scanner/unchanged worker, including native Stop and worker closure.
The existing scoped Attachment API sequence passes separately on Memory, File
and SQLite, retaining unauthenticated 401, foreign-group 403 and private/no-store
Original downloads.
No existing assertion or timeout was relaxed in that step. Labels then remained
below the QR region; the Source's above-QR placement, exact wrapping/substitutions, PDF
bookmarks and complete pixel identity remain open. No Original-UI matrix row is
closed by these PDF properties. This is local/Cloud development evidence,
pending the preceding published head's complete Push-CI verification.

### Optional printed QR region — development evidence (2026-10-08)

Current Source `14c98284` `AttachmentTemplate.class.php` prints its A4 QR at
20 mm left/top with 40 mm width/height and no barcode padding. The new optional
`layout=original` PDF projection uses that geometry; the existing centered
80 mm Rewrite PDF remains the default. Single/batch manager exports select the
current interface's projection through the same authorized endpoints. Original
projection initially placed labels/captions below the QR region so long wrapped
text could not obscure it. Subsequent font/caption corrections are recorded
above; complete typography/placement is not claimed identical to TCPDF output.

Development checks pass typecheck/build (469.98 kB), 507 normal tests including
two actual generated-PDF geometry regressions, and the scoped Attachment API
sequence separately on Memory, File and SQLite. Original single/batch downloads
retain 401 without credentials, 403 for a foreign group, scoped page counts and
private/no-store responses. Both actual PDF projections were rasterized with
Poppler and decoded through the production decoder and unchanged shipped worker
to the exact owned synthetic attachment ID using native file input and a native
button click. A further generated-video camera gate passes both complete rendered
PDF pages through native media acquisition, the production camera scanner and
unchanged worker at 1280/720. Native Stop releases the owned stream and worker.
This does not prove manager layout, TCPDF pixel identity, camera
framing or physical visibility. The current Source's label substitutions and
camera-facing crop/scan-region behavior still require their own acceptance.

Actual Source PDF rendering is now independently available, beyond reading its
geometry constants. Unmodified `AttachmentTemplate` and `Attachment` classes
from `14c98284` execute with the exact `composer.lock` TCPDF 6.10.0 revision
`ca5b6de294512145db96bcbc94e61696599c391d` in an official PHP 8.3 container.
Only owned synthetic metadata is supplied; source/dependency mounts are read-only
and the rendering container has no network, dropped capabilities and a read-only
root. The existing enforced package-manager policy allowed image/dependency
retrieval without domain or filesystem permission changes. Default and long-label
Source PDFs contain actual vector QR bounds at 20/20/40/40 mm. Its rasterized QR
also decodes to the exact owned Source-format ID with the production worker.
Matching-content Rewrite PDFs were generated for comparison; full PDF typography,
label placement, substitutions and extra captions/footer remain different and open.
This is rendering/decoder evidence, not Source backend authorization or normal
Source camera-page acceptance. The upstream tree remains unmodified.

The protected SQLite Attachment browser slice additionally passes four native
single/batch download-button cases after selecting Original and Rewrite through
the real interface controls. It requires the selected layout query, HTTP 200,
private/no-store headers and actual downloaded PDF bytes, then completes image
upload/preview/delete and releases five owned workers. Two retained negative
test-helper attempts respectively omitted the required native Load Attachments
step after navigation and read an empty browser response body instead of the
actual downloaded file. The corrected helper loads normally and checks the same
exact PDF signature in the real download, with unchanged timeouts/assertions.
The local implementation commit `b835bc78ebd7c38a058b2f23c9fb46f2ab96c018`
also passes its complete protected SQLite browser suite from a full isolated
Git archive, with its own compiler, fixed production assets, database and port.
All existing steps remain present, including the four new native PDF downloads,
attachment upload/preview/delete, result deletion and clean SIGTERM shutdown.
The archive's production build stays at 469.98 kB; its normal 507 tests and 61
compatibility checks pass freshly. These are Cloud checks, not published CI,
deployment or production acceptance. The commit remains local pending the
preceding published head's complete Push-CI verification.
This work follows the published Review head `a89d64c7`. Its full unchanged
protected SQLite browser suite has passed from a complete isolated Git archive,
including attachments and clean shutdown; PR CI `37753348696` is successful.
All 30 connector-visible Push jobs are successful, but the remaining seven and
aggregate Push result are not yet exposed by the available connector. Complete
Push acceptance must be verified before another push.

An independent reference attempt on the unmodified current Source frontend,
using owned monitor claims and generated camera pixels, reached the actual hash
route `/#/am/own-group/capture-image` and rendered the intended Own Group capture
page. It then displayed `Programmfehler: TypeError`. Native expansion of
`Fehlerdetails` exposed `Cannot read properties of undefined (reading
'nativeElement')` at `runCamera` from `ngOnInit`. Source `CaptureImageComponent`
calls `runCamera()` in `ngOnInit` although its video/canvas ViewChild queries are
dynamic. The production Source build and source tree remain unmodified at
`14c98284`; the negative log and actual error screenshot are retained. This is
one Primar/1280 reference failure, not six successful capture states or Source
backend authentication evidence. Earlier raw-path attempts landed on the
Starter page and are invalid camera references. No vendor patch, forced click
or hidden-state substitution repairs this reference. Normal Source capture
rendering, camera-facing framing and physical acceptance remain open.

### Restored Cloud and optional Review pane (2026-10-08)

GitHub access and the published private Cloud environment are verified. Regular
per-turn network permission now allows owned loopback/SQLite execution; VM
domain rules and filesystem rights are unchanged. Fresh normal core/frontend
tests pass (505, including eight new Review state/boundary checks), as do 61
compatibility checks, typecheck and production build. Initial output remains
469.98 kB below the unchanged 470-kB error limit. The exact `5b3b44a2` complete
Git-archive baseline passed its full unmodified browser suite with isolated
compiler/assets/database/ports. The new Review build has separate fixed assets.

Current upstream is still `14c98284590195631750bb2352cb398ca669fe7d`.
The optional Original Review pane now has the Source toolbar/form/lists,
add/edit/back actions and theme colors instead of the generic 420px Rewrite
pane. Twenty-four actual rendered reference/Rewrite states at the same native
scroll endpoint match measured geometry, action-button styles, all form-label
fonts/colors, list typography and toolbar/scrim colors across all three themes
at 1280/390px. A subsequent fresh gate also matches header/title/logo rectangles
and button opacity/cursor/transform; native hover retains the Source's unshifted
action geometry. The Original-only action styles prevent global Rewrite dimming
and hover translation from leaking into this pane. A retained negative capture
attempt measured a disappearing list during Edit rendering; the helper now
requires the exact visible editor before scroll geometry, with unchanged default
timeouts and exact assertions. Sporadic clipped header raster captures occur in
both renderers despite matching rectangles and remain an open visual-proof issue.
Protected native SQLite flows verify target/category/priority semantics, exact
comment bytes, same-Run reload, foreign-Session denial, unchanged foreign reviews,
retry and draft/list restoration. A new native keyboard gate reproduced lost
focus after confirmed deletion: the generic close-button fallback did not exist
in the new Review pane. The fallback now targets its visible list/form close
button. All six theme/viewport deletion-focus and native Tab-containment cases
pass with the 24-state comparison, fresh typecheck/build and all 505 core/frontend
checks; the negative reproduction is retained. Rewrite remains available. Raw screenshots
are not pixel-identical and all eight full-page UI rows remain open; see
`ORIGINAL-UI-PARITY.md` for the reproducible scope and negative fixture evidence.

The complete new-tree browser run reproduced the disabled-save-on-reopen defect;
its log/screenshot are retained and the focused regression passes after restoring
the actual form state. The subsequent complete protected SQLite browser suite
passes on fixed final production assets. Its adapted Edit assertion waits for
the exact expected NgModel value: the earlier immediate read failed before
rendering, while the retained failure screenshot already showed that exact text.
No assertion or timeout was weakened. New publication CI remains a separate
gate. Synthetic live-camera attachment acceptance passes in headless
Cloud; physical camera/OS-window visibility, deployment and production acceptance
remain unproven. Real Entire Cloud trace export/CLI/hooks are unavailable, so no
old local session or invented checkpoint is attached to new work. The historical
`5b3b44a2` trailer's remote checkpoint ref was independently verified.

### Active camera identity and cloud handoff (2026-10-08)

Camera selection now reflects the active owned video's actual track device ID,
not the first enumerated camera. Missing IDs preserve the default or explicit
preference; failed enumeration does not invent a label. Asynchronous device and
flash metadata cannot overwrite a newer selection, track or resume update.
Eight additional production-method regressions cover these boundaries.

All 497 core/frontend checks, typecheck and production build pass locally.
Fresh owned production/headful Chrome image and live-camera attachment flows
pass, including QR lookup, upload, native preview/delete and worker closure.
The image smoke also checks its camera label against the actual media track.
New Chromium repetitions and the complete unmodified browser sequence were
interrupted at the urgent publication boundary after an owned server reported
`ENOSPC`. They are not claimed green and need fresh cloud/CI validation.

The preceding worker publication `3ad20a7a` is independently all-72-check
CI-green. Its owned complete Chrome/SQLite repetition also passes with only a
passive native-input observer. This does not explain or erase the retained
intermittent Demo-radio failure. New publication CI is a separate requirement.
Physical visibility, current Original printed-page/QR-region framing and all
eight complete Original-UI comparison rows remain open. See `CLOUD-HANDOFF.md`
for the laptop-independent continuation and explicit proof boundaries.

### Owned QR workers: image recovery and live capture (2026-10-08)

The production capture route now supplies the unchanged `qr-scanner` 1.4.1
worker through the public `scanImage` engine option for both images and video.
It no longer depends on advertised native BarcodeDetector support. The pinned
worker transport retains normal/inverted image decoding; one serialized frame
is in flight, ordinary no-code frames continue, and scanner failures stop the
owned camera explicitly. No SDK global/private field, vendor file or browser
security control is changed. Scoped lookup and upload authorization are unchanged.

Thirty-five regressions execute the actual decoder, camera and component methods:
worker failure/disposal, late permission/play/encoding, camera selection, torch,
route destruction and visibility pause/resume races. All 489 core/frontend
checks, typecheck and production build pass; initial output remains 469.98 kB
under the unchanged 470-kB error limit. A reproduced overlapping capture status
badge is fixed locally without changing the optional Original layout's claims.

The actual protected SQLite/immutable production attachment sequence passes in
headful Chrome 154 and Chromium 147, separately for image and live-camera input
(four runs). Image gates retain empty/malformed-image errors, then decode both
inverted and normal QR pixels through successful authorized lookups. The live
gate uses generated Y4M camera pixels and requires automatic QR detection,
actual A4 preview, stopped camera, confirmed upload, native manager preview and
deletion. Both modes verify 1280/390-pixel card geometry and observed worker
closure after route departure. Screenshots show the actual live QR crop, not a
replacement decoder result. The image/live gate is added to mandatory CI.
These browser fixtures explicitly use the historical XML profile, not a new
strict Original-19 intake proof.

Physical visibility acceptance remains unproven. Default browser automation
keeps `document.hidden=false` after another page is activated and after an OS
window is reported minimized. Independent owned native probes reproduce this
without Angular or any camera. Disabling focus emulation through a public CDP
session, removing backgrounding flags and using an owned normal profile do not
establish the hidden prerequisite either. The precise remaining driver/OS cause
is unresolved; neither the application pause path nor a visibility pass follows
from those observations. The separate hard-failing
`smoke:ui:attachments-visibility:built` gate retains the real window, stream and
resume assertions. Normal image/live passing runs do not execute or close it.
Unit coverage proves the conditional lifecycle logic, not physical visibility.

Evidence, including negative visibility runs, native probes, generated fixtures,
screenshots and wrapper scripts, is ignored under
`.data/qr-worker-acceptance-20261008.UEY5Zi`. The previous publication `43885e71`
is independently all-70-check CI-green. Fresh worker-publication CI remains a
separate requirement, as do the earlier local whole-flow Aspect click failure,
current Original printed-page/QR-region framing, all eight complete Original-UI
rows and broader production acceptance. Attachments remain `partial`, not 100%.

### Reopened QR capture: native detector stalls independently of the app (2026-10-08)

Owned standalone headful Chrome 154 and Chromium 147 serve the installed,
unchanged `qr-scanner` 1.4.1 and a known generated QR image over secure-context
localhost. Both expose `qr_code` support and select the native BarcodeDetector;
both time out on initial SDK image decoding before any camera is started.
In the first separate probes, direct native detection also fails its bounded
five-second observation and SDK decoding times out during/after camera use.
This independently reproduces the default engine's stall, without Angular,
application routing, missing worker bundles or a camera-content dependency.
The precise OS/service startup cause is not established.

Further probes retain that initial ten-second SDK failure, then direct native
detection eventually succeeds and subsequent native scans take about 15–17 ms.
The same unchanged shipped worker, supplied through the documented `scanImage`
`qrEngine` option, decodes the exact same QR value in about 26/34 ms respectively.
Thus the image is valid and native detection can recover, but support detection
alone does not guarantee timely operation. No library global, private property,
vendor file or browser security control is patched by these probes.

The attachment capability is explicitly reopened as `partial`: resilient image
and live-camera decoding, authorized lookup/upload and the complete fresh
capture sequence remain requirements. Manual code entry is not a substitute
for the Original camera workflow. Current PR PostgreSQL UI and push complete-UI
passes do not negate the independently retained native-engine failures. Exact
scripts and positive/negative logs are retained with the ignored workspace
readiness evidence below; this section records diagnosis, not a runtime fix.

### Native workspace-checkbox readiness at the attachment boundary (2026-10-08)

The published `327929d0` PR complete-flow job fails on the first
`#autoRefreshEnabled.check()`, before QR capture. Its event diagnostic shows
the same input checked and persisted `true` at pointer-down; the native click
then changes both to `false`, and Playwright correctly rejects the opposite
requested state. A completed route alone is not a readiness boundary for the
newly rendered checkbox. This does not establish a production checkbox defect.

The actual shared smoke helper now scrolls and renders the exact input, awaits
agreement between its native checked state and its persisted boolean, performs
the unchanged native `check()`/`uncheck()`, and requires both states to retain
the requested value. Render, readiness, native-input and persistence failures
propagate without retries, forced clicks, synthetic input or timeout increases.
Nine regressions execute the actual helper and browser predicate and are part
of normal frontend tests. All 454 core/frontend checks and typecheck pass.

The actual focused attachment-boundary smoke passes in headful Chrome 154 and
Chromium 147 on separate owned protected SQLite and the immutable production
frontend. It uses the smoke's explicit legacy fixture profile and stops only
at the newly named `attachment-auto-refresh` checkpoint; complete smoke runs
still continue through QR, upload, reports and deletion. This is not a complete
flow, strict Original-19 intake, QR or full-page Original-UI acceptance claim.
Evidence, the failed PR job log and owned fixtures are ignored under
`.data/workspace-auto-refresh-acceptance-20261008.PmmOgg`.

The same published `327929d0` PR's native PostgreSQL and PostgreSQL UI jobs now
pass, while publication CI remains independently non-green. Saved-QR capture,
all eight complete Original-UI rows and broader production acceptance remain
open. The native QR-engine diagnosis is separate from this smoke-only change.

### Explicit Player readiness after a live participant reload (2026-10-08)

The published `68c883b9` Monitor Review CI job fails inside the new label matrix,
not its review assertions: `page.reload()` times out waiting for `networkidle`
after navigating to the correct selected Run. Participant SSE and polling can
remain active; network quiescence is not a Player-readiness requirement.

The actual shared helper now awaits document reload and then its existing Player
readiness gate. Exact labels, full iframe title, the same selected Run, byte-exact
saved response and native checked radio still have to pass. The browser URL's
Run ID is also checked explicitly. No live stream is blocked, polling disabled,
timeout increased, input forced or answer assertion relaxed. Four actual-helper
regressions require document-before-Player sequencing and propagate navigation,
late navigation and Player-readiness failures. They run in normal frontend tests.

All 445 core/frontend checks and typecheck pass. The actual complete 28-case
label helper passes with this reload boundary in headful Chrome 154 and Chromium
147 on separate owned protected SQLite, strict Original-19 fixtures and the
unchanged immutable production frontend (56 cases, both interfaces, 1280/390).
This is a smoke-readiness change, not an application/runtime/vendor change;
the preceding production build and 492 native API passes remain separate
runtime evidence. Fresh publication CI, the complete flow's QR-image scanner
timeout, the PostgreSQL snapshot/count issue, all eight complete Original-UI
rows and broader production acceptance remain open.

### Group deletion fences concurrent presence transitions (2026-10-08)

Controlled interleaving of the actual application service and native Memory,
File and SQLite repositories reproduces an orphan `CONNECTION: LOST` log.
Previously child logs were removed before their Run; a lease sweep in that
gap still found the live parent and wrote a new log which survived subsequent
Run deletion. Ordinary result-report joins could conceal this raw storage row.
This is a confirmed deletion-ordering defect, distinct from the earlier
PostgreSQL 45-versus-44 snapshot assertion.

The service now captures selected attachment references, removes the selected
Runs, then cleans up their files, reviews and logs. Presence writes already
atomically verify their parent (and lock it in PostgreSQL). A transition which
wins before parent deletion is included in the actual cleanup/count; a queued
transition after parent deletion is rejected. No report count assertion,
participant authorization, lease duration or repository schema is relaxed.

Nine actual-service/store regressions cover expiry before parent removal,
after log removal and after parent removal, including a previously captured
expiry job, a historical empty Run and raw orphan-row inspection. They require
exact deletion counts and byte-exact preservation of another group's answer,
Run, Session, review and log. Six cases fail against the unchanged implementation;
all nine pass with the correction. They are included in normal unit checks and
the configured PostgreSQL integration runner. All 441 local core/frontend checks,
typecheck and production build pass; the initial bundle remains 469.98 kB under
the unchanged 470-kB error budget. All 164 API integration tests pass separately
in Memory, File and SQLite (492 total) using owned fixtures. Native PostgreSQL execution/publication CI
and fully atomic deletion against other concurrent writers remain separate gates.

The unchanged `68c883b9` complete protected SQLite/production Chrome sequence
fails at the later saved-QR-image Attachment Capture step, before group deletion.
An isolated actual attachment smoke repeats the same missing-target timeout;
the rendered UI reports a scanner timeout and makes no successful target lookup.
It is not a complete-flow pass or evidence that short Unit labels caused the
failure. The precise QR-decoder cause, PostgreSQL snapshot/count failure,
complete-flow CI, all eight full Original-UI rows and broader production
acceptance remain open. This step is not a 100-percent or merge-ready claim.

### Current independent short Unit labels (2026-10-08)

The upstream target remains `14c98284590195631750bb2352cb398ca669fe7d`,
independently reverified against remote `master` on 2026-10-08. Actual source
configuration defaults the header to the Booklet label, navigation to the Unit
index and toolbar to the full Unit label. Header `UNIT_LABEL_SHORT`, navigation
`LABEL_SHORT` and toolbar `LABEL_SHORT` now compile and render independently.
Absent or empty `labelshort` falls back to the selected Unit's full label.
Modern `toolbar_unit_label` takes precedence by key presence, followed by
`toolbar_show_unit_title` and then older `unit_title`; explicit newer empty keys
do not fall through to older values. `HIDDEN` remains a rendering decision,
not an authorization or Player-metadata change.

Older immutable snapshots project their previously unsupported short-label
source keys when read. Explicit historical values without those source keys,
including a hidden header/title, remain unchanged. This does not rewrite a
release, create/reset a Run, replace a saved answer or alter navigation locks.
The actual facade's Verona `unitTitle` and iframe title remain the full label;
the visual navigation label does not remount or reconfigure the Player.

Four compiler and twelve actual-facade/projection/corpus regressions run in
the normal test commands. All 432 core/frontend checks, typecheck and the
production build pass. All 164 API tests pass separately in memory, file and
SQLite (492 total). The official historical corpus's literal policy expectations
add only the new toolbar mode; its other exact assertions and vendor bytes are
unchanged. The production initial bundle is 469.98 kB, still under the unchanged
470-kB error budget; its existing warning thresholds are not raised.

The new `participant-current-unit-labels` section of the complete repository
browser smoke uses seven checked-in, source-derived configurations and native
Booklet 18.0 XML with aliases of the unchanged pinned Controller Unit/Player.
It performs real UI login in fresh contexts, independent exact labels, a
missing-short-label second Unit, trusted native radio input, forward/backward
navigation, exact durable answer and same-Run hard reload. Its owned strict
Original-19/immutable-production Chrome 154 run passes all 28 combinations
(seven configurations, both interfaces, 1280/390 widths). Operator credential
leaks and browser page errors must be zero. Bundled Chromium 147 independently
passes the same 28 cases on its own fixture (56 browser cases total). The newly
extended whole sequence and fresh publication CI are separate checks.

The initial mobile Rewrite repetition fails because its nested cards shrink
the unchanged Player to 280 pixels while the vendor reserves `9em` on each
side. The native radio is clipped behind the form's hit target. Original's
390-pixel surface passes the same real input. Only mobile Rewrite Player/card
padding is reduced; the final seven mobile Rewrite cases pass without forced
clicks, synthetic events, added retry loops, vendor/CSS injection or sandbox changes.

The preceding unchanged `5e69fb1d` complete protected SQLite/production Chrome
sequence also passes through monitor, exports and teardown. It is not proof
of these new label changes. That publication still has a remote PostgreSQL UI
failure: group deletion reports 45 logs against a previously captured 44-log
snapshot. Its cause and exact deletion evidence remain to be resolved; local
SQLite success is not PostgreSQL or merge acceptance. Toolbar on-primary
colors, all eight full-page Original-UI rows and broader production acceptance
remain open. This step is not a 100-percent or merge-ready claim.

### Original Controller native input after viewport rendering (2026-10-08)

The remaining `Test_Ctrl-26a` / `Cy-Bklt_TC-17a` second-Unit radio failure
reproduces in an owned isolated protected SQLite/production Chrome 154 run.
Its trace records a trusted click on the outer Player iframe, no radio
input/change event and an unchanged unchecked radio. The pre-click DOM contains
one visible enabled radio at the expected inner coordinates, while its owner
starts outside the parent viewport. This establishes an input-targeting failure
in that smoke invocation, not an application response bug or a proven frame
replacement. The unchanged isolated case passes in bundled Chromium 147.

Explicit owner scrolling alone passes isolated 26a, but still fails its second
Unit in the complete eight-case Chrome matrix. The actual repository helper now
completes a browser screenshot of the scrolled exact Player owner before the
unchanged native `.check()`. There are no force-click, synthetic input, retry,
application/vendor/library patches or sandbox changes. The same native next-page
click and exact presentation-complete assertion remain mandatory. A failed
scroll/render/input/page action fails instead of bypassing the corresponding gate.

Five regressions extract and execute the actual smoke helper, proving that native
input waits for render completion and that unavailable owners, failed renders,
failed checks and failed page clicks propagate. All 416 unit/frontend checks,
typecheck and production build pass; the initial bundle remains 469.82 kB under
the unchanged 470-kB error budget. The actual eight Original Controller cases
18, 19, 20a, 20b, 24, 25, 26a and 26b pass with the final render boundary in
headful Chrome 154 and bundled Chromium 147 on separate owned protected SQLite
fixtures. Real inputs, exact persisted responses and both directions' original
completeness policies remain checked. The unchanged actual repository sequence
also completes through `participant-original-test-controller` in headful Chrome
on its own protected SQLite fixture and immutable production frontend. That
includes the preceding offline shell, strict STARS recovery/capacity, both
ItemBuilder resource/re-entry proofs, Aspect and optional Original Player gates,
then all Controller checks through automatic Testlet locking. The explicit stop
after that section is not a pass for the later Runtime/monitor/export/full-flow
sections. A whole-flow repetition, fresh complete publication CI, all eight
complete Original-UI rows and broader production acceptance remain independent
gates.

### New Player answers during a failed save drain (2026-10-08)

An owned protected SQLite/production browser run retained 22 entries after the
STARS partial-delivery hard reload: the 21 deliberately blocked Units plus the
already permitted visible Unit `2`. A deterministic regression executing the
actual facade methods and durable browser outbox confirms a foreground race.
While an older request is pending, a new Player answer queues its own packet,
but the existing drain prevents another scheduler from starting. The older
request's failure then marked the new, never-attempted packet offline and stopped
the drain; its finalizer deliberately does not restart an offline queue.

The drain now gives a distinct newly queued packet its own network attempt.
Failure without a distinct packet still stops, including a requeued identical
delivery, so this is not an automatic busy-retry loop. Previously secured failed
independent Unit packets remain durable. Foreground navigation settlement continues
to pause
automatic sends, storage failure stays visible as `save_failed`, and responses,
logs and delivery IDs remain unchanged. Foreign Run/unknown Unit messages retain
the existing rejection boundary; sibling Run outboxes remain untouched.

Nine actual-method regressions cover these cases, including the exact 28-Unit
partial-delivery shape. Four of the first eight cases fail on the unchanged
implementation and all nine pass with the correction. All 411 unit/frontend
checks, typecheck and production Angular build pass; the initial bundle remains
469.82 kB under the unchanged 470-kB error budget. The owned immutable-production
headful Chrome/SQLite long sequence now passes the unchanged STARS crash,
partial-drain hard-reload and capacity assertions: exactly seven delivered Units,
exactly 21 retained undelivered responses, then successful delivery of all 28
after removing the network fault. The same long sequence then passes both native
ItemBuilder resource/re-entry proofs, Aspect and the optional Original Player
surface, but still fails the unchanged radio `.check()` in `Test_Ctrl-26a` /
`Cy-Bklt_TC-17a` on its second Unit `unit2`. Earlier radio checks record trusted
input/change events; the failing check records no matching input event. This
does not yet establish whether the remaining problem is in rendering, runtime
replacement or native browser input. Its isolated 24/25 predecessor checks are
not coverage of this failing 26a/second-Unit path. Controller/full-flow acceptance,
fresh complete publication CI, all eight complete Original-UI rows and broader
production acceptance remain open.

### Native shared-target ItemBuilder binding (2026-10-07)

Fresh publication `fb391947` is not CI-green. Its PR monitor-review job fails at
`chromium-ib-runtime.mjs:84`: headless Chromium reports that the actual opaque
Player shares its parent's CDP session. An owned protected SQLite reproduction
of the unchanged focused repository smoke fails at the same attachment boundary.
This is separate from the long headed Original Controller radio failure.

The native reader now handles only that exact shared-target response. It opens
an independent CDP session on the current Participant page, obtains the selected
iframe owner's native frame ID through public DOM commands, and requires that
exact frame as one direct child of that page. It never searches the page for an
arbitrary matching runtime URL. The retained Player element must still be the
unique connected DOM owner on every read. The existing direct runtime parent,
selected Session/capability, pinned resource, current origin, opaque sandbox,
loader, unique execution contexts, parser/adapter, completed resource downloads,
visible controls and trusted mouse/keyboard checks remain unchanged. Other
attachment errors still fail, and an expired attachment cannot start a late
parent-target attachment. Both independent CDP modes retain bounded cleanup.
No application, vendor, test-library or browser-security behavior is altered.

Four new regressions cover DOM-bound tree selection/rejection, shared-target
verification with foreign-Session rejection, missing owners/unrelated attachment
errors, and late attachment deadlines. All 402 unit/frontend checks pass. The
same actual protected SQLite/immutable-production focused smoke now passes in
the existing headless CI mode for Rewrite and Original and in headful Chrome
and bundled Chromium for both interfaces (six cases), including browser resource
proof before input and after re-entry, actual trusted interaction, covered-target
rejection and byte-exact saved response. The vendor sandboxed `localStorage`
error remains visible in logs. Fresh complete publication CI, the full headed
Controller flow, ItemBuilder visual supplied-state restoration, all eight full
Original-UI rows and broader production acceptance remain separate requirements.

The actual Original Controller completeness cases 24 and 25 also pass in an
owned isolated protected SQLite/headful Chrome sequence. Passive event evidence
shows trusted radio input/change and a durably saved `VALUE_CHANGED` answer.
This does not explain or close the reproduced failure in the longer sequence;
its separately traced repetition retains the unchanged `.check()` assertion.

### Native runtime parsing boundary (2026-10-07)

The final exact-rebind full-flow repetition passes the first ItemBuilder browser
resource marker, then rejects participant re-entry at the native compatibility
adapter assertion (`chromium-ib-runtime.mjs:125`). It does not reach the later
Original Controller radio failure from the preceding run. This new negative
evidence is retained, and complete-flow acceptance is still open.

The native driver now explicitly observes `document.readyState` until the exact
authorized runtime finishes parsing (`interactive` or `complete`) before checking
its required compatibility script. An execution context alone is not parsed DOM
evidence. Each readiness read retains the same Session/capability, Frame, loader,
unique context and connected Player checks, with the existing bounded deadline
and disposal. A parsed document without its adapter still fails immediately; the
adapter is neither added nor made optional. A regression proves delayed parsing
and rejection of a genuinely missing parsed adapter. All 398 unit/frontend checks
and typecheck pass. Owned protected SQLite/immutable production/headful Chrome
and bundled Chromium pass both interfaces (four cases), including the exact
resource-loader rebind, trusted inputs and byte-exact saved response after
re-entry. A new whole-flow repetition remains separate from these focused passes,
initial successful resource loads and fresh complete publication CI.

### Bound ItemBuilder browser resource reload proof (2026-10-07)

The long-sequence ItemBuilder resource wait now uses an explicit additional
reload of the already authorized, visibly loaded native runtime.
Independent owned opaque-frame fixtures show why merely enabling Network after
`frameattached`, page-level raw auto-attachment or browser-level auto-attachment
does not reliably capture its initial Document/Script responses. Those rejected
observation strategies are retained; no browser-debug listener, protocol socket,
test-library patch, vendor alteration or security flag is published.

The actual browser reload starts only after Session/capability, current origin,
direct Player parent, pinned runtime, opaque origins and unique execution
contexts pass the existing native binding. Before `location.reload`, its own CDP
session enables Network. The resource gate requires both the exact runtime HTML
and `9.9.0/main.220e1b93.js`, HTTP 200, the correct Document/Script types, exact
content types and no frame-blocking header. Both must belong to that bound frame
and one new loader, and both must emit `Network.loadingFinished`. Foreign frames,
Sessions, origins, capabilities, old/mixed loaders, other resources, wrong types,
bad headers, failed/incomplete transfers and expired commands cannot pass.
Observation/listeners are bounded and cleaned up. The old driver deliberately
becomes stale; a fresh authorized binding must prove the new visible controls
and exact `CheckBoxA` label. No response is fetched or injected by the helper.

Protected SQLite/immutable production/headful Chrome and bundled Chromium pass
both interfaces (four cases), with completed browser resource loads before real
trusted input and after actual participant re-entry, followed by byte-exact
durable response checks. The cache policy is unchanged; resource evidence retains
cache/ServiceWorker flags rather than claiming every Script used a new wire
transfer. All 397 unit/frontend checks and typecheck pass. The longer owned
protected SQLite/immutable production/headful Chrome flow passes both new
ItemBuilder resource markers and the following Aspect, original sample package,
Booklet policy and optional Original Player navigation/surface sections. It then
stops at `completeOriginalControllerUnit` (`smoke-ui.mjs:18767`): the actual
`TestController-radio1-Aufg1` check reports that the click did not change state.
That separately retained failure is not diagnosed or weakened here; full group
deletion is not reached. The run explicitly skips only offline app-shell
acceptance, which remains covered independently. The entire longer flow, fresh
complete remote CI, eight complete Original-UI rows, visual
ItemBuilder supplied-state restoration and broader production acceptance remain
independent gates. The sandboxed vendor `localStorage` error is still recorded,
not suppressed. Evidence is retained in ignored
`.data/ib-resource-acceptance-20261007.*`.

### Trusted ItemBuilder input with exact native frame binding (2026-10-07)

The focused headful ItemBuilder failure is now isolated from the application:
an owned, minimal nested iframe reproduces Playwright's missing opaque-srcdoc
frame inventory without Testcenter or vendor code. Native browser documents
still load. Earlier actual mouse diagnostics and visible Player crops show the
checkbox toggling with trusted input events. Merely scrolling, upgrading a
temporary Playwright package or changing test-library initialization is not the
published solution; no browser security flag, sandbox, Player, vendor bytes or
production application implementation is changed.

The focused smoke instead uses public Chromium CDP DOM reads bound to the
actual Player element, its direct `ib-runtime-host` child, current API origin,
exact selected participant Session, one resource capability, pinned runtime
path, loader and unique execution contexts. Wrong/ambiguous frames, replaced
contexts, a detached Player and expired/late attachment fail closed. Both
documents must retain opaque `null` origins and the existing compatibility
adapter. HTML and all controls must be visibly laid out; exact checkbox/text
counts, `CheckBoxA`, `Next Task` and `Cancel Task` remain required. Mouse points
include both iframe borders and must hit the correct unobstructed surfaces
inside the viewport. The old programmatic DOM click/focus is replaced by real
browser mouse and keyboard input, independently checked for trusted checkbox
and text input events. No data or response is injected.

Owned protected SQLite/immutable production/headful Chrome and bundled Chromium
pass both interfaces (four cases), including actual rejection of a foreign
Session and an intentionally covered checkbox without changing its value.
Normal input persists both variables and interaction scores with the unchanged
`iqb-standard@1.4`, `VarA` and interaction-count assertions. Runtime reload
retains the saved response byte-exact and sends no operator credential through
participant browser requests. Original intentionally hides its API-version
diagnostic: its exact handshake text is checked while the actual Player and
controls must still be visible. The first strengthened wrapper exposes that
old visible-diagnostic assertion; its failure is retained, not an application
fix. Both interface cases now run in mandatory quick CI on separate fixtures.

Nine helper regressions and all 390 unit/frontend checks pass, as does typecheck.
Logs, screenshots, traces, the independent reproduction, rejected diagnostic
patch and initial wrapper failure are retained in ignored
`.data/ib-browser-acceptance-20261007.*`. This supersedes only the focused
iframe/input gate failure. The separate long-sequence browser resource-response
wait remains unchanged and open, as do fresh complete publication CI, all eight
full Original-UI rows and broader production acceptance. The vendor's sandboxed
`localStorage` page error remains visible in logs; it is not suppressed or
declared repaired. Supplied-state visual restoration remains an explicit
upstream ItemBuilder feasibility-snapshot limitation.

### Group-deletion fixture scope correction (2026-10-07)

The full browser flow no longer expects its separately created monitor-command
Run to be removed with the original participant group. Immediately before the
confirmed deletion, authorized group/session details capture every selected
Run, including historical and zero-answer Runs. Independent group counts detect
an incomplete snapshot; fixtures fail closed at their Session/log read limits.
The actual DELETE must report exactly those Run IDs and matching Run, response,
review and log counts. Group-only reports and every selected Session detail
prove removal without the former unrelated-Run filter. The unchanged mandatory
group-card DOM removal and activity-event assertions remain in place.

The unselected monitor-command group is captured independently, with its exact
Run and saved answer, then compared after deletion: all Runs, answer bytes,
reviews, logs and group counts must remain identical. Five new helper
regressions cover historical/empty Runs, incorrect deletion IDs/counts,
incomplete/foreign inventories, vacuous filtered reads and mutated retained
answers/reviews/logs. They run in the normal unit/frontend command.

All 381 unit/frontend checks and typecheck pass. Owned protected SQLite and
native PostgreSQL/immutable production/headful Chrome workflows use the same
assertions in both interfaces (four successful cases):
two selected Runs (one without answers) are removed through the actual verified
UI confirmation, the other group remains visible and byte-exact, and a stale
participant save returns HTTP 401 without recreating results. No application,
authorization, persistence or Player behavior is changed. The longer owned
protected SQLite/headful flow passes the preceding entry, offline recovery,
Verona, StarS, Speedtest and other Player stages, but stops in the ItemBuilder
stage at its unchanged runtime-script response wait (`smoke-ui.mjs:16981`),
before reaching the nested-frame visibility assertion or group deletion. This
is distinct from the focused headed iframe-visibility failure already recorded
below and does not establish complete-flow acceptance. The published `3cc7eff7` native
PostgreSQL UI job also reproduces the original wrong-Run assertion; its log is
separate from the corrected local fixture. Complete fresh publication CI remains
an independent gate. This correction closes no complete Original-UI acceptance
row and does not prove in-flight/multi-process deletion atomicity. Logs,
screenshots, traces, isolated fixtures and the initial PostgreSQL wrapper's
incorrect screenshot-selector failure are retained under ignored
`.data/group-results-scope-20261007.*`. PostgreSQL readiness reports the actual
native store; its disposable localhost container is removed after verification.

### Secure-context protected entry (2026-10-07)

The shared proof-of-work service now rejects a required administrator,
participant or second-code challenge outside a browser secure context before
sending credentials or creating a challenge. When configuration is not yet
cached, only its public GET is permitted before this rejection. Existing scopes,
server cryptography and session authorization remain unchanged; inactive scopes
and secure localhost remain usable.

Both interfaces display the current Original's German HTTPS/operator notice.
Original name entry advances locally to the disabled password step without
probing credentials. Second-code-only protection still allows the preceding
name login, then disables text-field/keypad input, login and start actions.
Direct form submits and Enter cannot bypass the shared gate. The adapted alert
retains its Source 24px non-shrinking error icon, including on narrow screens.

All 376 unit/frontend checks, typecheck and the unchanged 469.82kB production
build pass. Owned SQLite/immutable production/headful Chrome verifies active
and inactive protection in both interfaces, all three themes, administrator
desktop/mobile states, participant name/password behavior, both code input
types, and real secure-localhost sessions with 24 administrator and 14
participant challenges. Browser security flags are not mocked: one explicit
non-localhost HTTP hostname resolves only to the owned localhost test API.
The old-browser warning layout fixture now pins its intended old user agent
instead of assuming the installed Chrome is unsupported. Protected participant
and second-code variants are included in mandatory quick CI. Logs/screenshots
are retained under ignored `.data/secure-login-20261007.*`.

The preceding `7d17d590` push/PR CI has actual failed UI jobs, not only pending
checks. The shared new group-deletion assertion at `smoke-ui.mjs:25676` expects
`pausedTestRunId` in the deleted original group, although the earlier monitor
flow reassigns that variable to a separately created `-monitor-command` group.
This test-scope error must be corrected against the actual selected group's
Runs; removing the original DOM/backend assertions is not an acceptance fix.
One separate PR review job fails while Ubuntu cannot install browser packages,
before application tests. These failures, the ItemBuilder/headful gate, fresh
complete publication CI, all eight full Original-UI rows, the newly audited
Unit-short-label/toolbar-color delta and broader production acceptance remain
open. This publication is neither 100% parity nor merge acceptance.

### Native group-result deletion acceptance (2026-10-07)

The `78bfde62` publication's native PostgreSQL UI jobs pass in both the
[push run](https://github.com/jurei733/testcenter-rewrite/actions/runs/37668275135/job/112953699202)
and the [PR run](https://github.com/jurei733/testcenter-rewrite/actions/runs/37668279717/job/112953541622).
The PR's complete UI sequence also passes, while other jobs are still live at
this observation. These results supersede the preceding failure observation,
but do not explain its intermittent group-card timeout or establish globally
green CI. No application deletion, authorization or Player implementation was
changed to obtain them.

An owned native PostgreSQL/immutable production/headful Chrome workflow now
independently verifies both interfaces: an exact saved Unicode answer appears
in the group inventory, real confirmed deletion reports its removed Run and
response, the backend inventory becomes empty, and the actual group card is
removed. A later participant save on that deleted Run returns the existing
HTTP 401 `participant_session_invalid` authorization denial without recreating
results. The test uses an ephemeral, localhost-only PostgreSQL container and
never touches the private MaP database.

The API regression now has a separate scenario on the suite's actual configured
Memory/File/SQLite/PostgreSQL store. The older comprehensive demo-bootstrap
scenario intentionally forces Memory even within a native PostgreSQL test job;
its result must not be counted as native deletion proof. The new scenario
creates two groups with real answers, reviews and logs, deletes only one,
checks all three deleted-group reports plus the group inventory, rejects a
late save, and verifies the other group's exact answer and review survive.

All 164 API tests pass on each of Memory, File and SQLite, along with all 220
native PostgreSQL API/presence/assignment tests and all 358 unit/frontend checks.
The first full native run exhausted
the deliberately bounded 256 MiB disposable database filesystem and terminated
with `pg_wal` ENOSPC; this was not an application assertion fix. A fresh owned
2 GiB database completes the unchanged full suite. Browser screenshots/traces,
test logs and that initial capacity failure are retained under ignored
`.data/group-results-native-20261007.*`.

The full browser gate now checks the actual DELETE counts and exact removed
Run, then the backend inventory independently of its unchanged mandatory DOM
removal assertion. This distinguishes incomplete backend deletion from stale
rendering if the earlier timeout recurs; it is not a substitute assertion.
Sequential denial does not prove an in-flight read/write versus deletion race
or multi-process atomicity. The ItemBuilder/headful failure, complete fresh
publication CI, all eight Original-UI rows and production acceptance stay open.

### Protected ItemBuilder failure evidence (2026-10-07)

Publication `428f1a68` has advanced to 32 successful push-CI jobs, but its native
PostgreSQL UI job fails the post-deletion Result Group removal assertion at
`smoke-ui.mjs:25687`. The DELETE and follow-up reads return 200; the group card
remains visible. This is separate from the locally retained headful ItemBuilder
failure. Two other push jobs are still live at this observation; this is not
complete green CI or merge acceptance.

The owned protected SQLite/immutable production ItemBuilder smoke repeatedly
reproduces its strict nested-frame wait failure in both Chrome and bundled
Chromium. Actual protected HTTP probes return the expected runtime HTML and
JavaScript with both hash-pinned compatibility adapters. Native Chromium frame
inspection finds the missing-from-Playwright nested runtime, its adapter, two
inputs and nonzero visible control geometry. That does not establish rendered
or interactive acceptance. Neither scrolling the outer Player into view nor a
discarded diagnostic-only test-library change resolves the existing assertion;
no runtime, sandbox, production frontend or raw fixture bytes were changed.

The focused smoke now supports an immutable frontend root, real operator sign-in
when that guard is enabled, selected browser channel and an explicit headful
mode. It retains owned screenshots/traces plus bounded, read-only native frame
diagnostics on failure, redacts resource capabilities and credentials, and never
prints participant input values. Diagnostic errors, deadlines and late session
attachment cannot replace the original test failure. Five helper regressions
and all 358 unit/frontend checks pass. Every original nested-frame, control,
interaction-score and byte-exact durable-reload assertion remains mandatory;
the local ItemBuilder cause and PostgreSQL Result Group failure remain open.
This diagnostic implementation closes no complete Original-UI matrix row or
production-compatibility requirement.

### Router-synchronized participant re-entry (2026-10-07)

Publication `529ca629` passes 20 jobs but fails 15 UI jobs in its completed
push/PR CI runs. They now reach the shared prevented-Back assertion at
`smoke-ui.mjs:11808`: native `history.replaceState` had updated the browser's
Run-bound address without updating Angular Router's restoration URL. Cancelling
Back restored the earlier login address without its Session ID, Run ID or exact
assignment. An owned SQLite/immutable production browser reproduces that loss;
it is an application defect, not a reason to relax the URL assertion.

Successful launch/resume now awaits Router replacement of the canonical entry
URL. Route reuse keeps the current Player alive, while the Router retains the
same authorized Session/Run/assignment for cancellation. Explicit `ui=original`
or `ui=rewrite` survives replacement; passwords and arbitrary entry parameters
are not copied. Both reload actions wait for successful synchronization and do
not reload a stale address when navigation is rejected. Late proof-of-work,
launch responses and refresh completions cannot take over a departed view.

All 38 actual-entry-method checks and all 353 unit/frontend checks pass, as do
typecheck and the unchanged 469.82kB production build below its 470kB hard limit.
The mandatory A/B variant gate proves prevented Back and Forward retain the
exact URL, selected Run and unsaved Unicode draft, followed by an actual visible
reload control and durable saved-answer restoration in both interface modes.
Its raw-text extension intentionally uses the shared fallback Player; this is
not proof of Original Verona toolbar rendering. The existing six non-saving
Demo/Review/Simulation reload cases remain green and retain fresh code/timer
state on the same Run.

The unchanged longer protected SQLite/headful Chrome flow passes through
Simulation reset, multi-Unit offline/background-sync queue removal and the
previously failing exact prevented-Back assertion with the official Verona 3
Player. That local run excludes offline app-shell startup and stops at
`participant-verona-3-player`; complete fresh publication CI, all eight full
Original-UI comparisons and broader production acceptance remain independent
open gates. Evidence is retained under ignored `.data/run-navigation-20261007.*`.

### Non-saving Run-bound re-entry reset (2026-10-07)

Publication `09942c4c` passes its native PostgreSQL job with 219 tests, including
the actual multi-Booklet/execution-mode API cases, but is not globally green.
All fifteen failed UI jobs in its completed push run fail at the shared Simulation reload assertion
(`smoke-ui.mjs:10706`), before reaching their named Review/Monitor checks:
`currentUnitKey` remains active instead of returning to its code gate.
The new automatic Run-bound address reaches the existing read-only entry path,
which preserved every existing Run without invoking the non-saving entry reset.
An immutable production/owned SQLite browser reproduces that exact failure.

Actual entry now reads the authorized selected Run first, then invokes the
existing resume/reset use case only for an unfinished, unlocked non-saving Run
not paused by the monitor. The refresh's server-authorized assignment selects
the reset; stale browser/URL Booklet values do not choose a sibling. Saving
Runs, completed Runs, locks and monitor pauses remain read-only. Current-state
reads, asset preload and ordinary polling themselves still never perform this
reset. No persistence, timer, authorization or simulation assertion is weakened.

Fifteen actual-entry-method regressions cover all three non-saving modes with
Run-bound and legacy links, saving/terminal/monitor states, stale view completion,
missing Runs and denied explicit IDs. Six cases fail before the application fix;
all fifteen pass after it, together with all 330 unit/frontend tests, typecheck
and the unchanged 469.82kB production build. Owned protected SQLite/headful Chrome
passes real login, code unlock, transient answer and normal hard reload for
Demo/Review/Simulation in both interfaces, retaining the exact Run ID while
clearing the transient answer, unlocks and timer. The real A/B saving workflow
also remains green in both interfaces. These six entry paths are now part of
the existing mandatory quick-CI variant browser gate.

The unchanged longer shared browser flow also passes through the failed
Simulation assertion, custom/merged leave confirmation, Original Verona surface
and multi-Unit offline/background-sync outbox removal on owned protected SQLite
and the immutable production build. Its local run explicitly excludes offline
app-shell startup and stops at `participant-original-verona-player`; it is not a
complete UI/Review/Monitor CI or a production deployment. Fresh complete
publication CI, all eight full Original-UI comparisons and broader production
acceptance remain open. Evidence is retained under ignored
`.data/nonsaving-entry-20261007.*`.

### Exact unfinished-Booklet launch and resume (2026-10-07)

The controller now resolves and authorizes the requested assignment before
selecting an existing Run. A different unfinished Booklet or preset variant no
longer causes the session-wide HTTP 409. Both new and existing `resumeSession`
entries use this same resolution; existing Run mutations re-read the selected
Run under its mutation queue. Completed and locked assignments remain denied,
and monitor-paused Runs are returned paused before any non-saving reset.

New Runs include their initial timer in the atomic reservation candidate. Losing
starts never persist a fresh candidate over the winner or log another initial
controller/timer event. Starting another assignment does not implicitly pause,
complete or cancel its sibling; the actual Starter return retains its existing
leave/time/completeness and termination-lock behavior. Completion keeps a session
open for other unfinished assignments, including locked ones, without presenting
a locked-only remainder as resumable. Successful participant launch/resume also
updates the browser address to the selected Run and exact assignment, so a hard
reload cannot return to the previously selected Booklet.

The actual HTTP suites reproduce two 409 failures before the change, then pass
second unfinished launches, preset isolation, exact Unicode answers, twelve
simultaneous starts with one controller/timer log, independent same-named timed
blocks, preserved cancelled timers, unauthorized assignments, monitor pause/lock,
locked-only remainder and completed-assignment denial. All 163 API tests pass
in each of Memory, File and SQLite, together with all 315 unit/frontend tests,
typecheck and the unchanged 469.82kB production build.

The mandatory variant browser gate no longer seeds a second Run in storage. Real
protected SQLite/headful Chrome passes in both interfaces: A answer/guarded
Starter return, B launch/answer, exact A/B resume and hard reload, run-bound URLs,
scoped live acknowledgements, other-Run background saves, monitor pause/resume,
and completing B without closing or replacing A. Traces/screenshots use owned
fixtures only. Evidence is ignored under `.data/multi-booklet-workflow-20261007.*`.

Native PostgreSQL acceptance of this controller change and complete publication
CI remain pending, as do the broader policy/production corpus and all eight full
Original-UI rows. The foundation publication `3030296d` separately passed its
native PostgreSQL job with 219 tests (including its new reservation checks), but
its `ui-ops` job failed the pending-confirmation secret-input assertion at
`smoke-deletion-confirmation.mjs:154`. That failure and the previous outbox timeout
remain independent, unweakened CI issues. This is not a 100% or merge-ready claim.

### Atomic participant-assignment reservation foundation (2026-10-07)

The repository contract now reserves or reuses a Run for the exact participant
session, release and Booklet assignment atomically. It retains existing answer
bytes, status, locks and timers, including completed and monitor-paused Runs;
lifecycle authorization remains the application controller's responsibility.
Memory makes the decision without yielding, File uses its existing single-writer
mutation queue, SQLite uses an immediate transaction, and PostgreSQL locks the
parent session through the same transaction client. Insert-only writes prevent
a conflicting Run ID from overwriting another session or assignment.

Thirty actual Memory/File/SQLite reservation checks pass, including simultaneous
candidates, separate preset variants, durable reopen, invalid-scope rollback,
cross-session ID collisions and four independent SQLite workers. All 315 unit/
frontend checks, typecheck and the full 163-test API integration suite in each
of Memory, File and SQLite pass. Native PostgreSQL reservation checks are wired
into its CI runner; they have not been run locally. File continues to have a
single-writer contract, not a new cross-process locking guarantee.

At foundation publication `3030296d`, `launch` and `resumeSession` still rejected
a different unfinished assignment. The subsequent controller and browser work
above integrates that prerequisite; the foundation itself was not evidence of
a complete multi-Booklet feature. Its native PostgreSQL CI job now passes,
including reservation checks, without proving the subsequent controller change.

The published `03e660ae` full protected SQLite production browser flow also
finished successfully. Its push CI separately caught an outbox-removal timeout
at `smoke-ui.mjs:11508` in `participant-multi-unit-background-sync`, despite the
server already receiving the answers. The root cause is not established, and
the assertion has not been weakened. Neither this local reservation foundation
nor a passing full browser job makes that publication globally CI-green.

### Workspace and Content operator re-entry links (2026-10-07)

The third immutable protected SQLite flow passes the generated-entry and Runtime
session-link assertions, then fails the exact Study Monitor Group Detail link at
`smoke-ui.mjs:24344`. This is a confirmed application omission, not another obsolete
expected URL: Workspace cards know the represented Run but omit its ID from the
Participant link. The same omission exists on Content activation blockers and
release Run cards. Group session cards also prefer the first roster Booklet over
the represented latest Run, which can point at the wrong assignment variant.

All eight Workspace link projections and both Run-specific Content projections
now include the Run actually represented by their card. Complete Run records use
their exact preset assignment; participant Unit rows resolve it from their own
Run ID. Group session cards prefer that latest Run's assignment/Booklet before
the roster fallback. Historical activity links use a Run subject's ID, or an
explicit Run ID in another event's details, never a chronological Run inferred
from the current session. Session-only cards and sessions without a Run retain
their legitimate fallback. No API authorization, answer, status or launch guard
is changed.

Thirteen regressions execute the actual facade getters/helpers, including two
preset variants in one session, historical subject/detail disagreement, missing
Run/session data, fallback links and credential exclusion. Ten fail before the
application change; all thirteen pass afterward. All 165 core, 12 presence and
108 frontend tests, typecheck and the 469.82kB production build pass. The initial
450kB warning remains below the unchanged 470kB hard budget.

An owned protected SQLite/headful Chrome check passes in both interfaces: real
operator/participant login and generated entry, exact Group/Participant/Booklet/
Unit detail links, actual link opening, exact answer restoration after hard
reload, and Content release Run links. Both participants' opaque answers and
running status stay unchanged. The first focused attempt reached successful
monitor re-entry/reload, but did not explicitly load the Content release detail;
that test-only setup omission is retained separately. The corrected attempt uses
the actual `Select + Load` action. Evidence is ignored under
`.data/operator-run-links-20261007.*`.

The complete protected SQLite flow finished successfully against an immutable
copy of this production build, with the offline App-Shell axis explicitly
excluded. Fresh complete remote CI, the Memory/headful ItemBuilder failure, the
multi-Booklet P0 and complete Original-UI acceptance remain separate open gates;
these checks do not prove 100% parity or merge readiness.

### Generated entry and selected-run re-entry acceptance (2026-10-07)

The `a88f166f` publication passes the selected-Run monitor reconnect gate, but
its completed push CI has 21 successful and fourteen failed jobs. All fourteen
fail at the same operator session-card assertion
(`smoke-ui.mjs:21293`), including PostgreSQL UI. That assertion still expects
the obsolete session-only URL, whereas the application now correctly includes
the exact Run ID. The expected operator link now takes its Run ID from the
authenticated filtered session response; every later detail/monitor assertion
keeps the same exact URL, rather than dropping Run selection from production.

An immutable local full-browser run also exposed a race in the generated-entry
popup check: successful login removes the transient input fields. The browser
gate now captures the actual launch request for the exact tenant, workspace,
login, group and Booklet, requires its successful authenticated identity and
Run, and matches those exact IDs against the rendered running test and its
complete re-entry URL. No application behavior, authorization, response bytes,
deadline or monitor guard is changed.

A separate owned protected SQLite/headful browser comparison, in both
interfaces, confirms that the published application already launches a new
login despite preselected fields plus a cached older session/Run. The previous
answer stays byte-exact and the older Run stays running; the hypothesized app
selection fix was therefore discarded, not presented as a demonstrated bug.
Exact preset assignment/resumption, hard reload, live scope acknowledgement,
monitor pause/resume and background-answer isolation also pass in both
interfaces. All 165 core, 12 presence and 95 frontend tests pass. The first
immutable protected SQLite flow then fails an immediate Player geometry read;
its retained failure screenshot already shows the full-height Original layout.
That gate now waits for the same height/top-position invariant, with its
existing 15-second settling deadline, before sampling and asserting it. The
complete SQLite flow was repeated; its later Group Detail failure is tracked
above. The separate immutable Memory/headful
Chrome flow fails the ItemBuilder runtime-download wait at `smoke-ui.mjs:16979`
with a blank Player frame, despite the displayed correct IB participant/Run.
The same failure occurred earlier; it is not explained away by the previously
overlapping build or by successful isolated IB runs. The adapter/browser cause
and full-sequence acceptance remain open. Fresh publication CI and full
Original-UI acceptance remain independent proof.
The second full SQLite run passes the unchanged Player geometry invariant and
reaches the generated popup, then fails a newly added test-only assumption that
`ParticipantSession` exposes scope keys. Its actual contract exposes internal
IDs; the gate now checks those IDs against the authenticated Workspace overview.
That failed attempt is retained and is not application-regression evidence.
A focused protected SQLite/headful check then passes the actual operator
handoff in both interfaces: load the saved roster, generate its links, use the
new login's link, open its real popup, compare the authenticated scope/Run and
refresh the operator session card. Both surfaces expose the same exact
Run-bound re-entry URL and retain the older Run's exact answer and status.
Evidence is retained in ignored `.data/entry-link-scope-20261007.*`.

### Run-bound browser fault boundaries (2026-10-07)

Publication `5e42a17d` finished with 19 successful and 16 failed push-CI jobs
(`37278503078`). All failures occur at two shared harness boundaries: fifteen
jobs time out before the Verona resource because the held LAZY preload matcher
requires the obsolete URL without `testRunId`; the monitor-live job does not abort
the actual selected-Run stream and never observes the requested reconnect.
These failures are not a globally green publication or proven deployment.

The harness now parses query parameters without depending on their order and
requires an owned origin, the participant endpoint and one nonempty Run ID.
Reconnect interception additionally binds the exact session and Run. The held
LAZY request is checked against the actually rendered session/Run before it is
released; the real response must return that same scope. Unit regressions reject
foreign origins/sessions/runs, ordinary state reads, missing/duplicate parameters
and acknowledgement routes. No application algorithm, response, retry deadline,
LAZY loading assertion or authorization guard is changed. The published monitor
test reproduces its CI timeout locally; the corrected real-browser monitor and
shared flow through `participant-verona-loading` pass. The monitor and exact
variant/run-selection browser checks also pass in headless CI mode. All 165 core,
12 presence and 95 frontend tests, typecheck and a 469.82kB production build pass.
The first larger local run subsequently times out waiting for the IB runtime;
that run and another navigation timeout overlap a frontend rebuild. They are
retained as failures, not a clean full-build acceptance or an asserted cause.
The complete flow is being repeated against an immutable frontend; publication
CI and PostgreSQL remain independent gates until they finish.

### Run-bound state, assets, links and live updates

Original `TestController::get` addresses the selected test by its explicit ID;
the Rewrite's current-state endpoint previously ignored a requested Run ID and
returned the run with the latest `updatedAt`. Current-state and SSE now accept
an optional `testRunId`, validate ownership against the authenticated session,
tenant and workspace, and read that exact run. Unknown/foreign IDs return the
same HTTP 404; an explicit empty ID fails rather than falling back. Reading a
completed or monitor-paused run does not resume/reset it. A completed selected
run cannot open a live stream for an unrelated running run.

Participant state and asset-preload requests bind the selected ID. Live clients
reconnect when the selected Run changes, reject another run's frames before
acknowledging them, and ignore late headers from a replaced generation.
Participant/monitor/detail re-entry links now carry the exact Run ID; participant
links also preserve the preset assignment key. The URL, not another tab's
persisted runtime, owns explicit re-entry selection. Historical session-only
links and unselected API readers retain their chronological fallback. No schema,
saved answer, lifecycle guard or participant credential was changed.

The API regression fails before the change with the wrong Run ID; the preceding
frontend fails the new real-link assertion. All 163 API tests pass in each of
memory, File and SQLite, plus 165 core, 12 presence and 91 frontend tests. Real
protected SQLite/browser flows pass in both interfaces with frozen production
and development frontends, including actual generated links, hard reload,
scoped live acknowledgement, monitor pause/resume and independent background
answer saves. Production also passes headlessly. Its mandatory variant smoke
seeds the second open Run through the owned repository: this proves selection
isolation, not the still-blocked second starter launch. The preceding shared
browser flow through completed session re-entry/clear and all 48 production
starter states also pass. Production is 469.82kB under the unchanged 470kB limit.
Evidence is retained in ignored `.data/run-selection-20261005.*`; PostgreSQL and
complete publication CI remain independent proof.

### Exact preset-variant re-entry

Returning a preset Booklet variant to the starter and selecting that same
assignment previously failed with HTTP 409: `resumeSession` compared its
assignment key only with the source Booklet key. It now also recognizes the
existing run's exact `bookletAssignmentKey`, consistently with `launch`.
Resumption preserves the run ID, preset/adaptive states and exact opaque answer
bytes. Other assignments are not aliased onto that run; the broader
multi-Booklet conflict below remains open. No lifecycle, authorization,
monitor-pause, lock, timer or non-saving-mode guards were removed.

The regression failed before the change and passes afterwards. All 163 API
tests pass independently in memory, File and SQLite with the suite's correct
non-demo bootstrap configuration. Real protected SQLite/browser flows pass in
both Rewrite and Original with production and development frontends, and in
headless production CI mode: participant login, draft entry, confirmed return
to starter, exact-assignment resumption and authenticated session-link re-entry
after a hard reload. The workspace-only login URL is not a session re-entry
link. `smoke:ui:participant-variant:built` is mandatory in quick browser CI.
Evidence is retained in ignored `.data/variant-reentry-20261005.*`.
PostgreSQL and publication CI remain separate verification boundaries.

### Source-rendered participant starter verification

The optional Original starter now follows the pinned 19.0 viewport scrolling,
intrinsic 684px intro/card width, typography, margins, Material controls and
completed/Review appearance. Its scroll action advances the actual container
by 300px, including keyboard activation; the account control remains correctly
centered below/at/above the 600px breakpoint and does not inherit Native hover
movement. Source narrow-screen clipping is retained only in the optional
Original interface; Rewrite remains available independently.

All 48 equal-fixture Source comparisons passed in each final production and
development build (three themes, four viewports, fresh/mixed/long/Review states).
The reference is the unmodified `c35cff81` frontend with a bounded API fixture,
not its backend; every Rewrite fixture uses an owned protected API/SQLite.
Text, geometry and measured styles match. Raw pixels are identical in 33/48
production and 29/48 development pairs; remaining differences reach 7,733 pixels
and 67/255 channel units. Full pixel identity and a complete UI row stay open.

The new mandatory quick-CI starter gate passes all 48 configurations in both
builds and tests actual participant login, keyboard scrolling, account hover,
pending duplicate rejection, exact saved answers and participant-authenticated
empty Review CSV export. The existing login regression plus all 165 core,
12 presence and 83 frontend/preflight tests passed. That layout build was 469.61kB
under the unchanged 470kB limit. Evidence is retained in ignored
`.data/original-starter-reference-20261005.*`; publication CI remains independent.
The functional multi-Booklet gap below was found by this verification and is
not covered by the mixed-state rendering seed order.

### Reproduced multi-Booklet starter gap (P0; implemented, CI acceptance pending)

Original `c35cff81` `TestController::put` resolves/creates a test by the exact
person and requested Booklet name; `TestDAO::getTestByPerson` does not reject
it merely because another Booklet remains unfinished. The earlier Rewrite
selected any open session run in both `launch` and `resumeSession` and rejected
a different Booklet with `participant_session_open_run_booklet_conflict`.
An owned authorized SQLite fixture reproduced that HTTP 409 even after the
first run returned to the starter. The same upstream lookup behavior was
reverified at current `a570587f` on 2026-10-07.
The explicit run-bound selection prerequisite above is now implemented and
tested independently of response chronology. Legacy session-only readers still
use an `updatedAt` fallback. The exact controller workflow above now passes
locally without the launch conflict, with atomic reservation, independent
answers/timers and real Starter launches; native PostgreSQL and complete
publication CI acceptance of that controller change remain pending.

The required acceptance covers starting a second assigned Booklet while the first
is safely left/paused, re-entering each exact run with independent answers,
timers and restrictions, correct active-run selection after background saves,
assignment variants, monitor pauses/locks and concurrent same-assignment
launches across all stores. Active leave/time/completeness guards must remain
enforced; unauthorized or completed/locked Booklets must not become launchable.
The layout fixture can render a completed second Booklet plus an unfinished
first by completing the second before starting the first; that rendered
fixture does not prove the blocked workflow above.

### STARS partial-delivery CI boundary

The first durable-presence publication (`a095936b`, push run `37270016809`)
finished with 20 successful and 15 failed jobs. PostgreSQL integration passed
all 179 tests, but browser jobs failed at the same strict partial-delivery
recovery gate. This publication is not globally CI-green.

An owned SQLite/browser reproduction confirmed that all 28 exact STARS answers
were saved: the page-only fault route let the real background worker bypass
the supposed seven-Unit delivery boundary. The test now intercepts both page
and worker network owners at context scope. After the hard reload it separately
asserts that only the permitted seven answers reached the server, retains the
strict 21-entry undelivered queue/content checks, and proves all 28 answers
reach durable storage once the boundary is lifted. No response algorithm,
timeout, expected queue count or private tryout data was changed. The focused
stop point is `participant-original-stars-mid-drain-hard-reload`.

The real shared STARS steps passed headfully on owned SQLite in both frozen
production and development frontends, including foreground/background recovery,
parallel-run isolation, whole-browser process crash and the corrected hard
reload boundary. Development also passed the unchanged 200-entry capacity and
manual-retry assertions. All 83 frontend/preflight tests remain green. Evidence
is retained in ignored `.data/stars-network-boundary-20261005`. The complete
preceding production flow through the official STARS family subsequently
passed on an owned memory repository. Publication `c676e5e5` also passed the
full GitHub browser flow and PostgreSQL UI gate. Its push run `37271624443`
subsequently completed successfully with all 35 jobs green. This is evidence
for that exact publication, not automatic proof for later commits.

### Durable participant connection presence

The Source `c35cff81` broadcaster's two 30-second heartbeat rounds and its
last-connected-token rule are adapted to the shared participant SSE channel.
Registration is pending until an actual received, correctly scoped frame is
acknowledged with the existing participant bearer credential. Only that
acknowledgement renews the 60-second lease; server writes cannot do so. The last
confirmed socket's close or expiry records `CONNECTION=LOST` exactly once;
another confirmed tab prevents false loss. An authenticated current-state read
restores `POLLING`, while reconnection restores `WEBSOCKET`. Unknown,
expired and foreign-run acknowledgements cannot revive a connection, and
duplicate registrations cannot extend or demote a confirmed lease. Finished
runs reject new streams with an explicit conflict rather than HTTP 500.

Presence and the corresponding log commit atomically in every repository.
SQLite uses its writer transaction; PostgreSQL locks the existing parent run,
including the first registration when no presence row exists. Durable leases
survive a new repository/process; file storage remains single-process. Closed,
expired and completed sessions clear leases without resetting log counters.
Transitions do not modify answers, status or timers, and respect modes that do
not save response logs. Source server logs preserve client epoch `0` and exact
`"CONNECTION" : LOST` / `"CONNECTION" : POLLING` export text; server chronology
is retained independently. SQLite migration 58 and PostgreSQL migration 52 are
additive. After publication, the private runtime was refreshed only after an
integrity-checked backup: schema 58 retained the running MaP session and its
exact saved-answer hash; no session or response reset was performed.

Local verification passed 165 core, 12 cross-repository presence and 83
frontend/preflight tests. Full API suites passed 163 tests each with memory,
file and SQLite; the subsequent finished-stream conflict also passed its
focused API gate and a fresh complete memory run. Production/development
headful Chromium passed both interfaces at 1280/390 pixels: real participant
login, received-frame acknowledgement with the same bearer, two-tab isolation,
last-tab close and visible lost monitor state, Original CSV epoch/text, real
polling restoration, same-run reconnection and byte-identical saved answers.
A real open SSE socket without renewed acknowledgements remained live at 55
seconds and expired after 60.193/61.042 seconds. No page errors remained.
An earlier development run timed out during re-entry; its unhandled test-wait
promise was corrected to retain failure diagnostics, and the serial rerun
passed without increasing the deadline or suppressing errors. An earlier
full memory run aborted without a complete error report; subsequent complete
runs passed, but its cause is not asserted. Initial production output remains
469.59kB below the unchanged 470kB hard budget. Logs/screenshots are retained
in ignored `.data/participant-presence-reference-20261005`; old generated
integration/Smoke fixtures were removed to free disk space, not private data.
PostgreSQL's independent-storage-pool race proof and the browser regression
are mandatory CI steps. The first publication passed all 179 PostgreSQL API
and presence tests; the overall browser gate remains blocked by the fault
boundary described above until the corrected publication completes.
This functional connection guarantee does not close any full Original UI row.

### Latest verified Original administrator login rendering

The optional signed-out operator entry now adapts the actual pinned 19.0
AdminLogin: centered 400px raised card, secondary border, outlined name/password
fields, German title/actions, source toolbar/footer and bottom Testtaker link.
It uses the existing authorized operator service, browser proof-of-work,
session persistence and guarded return URL. The Native entry and first-instance
setup remain available through the reversible Rewrite choice or `?ui=rewrite`.
The actual Source field has no rendered password suffix (MatSuffix is not
imported); this renderer follows that actual output, not the intended template.

Credential, scheduled/expired access and rate-limit errors map by semantic
identifiers to Source copy, not by mismatching Rewrite/Source HTTP codes.
Secrets are form-local until the shared sign-in call, cleared on success/error
and destruction, never persisted. Pending Enter/duplicate submits cannot start
a second action. A late failure cannot erase a replacement form's password.
An acknowledged login survives a failed following asset read and continues to
the requested protected route. A failed lazy renderer offers the safe Native
entry, including deployment setup, without sending an authentication request.

All 48 equal-fixture states passed in each final production/development build:
three themes × 1280x720/390x844/599x844/600x844 × empty/filled/Caps Lock/wrong
password. The unmodified `c35cff81` frontend uses a bounded Source API fixture;
Rewrite uses real protected API/SQLite. Text, geometry and visible computed
styles match. The matched `margin:auto` rule and actual form position are
compared; Chromium's inconsistent resolved auto-margin values are retained
as diagnostics, not used as a visual difference. Raw screenshot RGBA is
identical in 41/48 production and 44/48 development pairs; remaining raster
edges differ by at most 1,291 pixels and 24/255 channel units. No full-page
pixel-identity or complete Original UI matrix-row claim follows from this.

Both builds passed twelve real browser login configurations, scheduled and
expired accounts, blank normalized names, pending duplicates, retained sessions
after failed asset reads and the actual failed-renderer fallback. Each solved
24 real browser admin proof-of-work challenges. The protected SQLite flow passed
through workspace deletion; participant-login and deletion-dialog regressions
also passed. All 157 core and 78 frontend/preflight tests passed. Initial output
is 469.31kB under the unchanged 470kB error budget. Scripts, screenshots,
metrics and logs are retained in ignored `.data/original-admin-reference-20261004`.
Publication `fae90ea5` passed all 35 push-CI jobs (run `37226072648`),
including PostgreSQL. This does not prove the later presence changes.

The preceding XML publication `9201af97` is fully CI-green (35/35, push run
`37222355479`), including PostgreSQL UI and participant-detail review. The
account-deletion renderer `1f8cb927` and its fresh Entire checkpoint are
verified on GitHub; its own full CI remains distinct from that XML result.
The private local instance now serves this published renderer with an explicit
legacy intake profile, an integrity-checked database backup and unchanged MaP
response/PPTX hashes. No private answer, session or release was reset.

### Latest verified Original administrator-deletion dialog rendering

The optional Original account-deletion dialog now uses the pinned 19.0
Material structure, 600px width, singular/plural administrator prompt,
seven-character form gate, original action order and inline password alert.
It reuses the shared dialog-local secret and authorized deletion controller;
no second credential store or authorization path is introduced. The Native
Rewrite renderer and its extra workspace-key verification are unchanged.
After an expected error, Original restores submit focus only after Angular
has actually re-enabled its button, with the Source mouse/keyboard origin.
Every inherited button query explicitly reads its actual native ElementRef,
not a Material component instance. Late lazy loads and stale close callbacks
cannot resolve a replacement request. A failed renderer chunk falls back to
the safe Native dialog without deleting or losing the selected accounts.

All 18 equal-fixture states passed in each fresh production/development build:
Primar/Sekundar/Erwachsene, 1280x720/390x844, empty/filled/wrong password.
Text, geometry, visible styles and focus match the actual unmodified `c35cff81`
frontend. Only Source's backend is a bounded fixture rejecting unknown calls;
Rewrite uses real isolated API/SQLite. Five real-browser regression cases
passed per build, including cancellation, wrong-password retry, pending
Escape/backdrop/duplicate guards, failed post-delete reads and lazy-chunk
fallback. The separate protected SQLite flow passed through workspace deletion.
All 157 core plus 70 frontend/preflight tests passed; initial output is
468.25kB under the unchanged 470kB error budget. Evidence is retained locally
in ignored `.data/original-password-reference-20261004`. This is not whole-page
pixel identity, an Original-rendered workspace deletion or a completed
administration matrix row. Fresh full publication CI remains required.

### Latest verified Original participant login rendering

The optional Original login now matches the pinned 19.0 viewport composition:
64/56px toolbar, remaining-height two-column login and 56px footer, including
the Original's narrow-screen overflow instead of Rewrite's mobile stacking.
Welcome typography/text, form spacing, Material button/icon baselines and the
warning card's border-box wrapping match the actual source rendering. Browser
versions in this Original-only warning use the source's three-part semver;
Rewrite's raw browser identity and compatibility policy remain unchanged.
The footer still truthfully labels this application as Rewrite.

All 24 equal-fixture name/password comparisons passed in each fresh production
and development build: Primar/Sekundar/Erwachsene, 1280x720, 390x844, 599x844
and 600x844. The unmodified `c35cff81` frontend uses a bounded synthetic backend
that rejects unknown calls; Rewrite uses real isolated API/SQLite instances.
Visible text, geometry, styles and warning/icon children match. Raw screenshot
RGBA is identical in 17/24 production and 21/24 development pairs; other pairs
retain small edge differences (at most 114 pixels and 12/255 channel units).
These results are not a claim of complete pixel identity.

A new quick-CI regression checks all twelve theme/viewport configurations,
focus, name validity, real 401-to-password transitions, reveal/hide and back,
then creates a real password-authorized session without persisting its secret.
Both builds passed; a separate production run solved fourteen actual browser
proof-of-work challenges. Four presentation regressions protect raw identity,
three-part labels, custom texts and supported/no-browser behavior. All 144 core
and 49 frontend tests passed, as did the full protected production entry gate
through password sign-in and the three-theme real-report acknowledgement gate.
The initial production bundle is 467.99kB under the unchanged 470kB limit.

Evidence is retained locally in ignored `.data/original-login-reference-20261004`.
The Linux CI logo-width assertion was separately corrected to allow one 1/64px
layout unit, with exact logo height retained; code and its fresh Entire checkpoint
are verified on GitHub (`5aa72bf0`). The new login needs its own publication CI.
Error/custom-branding/admin-entry comparisons and every complete UI matrix row
remain open. Private MaP answer hash and the protected PPTX are unchanged.

### Latest verified Original Systemcheck welcome rendering

Actual pinned 19.0 rendering exposed Rewrite leakage into the Original view:
the 980px shell cap, non-white raised cards, inherited text colour, duplicated
disabled-button dimming, different FAB font/baseline and table wrapping. These
are now scoped back to the Original values. The shared optional Original header
also uses the source's 22px/28px centred title and 64px/56px toolbar with an
unconstrained proportional logo; the breakpoint is below 600px, not 720px.
The Rewrite layout, controllers, authorization and private test data stay intact.

Twelve equal-fixture comparisons passed in each fresh production/development
build: Primar/Sekundar/Erwachsene at 1280x720, 390x844, 599x844 and 600x844.
They compare actual visible text, card/table/FAB/title/logo geometry, typography,
colours, spacing, shadow and disabled opacity against the unmodified `c35cff81`
frontend. The opaque bitmap's inherited text font/colour are not visual inputs;
its visible shape and position are compared. Reference API fixtures reject
unknown calls, while each Rewrite instance has its own real API/SQLite database.
Screenshots, metrics, comparison script and logs are retained in ignored
`.data/original-welcome-reference-20261004`.

The dedicated CI browser regression now checks these welcome tokens, both
toolbar breakpoint sides, real report persistence and native asynchronous focus
containment without moving focus itself. Both builds passed all three themes.
The complete protected production Systemcheck and participant-entry gates
passed; the latter still revokes/re-enters into the same session/run. The initial
production bundle is 467.94kB under the unchanged 470kB error budget.
This is one matched welcome fixture, not whole-page pixel identity, Original
backend compatibility, all Systemcheck configurations or complete UI parity.
Every matrix row remains open.

### Latest verified Original Systemcheck acknowledgement

The optional Original report-success dialog now adapts the pinned 19.0
Material confirm template and MessageService behavior: two German actions,
child-safe order in Primar, adult order in Sekundar/Erwachsene and for signed-in
administrators/monitors regardless of theme. Only this already-saved report
acknowledgement selects the lazy presentation; verified destructive dialogs
and Rewrite confirmations retain their existing renderer. Request IDs guard
against an old overlay resolving a newer confirmation. Either close result
uses the existing 500ms return-to-Start controller and preserves the report.

Fresh production and development builds passed. A protected SQLite/headful
production Systemcheck flow passed real submission, adult ordering, keyboard
trapping, cancel-after-save, mobile bounds, return and export of the unchanged
Unit answers. A separate owned-API/SQLite/headful regression passed all three
themes in both builds, including cancel, confirm, Escape, three retained
questionnaire answers and no Angular errors. It is part of the quick CI gate.
The production initial bundle is 467.73kB under the unchanged 470kB error budget.
The published `bc8a7bf1` push CI, including the acknowledgement and subsequent
watchdog steps, completed with 35/35 successful jobs (`37208362997`). The
acknowledgement-only run was superseded, not itself fully green. Newer SQLite
and welcome changes need their own publication CI.

An isolated, unmodified Original frontend at `c35cff81` now also builds with its
own pinned lockfile dependencies (Angular 20.3.29, Material 20.2.14). Actual
rendering exposed and corrected the 30px title, 16px/24px supporting text,
720px maximum width and double-applied disabled-button opacity. The Original
save form now matches the actual 19.0 rendering without a visible password
suffix: the upstream template's unimported suffix is not projected. Rewrite's
separate password reveal remains available.

On 2026-10-04, all twelve equal-fixture dialog comparisons passed: save form
and saved acknowledgement, Primar/Sekundar/Erwachsene, 1280x720 and 390x844.
The comparison asserts visible text, surface and child geometry, typography,
colours, spacing, shape, opacity and button token/child values against the
real pinned frontend; screenshots were retained. Only the Original backend is
a synthetic API fixture, with unknown API calls rejected; Rewrite saves use
the real API and isolated SQLite. This is not Original-backend compatibility
or whole-page pixel identity. Evidence is retained locally in the ignored
`.data/original-dialog-reference-20261004.gFehUo` directory. Corrected production
and development three-theme regressions, typechecking, 140 core/29 frontend
unit tests and the full protected production Systemcheck flow passed again.
All eight Original UI matrix rows, operator layout and the remaining 19.0
functional delta stay open.

### Latest verified live-channel watchdog

Both browser SSE consumers now enforce a 60-second deadline from connect or
the last valid correctly scoped event. This adapts the effective one-minute
silence boundary of 19.0's two 30-second WebSocket heartbeat rounds to the
Rewrite's 15-second SSE heartbeats. Header hangs are bounded too. Expiry aborts
the blocked read, leaves `live`, requests a quiet state refresh and reconnects
after the existing three seconds; manual stop and stale timers stay stopped.
Monitor events now additionally require the exact connected tenant/workspace.
Malformed and foreign-scope traffic cannot refresh data or keep the channel
alive. No credential, response, outbox or durable run state is reset.

Production and development builds passed with the unchanged 467.73kB initial
bundle and 470kB limit. Sixteen new deterministic tests run the production
watchdog and both consumers/parsers with only Angular injection/signal storage
stubbed; the complete unit gates passed 140 core and 45 frontend tests.
Headful Chromium checks with owned API/SQLite and a silent-socket proxy passed
both real 60-second expiries and automatic reconnects in both builds. Normal
authorized current-state reads prove byte-identical saved answers and the same
run, without HTTP 5xx or Angular errors. The complete protected production
participant-entry gate passed too, through Original logout and same-run
re-entry. Browser evidence is retained locally in ignored
`.data/stream-watchdog-reference-20261004.783OA9`. These preceding browser checks
alone did not establish server-side loss; the later independent durable
presence implementation is described above.

### Latest verified bounded SQLite contention handling

A separate concurrent raw-SQLite inspection exposed an immediate `database is
locked` failure with rollback journalling and no busy timeout. The regression
was reproduced deterministically with both external readers and writers on
owned synthetic databases. All SQLite connection entry points now configure
a 5,000ms busy timeout without changing journal mode, schema version (57),
credentials, answers or migration data. Short contention waits for release;
longer contention still fails within the limit instead of waiting indefinitely.

Four storage regressions prove both short-lock successes and both persistent-
lock failures, unchanged records after rejection and a successful later retry.
The complete unit gates passed 144 core and 45 frontend tests; all 161 SQLite
API integration tests and the schema-57 startup smoke passed. A headful
Chromium check held each external lock until after the actual Player save was
released to the API: both real POSTs waited approximately 790ms and returned
200, preserving the answer in the same run without HTTP 5xx or page errors.
Request interception only synchronizes the lock; it does not mock the backend,
alter the payload or change the normal five-second response buffer.

Evidence is retained locally in ignored
`.data/sqlite-contention-reference-20261004`. This closes the reproduced
short-contention finding, not general multi-process scalability: synchronous
SQLite waiting blocks the API event loop, and long locks remain errors.
PostgreSQL deployment and server-side connection-loss parity remain distinct
acceptance requirements.

## Current 19.0 delta to verify

GitHub `master` was fetched and independently reverified on 2026-10-08 at
`14c98284590195631750bb2352cb398ca669fe7d`. Its twelve commits after `a570587f`
add two product requirements beyond the earlier audit:

- Unit short labels are now configurable with `header_content=UNIT_LABEL_SHORT`,
  `navbar_unit_label=LABEL_SHORT` and the new `toolbar_unit_label=LABEL_SHORT`.
  Missing `labelshort` falls back to the full Unit label. The toolbar setting
  also supports `LABEL` and `HIDDEN`; deprecated `toolbar_show_unit_title` and
  older `unit_title` retain their resolved precedence. Intake contracts,
  read-only historical projection, both interfaces and a permanent native
  desktop/mobile browser corpus now implement this requirement; see the
  2026-10-08 acceptance section above. This does not close complete visual parity.
- Original Material toolbars now use `on-primary` for text and icons, including
  Review panels; disabled icons use its 38-percent transparent mixture. Fresh
  three-theme header, Player and side-panel comparisons are required.

The new TestDAO wrong-type-array tests strengthen an existing validation
boundary; the remaining commits are backend type/lint/test-infrastructure
changes, not new product behavior. Historical rendered evidence remains pinned
to `c35cff81` and does not prove these newer presentation states.

The preceding audit reverified GitHub `master` on 2026-10-07 at
`a570587f12e10989f80e91a3d559aa5f753ec3f0` (2026-10-06). Its twelve-commit
delta from `c35cff81` adds current acceptance requirements:

- Every participant, password/code and administrator login stays disabled
  throughout challenge solving and session creation, including Enter/duplicate
  submissions. The Original now shares this flow in one protection service.
  Existing Rewrite duplicate/pending tests are relevant, but coverage of all
  current protected entry paths must be proved rather than assumed.
- When proof-of-work is configured for an entry in an insecure browser context,
  its Original UI shows the new German HTTPS/operator notice and disables that
  entry. Secure localhost remains supported. Verify inactive protection is not
  incorrectly blocked, no credential/challenge request is sent by the disabled
  entry and both interfaces retain the same server authorization.
- New Original installations now default to inactive brute-force protection,
  with an explicit HTTPS warning for operators enabling it. Audit deployment
  configuration and documented differences; do not silently weaken an existing
  installation's configured protection.
- Declining to proceed after a failed backup or skipped migration aborts the
  update before apply. Rewrite update/backup/migration tooling needs evidence
  for this same non-destructive boundary; quieter archive output does not prove
  rollback or safe updates.

Other changes are release/lint/instruction cleanup and repair of historical
backend test-data utilities, not additional runtime parity claims. The rendered
comparisons recorded below still use the unmodified `c35cff81` frontend and do
not automatically prove the changed current login states. The current target
and that historical rendering reference are deliberately distinct.

On 2026-10-03, the Original fetch advanced to
`c35cff81383949b4664e0fdffa3ba1154d144d9d` (version 19.0).
GitHub `HEAD`, `master` and tag `19.0.0` were independently reverified on
2026-10-04 at the same revision (not the stale default HEAD of the local clone).
The broad historical
audit below remains useful, but its 94% estimate is **not a verified estimate
against 19.0** and does not include the newly requested identical optional UI.
The following additional acceptance requirements come from the 19.0 changelog
and implementation. Each needs current rewrite evidence before it is closed:

- Required current-password confirmation for self-service password changes
  and for superadmin deletion of administrators/workspaces; resetting another
  administrator's password retains its distinct authorization boundary.
  Administrator and workspace DELETE now require the acting administrator's
  current password in `confirmationPassword`, after active-session and role /
  delegation checks and before any deletion. Workspace deletion always requires
  a platform administrator, even in diagnostic auth-off mode; its exact-key
  confirmation remains required and the audit actor comes from that session.
  The shared dialog keeps wrong-password errors inline, retains the selection
  for correction, traps focus, prevents duplicate submissions while pending,
  and clears its local secret on completion/cancellation/destruction. No secret
  enters shell persistence or audit records. A failed directory read after an
  acknowledged delete preserves the result instead of offering that deletion
  again. Full Memory/file/SQLite suites pass 161 each; 144 core and 60 frontend
  tests pass. Production/development builds remain within existing budgets.
  Desktop/mobile gates exercise both interface preferences with the real API,
  wrong-password retry, no-request cancellation, pending responses and failed
  post-delete reads. The full protected SQLite operator sequence passes through
  workspace and account batch deletion. This closes that functional deletion
  gap, not pixel identity of the Original superadmin dialog or PostgreSQL proof.
- Optional installation-wide refusal of passwordless logins and rejection of
  Testtakers files containing them, with the Original `sys-check-login` exception.
  Implemented through `REQUIRE_LOGIN_PASSWORD` (default false): existing
  passwordless participant sign-in/starter launch and direct/packaged roster
  imports are refused before roster changes or release staging. Monitor
  migration candidates also require source passwords; `sys-check-login`
  candidates remain importable without one. The rewrite's separately created
  operator accounts still require passwords; passwordless system-check-account
  sign-in is not claimed as Original UI/auth parity. Regression gates exercise
  durable policy changes, all six participant modes and both monitor modes,
  CSV/JSON/XML/ZIP input, unchanged existing passwords/candidates, and startup
  rejection of invalid settings or conflicting passwordless demo bootstrap.
- Login codes and `CodeToEnter` are case-insensitive; successful login resets
  failed-attempt counters. Current execution-mode/session reuse capabilities
  must agree with the Original definitions.
  The complete six-mode run-capability/label matrix is now pinned to 19.0 and
  regression-compared. `run-demo` creates a new session/run on credential entry;
  explicit session links still address the existing session. Second codes now
  compare ASCII case-insensitively throughout assignment filtering, starter
  visibility and session reuse, matching `Login::codeExists`/`SessionDAO` at
  `c35cff81`. New sessions retain the authored code spelling; older sessions
  with another spelling remain reusable without rewriting their identity or
  extending their access window. First login names and passwords remain exact.
  Successful fresh and reused sign-ins reset only that tenant/workspace/login's
  failure counter in all four adapters; an active lockout still rejects even
  the correct password. Memory/file/SQLite API gates cover mixed-case codes,
  re-imported spelling, assignment isolation, both entry routes, durable
  restart, independent login counters, and unchanged lockout enforcement.
  Existing `CodeToEnter` comparison already ignores case; its durable unlock
  gate covers uppercase and mixed-case input. PostgreSQL remains CI-gated.
- Default XML XSD validation, supported schema versions and supported
  `https://w3id.org/iqb/spec/<repo>/<version>` references. Unsupported versions
  and historical GitHub schema locations are rejected when applying this
  current contract; the operator file view explains supported versions.
  Implemented as the default `original-19` intake profile, pinned to the
  Original `definitions/compatibility.json` at `c35cff81`: Booklet major 18,
  Unit major 17, Testtakers majors 17–18, SysCheck major 18. All six currently
  published supported schemas are pinned by immutable revision and raw SHA-256
  in a private installation cache, not vendored into Git. Actual libxml2/WASM
  XSD validation enforces required attributes, order, namespaces, booleans,
  identifiers, uniqueness and schema-specific facets. Uploaded schema URLs are
  identifiers only, never network targets or paths; DOCTYPE is rejected and
  native parser errors cannot expose roster passwords or document lines.
  Invalid/missing/unsupported references fail before normalization, staging,
  or roster changes; a supplied projection cannot bypass its source document.
  The same runtime-local policy flows through direct XML/roster imports, ZIP
  member quarantine and immutable workspace dependency assembly. The optional
  `legacy-compatibility` profile explicitly retains historical schema-less,
  alias and IMS fixtures; no global mutable mode or silent fallback is used.
  Existing saved runs/releases are not retroactively rewritten. File intake
  and diagnostics explain the selected profile and published versions.
  Current local evidence: 157 core plus 63 frontend/preflight tests; 163 API
  tests each in Memory/file/SQLite; four real SQLite browser configurations in
  both production and development (both interfaces × desktop/mobile). Strict
  tests cover native acceptance of all six schemas, invalid inputs, unchanged
  roster after rejection, mixed-ZIP quarantine, Booklet/Unit/player/roster
  staging, projection bypass, independent profiles, cache integrity, byte
  limits, non-network validation and offline startup failure. Read-only offline
  preflight passes. It now selects active HTML-referenced bundles instead of
  rejecting retained assets from an older build. Docker provisioning is
  implemented; fresh publication PostgreSQL/Docker CI remains separate proof.
- Ownership and mode checks for participant answers, unit states, command
  reads/acknowledgements and Review CRUD; authenticated file paths remain
  inside their workspace, authenticated downloads use private caching, and
  internal errors do not disclose server details.
  Participant account sign-out must also reproduce `deletePersonToken`: revoke
  its access credential without deleting the session/answers, and re-entry
  must not reactivate the old credential. The existing local `clearSession`
  action does not establish this guarantee. The Original-preview account now
  exposes the separately verified server-backed logout described below.
  Authenticated downloads now send `Cache-Control: private, no-store`:
  scoped CSV exports, Original result ZIPs, source packages, Systemcheck and
  participant Review JSON/CSV (including an empty 204), attachment files/PDFs,
  and participant resources including HEAD, single/multiple byte ranges and
  unsatisfied ranges. This reproduces the upstream `FileResponse` shared-cache
  exclusion and additionally avoids retaining sensitive downloads in the
  browser cache. Public application assets and hashed frontend files keep
  their separate cache policies. Current memory/file/SQLite API regressions
  verify headers alongside exact payload/range behavior; PostgreSQL remains
  a separate CI gate. This closes the download-cache subrequirement, not
  participant credential revocation, ownership or internal-error disclosure.
  The backend credential foundation is implemented separately from session
  records: random 256-bit tokens, durable SHA-256 digests, permanent revocation
  tombstones, run-owner binding and compare-and-revoke against a newer login.
  A legacy opaque session-ID credential is a migration path only until that
  session's first token issuance or revocation; it cannot reactivate afterward.
  Unit and memory/file/SQLite store regressions cover rotation, stale logout,
  cross-participant rejection, restart, unchanged session/run/response records,
  preserved access expiry and workspace-deletion cleanup. The HTTP boundary
  and Original Starter account logout now use this service; local session
  clearing remains a distinct operation.
  The resource-channel foundation now derives a separate HMAC capability
  from the durable credential digest and exact session identity. A sandboxed
  Player can load relative resources without placing the general
  participant bearer token in its URL. The resource capability cannot authorize
  answer/Review/command requests, issue another capability or revoke access;
  credential rotation, revocation and the participant's existing access deadline
  also invalidate resource access. Unit and memory/file/SQLite regressions prove
  this separation, cross-session rejection and validity across store restart.
  HTTP current-state responses now return a resource-only capability path;
  credential validation precedes resource reads, including HEAD/ranges, and
  resource path suffixes are redacted from operational logs, including encoded
  spellings. Public resource preflight remains available without private data.
  The shared browser request adapter now selects credentials from the exact
  participant session/run instead of forwarding an operator bearer to public
  participant routes. Successful participant responses populate a separate,
  bounded owner/credential store; rotation replaces only the token, and a
  confirmed-logout tombstone preserves owners and pending answers while
  disabling local legacy fallback. Participant SSE and worker saves use the
  same credential selection. Worker credentials are delivery metadata only:
  answer bytes, request body, delivery ID and foreground outbox stay unchanged.
  Invalid metadata cannot discard a valid queued answer. Fourteen actual
  frontend/worker-state tests passed, along with a fresh protected SQLite/
  Chromium gate through Original/Rewrite entry, real Verona offline recovery
  and view-closure background delivery; the browser gate rejects operator-token
  forwarding. A headful check also passed Original footer/account keyboard
  behavior and same-run return. Successful HTTP sign-in and credential-based
  launch now issue a fresh participant token. Every known session/run HTTP
  operation requires its exact owner's credential; neither an operator token,
  foreign participant token, stable ID nor resource capability can bypass it.
  DELETE session access returns 205 after compare-and-revoke without deleting
  the session, run or responses. SSE access is rechecked on each poll and
  revocation closes an existing stream. A dedicated real HTTP test proves
  unauthorized reads/writes, preserved execution-mode restrictions, revoked
  resources/streams, stale-logout rejection and exact response restoration after
  re-login. The full API suites passed with memory, file and SQLite (161 per
  store); seventeen frontend/worker/test-actor tests passed. The PostgreSQL
  integration gate and all three Compose PostgreSQL smoke variants passed in
  the HTTP-ownership checkpoint's CI run. That run is not overall green:
  repeated Test Controller setup logins rotate credentials that the browser
  then incorrectly reuses. These fixtures now reauthenticate through the real
  UI without relaxing owner checks. A fresh protected SQLite/
  Chromium gate passed through real Original/Rewrite sign-in and rotation,
  capability-based Verona resource GET/ranges, offline answer recovery and
  view-closure background delivery under enforced HTTP ownership. This is not
  yet the full browser/visual matrix.
  Test actors
  learn credentials from real successful login/state responses only; explicit
  denial headers are never replaced. Synthetic API-created browser fixtures
  bootstrap only their real setup-login credentials into the separate test
  browser's credential store; existing keys and logout tombstones are never
  overwritten. Actual UI login/rotation cases do not use that fixture bootstrap.
  A second browser login rotates the first browser's token, so same-run layout
  tests re-authenticate through the real UI before resuming the first browser.
  Original Starter logout waits for actual HTTP revocation before clearing the
  visible session. Errors stay in the open account menu for retry. The local
  credential tombstone uses compare-and-forget; a renewed key or a different
  active participant is not cleared by a stale completion. Pending foreground
  and worker answer queues remain intact. Twenty-five frontend/worker/test-actor/
  logout-state regressions passed. A headful Chromium/owned-SQLite check passed
  a real Player answer save, temporary logout failure and retry, old-key 401,
  real re-login with the same run and byte-identical saved response restored in
  the Player, desktop focus and mobile keyboard logout without overflow or
  page errors. The production frontend remains 469.00kB under the unchanged
  470kB error budget. A fresh complete protected SQLite/Chromium production
  browser gate passed through Original logout/re-entry, all official Player
  families, repeated Test Controller logins, monitor operations, attachments,
  exact Original exports and isolated group-result deletion. The final process
  exited 0. Publication CI and equal-reference visual comparisons remain
  separate acceptance gates.
  Original Starter sign-out now first opens the pinned 19.0 Material
  confirmation dialog, including its text, companion image and audience-specific
  button order: Primar offers the filled `Hier bleiben` action first; Sekundar
  and Erwachsene offer the outlined `Abmelden` action first. Cancel/Escape
  restores account-button focus without contacting the revocation endpoint.
  Lazy loading or a changed/destroyed session cannot confirm a stale logout.
  A fresh protected SQLite/Chromium entry gate passed cancellation, actual
  revocation and same-run re-entry. Headful checks passed all three actual
  application themes at desktop/mobile widths, native keyboard focus, transient
  logout failure/retry, old-key rejection and byte-identical saved Player
  response restoration. Twenty-five frontend-state tests and backend/shared
  typechecking passed. The production bundle is now 469.72kB under the unchanged
  470kB error budget; identical repeated font declarations were consolidated
  without changing font values, and the dialog is lazy-loaded. These are local
  checks, not matching Original-reference screenshots or a new all-green CI run.
  A separate headful browser check also passed an actual server 401 after a
  second browser login rotated the first browser's key. Both foreground and
  worker stores retained the exact response and delivery identity. Credential
  re-entry restored the same run with a new key; with foreground saves blocked,
  the actual worker delivered the byte-identical response and removed only
  the delivered record. This is local browser evidence, not a new CI result.
  As a prerequisite, the shipped background worker now retains its exact
  pending response and delivery ID on 401/403, request timeout, rate limiting,
  network failure and server failure, so renewed authentication can retry it.
  Other independently deliverable Units still drain. The existing permanent
  rejection behavior and foreground outbox remain unchanged. Four tests run
  the actual worker's drain function with controlled network/storage boundaries;
  the full unit/frontend-state gate passed (138 + 7 tests). A fresh protected
  SQLite/Chromium gate passed real Verona offline outbox, view-closure background
  delivery, controller-error recovery and exact response restoration. This
  does not yet prove the future credential transport or a real browser 401.
  The complete API suite passed with memory, file and SQLite stores (160 tests
  per store), together with 138 unit and three frontend-state tests at the
  credential-table checkpoint. Its PostgreSQL integration and protected UI
  jobs also passed in run 37135454646 for commit 6f78b267. That run nevertheless
  failed its full/operational browser jobs at the workspace refresh checkbox;
  it was not an all-green CI run. The later resource-capability extension has
  its own pending PostgreSQL/CI gate.
- Live-connection registration rejects unknown/duplicate tokens, tokens are
  unpredictable, and silent disconnects become lost within one minute.
  Internal broadcaster endpoints remain inaccessible to public clients.
  Browser-channel silence and server-side participant presence are now bounded
  independently as described above; fresh PostgreSQL/publication verification
  for the presence changes remains separate from the preceding green CI.
- Navigation to the starter/route dispatcher applies active-unit completeness,
  timer and leave-lock checks, including manually entered routes. A player
  reporting no Verona version produces a clear controller error.
- Monitor action enablement and missing state icons, distinct live/polling
  indicators, and Review timing without invented time limits.
- All Original-compatible CSV cells, including headers, are quoted and
  preserve embedded quotes/semicolons/newlines. Verify the changed log content
  contract and corrected Systemcheck labels/`ms` units. Report Accept handling
  supports media-type parameters and ordered alternatives. Review/report
  timestamps support the current UTC offset and fractional-second shapes.
- Physical attachment deletion, explicit test-mode opt-in, backup/restore
  installation matching and PostgreSQL startup/import atomicity. PHP-specific
  `open_basedir`, extension and MySQL migration mechanics are implementation
  details; verify their effective access/data guarantees for this rewrite.

The optional UI has its separate complete acceptance matrix in
[`ORIGINAL-UI-PARITY.md`](./ORIGINAL-UI-PARITY.md). Neither a green historical
pipeline nor a completed login/starter slice proves current full parity.
An additional development-build run exposed `NG0100` in the Participant view
while opening the official ABI Player family. A fresh headful reproduction
identified the synchronous Player `LOADING` log/save notification during
`ngAfterViewInit`/input changes: it changed the parent's already-checked
`canClearSession` binding. Logging and missing-input error notification now run
in the existing cancellable frame callback before iframe loading, outside that
render/verification pass. No Angular guard or global error reporting is disabled.
The new `smoke:ui:verona-development` gate builds into an owned temporary
directory and uses a fresh protected SQLite database. Its headful run passed
both Rewrite and Original layouts, real official ABI text/choice input, durable
save, authored reload, page reload and forward/back Unit changes, with the same
run and byte-identical saved response, no page/console errors and final exit 0.
It is registered as an independent CI matrix job. All 140 unit and 25 frontend
state tests passed; the production frontend remains 469.72kB within its unchanged
470kB error budget. A fresh protected SQLite/Chromium production gate also passed
through all official Player families, resource/response restoration, offline and
background save recovery, Original/Rewrite entry and logout, with final exit 0
at `participant-verona-player-families`. Current publication CI remains separate;
this fixes the rendering regression, not the full Original visual-parity matrix.

Operational verification on 2026-10-03 found repeated full runtime snapshots
in operator release/session lists. These now return typed release metadata and
booklet/unit counts; source/import lists omit inline documents and structures.
Detail routes and exact downloads retain their content. In the same isolated
official BookletConfig workspace, the participant-list payload fell from
31,587,092 to 316,792 bytes; counts, identities, filters and CSV remain intact.
Memory/file/SQLite regressions exercise a 1.5MB source and four sessions, exact
detail/download retention and metadata-only lists. Three frontend-state tests
also gate non-overlapping polling, foreground priority, timer rescheduling,
failure recovery and route selection. A fresh complete SQLite/Chromium UI gate
passed on 2026-10-03, including the late import-repair and attachment workflows.
Current GitHub CI remains an independent acceptance gate.

The Original 19 CSV encoding portion is implemented on 2026-10-03 against
upstream `0435f3bb003d4189d8fcaca66f9ee208c2434c86`: participant Review downloads,
Original result-archive response/log/review CSV, workspace log CSV and
Systemcheck CSV share one semicolon/BOM encoder. Non-null cells and headers are
quoted, embedded quotes are doubled, actual null cells stay empty, and the
archived log string retains its original backslashes. Review category booleans
use the Original CSV `TRUE`/`FALSE` representation while JSON retains booleans.
Tests cover adversarial headers/log values, archive CSV versus JSON log
identity, participant isolation, and official SysCheck report exports. This
closes the encoding subrequirement; timestamp shapes still require the
current-version audit.

Participant Review and Systemcheck reports now also reproduce 19.0's ordered
Accept negotiation: case-insensitive `text/csv` and `application/json` may have
parameters, the first supported alternative wins, and unsupported/wildcard
headers retain the route default (Review CSV, Systemcheck JSON). Explicit
`.csv`/`.json` routes keep their format. Empty Review CSV remains 204; empty
Review JSON is 200 with `[]`, category values remain JSON booleans, and only
the authenticated participant's reviews are included. Systemcheck's generic
route retains operator authorization for every format. The upstream
`ReportFormat.php` test matrix and API regressions passed with memory, file and
SQLite stores. PostgreSQL integration and PostgreSQL UI CI passed at
`b0c4a85ddd0432b31b2bc54df9f47005d3e3ffc9` on 2026-10-03. The fresh protected SQLite/Chromium
Systemcheck gate also passed saving and exporting both checks and the corrected
`RoundTrip in ms` / `Anwendungs-Latenz in ms` labels. Negotiation for standalone
workspace response/log/review reports is not covered by this slice.

The optional Original Systemcheck selection now follows the pinned 19.0 starter:
400px Material card, German empty/single/multiple instructions, explicit start,
authored labels/descriptions and the home action, without Rewrite diagnostic
inputs. Its directory is metadata-only and never returns report keys, Player
HTML, Unit definitions or release snapshots. Identical IDs in different
workspaces remain separate; dedicated logins are restricted to their authorized
workspaces and invalid credentials cannot fall back to anonymous selection.
Headful checks passed public selection, actual scoped check loading, 390px
bounds, failure/retry, the required initial password change, re-login and
sign-out. The full API suites passed with memory, file and SQLite (161 tests
per store), together with 140 unit and 25 frontend-state tests. A fresh
protected SQLite/Chromium production gate passed the new public-selection
checks and both existing report/save/export flows with final exit 0. API
assertions and the repository browser gate retain these cases. Current
publication CI and PostgreSQL remain separate gates.
Protected login and the network/Unit/questionnaire/report layouts
still require Original adaptation and rendered reference comparisons. This is
a selection slice, not completion of the Systemcheck or visual-parity matrix.
The subsequent welcome/navigation slice adapts the two 400px Material cards,
German step labels, environment table, header and FAB previous/next controls.
The exact selected scope/check now survives reload through query parameters;
returning to selection clears the check parameter. The header logo returns home.
Header-only questionnaires retain their step, matching Original 19's question
array rather than its number of input controls. Newly captured environment IDs
and labels now match the current source; stored historical reports remain intact.
Material tooltips now also match the source; the remaining full-page/reference
comparisons are not closed by this slice.
The final headful welcome check and fresh protected SQLite/Chromium production
report gate exited 0; the latter also passed the header-only questionnaire case
and the unchanged report/save/export flows. Twenty-five frontend-state tests
passed. The 469.91kB production initial bundle remains below the unchanged 470kB
error limit. Current publication CI remains separate.
The subsequent Player-style delivery change retains the exact former visual
rules and global specificity but loads them with an actual Verona host. This
reduces the initial shell to 467.76kB while adding real Original Material
navigation tooltips. The isolated development gate passed both layouts at
1280px/390px, exact computed-style comparison against the old initial placement,
no overflow, real ABI input/save, reload and Unit changes, exact saved response,
no page/console errors and final exit 0. A headful welcome check also passed
the visible tooltip. This is local evidence, not new publication/reference
screenshot acceptance.
The fresh protected SQLite/Chromium production Systemcheck gate also exited 0
with the visible Material tooltip/accessibility assertion and both existing
report/save/export flows. The full unit/frontend-state gate passed (140 + 25).

The same CI revision exposed an additional browser-gate race in both full UI
and Ops: attachment setup timed out waiting for the auto-refresh preference to
be saved as false. The checkbox now assigns and persists its emitted model
value in one explicit handler. The attachment gate exercises and verifies both
enabled and disabled states instead of trusting a newly rendered input's
default value. A fresh protected SQLite/Chromium attachment/camera gate passed
with refresh disabled, including lookup, capture, upload, preview and deletion;
the complete post-fix CI still needs its own successful result.
At `5578bb9cfcbad611e81fdc6bde2b763c2d3cbd67`, full UI, Quick, PostgreSQL
integration and PostgreSQL UI passed. Ops failed because `locator.check()`
reported that clicking the refresh checkbox did not change its state. This
differs from the earlier storage-preference timeout. Angular's `ngModel`
initializes its control through a deferred Promise; this checkbox now uses
the native synchronous `checked` binding and an explicit change handler.
Thirty headful Chromium route round trips passed immediate check/uncheck and
storage assertions from both initial preferences without sleeps/forced clicks.
A fresh protected SQLite/Chromium attachment/camera gate also passed lookup,
capture, upload, preview and deletion with refresh disabled. The post-change
Ops CI result remains a separate gate; the overall prior pipeline is not green.

The zoneless Attachment Capture view now explicitly notifies Angular after
camera, QR, target lookup, photo encoding and upload callbacks. The isolated
SQLite/Chromium gate passed on 2026-10-03 with automatic shell refresh disabled,
including an unknown-code error, camera startup, QR-image resolution, target
confirmation, frame preview, upload, preview in the manager and deletion.
This closes that async-rendering defect, not the optional Original visual row.

The Original 19 questionnaire is now a lazy, source-adapted Material surface
over the shared Systemcheck answers and report controller. On 2026-10-04, the
fresh protected SQLite/headful Chromium production gate exited 0 through the
schema-conformant six-type questionnaire fixture, actual mouse/keyboard input,
desktop/mobile layout, step round-trip answer retention, header-only questions
and the existing report save/download/export flows. Visual inspection exposed
and fixed leakage of Rewrite textarea minimum-height and form-label styles;
the browser gate now checks actual four-row autosizing and inherited Material
label typography/color. The production bundle passed at 469.90kB under the
unchanged 470kB limit, and 140 unit plus 25 frontend-state tests passed. Full
Original-reference comparisons, protected-account/network/Unit/report layout
and current CI remain separate acceptance requirements.

The published `66c20ab4` push workflow completed successfully; its separate PR
workflow failed on an open-run Select + Sync timeout and a transient background
outbox observation. The browser gate now filters the resumed run as `running`,
not `paused`, and intentionally retains a real Service Worker save until after
the Participant view has closed. It checks the exact durable response/delivery
ID and participant credential before release, then server delivery, restoration
and queue cleanup. Two fresh headful runs passed that background-save section
but stopped later at independent official Test Controller/IB corpus checks;
neither is a successful full browser run. Failure screenshots are now retained,
and local headful execution is explicit through `UI_SMOKE_HEADFUL=true`.
Current complete CI must prove the monitor-selection assertion and the broader
corpus; these test-harness changes do not close any product-parity matrix row.

The optional Original Systemcheck network stage now uses the pinned source's
810px Material card, automatic start, progress/rating copy, download/upload
canvas charts, live measured averages and `Neustart`. The shared measurement
engine aborts pending latency and package requests on check/account/step/route
change and rejects stale results/errors instead of contaminating a newly
selected check. Completed results survive a step round trip. A protected
SQLite/headful Chromium report gate covers successful and unstable measurements,
actual keyboard restart and actual held latency/download/upload request aborts
in both interfaces, clean new-check state, no page errors, mobile/desktop bounds
and the existing report save/download/export flows. Adapted screenshots are
inspected, not treated as rendered Original-reference acceptance. Source chart
projections/grid/dots are retained without the expensive scan of every four
bytes. Environment parsing is lazy and generation-bound, with explicit zoneless
refresh; current complete CI and all full Original visual-parity rows remain
separate gates.

The final fresh protected SQLite/headful Chromium network/report gate exited
0 on 2026-10-04. All six controlled request cancellations, actual completed
measurements/restarts and report/export flows passed; both final screenshots
were inspected. The unchanged initial-bundle budget passed at 469.52kB, and
140 unit plus 25 frontend-state tests passed. The previous publication's push
and PR workflows had 33/35 successful jobs, with Ops/Quick still running;
that snapshot is not a completed CI success.

The optional Original Systemcheck Unit now adapts the source's task prompt,
divider, full-height frame, bottom-right numbered Material page controls and
German error card. It delegates to the existing sandboxed/source-validated
Verona host and shared answers, never a second Player/controller. Both layouts
send `logPolicy: disabled`. The Material group's change event, rather than only
a DOM click, also forwards Enter/Space/arrow-key selections to the actual Player.
The frame follows a wrapped mobile title so it does not obscure the prompt;
page-label layout rejects clipped mobile numbers. Synthetic two-page browser
coverage checks real page changes, answer restoration after step changes and a
runtime error, single-frame ownership, wrong-window message rejection, hidden
Rewrite diagnostics and keyboard activation. These safety/accessibility
adaptations and inspected Rewrite screenshots do not close the source-rendered
visual-parity requirement; the report and operator surfaces remain open.

A development-mode Systemcheck run exposed a restored-entry busy-state
`NG0100` that production hid. Busy transitions now notify Angular's scheduled
zoneless change detection rather than nesting synchronous checks. Production
and development protected SQLite/headful report gates both passed after the
fix, including the Unit lifecycle and six actual aborted network requests.
Participant-only Review/save/readiness/timer/testlet styles now travel with the
lazy participant route; all 60 selector/declaration sets are unchanged. The
development Participant gate compares actual save/readiness computed styles
with their former global placement at 1280/390px in both interfaces and passes
real load/save/reload/unit-change restoration without Angular errors. The
production initial bundle remains below the unchanged 470kB error limit at
467.64kB; 140 unit and 25 frontend-state tests passed.

The network publication `01249459` push CI completed with 35/35 successful jobs.
Its separate PR run found the root-booklet timer integration test returning
`running` instead of `completed`. That test used a blind client-side 1.1-second
sleep even though operation timestamps are strictly monotonic and can briefly
lead wall time during a fast in-memory suite. It now validates the returned
running timer and finite, bounded `expiresAt`, waits for that authoritative
deadline, and retains every completion/current-unit/expired/active-timer
assertion. No production timer or clock behavior changed. Fresh complete
Memory and isolated SQLite integration runs both passed all 161 tests; newly
pushed full CI remains a separate gate, not a retroactive PR-CI success.

The optional Original Systemcheck report now adapts the pinned 810px Material
card, required-answer warning list, environment/network/questionnaire lists
and send/cancel actions. The shared controller and durable report remain
unchanged. The extra Rewrite application probe is omitted only from this
presentation, and Rewrite operator tools do not intrude into the Original
public report. Fresh isolated, protected SQLite/headful production and
development report gates passed, including keyboard opening, Escape/focus
return without creating a report, required fields, mobile overflow prevention
and cancellation to Start. The initial production bundle remains 467.64kB
under the unchanged 470kB limit. The existing save/confirmation dialogs and
operator surface are not yet Original adaptations, and equal-fixture rendered
upstream comparison remains open.

The `b4483080` push CI's full browser job caught the new two-page restoration
test reading an empty second answer after a step return. The official Simple
Player debounces its state messages for 50ms: filling/blurring a field does
not itself prove that the controller received that answer. The gate now waits
for an actual state notification from the active frame containing both exact
answers before exercising return/restoration; no production Player behavior,
timeout or answer assertion is weakened. A failure screenshot capture also
cannot mask the original test error if storage is full. Current complete push
and PR CI remain unconfirmed; partial passing jobs are not full CI success.

The anonymous Original report form now uses a lazy 500×600 Material dialog
adapted from the pinned save-report template: outlined password/title fields,
suffix visibility toggle and raised save/cancel actions. Its unique overlay
theme stays outside Rewrite dialogs; destruction unsubscribes and closes the
overlay. Shared submission, authorization, confirmation and report data remain
unchanged. Fresh protected SQLite/headful production and development gates
passed minimum lengths, password toggle, focus trapping, Escape/cancel without
a report POST, empty/hidden-password reopening, desktop/mobile geometry and a
real Enter submission (201). Export verifies both exact restored Unit answers
and the Rewrite-only diagnostic remains in the durable payload. The synthetic
report joins the existing scoped deletion check. Initial output stays 467.64kB
under the unchanged budget. Bounding height on short screens and rejecting
whitespace-only values are intentional safety adaptations, not a claim of
pixel-identical upstream acceptance. Original confirmation/operator layout,
equal-fixture rendered references and complete CI remain open.

The `b4483080` PR monitor-browser job also failed its 28-Unit STARS background
check. Its logged active Unit 2 response has exactly the same complete envelope
and raw dataPart strings as the expected answer, but the running Player had
republished it without the test's artificial trailing whitespace marker. The
background gate now permits only that complete outer-JSON canonicalization for
the active Unit; all other Units remain byte-exact, and no field or dataPart
string is projected away. Four new matcher regressions reject changed answers,
raw dataPart spacing, progress, page, type, version and malformed envelopes.
All 29 frontend-state tests passed. A fresh protected SQLite/headful production
gate passed actual foreground recovery, isolated parallel 28-Unit hard reloads
and background recovery through `participant-original-stars-28-unit-background-sync`,
including complete foreground and IndexedDB queue clearance. This is not a
production answer change, crash-recovery gate or completed publication CI.

## Historical broad baseline

This checklist uses IQB Testcenter commit
`284a4ffcd9452d56dddd51939707ac7f646c3da7` (2026-04-20) as its broad baseline
and was last compared on 2026-09-07 with the latest published release
`18.3.0` at `cff08eaad43d0a98b876fa07591ae51af9828dcf` (2026-09-01) and the
current upstream `origin/master` at
`19411870c3b1f8700d62e003c036c677f74116db` (2026-09-07), eleven commits after
that release. It additionally tracks current frontend behavior at
`90ec58845d84d899fb993553d03767c072fdd05c` (2026-08-18) plus the complete
current 18.0 BookletConfig package at
`a5a6d25a72990d667300804c337cc5b500b01d2f` (2026-08-12). It is the working
source for implementation order, not a claim of release parity. Newer
Original packages are pinned at package level; the current STARS system-test
graph is fixed to its introducing commit
`94b04751abfe024eb1d354c29718f90b4740c4c6`, and the current Adaptive,
two-booklet Aspect, BookletConfig, Group-Monitoring, root Sample,
and Session-Management graphs are fixed to upstream commit
`a5a6d25a72990d667300804c337cc5b500b01d2f` (2026-08-12). The current
Test-Controller graph is fixed to upstream commit
`65d28718eb6474cf5158206494096d32cd3393f9` (2026-08-20). The complete
13-file `e2e/src/fixtures` directory from that commit is pinned separately so
the current 18.0/17.4 schema generation is gated without replacing its
historical counterparts. The current Speedtest system-test graph is fixed to
its introducing upstream commit
`6455e265421777124f379090257365b70b21641f`.

The post-release master delta changes no XML schema generation beyond the already
pinned 18.0 corpus. Its product-relevant Review, code-input, execution-mode,
navigation/leave-dialog, invalid-session, Superadmin retry, error-report, and
current Test-Controller/Speedtest behavior is represented below. Test-only,
selector-only, documentation, fixture-refactoring, and CI-artifact changes do
not create separate product requirements. The 18.2 release audit did expose
two operational security requirements that were not explicit before.
Configurable Superadmin password length/pattern enforcement is represented end
to end; optional signed browser-computed proof-of-work now protects admin,
participant-login, and second-code entry independently. The production Compose
boundary now also owns configurable HSTS and one-time secret-file administrator
bootstrap without exposing the credential through source, environment, runtime
diagnostics, or service logs.

The seven commits after the previous `6455e2654` audit point publish the
18.3.0 beta, update dependencies/build configuration, and adapt the Original's
API-test multipart client to `multi-part` v4. They add no product route, schema,
or runtime behavior requirement. Regenerating `definitions/browsers.json` does
change the participant-login compatibility contract: Firefox advances to
140/153–154 and iOS Safari/Safari to 26.5–26.6, while Chrome/Edge remain at
150–151. The rewrite pins and tests that updated list below.

The five commits after the previous `18.3.0-beta` audit point publish 18.3.0,
correct one response-report OpenAPI field from a string to its already-real
array shape, split install/update bootstrap scripts from their release-specific
implementations, quote the existing brute-force scope default correctly, and
make the Original's Compose project name configurable. They introduce no new
product route or runtime policy. The rewrite already returns structured response
collections and its unnamed Compose resources inherit Docker Compose project
isolation; the documented smoke command explicitly exercises
`COMPOSE_PROJECT_NAME`. No capability status or weighted estimate changes.

The seven commits after the previous `401bdab83` audit point move the Booklet
and Testtaker editor schemas into the external documentation build, replace the
old lowercase editor-schema projections with uppercase 18.0 JSON projections,
and strengthen the existing Review-mode code-word E2E flow by requiring its
notification to close on request. The rewrite validates the source XML rather
than those editor-only JSON projections, and its pinned 18.0 Booklet/Testtakers
corpus already covers the represented XML structures. The Participant UI now
retains the visible Review/Demo/Trial code-word notification across successful
gate entry until the participant explicitly closes it; the current Original
text-field Controller case gates that complete lifecycle in Chromium. The
remaining commits only relocate or rebuild documentation. No capability status
or weighted estimate changes.

Status:

- `done`: usable end-to-end in the rewrite and covered by an automated check
- `partial`: a usable vertical slice exists, but important original behavior is missing
- `missing`: no usable product flow yet

Priority:

- `P0`: blocks credible test delivery or migration from the original
- `P1`: required for operational parity in a first production rollout
- `P2`: important follow-up after the first controlled rollout

## Audited completion snapshot

Against the release and master revisions above, the rounded engineering
estimate is **94% functional parity (uncertainty about +/- 3 percentage
points)**. The estimate weights P0/P1/P2 capabilities 5/3/1, treats every
`done` row as complete, and scores each `partial` row from its concrete
remaining behavior rather than from source-line counts. It therefore includes
the newly recorded 18.2 security requirements, including the now-complete
password-policy, proof-of-work, HSTS, and secret-file bootstrap boundaries, and
does not treat test-only upstream churn as missing application behavior. This
is a dated planning estimate, not evidence that every production package or
deployment has passed acceptance.

A fresh upstream fetch on 2026-09-06 confirmed the latest Original at
`401bdab833720a2e18664643bcb5df81fda09f7a`, four commits after the published
18.3.0 release. The updated generated browser list is already represented as a
completed contract; the post-release changes are deployment-script,
configuration, documentation, and Compose-isolation maintenance whose effective
contracts are already met by the rewrite. No new incomplete product capability
changes the weighted estimate. The earlier audit did,
however, turn one previously broad "rare file-graph"
gap into the explicit mixed-ZIP acceptance requirement below. That requirement
is now closed. Its implementation raises the evidence within the already-
partial package-intake, XML-validation, and dependency-graph rows, but does not
add or complete a separately weighted capability and therefore did not by
itself change the then-rounded 93% estimate. Operator-guided resolution of ambiguous loose
workspace dependencies is now closed as well: the import diagnostic exposes
the exact candidate source-package IDs, Angular requires an explicit choice,
and the server validates that choice before continuing the remaining automatic
transitive closure. This likewise strengthens existing partial rows without
changing their weighted status or the rounded estimate. Selected deletion
graphs are now closed for the same bounded workspace-file workflow: the batch
resolves roots before their selected dependencies regardless of request order,
supports multiple dependency levels, and retains a dependency when its selected
root fails confirmation or another guard. This removes the known
earlier-mutation deletion gap but leaves concurrent graph changes and broader
replacement graphs in the partial capability, so the then-current rounded
estimate remained 93%. The explicit non-WHATWG XML decoder allowlist now also covers ten
additional IANA-registered DOS/IBM families (`IBM775`, `IBM855`, `IBM857`,
`IBM860`, `IBM861`, `IBM862`, `IBM863`, `IBM864`, `IBM865`, and `IBM869`) with their
registered XML-name-compatible aliases. This further narrows the rare-encoding
part of the existing partial package-intake row without admitting transport
codecs or changing the rounded estimate.

Strict XML byte-sequence validation now rejects malformed UTF-8, UTF-16,
UTF-32, Shift_JIS, and other supported WHATWG multibyte input before replacement
characters can reach normalization. A mixed-ZIP gate proves that the damaged
Unit and its dependent Booklet/roster are quarantined while a complete sibling
graph still stages across memory, file, and SQLite. This narrows the existing
partial encoding/XML/package rows without changing the rounded estimate.

The ZIP filename boundary now also follows the Original's libzip behavior.
Entries with the language-encoding flag require fatal UTF-8 decoding; one
malformed flagged name rejects the complete package as
`source_document_zip_invalid` rather than silently introducing a replacement
character. Legacy CP437 names and correctly bound Info-ZIP Unicode Path fields
remain accepted. This closes the identified archive-open differential inside
the existing partial package-intake row and does not change the rounded
estimate.

The production STARS recovery gate closes the known browser-outbox
capacity-loss case: once all 200 validated slots are occupied, a 201st
independent Unit is rejected with visible failed-save and retry behavior rather
than evicting an older secured response. The final interruption gap is now also
closed: a complete Chromium browser-process crash after the origin store has
settled, followed by relaunch from the same persistent profile, proves that all
28 pending STARS Unit responses survive and drain without a `pagehide` handoff.
Together with the hard-reload, mid-drain, page-close, Service-Worker, and
capacity gates, this moves P0 resume/interruption from `partial` to `done` and
raises the rounded weighted estimate from 93% to 94%.

New requirements found by the 18.2/current-master audit:

| Capability | Original evidence | Rewrite status | Priority | Rewrite evidence / gap |
| --- | --- | --- | --- | --- |
| Configurable password and proof-of-work policy | 18.2 `Password`, `SessionController`, `/session/challenge`, `/session/person/challenge` | done | P1 | the rewrite applies one deployment-configurable administrator-password minimum and JavaScript regular-expression rule to every password write while preserving sign-in for existing passwords after policy changes. Optional SHA-256 browser proof of work is independently selectable for administrator credentials, all participant logins, and second codes; the global admin and participant scopes also prevent an omitted required password from cheaply filling their failure sinks. Angular uses `altcha-lib` Workers like the Original. Signed short-lived tokens bind a keyed credential digest without exposing the credential, accept only the current or explicitly configured previous key ID, and are atomically consumed in memory/file/SQLite/Postgres. Startup and preflight validate scopes, secret length, distinct rotation keys, work range, and TTL; secret-free runtime configuration drives disabled-mode-compatible clients. Unit/API gates cover credential binding, expiry, replay, controlled rotation, redaction, password-omission resistance, and rate-limit composition, while production SQLite/Chromium proves all three scopes end to end |
| Production TLS and bootstrap secret controls | 18.2 `HSTS_ENABLED`, `ADMIN_INIT_PASSWORD`, `SERVER_KEY` deployment contract | done | P1 | baseline security headers remain universal, while the production deployment overlay enables a fixed one-year `Strict-Transport-Security` policy with explicit environment override for an upstream-owned boundary. A separate one-time bootstrap overlay mounts the initial administrator password as a Docker secret into runtime preflight and the API, validates UTF-8/size/password policy before serving, creates exactly one platform administrator on an empty store, and leaves existing credentials unchanged on restart. Diagnostics expose only effective/configured booleans; the production Compose smoke generates a fresh secret, proves HSTS, sign-in, duplicate-bootstrap rejection, and absence of the value from diagnostics, container environment, and service logs. The bootstrap secret is unmounted after first-deployment verification. Proof-of-work signing secrets retain their documented bounded two-deployment rotation with no source/default/log exposure. Equivalent ingress/secret-manager controls remain acceptable; identical Original environment-variable names are not required |

Closed acceptance requirement from the current Original workspace-import
tests:

| Requirement | Original evidence | Current rewrite behavior | Priority | Acceptance condition |
| --- | --- | --- | --- | --- |
| Dependency-isolated mixed-ZIP import | `WorkspaceTest::test_importUncategorizedFiles_zip_rejectInvalidUnitAndDependantFiles`, `...rejectInvalidBookletAndDependantFiles`, and `...handleSubFolders` | done: ZIP members are validated before graph normalization. Entry errors become explicit quarantine warnings; invalid Units remove dependent Booklets and their Testtakers rosters, while invalid Booklets remove only dependent rosters. Independent resources and Units keep the aggregate accepted without inventing a release, and a complete valid sibling graph still stages normally. Roster extraction receives the accepted-path set, so rejected Testtakers entries cannot mutate participant data. Unsafe paths, case-insensitive archive/typed-ID collisions, manifest-ID collisions, and cross-file roster/resource identities remain package-wide failures | P0 | equivalent fixtures cover the invalid-Unit cascade, invalid-Booklet cascade, and nested invalid plus valid sibling Unit. They assert exact rejected entry/dependency diagnostics, no roster mutation for rejected graphs, and the valid nested release plus accepted roster across memory, file, and SQLite. The complete Original compatibility corpus remains green |

## Current remaining-work queue

The capability matrix below is authoritative for completion status. This queue
contains only work that is still open after the 2026-09-07 upstream audit;
participant execution modes and instance branding are no longer listed because
their matrix rows are `done`. QR capture is reopened by the independently
reproduced native-engine stall recorded above.

| Order | Priority | Remaining capability | Concrete acceptance gap |
| --- | --- | --- | --- |
| 1 | P0 | Production package and dependency corpus | Add further real production packages and cover the remaining rare XML lexical facets, encodings, archive layouts, and ambiguous/cross-file dependency graphs without weakening quarantine or duplicate protection. The IANA-registered Latin-6/Latin-8 aliases, Baltic IBM775 family, international IBM500 EBCDIC family, and strict malformed multibyte rejection are now covered through the durable-store matrix. |
| 2 | P0 | Adaptive and runtime-policy corpus | Exercise broader production coding schemes and nested combinations of adaptive states, timers, completeness locks, code gates, and leave-once navigation across the durable-store and browser gates. The byte-exact current frontend controller fixture closes the nested Root/outer/inner timer, two-stage code, and dimension-specific completeness precedence. A schema-conformant extension of the hash-pinned current `CY_Bklt_Adap-1` production package proves that hidden-route restrictions stay dormant and that its real coding-driven professional route activates code, timer, response completeness, allowed timer leave, and testlet leave-once atomically across memory, file, and SQLite. A dedicated production-built SQLite/Chromium gate now drives the same current Player through the visible Beginner-to-Professional reroute, code entry, timer/leave-lock presentation, completeness denial, successful allowed leave, and disabled locked re-entry. Broader production schemes and packages remain. |
| 3 | P0 | Verona Player-family and API hardening | Add further production Player families and metadata/API edge cases, and broaden compatibility evidence beyond the hash-pinned IB feasibility snapshot. The IB runtime now executes interactively and its Unit state survives participant reloads; visual answer restoration remains unavailable because the upstream feasibility Player never applies supplied Unit state on start. |
| 4 | P1 | Workspace batch edge cases | Add broader replacement graphs outside the now-guarded import/assembly paths. Guided ambiguity diagnostics carry an opaque revision of the exact workspace file population shown to the operator; every selected retry must echo it, and any intervening replacement/upload/delete fails closed as `source_document_workspace_dependency_selection_stale` until the ambiguity is refreshed. The final automatic dependency snapshot and manually reviewed assembly now reserve their source package plus lineage event atomically against the complete source-package/activity revision in memory, file, SQLite, and PostgreSQL. A concurrent upload, replacement, deletion, or second assembly therefore returns a retryable conflict without a partial aggregate; store races prove exactly one package/event pair can win a revision. Source deletion closes its separate request-time race as well: the application hashes every dependency-relevant file state and assembly/replacement edge used for readiness, all stores compare that revision atomically with import/release guards, and PostgreSQL serializes reference mutations on the workspace row. Store tests cover both a newly added root and an in-place root-document change; the existing durable API matrix retains request-order-independent multi-level deletion with failed-root retention. Replacement lineage also distinguishes retained audit history from live successors: deleting a rejected replacement and its failed import cannot leave the valid predecessor falsely superseded. A three-generation rollback proves that deleting a live chain tip reopens only its direct predecessor for another replacement while the original remains superseded by its still-live child across every durable API store. Broader replacement-lineage behavior remains. |
| 5 | P1 | Additional system-check variants | Reconcile more original system-check definitions, report sets, and embedded Player families beyond the currently pinned 18.0 configurations. |
| 6 | P2 | Remaining presentation combinations | Gate uncommon historical package-defined participant text and presentation combinations that are outside the complete current participant/monitor catalogs already implemented. |
| 7 | P1 | Original camera acceptance | Owned shipped workers avoid the diagnosed native startup stall, and four actual image/live-camera sequences pass. Require physical hidden-window stream pause/resume rather than treating the automation always-visible state as proof, source-exact printed-page/QR-region and camera-facing framing, and fresh complete-flow/Original capture-layout acceptance. Keep the separate native visibility gate and its failed prerequisite evidence. |

The adaptive-plus-restriction gate starts from the hash-pinned current upstream
booklet, retains its Unit, coding scheme, and Verona Player byte-for-byte, and
applies only schema-valid Booklet additions in the test package. It asserts
compiled restrictions,
adaptive visibility before and after coding, absence of hidden-route timer/code
effects, the activated code and timer lifecycle, completeness denial without
side effects, allowed timer cancellation, leave-once re-entry denial, and the
four corresponding Original-compatible test-log families. Its independent
SQLite/Chromium companion proves the same composition through the actual
Participant route and current Verona 6.0.5 Player: the hidden Professional
restrictions remain absent on the Beginner path, real answers trigger the
coding-derived route, the code gate starts the timer, incomplete navigation
stays in place without locking, and a completed response leaves the block while
cancelling its timer and disabling the locked Professional Unit. The upstream
sample Unit is hash-verified before the browser package adds `required` to its
first otherwise-all-optional input; this minimal definition change makes the
real Player expose both sides of the authored response-completeness rule.

## Capability delivery evidence

The following table retains the detailed implementation evidence that led to
the current queue, including capabilities that have since reached `done`.

| Historical order | Priority | Recorded capability | Detailed delivery evidence |
| --- | --- | --- | --- |
| 1 | P0 | Original package dependency corpus expansion | A pinned 14.3/15.1/17.4/17.6/18.0 corpus now gates 115 booklet imports, including the historical and current three-Booklet root Sample packages, the historical 17-case and current 27-case `CY_Bklt_TC-*` controller packages, all four legacy `CY_Bklt_BkltConfig_*` package variants plus all 51 current 18.0 BookletConfig cases, both historical and current two-booklet/five-unit/12-login Session-Management packages, the current official Adaptive package, the current two-booklet Aspect sample, and both the historical and current Group-Monitoring booklet packages with their participant, scoped monitor, and two profiles. The complete current 13-file upstream E2E fixture directory is independently byte-pinned: both valid 18.0 Booklets, the current same-ID collision, the 18.0 roster without SysCheck, eight invalid XML documents, and the standalone resource execute across memory, file, and SQLite while their historical generations remain intact. The current root Sample package pins all three 18.0 Booklets, both 17.4 Units, Verona 6.0.5, both 18.0 SysChecks, and the expanded 18.0 roster; its added `test2` account and participant/monitor ViewSettings plus dependency delivery and both SysCheck report flows run across memory, file, and SQLite. The current 27 Controller booklets, all five current Units, Verona 6.0.5 Player, and the byte-exact current 18.0 36-login `CY_Logins_TestController.xml` roster additionally run as one activated workspace package across memory, file, and SQLite; real Demo, Review, Hot-Return, and Hot-Restart accounts prove mode policy, code/time enforcement, response restoration or clean restart, and monitor visibility, while the historical package remains independently pinned. The legacy four-account BookletConfig package remains independently gated, while the current package activates all 51 Booklets with the current five-Unit source pool, Verona 6.0.5 Player, and byte-exact 51-account roster; isolated real accounts prove one-to-one assignment plus the current fullscreen and browser-navigation semantics across all three stores. The current 18.0 Session-Management package proves password and second-code gates, ordered multi-booklet assignment, access-window normalization, Verona 6.0.5 resolution, and hot-return/hot-restart re-entry with response restoration across all three stores. The current Group-Monitoring package proves that its empty legacy monitor password remains a passwordless migration candidate, requires a new secure operator password during explicit account creation, retains both profiles exactly, and preserves group-isolated reads/commands plus participant-visible pause/resume/go-to/lock/unlock behavior across memory, file, and SQLite. The corpus also covers version-aware Unit and SysCheck XSD facets, DefinitionRef/player/player-resource/VariablesRef cross-validation, both prebuilt and loose multi-file execution of the original `Booklet2.xml` + `Unit2.xml` + coding scheme + Verona 6 dependency set, byte-exact import and execution of the current `CY_Bklt_Adap-1.xml` + current Unit/coding scheme/Verona 6.0.5 graph with its real two-account roster, byte-exact import and execution of the current two-Booklet/four-Unit Aspect graph with its 18.0 roster and real multi-booklet second-code login, the original differently named but byte-identical duplicate-Booklet-ID fixture plus case-insensitive typed Booklet/Unit/SysCheck, semantic Testtakers-roster, IMS manifest resource, and Verona `module-id + major.minor` resource-identity rejection at upload and inside prebuilt ZIPs, a loose five-file Booklet → Unit → definition/player → original `.itcr.zip` resource snapshot through exact and range Participant delivery in memory/file/SQLite, a full loose SysCheck → Unit → coding scheme/player snapshot with browser-side response capture, import plus browser execution of the complete original three-unit Aspect booklet with the 3.2 MB 2.12.3 player and a 16.17 MB media-heavy Voud definition, and separately provenance-pinned official `verona-player-simple` 1.0.1/API-2, 2.1.0/API-3, 4.0.0/API-4, and 5.2.0/API-5 plus historical ABI 3.3.0/API-2.1, current ABI 5.0.0/spec-5/runtime-API-4, historical Speedtest 1.2.0/spec-5/runtime-API-4, current Speedtest 3.3.0/API-5.2, and current Aspect 2.12.6/API-6 packages; remaining work is more production packages, rare file-graph constraints, and further real-player families. |
| 2 | P0 | Testlet adaptivity | Original adaptive state definitions, condition aggregations, persisted `BOOKLET_STATES`, `Show` routing, nested `Testlet` paths, participant-assignment state presets and same-booklet preset variants, server-side IQB coding-scheme derivation, `CodeToEnter` gates, server-authoritative `TimeMax` execution with configured warnings, durable `LockAfterLeaving` rules, and dimension-wise `DenyNavigationOnIncomplete` inheritance now extend the versioned runtime model. Schema-aware imports reject a State without the conditionless fallback required by the original and reject unsupported State/Option/condition attributes or children instead of silently changing the route; `or` remains the original Score-only fallback. Every tracked response variable now exists as the original `UNSET`/`null` value before its first player response, so initial Status/Value conditions and Score fallbacks route correctly before server coding replaces them; a present empty status retains its distinct raw value instead of being coerced back to `UNSET`. Repeated variable IDs across IQB subforms follow the original ID-only, ordered last-write-wins rule before coding. Server-coded `CODING_COMPLETE` is gated through both textual and original status-rank comparisons. `Mean` preserves the Original operand-by-operand division order before six-decimal truncation, including a boundary case where sum-first arithmetic would select a different route. Original-comparable `Value` semantics are now gated for null, booleans, deterministically sorted numeric/string arrays, aggregate `NaN`, aggregate `Infinity`, and shallowly accepted malformed values without empty-string coercion. Adaptive extraction also follows the current Original's case-sensitive IQB-standard type recognition and package-level response range (`min=1`, `max=1`): lowercase Major 1 responses can select a route, while persisted Major 2+ or differently cased Player state remains available for restoration without changing Booklet States. The current official Adaptive package and byte-exact `CY_Logins_Adap.xml` roster run all five upstream scenarios across the store matrix: default Beginner, value-driven Professional, coder-driven Advanced, Review preset with Bonus, and Review override to Advanced without Bonus. The production-built SQLite/Chromium gate additionally combines its real coding-driven route with a schema-valid code gate, timer, response lock, allowed leave, and leave-once lock through the visible Participant UI. Broader production schemes and packages remain. |
| 3 | P0 | Participant execution-mode completion | The six original participant modes now share an exact capability matrix and govern import, sessions, saving, restrictions, open-run/study-monitor visibility, remote commands, participant-authored test/unit/task-page reviews with priority, multi-category metadata, immutable browser/original-unit provenance, and editable adaptive paths in Demo/Review/Trial. The current Original `showCode` flag is enforced as a visibility boundary rather than an unlock shortcut: Demo, Review, and Trial expose the authored code beside an empty, still-locked input, while Hot Return, Hot Restart, and Simulation omit it from the participant contract and DOM; all modes require a successful server-side entry. The current non-enforcing timer boundary is likewise exact: Demo/Review/Trial omit the `confirm` dialog, show the Original test-mode explanation, interrupt `confirm`/`forbidden` timers with stable remaining time while outside the block, and resume only on re-entry; `allowed` still cancels the timer. Non-saving modes keep Verona responses in memory just long enough to satisfy enforced presentation/response locks, navigate, derive the active adaptive path, and complete, while omitting response rows, Player logs, outbox entries, and browser session snapshots. Reopening a non-saving Demo, Review, or Simulation run reuses its run but restores its response-free automatic path and fresh restriction state: current Unit, closed code gates, timers, timed closures, leave locks, and monitor unlocks are reconstructed exactly as at launch; explicit adaptive choices and Review comments remain available. Completion presents a terminal browser projection but persists that same run as open and freshly reset, matching the original starter's reusable `running` test instead of consuming the booklet assignment. The official 36-account Controller roster now independently exercises its four declared modes against the exact assigned original booklets as a complete workspace package. |
| 4 | P0 | Verona resource and delivery hardening | Original nested `.itcr.zip` packages now reach players through `directDownloadUrl`, including browser gates for byte-exact full, HTTP single-range, and bounded `multipart/byteranges` fetches from the originless sandbox; participant resources advertise byte ranges, return exact `206`/`416` responses, expose range headers through CORS, and answer the multi-range preflight required for media seeking. Separately uploaded original `.itcr.zip` packages also resolve transitively from loose Unit dependencies into an audited immutable workspace snapshot, with exact lineage, extraction, current-state projection, and full/range Participant delivery gated across memory, file, and SQLite. The pinned original Verona 6 sample runs its real unit definition in the Angular host, persists raw responses and Player logs, drives adaptive routing, restores state after reload, forwards debounced window-focus state into test-wide `FOCUS` logging, and keeps failed or page-close-pending saves in a durable browser/Service-Worker outbox for automatic reconnect, reload, and closed-view delivery. The separately pinned official `verona-player-simple` 1.0.1 gates a real API-2 handshake, legacy meta-element ready declaration, object-valued `dataParts.all`, top-level `playerState`, `targetRelative` navigation, and `unitCount`-controlled Player navigation. Version 2.1.0 gates a real API-3 handshake, early JSON-LD import, object-valued legacy `dataParts`, Player-originated forward/back navigation, return restoration, and full reload restoration in Chromium/SQLite. Official versions 4.0.0/API-4 and 5.2.0/API-5 independently gate the experimental `$schema`-only and metadata-2.0 formats, string-valued `dataParts`, the same navigation path, return restoration, and reload restoration. The independent official EVA 1.0.0 Player validates canonical historical HTML metadata at import and gates an API-2.1 session despite its published Ready bug: the host corrects a reported module version only when it exactly matches embedded metadata whose API declaration is supported; arbitrary incompatible versions remain rejected. Its JSON-string `allResponses` state survives a production Chromium/SQLite reload. The original IQB Aspect 2.12.3 player independently gates an API-6 handshake across its complete three-unit booklet, a text and radio response with page state, four embedded images from a 16.17 MB definition, host navigation in both directions, and reload restoration. The current official Aspect 2.12.6 release independently combines metadata 2.0/spec 6.0/runtime API 6.0 with the byte-exact current Original sample Unit, persists all three JSON-string `iqb-standard@1.0` data parts, and restores text, radio, and page state after reload. Separately reported player/unit states are merged, foreground navigation cannot starve behind eager autosave, and the Participant UI keeps a typed current-state cache instead of repeatedly parsing production-sized definitions. A scope-limited, installable App-Shell Service Worker restores the cached Participant frontend after a real offline reload without caching APIs or test content, and uses a separate bounded IndexedDB queue plus Background Sync for pending responses. Stable delivery IDs make repeated API submission idempotent for responses, Player logs, and audit activity. Bundled JSON-LD metadata is validated against the early `@id`/`@type`/`apiVersion` draft, the experimental `$schema`-only shape, legacy 1.x/2.x, and strict 3.0/3.1 field structures; the declared API version gates compatibility, while a reference suffix is matched to the module's SemVer major/minor version. Metadata-free legacy players import with an explicit warning because only the runtime handshake can establish their API compatibility. Additional player families remain. |
| 5 | P1 | Workspace file administration | Package-backed files are browsable/downloadable, classified by the five original content types, filterable in API/CSV/Angular, and support guarded aggregate deletion plus immutable replacement. Replacement package and lineage edge are reserved atomically against the exact workspace source-package revision in memory, file, SQLite, and PostgreSQL; concurrent requests cannot create two active successors, an already superseded package fails closed, and only the latest lineage tip can be replaced. Matching the Original workspace table, operators can sort the complete filtered read before its limit by file name, stored size, or upload time in either direction; the choice persists in Angular and the CSV export uses the same deterministic order. The list contract also separates total filtered matches from the returned limit and carries a complete workspace health summary: valid, pending, invalid, and warning-bearing files plus the same status counts for every Original type and the rewrite package type remain visible in Angular even when filters exclude them from the current window. The original unrestricted multi-file picker and upload queue are represented by a bounded 200-file best-effort flow: files are read and sent sequentially as byte-preserving Data URLs, `.voud`/`.vomd` and HTML media types are inferred deterministically, later files continue after an individual duplicate or validation error, and Angular reports live processed/selected progress, the exact current file, a distinct workspace-refresh phase, and every final accepted/rejected item while retaining successful files for reviewed assembly. The picker is disabled during the active batch. A production Chromium/SQLite gate holds the fourth request to prove the intermediate 3/4 state, after first proving that a successful upload can make the immediately following differently cased filename fail as a duplicate without rolling back that mutation or stopping the remaining real `.voud` definition and extension-unknown binary resource; the latter also retains byte-exact download and refreshed workspace projection. The original multi-file delete workflow is likewise represented by a bounded, role-protected Angular selection and API batch report: each exact-name-confirmed aggregate is rechecked independently, safe files and unused derivatives are deleted and audited, while still-used, missing, disallowed, and unexpected outcomes remain separated for retry. Matching the Original's recursive file-relation guard, a loose Unit/resource/Booklet dependency now remains undeletable while an active, non-superseded workspace source references it; readiness and the delete mutation expose the exact referencing source-package ID, and deletion succeeds after the referencing root is removed. Current unique graphs are derived before import, while the latest audited guided snapshot retains the exact chosen relationship through ambiguity and moves the blocker only after a replacement has actually been selected in a new import. The mixed-success delete path is gated in production Chromium/SQLite and the API contract, including dependency deletion, is gated across memory, file, and SQLite. Source detail derives a typed direct/transitive graph across assembly members and imported booklet/system-check/unit/resource relationships. A loose Booklet or SysCheck import resolves a unique transitive workspace chain through Unit, player, definition, variables, coding scheme, and player resources into an audited immutable dependency snapshot. Ambiguous legacy names return structured candidate IDs instead of guessing; Angular offers one action per candidate, the server rejects invalid, duplicate, root, and unused selections, and the chosen package is carried through any later ambiguity until the remaining transitive chain is complete. API and production Chromium/SQLite gates prove the selected immutable snapshot contains the root, the chosen candidate, and all unique downstream dependencies while excluding the rejected alternative. Result administration now has its own group inventory below. |
| 6 | P1 | System check hardening | Current byte-exact 18.0 `SysCheck.xml` definitions import without creating an empty test release. The current byte-exact 18.0 `CY_SysCheck_2.xml` adds the original same-workspace two-check starter: Angular selects both checks independently, runs measured and configured-skipped network paths, reports an unanswered required field without trapping the participant, renders all six question types, executes the resolved Verona item, saves with the check key, and keeps report statistics/deletion isolated by check. Runtime compilation preserves both textual and numeric XML Schema boolean spellings for `skipnetwork` and question `required` after validation. The public cache-disabled server-time contract reproduces the Original clock check against the configured participant IANA timezone; Angular highlights deviations from 60 seconds and timezone mismatches and retains both values in the report, with an explicit warning fallback when time is unavailable. The same environment stage applies the Original 800 × 600 minimum screen-resolution warning and report IDs, and now captures the Original's UAParser-derived CPU, device, browser/version, operating-system/version, navigator, and available plugin fields in label order. Chromium forces a complete mobile identity and proves those values through capture, durable detail, and CSV export. The API path is gated across memory, file, and SQLite. Loose SysCheck, Unit, coding-scheme, and Verona files resolve into audited immutable snapshots; the referenced Unit definition/player are retained with each check and missing packaged Units fail with a stable diagnostic. Imported `sys-check-login` candidates become isolated workspace accounts that support concurrent device sessions and authorize report saving under the login name without exposing the report key. Configuring any such account activates the original instance-wide login mode, hides the anonymous flow, resolves the authenticated workspace scope, and closes the report-key API path. The byte-exact original `SysCheck-Report.json` is pinned and migrates through API and Angular while preserving its source date, filename, file timestamp, section order, scalar values, and original check label; legacy BOM/semicolon CSV plus JSON-with-`fileData` exports are reconciled against it. Operators can select up to 200 report files or an original report directory, receive per-file migration failures, safely resume without duplicating unchanged files, inspect OS/browser/rating distributions, and delete selected check report sets. Additional original configurations and player families remain. |
| 7 | P2 | Attachments and QR capture | Every Original Unit BaseVariable with `type="attachment"` now survives ZIP import with its authored optional format and appears in the role-scoped inventory for every started run, matching the original discovery path. `capture-image` entries additionally provide the complete durable camera workflow: API and Angular support missing/captured status, PNG/JPEG upload, inline preview, deletion, and a copyable handoff code, while other formats stay visibly conserved without unsafe capture controls. The upload route accepts both the rewrite JSON contract and the original capture client's binary-safe `multipart/form-data` field. Operators can download one or all scoped A4 QR pages with the original seven label placeholders. The lazy mobile capture route now scans those codes by live camera or QR image, verifies the target through the existing operator/group scope, captures or selects a photo, previews it, and confirms the protected upload. |
| 8 | P2 | Branding and custom-text presentation | The original instance title, expiring global warning, resettable logo, three audience themes, editable start-page HTML, and independent `Impressum`, `Datenschutz`, and `Barrierefreiheit` HTML, global < Testtakers/Login < active Booklet participant-text precedence, and global < authenticated monitor-login precedence for the complete 54-key `gm_*` contract are now usable. The eight original image slots have a platform-admin registry and global assignments, with Testtakers Group/Login assignments taking precedence for Participant presentation. Angular renders the resolved logo, login/code illustrations and companions, starter/completed cards, loading progress, and confirmation-dialog image; assigned global assets are deletion-protected. Angular also applies all 54 monitor keys, presents sanitized configured HTML on participant entry and three separately routed public information pages, and exposes all three links from every shell. The complete instance-branding surface is API-, store-, and production-browser-gated. |

The latest source-to-corpus inventory confirms that every Booklet, Unit,
Testtakers, SysCheck, Group-Monitor, Session-Management, Aspect, Verona 2–5,
ABI, EVA, DAN, STARS, and IQB coding fixture family available in the local original
repository is represented. An audit of the upstream repository at
`a5a6d25a72990d667300804c337cc5b500b01d2f` additionally pinned the previously
missing Adaptive system-test Booklet, roster, current Unit, coding scheme, and
Verona 6.0.5 Player byte-for-byte. The same audit now also pins the changed
18.0 Aspect roster and Booklet 1 plus the new Booklet 2, fourth Unit, and both
changed/new definitions. It now also pins the current BookletConfig cases 1–4,
all five shared Unit documents, Verona 6.0.5 Player, and the expanded 51-login
roster. The current two-Booklet Session-Management graph and its 12-login roster
are now pinned as 18.0 documents against those same current dependencies. A
follow-up audit at `65d28718eb6474cf5158206494096d32cd3393f9` refreshes the
current Test-Controller package to all 27 Booklets and its exact 36-login roster;
the nine upstream-refactored cases use only `toolbar_show_unit_list`, and they
execute with the current shared Units and Verona 6.0.5 Player. The current
root Sample package now also retains its three
Booklets, two Units, two SysChecks, Verona 6.0.5 Player, and expanded roster
byte-for-byte, including the added `test2` login and nested ViewSettings. Every
current upstream `sampledata` path and every changed member of the audited
Adaptive, Aspect, BookletConfig, Group-Monitoring, root Sample,
Session-Management, and Test-Controller graphs are therefore represented;
further expansion requires additional production packages or newly introduced
upstream samples.

The upstream BookletConfig system-test matrix has since grown to 51 variants.
The rewrite now pins and imports every current 18.0 BookletConfig case 1–51:
fullscreen 1/2, browser navigation 3/4, completeness 5–10, header content 11–14, header visibility 15/16,
termination locking 17/18, global navigation 19–26, page restoration 27/28,
Unit navigation 29–33, Page navigation 34–39, and toolbar, timer, and silent
presentation 40–51. The current 51-Booklet package is additionally activated
with its byte-exact 51-account roster and one-to-one participant assignments
across memory, file, and SQLite. Together with the independently retained
original four-booklet package, the complete locally available legacy/current
BookletConfig matrix is now gated.

Latest local-first presentation closure: a clean `npm run start:local` no longer
seeds a text-response-only placeholder assessment. Its three-Unit demo package
now contains a self-contained, metadata-valid Verona API 6 Player and distinct
Unit definitions. The production Angular host performs the real sandboxed
handshake, persists Player state through its normal autosave path, navigates
between Player-backed Units, and restores the response after both return
navigation and a full browser reload. The local browser smoke proves that path
without depending on test fixtures, external downloads, or network access.

Latest local-demo restart-safety closure: bootstrap now inspects the persisted
workspace roster before seeding `student-demo`. Once that login exists, an
ordinary File- or SQLite-backed application restart does not rewrite its mode,
group, display data, or import timestamp, does not clear other participant
entries or the operational-login migration inbox, and does not append a
misleading roster-import audit event. A real stop/start integration gate proves
all of those invariants in both durable adapters.

Latest production-entry closure: `/app` now resolves to a dedicated lazy Start
surface instead of rendering the complete Workspace administration before an
operator signs in. The signed-out navigation advertises only Start,
Participant, System Check, and Operator Sign-In; protected administration is
kept out of the public landing path. The initial zoneless diagnostics/config
refresh now explicitly renders its result, so the local-demo status arrives
without relying on an unrelated feature update. A production Chromium/SQLite
gate proves that the root makes no unauthorized request, stays within a 390-px
viewport, remains below a bounded presentation height, and still reaches the
complete demo Participant and administrator flows. Shared grid children also
use a zero minimum width, removing the 27-px mobile overflow observed in the
previous operator layout.

Latest protected-entry closure: when operator authentication is enabled, direct
Workspace, Content, Runtime, and attachment links now resolve the public runtime
configuration before loading their lazy feature and route signed-out users to a
focused operator form with the original destination retained as an internal
return URL. The signed-out Ops route no longer renders admin directories,
operational metrics, raw diagnostics, or an editable bearer-token field; first
deployment bootstrap remains available in an explicit disclosure. Successful
administrator or monitor authentication resumes the requested route and lets
the existing role guards narrow it further. Open-auth development deployments
still admit direct feature links. A production Chromium/SQLite gate proves the
protected redirect and return without any 401 response, while the regular UI
gate proves open-auth direct entry, bootstrap, sign-in, and post-auth diagnostic
availability.
The focused shell also suppresses the global live-context, result-preview, and
runtime-status columns before authentication. Its 390-px production rendering
has no horizontal overflow and falls from the former 5,946-px technical stack
to a bounded 1,795-px local-demo page; ordinary deployments omit the demo card.

Latest P0 Participant pause-boundary closure: participant-authored pauses and
monitor-authored pauses now persist as distinct run states across memory, file,
SQLite, and PostgreSQL. A monitor pause removes the Verona iframe and every
fallback response/navigation control from the live Angular route, exposes only
the configured pause message and supervisor-waiting guidance, and cannot be
released by either Participant Resume or session re-entry. A Player save already
secured in the local/Service-Worker outbox may still arrive after the monitor
command, but the server keeps the run and its testlet timers paused, refuses any
piggybacked Unit navigation, and stores only the buffered response/log payload.
Participant-authored pauses retain an explicit Continue action. API coverage
pins the `test_run_monitor_paused` boundary and pause-preserving stale delivery;
SQLite coverage pins restart persistence, and the production-built live-monitor
Chromium gate proves pause presentation, Player teardown, absent Participant
Resume, monitor-only continuation, and Player restoration.

Latest P0 Participant completion-boundary closure: the original Test Controller
guards the Unit host once a run reaches `TERMINATED`; the rewrite now applies the
same terminal presentation to `completed`. The active Angular route replaces the
entire Unit surface with a dedicated completion state that retains only session,
run, saved-progress, and completion context. Verona and fallback players,
response fields, adaptive routing, Review, timers, Unit menus, navigation, save,
resume, and completion controls are no longer present in the DOM. This boundary
also survives direct session re-entry. Production-built Chromium/SQLite gates
prove both participant-authored completion with final-draft autosave and the
monitor's atomic `complete_and_lock` path, including Player teardown and absence
of every participant mutation control.

Latest P0 Participant controller-error boundary closure: the original Test
Controller guards the Unit host while its controller state is `ERROR`. Active
Verona load and runtime failures now promote the Rewrite from a Player-local
warning to the same route-level boundary. Angular removes the iframe, fallback
response controls, adaptive routing, Review, timer, Unit menus, navigation,
connection state, and every session mutation command; only the layered
`booklet_errormessage`, bounded technical detail, and the Original's fixed
`Neu laden` action remain. Recovery performs a full page reload, restores the existing
session and response, and uses a tab-local marker to persist exactly one
`CONTROLLER=ERROR` followed by `CONTROLLER=RUNNING` after the replacement Player
starts successfully. The production-built SQLite/Chromium gate proves the DOM
boundary, disabled entry commands, fixed reload label, de-duplicated error log,
response preservation, and successful Player restoration.

Latest P0 Participant route-separation closure: the original Starter and Test
Controller are separate routes, so a running or paused test never exposes
editable tenant, workspace, login, password, group, Booklet, Session, or Unit
fields beside the Player. The Rewrite now applies the same presentation
boundary: once a run opens, the complete entry card leaves the DOM and the
Current Test surface becomes the sole participant workspace. A compact runtime
toolbar retains only session re-entry/copy, local leave, configured reload, and
fullscreen actions; the controller-error guard removes those session actions as
well. Completion restores the Starter so the participant can select another
assigned Booklet or leave. Production-built Chromium coverage proves direct
start, hot-return re-entry, pause/continue, full-page reload, controller error,
recovery, completion, and Starter restoration across that boundary. Matching the
Original long-list Starter, an intersection-driven `Unten geht es weiter`
control appears only while the remaining actions are below the viewport,
scrolls them into view, and then removes itself; the compact-height production
browser gate proves the complete visibility lifecycle.

Latest P0 non-saving-mode re-entry closure: the original Demo and Review E2E
flows discard Unit and Test state when the participant returns to the starter,
so opening the same test again begins at its start page even though the same run
is reused. The Participant resume service now resets every non-saving run to
the first Unit visible under its current adaptive path instead of restoring the
last visited Unit. Responses and logs remain absent as before; explicit adaptive
choices and separately stored Review comments survive the reset. The execution-
mode integration gate proves Demo path selection plus reset and Review comment
retention, while saving modes retain their existing hot-return behavior.
Simulation now evaluates the current Verona response transactionally for
navigation and completion without persisting that response. Its production
Angular gate proves that completeness locks can be satisfied and the run can be
completed while the server response/log stores, browser outbox, and Local
Storage remain empty. Transient automatic adaptive routing is available within
the run and is recomputed from the response-free state on re-entry; explicit
Demo/Review overrides remain durable. The same re-entry now also discards every
unsaved restriction state that the original keeps only in its Test-state buffer:
accepted Testlet codes, active/closed timers, unit/Testlet leave locks, and
temporary navigation/whole-test unlocks. Simulation therefore presents its
code gate again and starts a fresh timer while retaining the same open run ID.
Completing Demo, Review, or Simulation likewise leaves that run reusable: the
active browser receives its completion confirmation, while the durable state is
already reset for the next starter entry. API gates cover memory, file, and
SQLite persistence; the production Angular/Chromium gate completes a Simulation,
proves the empty reset state, and starts the same run ID again at its code gate.

Latest P0 operational-only Testtakers closure: original rosters that contain
only `monitor-group`, `monitor-study`, or `sys-check-login` entries are now
accepted as explicit account-migration input instead of failing because they
have no participant rows. The API returns zero participant inserts/updates,
preserves the password-redacted migration candidates and resolved profile,
custom-text, group, and access-window context, and records the migration-only
classification in workspace activity. Angular previews the candidate count and
password boundary before import, keeps participant-link generation disabled,
and exposes the existing account-preparation handoff after import. Memory API
coverage and a production-built SQLite/Chromium gate prove the complete path;
file and SQLite API adapters share the same contract gate. The redacted
candidates now persist as a workspace read model across memory, file, SQLite,
and PostgreSQL. The saved-roster API returns that inbox, a later roster import
replaces it, and Angular hydrates it during runtime refresh. The browser gate
clears the local candidate snapshot before reloading and proves that the
workspace inbox returns from SQLite while the raw roster and source password
remain absent from Local Storage.

Latest P0 current Testtakers JSON closure: native objects and serialized JSON
that follow the current 18.0 schema now map canonical `groups[].logins[]`,
`Login.name`, ordered `booklets[]`, whitespace-separated second codes,
execution modes, access windows, custom texts, view settings, and inherited
Group < Login asset assignments into the same durable Participant model as XML.
The same source is split into password-redacted `monitor-group`,
`monitor-study`, and `sys-check-login` migration candidates, including resolved
Group-Monitor profiles, filter negation, booklet-list visibility, access
context, and unresolved profile references. Contract coverage gates participant
and operational parsing plus asset precedence. The memory API gate imports a
mixed native JSON roster, persists both read models, reads them back unchanged,
and proves that neither source password appears in either response.

Latest P0 current Testtakers JSON package closure: canonical JSON roster files
now participate in the same immutable workspace import graph as Testtakers XML.
Loose JSON roots contribute their ordered Booklet references to automatic
dependency assembly, receive the same case-insensitive roster identity guard,
and import participant assignments, state presets, and second codes from the
assembled archive. Manifestless Original-style workspace ZIPs discover mixed
XML and JSON rosters in arbitrary folders, persist participant and operational
logins together, retain the source filenames in import/audit read models, and
keep every participant, monitor, and system-check password out of responses.
JSON roster Booklet references pass the same package-wide existence check as
XML and reject a missing ID with `source_document_testtakers_booklet_missing`.
Memory API gates cover both the loose JSON → Booklet → Unit graph and a mixed
XML/JSON workspace ZIP through activation, authentication, and repeated import.

Latest P0 Testtakers JSON validation closure: unambiguous current-schema roster
documents are structurally and semantically inspected before dependency
discovery or roster parsing. Standalone packages and JSON entries anywhere in
a ZIP now reject an invalid root, missing metadata, unknown schema properties,
empty or duplicate groups/logins, missing group/login IDs and labels,
unsupported login modes,
syntactically invalid, impossible, or reversed access windows, malformed or
conflicting Booklet/Profile assignments, unknown monitor-profile references,
invalid XML-compatible Booklet state presets, duplicate/unknown asset slots,
empty asset filenames, invalid ViewSettings/code-input values, and malformed
Group-Monitor profiles or filters. The stable
`source_document_testtakers_json_invalid` diagnostic carries an exact JSON path;
direct roster intake returns `participant_roster_json_invalid` for the same
failures. The supported Booklet `state` compatibility extension remains
explicit and a valid multi-state preset is proven from parser through durable
roster projection, while generic runtime JSON and the older nested participant
JSON format stay separate from current Testtakers detection. Memory and SQLite
API gates prove that rejected documents create neither a content release,
participant or operational-login rows, nor a roster-import activity event.

Latest P0 Testtakers-schema closure: the byte-exact original
`Testtakers_withoutSyscheck.xml` E2E roster extends the pinned corpus with the
15.2 generation, nine participant accounts, four monitor accounts, no profiles,
and no system-check login. The importer now follows the declared roster XSD:
monitor profile containers/references require 15.3, Booklet state presets and
extended profile/filter fields require 15.4, and per-login `ViewSettings`
require 17.6. A 15.4-compatible modern roster remains accepted, while four
cross-generation mixtures fail with stable diagnostics. Corpus/API gates prove
byte identity, participant/operational separation, custom-text retention,
idempotent legacy updates, and the version boundaries across memory, file, and
SQLite.

Latest P0 Testtakers 18.0 asset-assignment intake closure: group- and
login-level `<AssetAssignments>` now pass generation-aware schema validation,
including child/attribute/cardinality/order checks and unique non-empty slots.
The roster parser applies the original Group < Login precedence and preserves
the resulting filename map for participant and password-redacted operational
logins. File, SQLite, and PostgreSQL adapters retain participant assignments;
API and restart tests cover import and persistence. Schemas before 18.0 reject
the new container explicitly. A platform-admin registry now uploads or replaces
PNG/JPEG/WebP assets by original filename with the Original's 2 MiB limit,
persists them in every store, exposes bounded public image delivery, and blocks
roster imports that reference missing filenames. Platform admins can now assign
global defaults for all eight original slots in Angular; participant-specific
assignments override those defaults at runtime. Entry, second-code, starter,
loading, completed, and confirmation states render the resolved assets, and an
assigned global asset cannot be deleted until its slots are cleared. API,
store, and production-built SQLite/Chromium gates cover the complete registry,
assignment, delivery, and presentation path.

Latest P0 adaptive initial-state closure: the server now mirrors the original
Testloader by registering every variable referenced anywhere in a state
expression as `{status: "UNSET", value: null}` before any Unit response exists.
This makes launch-time `Status=UNSET`, `Value=null`, and Score `or` conditions
executable instead of treating their variables as absent. The existing
import-to-coding gate now proves all three initial branches and their transition
to coded status, value, and score branches after the first IQB-standard save.

Latest P0 adaptive subform closure: the same coding gate now sends two ordered
IQB data parts whose subforms contain repeated variable IDs and deliberately
contradictory answers. Matching the original ID-indexed Testloader, the later
subform value replaces the earlier one before coding, indirect-variable
derivation, and persisted Booklet-State routing. The raw response envelope still
retains both data parts for exact Player restoration.

Latest P0 adaptive comparable-value closure: a full import, launch, response,
persisted-state, and current-state gate now reproduces the Original's esoteric
`Value` comparisons for null, booleans, sorted numeric and string arrays, and
aggregate `NaN`/`Infinity` across memory, file, and SQLite. Runtime conversion
also retains an otherwise unsupported object value instead of coercing it to an
empty string, so malformed Player data cannot accidentally activate an authored
`Value equal=""` route.

Latest P2 application-settings closure: the original instance-level application
title, resettable logo, `Primar`/`Sekundar`/`Erwachsene` audience theme, and
time-bounded global warning now form a complete vertical slice. A public
endpoint feeds the Angular document title, participant/operator branding,
theme variables, and accessible warning banner; the banner removes itself at
its persisted expiry. Only a signed-in platform admin can edit these values in
the Ops view. Custom PNG/JPEG/GIF/WebP/SVG logos retain the original 20 MiB
ceiling; base64 bytes and media signatures are checked, and active SVG content
is rejected. Updates are normalized and audited without copying image data into
the audit trail, and remain durable in memory, JSON-file, SQLite, and Postgres.
Legacy file/SQLite state receives explicit default-branding migration. The
original `introHtml`, `legalNoticeHtml`, `privacyNotice`, and
`accessibilityNotice` contract now adds bounded, public, platform-admin editable
content without copying HTML into the audit trail;
Angular deliberately uses its built-in HTML sanitizer instead of the original
frontend's trust bypass. Participant entry renders the configured introduction,
and every shell links to separate public `Impressum`, `Datenschutz`, and
`Barrierefreiheit` routes with truthful empty states. API coverage proves public
defaults, tenant-admin denial,
invalid expiration/theme/logo/content-size rejection, persistence, audit
evidence, and reset behavior; a production SQLite/Chromium gate proves upload
preview, sanitized public HTML, live theme CSS, expired-warning removal, and
full default reset.

Latest P2 attachment-manager slice: every Original Unit XML
`BaseVariables/Variable[@type="attachment"]` declaration now survives ZIP
hydration into immutable release snapshots with its authored optional format.
Every started test run exposes the complete requested inventory with group,
participant, booklet, Unit, variable, and type context. Platform/tenant/workspace
admins and study monitors can inspect the complete workspace; group monitors
are constrained to assigned groups, and every mutation additionally respects
read-only access. `capture-image` PNG/JPEG uploads are base64-, size-, and magic-byte validated,
stored in all four adapters, downloadable inline, deletable, and recorded in
workspace activity. Other schema-valid formats remain visible but have no
misleading upload, page, or camera action. The Angular Runtime view adds a
responsive inventory, upload, preview, delete, and copyable attachment-code handoff. Import/API/store
coverage plus a real SQLite/Chromium gate exercise the vertical slice, and the
original multipart wire contract is accepted by the same protected upload
endpoint.

Latest P0 attachment-import compatibility closure: Unit validation now matches
the original XSD instead of rejecting every `attachment` Variable outside the
implemented capture path. Schema-valid BaseVariables and DerivedVariables with
`image`, `audio`, `ggb-file`, custom lowercase-hyphen formats, or no optional
format import successfully and remain visible in the runtime inventory; a
DerivedVariable is accepted but correctly excluded from the original
BaseVariable discovery path. Only `format="capture-image"` enables image upload,
QR-page, and camera actions, enforced independently by API and Angular. ZIP/API
coverage proves lossless inventory hydration and the supported-operation boundary.

Latest P2 attachment QR-page closure: the protected API and Angular Attachment
Manager can generate either the selected attachment page or a role-scoped PDF
for the complete visible inventory. Each attachment receives its own A4 page
with a large QR code containing the stable attachment ID, a human-readable code,
group/login context, and the original `%GROUP%`, `%TESTTAKER%`, `%BOOKLET%`,
`%UNIT%`, `%VAR%`, `%LOGIN%`, and `%CODE%` label placeholders. Group-monitor
scope is enforced again at generation time; empty inventories, labels longer
than 500 characters, and batches above 500 pages fail with stable diagnostics.
API tests validate page counts, substitutions, scope isolation, filenames, and
cache controls. A production Angular/SQLite browser gate exercises both download
paths, and rendered two-page A4 output has been visually checked for QR clarity,
wrapping, special-character handling, and clipping.

Latest P2 attachment-capture closure: the separate lazy mobile route mirrors the
original camera workflow without weakening its authorization boundary. It can
scan the printed attachment ID through a live rear camera or saved QR image,
switch cameras and flash, accept a manual code fallback, and resolve the target
through the existing role-, workspace-, and group-scoped API. The operator sees
participant, booklet, Unit, and variable context before an A4-centered camera
frame or device photo is previewed and uploaded. Read-only sessions cannot
confirm an upload, and the server independently rechecks write scope. The
production permissions policy allows camera access only to the same-origin app;
microphone and geolocation remain disabled. The
production SQLite/Chromium gate decodes an actual generated QR PNG, resolves the
target, previews and uploads the image, reloads it in the manager, then deletes
it through the same durable audited path.

Latest P0 schema-version boundary closure: versioned Original Testcenter schema
references are accepted through the locally pinned 17.6 contract, including
newer patch revisions within that major/minor line. Direct XML uploads and XML
dependencies inside ZIP packages now fail closed with the stable
`testcenter_xml_schema_version_unsupported` diagnostic when they declare a
newer major or minor schema whose semantics the rewrite does not yet implement.
This applies consistently to Booklet, Unit, SysCheck, and Testtakers documents;
historical and unversioned local schema references keep their existing
compatibility path.

Latest P0 stripped-schema fallback closure: Original Booklet, Unit, SysCheck,
and Testtakers XML that still declares the XML Schema Instance namespace but
omits `xsi:noNamespaceSchemaLocation` no longer bypasses the executable
compatibility profile. Matching the original backend's fallback, the rewrite
records an explicit warning and validates the document as the locally pinned
17.6 schema generation. Valid packages with an orphaned XSI declaration remain
importable, while unsupported roots, attributes, children, cardinalities, and
lexical facets fail through the same stable diagnostics as schema-declaring
XML. Fully declaration-free legacy/native XML retains the rewrite's established
permissive compatibility path. Direct upload, roster, and nested-ZIP intake are
all regression-gated.

Latest P0 Booklet-dependency closure: every `Units/Unit/@id` in an
XSD-declaring Booklet, or in a Booklet with the orphaned-XSI compatibility
profile, must now resolve to a packaged Unit before staging. Loose workspace
imports follow the Unit IDs into the audited immutable dependency snapshot;
prebuilt ZIPs apply the same check and retain the established explicit
file-path/basename reference compatibility. Missing Units fail with the stable
`source_document_booklet_unit_missing` diagnostic and name the Booklet, Unit,
and source file. Fully declaration-free Booklet runtime shells remain the
explicit permissive migration boundary. Automatic assemblies additionally
decode textual Data-URI members with their declared charset and write canonical
UTF-8 ZIP entries, so ISO-8859-1, UTF-16, and UTF-32 Booklets keep their labels
while acquiring the required Unit package. The complete Original compatibility
suite now gates 37 corpus behaviors with this boundary enabled.

Latest P0 legacy-encoding closure: declaration-driven XML decoding no longer
stops at Node's browser-oriented WHATWG set. A production `iconv-lite`
fallback now accepts the valid IANA `ISO-8859-16`/Latin-10 and DOS `CP850`
aliases used by older source systems, while an explicit allowlist prevents
iconv transport codecs such as base64, hex or CESU-8 from becoming XML
declaration encodings. The representative Booklets retain Romanian, German,
Euro, and umlaut labels through the complete import/release projection in
memory, file, and SQLite. Other IANA encodings outside the WHATWG and explicit
fallback sets remain the bounded gap.

Latest P0 international legacy-encoding closure: the explicit non-WHATWG
boundary now also accepts registered DOS `CP437`, Central-European `CP852`,
and Euro-enabled `CP858` names and aliases without broadening access to
`iconv-lite` transport codecs. The same complete Booklet import/release gate
now proves the existing WHATWG Windows-1251, Shift_JIS, GB18030, Big5, and
EUC-KR paths instead of merely assuming runtime decoder availability. German,
Czech, Cyrillic, Japanese, simplified and traditional Chinese, Korean, and
Euro labels survive their source bytes across memory, file, and SQLite.

Latest P0 malformed-encoding closure: supported XML encodings now require valid
source byte sequences rather than accepting decoder replacement characters.
Direct Data URLs reject malformed declared/default UTF-8, UTF-16, UTF-32, and
Shift_JIS with the stable `source_document_xml_encoding_invalid_bytes`
diagnostic; declaration-free XML still honors an explicit Data-URL charset.
The same validation runs before structural parsing inside ZIPs, preventing
cascading diagnostics from corrupted replacement text. A mixed archive proves
that one invalid-byte Unit removes only its dependent Booklet and Testtakers
roster while a complete sibling graph and roster remain importable across
memory, file, and SQLite.

Latest P0 document-wide XML-ID closure: Booklet `Metadata/Id`,
`CustomText/@key`, and `Config/@key` now share the `xs:ID` uniqueness boundary
declared by the Original XSD. Duplicate keys within one section and collisions
across sections fail with `testcenter_xml_booklet_schema_id_duplicate` before
config normalization can silently choose a value. The same boundary covers
Unit `Metadata/Id` versus `Variable/@id` through schema 14.9 and SysCheck
`Metadata/Id` versus `CustomText/@key`; Unit variable IDs become independent
`xs:string` values with schema 14.10. Direct-upload and nested-ZIP paths are
both pinned against the executable Original schema behavior.

Latest P0 date-time lexical closure: Unit `lastChange` attributes and the
deprecated `Metadata/Lastchange` element now follow the extended-year rules of
XML Schema `xs:dateTime`. Years longer than four digits are accepted without
numeric precision loss, including exact Gregorian leap-year validation, while
forbidden leading-zero forms such as `02026-…` fail with the existing stable
`testcenter_xml_unit_last_change_invalid` diagnostic.

Latest P0 display-label XSD closure: the compatibility profile now
distinguishes a missing required label element or attribute from an authored
empty `xs:string` value. Matching the Original Booklet, Unit, SysCheck, and
Testtakers schemas, empty `Metadata/Label`, Booklet `Unit/@label`, and
Testtakers `Group/@label` values import without weakening identity,
cardinality, or structural checks. Runtime normalization preserves the authored
empty Booklet and Unit labels instead of silently replacing them with generated
text. The storage-parameterized Original corpus gate exercises all four XML
document types.

Latest P0 Booklet-schema closure: the importer now validates the complete
`Units`/nested-`Testlet` tree and the ordered `Restrictions` surface before
normalization. Unknown container, Unit, Testlet, `CodeToEnter`, `TimeMax`,
`Show`, completion, or leave-lock attributes/children fail with stable
diagnostics; singleton restrictions cannot be repeated or placed after their
schema position. Validation follows the declared generation: through 15.1.5,
`TimeMax` remains a positive integer without `leave`; 15.1.6+ adds the explicit
`forbidden`/`confirm` leave policy, and 16.3+ additionally accepts `allowed`
plus a positive fractional duration. Adaptive restriction extensions remain
independently versioned from 15.4.

Latest P0 Booklet root-content correction: the importer now mirrors the
Original 14.3 and 17.6 XSDs' `xs:all` compositor for direct Booklet children.
`Metadata`, `CustomTexts`, `BookletConfig`, `States`, and `Units` therefore keep
their generation-specific membership and singleton checks without acquiring a
non-schema ordering constraint. A deliberately reordered 14.3 Booklet runs
through loose dependency assembly and nested ZIP validation before staging,
while the ordered inner Metadata, config, restriction, and adaptive structures
remain strict.

Latest P0 XML Schema regex closure: the manual compatibility validator now
matches XML Schema's Unicode-aware `\d` character class instead of JavaScript's
ASCII-only escape. Unicode decimal digits therefore survive schema-valid
Booklet State/Option IDs, Unit variable formats, `Show` references, and
Testtakers state presets and access-window timestamps as one executable import,
activation, and roster flow. Timestamp digits are canonically persisted while
retaining the existing timezone and calendar validation; their separator now
also follows XML Schema's Unicode `\W` categories rather than JavaScript's
ASCII word class.
The same gate uses the Original backend's semicolon-separated multi-state
syntax, while comma-separated migrated inputs remain compatible; the
surrounding lowercase-letter/hyphen constraints remain unchanged.
Unit `Variable/@id` length facets now likewise count Unicode code points like
XML Schema instead of UTF-16 code units; the executable boundary accepts 50
astral characters and rejects 51.

Latest P0 adaptive-condition XSD closure: the 17.6 Booklet schema requires
`of` and `from` only for `Score`; `Value`, `Code`, and `Status` deliberately
permit either or both references to be absent. Those schema-valid sources now
import and remain present in the runtime snapshot with the Original parser's
empty-string/default-`0` representation, so they evaluate as unresolved rather
than disappearing and accidentally turning their Option into a fallback.
Missing `Score` references remain a stable validation error. The executable
compatibility matrix covers missing `of`, missing `from`, and a fully empty
source across `Value`, plus reference-free `Code`/`Status` and both required
`Score` attributes. Present-but-empty `Score` strings remain valid and are
preserved, matching `xs:string` and the Original parser.

Latest P0 adaptive-aggregate XSD closure: `Sum`, `Median`, and `Mean` now accept
only the homogeneous `Value`, `Code`, or `Score` source families declared by
the Original schema. A homogeneous `Status` aggregate no longer slips through
the broader standalone-source validator; it fails with the stable
`testcenter_xml_state_condition_aggregation_invalid` diagnostic in both direct
XML and nested IMS-ZIP intake.

Latest P0 root-restriction closure: the original `Units` element is now
retained as the synthetic root Testlet `[0]` at runtime. Its global
`DenyNavigationOnIncomplete` values form the inherited completion baseline,
and its `TimeMax` starts with the first Unit, remains active across nested
Testlets, takes precedence over their timers exactly like the original parent
timer, blocks premature completion according to `leave`, persists through the
existing timer model, and completes the whole Booklet on expiry. Participant,
monitor, and timer-adjustment paths share the same root timer identity.

Latest P0 Verona message-boundary closure: the Participant host now rejects
malformed state, page-state, navigation, and runtime-error notifications before
they reach typed Player handling. Mixed Player log arrays keep valid bounded
entries while discarding null or malformed records, so a broken optional log
cannot suppress the accompanying response state. Contract tests cover invalid
message shapes and the 200-record log bound; the production Chromium/SQLite
gate sends malformed notifications from the active sandboxed Player, observes
no host exception, persists the valid record from a mixed log, and then
continues through valid state and page navigation.
The Player sandbox now also permits the user-activated Clipboard, Blob-download,
and popup paths present in the byte-exact IQB Aspect Player. Popups remain
sandboxed, while same-origin access, top navigation, and sandbox escape stay
disabled; production Chromium executes all three capabilities and asserts that
the stronger isolation tokens remain absent.

Latest P0 Player page-state closure: every Verona `playerState` report now
produces the original host-side `CURRENT_PAGE_NR`, `CURRENT_PAGE_ID`, and
`PAGE_COUNT` Unit logs alongside the durable response envelope. These records
use the Player's authored page ID, the host-resolved zero-based page index, and
the current valid-page count, and travel through the same bounded idempotent
save outbox as Player logs and responses. The production Chromium/SQLite gate
drives both host page buttons and proves the `page-1`/`page-2`, `0`/`1`, and
`2` records through the operator test-log API. Every Verona `unitState` report
also restores the original `PRESENTATION_PROGRESS` and `RESPONSE_PROGRESS`
records, including empty values for omitted progress fields and final reports
from a retiring Player frame. Once the complete Booklet asset set has loaded,
the Participant host also emits the original test-wide `LOADCOMPLETE` record
with browser, operating-system, device, screen-size, and elapsed-load fields;
repeated current-state refreshes do not duplicate it within one frontend load.
The same idempotent test-wide delivery records `CONNECTION=POLLING`, the
original protocol's closest state for the Participant host's HTTP/SSE transport,
and completes the original Test Controller test-state key catalog. The
server-side session-resume path also mirrors the original controller state
subscription: every paused-to-running transition persists
`CONTROLLER=RUNNING`, including untimed runs where no timer entry changes.
Memory, file, and SQLite integration gates distinguish that resume entry from
the initial launch and preceding `PAUSED` state.

Latest P1 original monitor-log closure: the current Original logging contract's
remaining server/controller events now share the durable TestLog stream. Every
successfully applied `pause`, `resume`, `goto`, `terminate`, or
`terminate lock` monitor command records `command executed` with the Original's
space-joined command spelling; monitor test locks record `locked by monitor`
with the authenticated operator ID. Protected single and bulk command routes
ignore a caller-supplied actor in favor of the verified account, while open-auth
development retains its explicit fallback. The API gate executes pause, lock,
unlock, resume, go-to, and atomic completion, then proves exact event contents,
test-wide scope, and non-spoofable actor identity alongside the already gated
`LOADCOMPLETE`, `CONNECTION`, TestState, UnitState, and Player log families.

Latest P0 Verona navigation closure: the Participant host now mirrors the
original `vopUnitNavigationRequestedNotification` split. `target` resolves as
a case-sensitive absolute Unit ID, while `targetRelative` resolves the
`previous`/`next`/`first`/`last`/`end` commands. Published Simple Player 2–5
releases that sent those five command tokens through `target` remain executable:
the host treats such a token as relative only when it is not the exact ID of a
Unit in the active Booklet. The API-2 `#next`/`#previous` spelling in
`targetRelative` is normalized at the same boundary. Absolute Player
requests can open visible unlocked Units even when the host's Unit-menu control
is not the source of the request, but they still pass the same direction,
completion, adaptive-route, testlet-code, timer, and leave-lock guards before
the server changes the current Unit. Invalid, locked, or locally denied targets
receive the Verona navigation-denied notification instead of being treated as a
lower-cased relative command. Contract coverage pins command precedence and
case preservation; the production Chromium/SQLite gate drives the original
three-Unit Aspect booklet from Unit 1 to Unit 2 through an absolute Player
notification and verifies the server-authoritative current Unit.

Latest P0 Verona session-identity closure: the Participant host now sends the
exact active Booklet Unit key (the original Unit alias) as both
`vopStartCommand.sessionId` and `playerConfig.unitId`, matching the original
unithost contract. Later configuration, page, and navigation-denial messages
retain that same session identity. The production Chromium gate asserts the
identity directly inside the embedded Player.

Latest P0 adaptive Verona-config closure: changes to the visible adaptive
Booklet route now update `playerConfig.unitCount` in the already-running Player
instead of leaving its start-time count stale. The production Chromium gate
drives the original adaptive Booklet from two to three visible Units through
its Bonus state, keeps the current Player frame mounted, and observes the
updated count in `vopPlayerConfigChangedNotification`.

Latest P0 Verona shared-parameter closure: matching the current Original
unithost and Test Controller service, Verona 6
`playerState.sharedParameters` are normalized and merged by key into durable
test-wide state, logged as `SHARED_PARAMETERS`, and returned to every Player in
both `vopStartCommand.playerConfig` and live
`vopPlayerConfigChangedNotification` updates. Memory, file, and SQLite API
gates prove overwrite/extension semantics; a production SQLite/Chromium gate
publishes values in one sandboxed Unit, consumes them in the next, overwrites
and extends the map, and restores the exact result after reload. SQLite schema
55 and PostgreSQL schema 49 persist the state independently from per-Unit
responses.

Latest P0 player-family closure: the compatibility corpus now also pins the
official MIT-licensed IQB ABI 3.3.0 and 5.0.0 scripted-survey, EVA 1.0.0 scripted-survey,
current Aspect 2.12.6 assessment, DAN 3.0.0 and 3.1.0 visual-assessment,
STARS 0.6.19 and 0.7.2 choice-interaction,
historical Speedtest 1.2.0 and current Speedtest 3.3.0 timed-choice, and Lottie
1.2.2 shared-parameter Players. Both ABI generations retain their release
examples byte-for-byte; ABI 3.3.0 persists JSON-string `allResponses` through
API 2.1, while current ABI 5.0.0 separates metadata spec 5.0 from runtime API 4
and persists an `iqb-standard@1.1` array through JSON-string `allData`; both
the current Aspect release and current Original `testcenter-sample1.voud` are
byte-pinned independently. Aspect declares metadata 2.0/spec 6.0, negotiates
runtime API 6.0, and restores text, radio, and page state while retaining its
three JSON-string `iqb-standard@1.0` data parts. Both DAN releases use the
byte-exact `G231mm.voud` definition from a pinned official
Testbed commit. DAN 3.0.0 negotiates API 2.1 through legacy JSON-LD, while
current DAN 3.1.0 declares metadata 2.0/spec 5.0, negotiates runtime API 4,
retains the release's embedded `3.1.0-beta` module version, and continues to
round-trip the historical `IQBVisualUnitPlayerV2.1.0` JSON-string `all` state;
the historical STARS package uses a byte-exact
radio-button definition from its own release tag, while the current official
0.7.2 release uses its byte-exact BUTTONS option-text definition from the same
tag. Import and production SQLite/Chromium gates negotiate
Verona APIs 2.1, 4, 5.2, and 6, persist text, radio, multiline, and choice answers, and
restore them after reload. The versioned response envelope records each data
part's original string/object value kind, so ABI's and EVA's JSON-string `allResponses`,
DAN's JSON-string `all`, both STARS generations' JSON-string `responses`, and
the Simple Player's object-valued state all round-trip correctly. STARS 0.7.2
additionally gates `stars-unit-definition@5.3` and `iqb-standard@2.0` with the
release and source assets pinned to tag, commit, byte size, and SHA-256. EVA additionally gates canonical
historical HTML metadata validation and the published release's Ready bug: the
host replaces its reported module version 1.0.0 with the embedded supported API
2.1.0 only when the two declarations match exactly, while arbitrary incompatible
versions remain rejected. A separate production
SQLite/Chromium Speedtest gate proves its unusual metadata-2.0/spec-5.0 and
runtime-API-4 combination, imports its official plain-text definition, retains
the selected value and elapsed time in JSON-string `main`
`iqb-standard@1.0` state, follows automatic forward navigation, reports the
Player's final-Unit navigation denial, and restores the answer after host
navigation and reload. The current official Speedtest 3.3.0 release is pinned
byte-for-byte with its tag, commit, release URL, size, and SHA-256, plus a
source-derived executable two-question JSON definition. Import preserves the
official definition-type/version mismatch while the Player negotiates Verona
API 5.2. Its production gate merges JSON-string `question_0`, `question_1`,
`sums`, and `activeQuestionIndex` state without Player-specific rewriting,
resumes on the next question after reload, and follows the Player's automatic
navigation into the next Unit. The separate current Original Speedtest
system-test package at `6455e265421777124f379090257365b70b21641f` pins its
Player, two Units and definitions, seven-entry nested Booklet, and real
password-protected roster byte-for-byte. Import and participant-start gates
execute the complete three-testlet graph across memory, file, and SQLite. A
production Chromium/SQLite gate additionally completes all three 10-minute
blocks and all 21 questions, confirms every timed exit, verifies the three
alias-scoped question and summary states, reaches the final instruction alias,
and restores every intermediate instruction position after reload. The
official Lottie release is byte-pinned while its
minimal executable definition is derived from pinned Player sources. Its
production gate fetches the required nested avatar resource, publishes an
avatar choice, follows automatic navigation, extends the test-wide shared
parameters in a second Unit, and restores the exact values after reload. The
metadata-3.1 compatibility layer is deliberately narrow and warning-bearing:
it accepts this release's legacy `$schema`, lowercase module type,
`notSupportedFeatures`, and singleton dependency object while retaining strict
rejection of unrelated properties or malformed values. A separate production
SQLite/Chromium gate imports and executes the Testbed's metadata-free
`IQBVisualUnitPlayerV2.99.2.html`, original `G231mm.xml`, and relative
`G231mm.voud` reference without inventing a modern module alias. Its real API
2.1 handshake, JSON-string `all` response, and multiline/choice restoration
after a new Participant navigation make the stable metadata warning's
runtime-handshake fallback executable rather than inferred. The same four-file
graph also resolves from separate workspace uploads: a conservative
dotted-SemVer filename fallback binds the historical player key, while multiple
matching versions fail as ambiguous instead of being guessed. Further
representative families remain P0 corpus work.

The corpus additionally pins the official `verona-modules-ib` 0.2
ItemBuilder migration feasibility snapshot, its generated Simple definition,
and a deterministic `.itcr.zip` containing DIPF runtime 9.9.0. Participant
resource responses deliberately omit `X-Frame-Options` only on this
session-scoped route, while retaining `nosniff`, `no-referrer`, CORS, and range
support. The two exact runtime files are SHA-256 allowlisted at delivery: the
HTML adapter normalizes only opaque messages from the immediate parent, and the
runtime script uses a wildcard response target only for that same parent.
Stored package bytes stay unchanged, unrelated HTML stays byte exact, and range
requests operate on the adapted representation. A focused Chromium/SQLite gate
now proves visible controls, two real user interactions, `iqb-standard@1.4`
state capture, durable participant state, and runtime reload. This remains a
compatibility characterization rather than a production-release claim: the
upstream repository is explicitly a feasibility study and its Player never
applies supplied Unit state on start, so visual answer restoration cannot be
claimed for this snapshot.

Latest current-Original closure: the byte-exact STARS system-test package is
pinned at its introducing Testcenter commit with Player 0.6.40, Unit,
Voud/Vomd definition, 28-alias Booklet, and four-account roster. Import accepts
the package's current `https://w3id.org/iqb/spec/unit-xml/...` schema URL and
validates the nested 18.0 `ViewSettings` structure. API coverage starts the real
hot-return account against all 28 aliases and preserves its participant theme
and alternative-symbol keypad settings; production SQLite/Chromium coverage
persists `iqb-standard@2.0` responses, follows the Player's continue request
from alias `1` to `2`, and restores the second selected option after reload.
The browser outbox now retains up to 200 validated per-Unit entries instead of
discarding this package above its eighth alias. A dedicated production gate
proves visible-Unit-first foreground delivery for all 28 aliases, mirrors all
28 entries into IndexedDB on page close, replays them idempotently, and clears
both the page and Service-Worker queues. With the save route unavailable, the
same gate now also performs an actual hard reload, retains every inactive Unit
response byte-exactly, restores the visible Player response semantically after
its JSON reserialization, and reinstalls the Service Worker before the
page-close path. The reload now carries two valid participant runs and all 56
alias-scoped responses at once: opening the first session drains only its
visible Unit and remaining aliases while retaining the second run exactly;
opening the second then drains its own visible Unit first and clears the final
queue. A separate mid-drain interruption allows exactly seven responses to
settle, blocks the remaining 21, hard-reloads the active Player, idempotently
clears its semantically equivalent visible-Unit reserialization, and proves
that exactly the 21 unconfirmed responses survive before the final drain. A
capacity-boundary gate fills all 200 browser-outbox slots, rejects a 201st
independent Unit without evicting any previously secured response, exposes the
failed save, and proves an explicit retry reaches the server. The final
interruption gate terminates the complete Chromium browser process after its
origin store has settled, relaunches from the same persistent profile, and
proves that all 28 responses drain without a `pagehide` handoff.
The older STARS 0.6.19 pair and current official STARS 0.7.2 package remain
independent-family gates alongside this Testcenter-pinned graph.

Latest P0 coding-scheme closure: the corpus now pins the complete official
`@iqb/responses` 3.6.0 `test/coding/derive` tree byte-for-byte at its release
commit: 11 scheme variants and all 23 input/outcome cases for `CONCAT_CODE`,
`COPY_VALUE`, both `MANUAL` cases, all four `SOLVER` variants, `SUM_CODE`,
`SUM_SCORE`, and `UNIQUE_VALUES`. The combined compatibility package retains
every deliberately versionless legacy scheme, feeds every official raw
response through server-side coding, and selects one case-specific Participant
route from exact status/code/score/value conditions. It covers base aliases,
same-ID/no-alias solvers, chained and decimal solver values, manual status
propagation, boolean uniqueness and every processing variant, sorted and
chained code concatenation, copied arrays and unset values, code/score sums,
explicit numeric zeroes, partial inputs, `UNSET`, `NO_CODING`, `INVALID`, and
`DERIVE_ERROR`. All 23 raw Player envelopes remain unchanged while the
calculated Booklet state and exclusive visible route persist across memory,
file, and SQLite.

Latest P0 array-coding closure: the same release corpus now pins the versioned
3.0 `array-length-check` scheme and both official input/outcome cases
byte-for-byte. One imported Unit executes AND-connected rule sets, `ANY_OPEN`
and `LENGTH` array selectors, automatic residual code/score `0`, and derived
`SUM_SCORE` recoding. Independent Participant runs prove the full-credit and
residual routes, including original-compatible sorted-array equality, eight
persisted Booklet states, raw response retention, and mutually exclusive
visible Units across memory, file, and SQLite.

The closure now also includes the release's complete deliberately versionless
`arrays` family: its scheme and all four official input/outcome pairs are
byte-exact. Four independent Participant runs execute `SORT_ARRAY`, a numeric
array position, `SUM`, `ANY_OTHER`, and `ANY`, retain each authored raw array,
and distinguish `UNSET`, `CODING_COMPLETE`, and the intentionally ambiguous
`CODING_INCOMPLETE` result. Five persisted Booklet states select exactly one
aggregate, any-other, incomplete, or any route across memory, file, and SQLite.

Latest P0 fragment-coding closure: the same release corpus now pins the
deliberately versionless `fragmenting` scheme, input, and expected outcome
byte-for-byte. A real imported Unit applies `(\d+)\s*(\w+)`, selects capture
groups zero and one, combines the second fragment with `IGNORE_CASE`, and
reproduces all three official code/score pairs. Eight persisted Booklet states,
the unchanged `2 kg` raw Player response, and the exclusive matched route are
gated across memory, file, and SQLite.

Latest P0 rule-tree closure: the complete official `@iqb/responses` 3.6.0
`test/coding/rules` tree now contributes all 18 schemes and 38 byte-exact
input/outcome cases for matching, numeric ranges, booleans, nulls, empty
strings, numeric zero, empty arrays, Player-injected variables,
intended-incomplete status propagation, omitted-value Base variables, and
AND-connected rule/ruleset arrays. A single imported 18-booklet package executes `MATCH`, `MATCH_REGEX`,
`NUMERIC_MATCH`, `NUMERIC_RANGE`, `NUMERIC_FULL_RANGE`, all four numeric
one-sided comparisons, `IS_TRUE`, `IS_FALSE`, `IS_NULL`, `IS_EMPTY`, and
`ELSE`, plus
the original whitespace/case/displayed/empty preprocessing. The Participant
gate distinguishes open from closed boundary behavior, residual zero coding,
`INVALID`, `CODING_INCOMPLETE`, empty-array code 34, and derived `SUM_SCORE`;
the historical outcomes record supplied non-Base response statuses and signed
code/score values, while the current Original integration deliberately removes
those values from the coding input and recalculates the derived response from
tracked Base variables.
The official 11-case propagation matrix additionally combines
`INTENDED_INCOMPLETE` with every relevant second source status and proves the
exact derived `DERIVE_PENDING`, `UNSET`, `INVALID`, `DERIVE_ERROR`,
`CODING_ERROR`, or coded-complete-zero outcome. `BASE_NO_VALUE` is declared
but deliberately absent from coded output; the remaining cases prove array
position joins, ruleset-level AND, intended-incomplete code types, and
recalculation of a supplied derived response. All 38 official raw inputs
retain their envelopes and select exactly one
persisted route across memory, file, and SQLite.

Latest P0 root-coding closure: the remaining official `alias` and `subforms`
schemes, inputs, and outcomes are now byte-exact corpus fixtures. This closes
the complete `@iqb/responses` 3.6.0 `test/coding` tree at 34 scheme variants
and 70 input/outcome cases. The combined import/Participant gate addresses a
Base variable through its external alias and proves that repeated IDs from
three ordered subforms reach the IQB coder with every `subform` marker intact;
the authored `BASE_NO_VALUE` response is omitted from coding input as required.
After coding, adaptive Testcenter conditions intentionally retain their
original ID-only last-write view, while the full raw multi-subform Player
envelope remains byte-for-byte restorable. Alias and final subform
status/value/code/score routes persist across memory, file, and SQLite.

Latest current P0 coding closure: the coding stack used by the current Original
is now matched at `@iqb/responses` 5.2.2, `@iqbspecs/coding-scheme` 3.4.1, and
`@iqbspecs/response` 2.0.0. A deterministic compatibility artifact pins all 188
official coding documents and executes all 75 input/outcome cases from the
exact responses source commit. It covers the five cases added after 3.6.0 for
circular dependencies, `UNIQUE_VALUES` with intended-incomplete sources, the
fifth matching scenario, valid empty responses, and unknown response IDs, as
well as the changed numeric-null and intended-incomplete coding results. Import
stores the normalized current scheme, expands condition-tracked variables to
their indirect Base dependencies, ignores untracked Player response IDs, and
passes only tracked Base responses to the coder. Player-authored derived or
unknown values therefore remain in the raw restorable envelope but cannot
override server-derived adaptive routes, matching the current Original flow.

Latest P0 Unit-metadata dependency closure: the pinned original Aspect package
now includes the two byte-exact `.vomd` documents referenced by
`Unit/Metadata/Reference`. Automatic loose-file resolution follows those
references alongside Booklet, Unit, Voud, and Player dependencies, producing a
ten-file audited immutable assembly whose downloadable snapshot retains both
metadata documents unchanged. A partial chain with a missing `.vomd` fails
with `source_document_workspace_dependency_incomplete` and names the missing
path. The complete graph and failure path run across memory, file, and SQLite.

Latest P0 merged-leave-confirmation closure: current Original commit
`90ec58845d84` includes the Unit/Test-Controller guard fix introduced at
`6c125a96ec99`. Returning from an active Unit to the Starter now evaluates a
forbidden timer before asking to end the test and folds a confirm-timer or
confirm-leave-lock decision into the single test-return dialog. One approval
authorizes all simultaneously active leave consequences, so neither competing
nor sequential dialogs can appear. The three current Original leave-prompt
defaults from `229036f3bf91` also omit the redundant final question. A
production SQLite/Chromium gate cancels the merged dialog without mutation,
then approves it once and proves that both the timer cancellation and Unit lock
arrive in the same atomic return request and paused run.

Latest P1 invalid-operator-session closure: current Original commit
`8bc420e71df8bb146fd4f0eb6c4fb73255fbcd26` resets stored authentication and
reloads the application after an invalid session error instead of leaving a
dead operator surface behind. The
Rewrite now handles `401 admin_session_invalid` centrally for JSON and download
requests: only a request carrying the persisted operator token can trigger the
reset, and the token, stale session projection, and access notice are removed
from memory and Local Storage before one page reload. The protected
SQLite/Chromium session-batch gate signs a second browser in as a workspace
administrator, revokes that exact live session from the platform-admin browser,
then proves that the affected browser receives the server rejection, reloads to
operator sign-in, and retains neither token nor stale session data.

Latest production-frontend closure: the Angular root shell no longer imports
the Workspace, Content, Runtime, and Ops lifecycle before a feature route is
opened. Shared browser/session state is hydrated immediately, while feature
refresh, monitor streaming, and the Workspace, Content, Runtime, and Ops
services resolve on demand instead of forming one shared eager feature chunk.
The dedicated Start surface is another independent lazy route. Global error
capture and confirmation state remain immediately available, while their
standalone dialog surfaces load only on first use. The optimized production
initial bundle is now 448.35 kB raw and 114.33 kB estimated transfer, down from
the 563.85-kB eager-feature baseline. A tightened 450-kB
warning and 470-kB error budget now turns a material regression back into a
build signal; direct routes, offline Participant startup, Runtime SSE, and
cross-feature navigation remain browser-gated.

## Capability matrix

### Participant access and session lifecycle

| Capability | Original evidence | Rewrite status | Priority | Rewrite evidence / gap |
| --- | --- | --- | --- | --- |
| Direct participant links | `e2e/Session-Management/login-possibilities.cy.ts` | done | P0 | generated `/participant` links and opaque session re-entry links retain explicit tenant/workspace scope. Matching the upstream SM-3/SM-4 flow, the Original `/#/<Login>` shorthand resolves an exact login only when it occurs in one stored workspace roster, rejects zero or cross-workspace matches without guessing, preserves the normal password/code/access/release gates, and opens the signed-in Starter rather than silently selecting one of several Booklets. It also clears stale browser scope, replaces the hash with the canonical Participant URL, and is covered by API plus production SQLite/Chromium smoke |
| Username with optional password | same | done | P0 | saved roster password hashes and participant sign-in. Matching the upstream SM-1/SM-2 flow, a normal login with exactly one available or in-progress Booklet immediately opens that run; a multi-Booklet login and the Original legacy-short-link route retain the Starter selection instead |
| Two-step extra code | `app-root/code-input`, `XMLFileTesttakers.class.php` | done | P1 | original `<Booklet codes="…">` mappings trigger a password-first code challenge; valid codes select their coded assignments plus uncoded assignments, distinct codes reuse only their own durable session, and configured alternatives are not returned to participants. Matching the upstream SM-5/SM-6 flow, a valid code continues directly into the only code-scoped Booklet from either the normal form or the Original `/#/<Login>` shorthand, while ambiguous multi-Booklet assignments retain the Starter; API plus production SQLite/Chromium gates cover missing, invalid, and valid codes |
| Multiple assigned booklets in source order | `starter.component.ts`, `XMLFileTesttakers.class.php` | done | P0 | every `<Login><Booklet>` assignment persists with a stable identity, including differently preset variants of the same source booklet; starter exposes available/in-progress/completed state and one session runs them sequentially |
| Resume after reload/interruption | hot-return E2E flows | done | P0 | running and participant-paused sessions resume and restore unit, Verona unit state, player page state, and response; monitor-paused sessions remain paused across direct Resume, session re-entry, and durable-store restart until a monitor continues them. The official Session-Management SM-7 fixture proves that repeated hot-return sign-in reuses the same session and run with its saved response, while SM-9 proves hot-restart creates a clean session and run. The production Chromium/SQLite Controller gate additionally exercises real `Test_Ctrl-3` and `Test_Ctrl-7` Player answers: Hot Return reuses the session/run and restores the selected answer, whereas Hot Restart creates clean session/run IDs while retaining the prior answer in its original run and filtered response export. A versioned browser outbox preserves unsent responses independently per Unit across transient disconnects and hard reloads, overlays the visible Unit before the Player remounts, then prioritizes that Unit and drains every remaining Unit after online re-entry. Page closure mirrors every pending Unit for the run into the Service-Worker queue instead of only the foreground draft. A production SQLite/Chromium gate proves three-Unit foreground recovery order plus three-Unit IndexedDB handoff and delivery across the complete active path of the official adaptive sample. The full Original STARS gate additionally retains two valid 28-Unit runs and all 56 responses across one hard reload, drains only the opened run, then proves the untouched second run drains visible-Unit-first when its own session opens. It separately reloads while a 28-Unit drain is in progress and proves that seven confirmed responses stay removed while exactly the remaining 21 survive and finish. A complete Chromium browser-process termination followed by relaunch from the same persistent profile proves all 28 queued responses drain without `pagehide`. After one online visit, the installable, versioned Service Worker also serves the cached Participant App-Shell and lazy route across a browser-proven offline reload, with a truthful connectivity notice; API state and test content remain network-authoritative, and a never-visited device still requires an initial connection |
| Valid-from, valid-to, valid-for | time-limited-access E2E | done | P1 | original group attributes and JSON/CSV aliases persist as normalized timestamps; scheduled/expired logins return the original-equivalent 401/410 statuses, `validFor` starts at first session creation without reset after close/release changes, the earlier relative/absolute end wins, runtime calls recheck persisted expiry, all store adapters persist it, and API plus browser tests cover the policy |
| Admin and participant login sink/rate limiting | login-sink E2E, `SessionController`, `CacheService` | done | P1 | admin sign-in now reproduces the original global username sink: five failed credentials block the next attempt for 30 minutes by default, correct credentials cannot bypass it, every blocked attempt is audited, and the counter is atomically durable across memory, file, SQLite, and Postgres. Password-protected participant accounts retain their separate tenant/workspace/login counter shared by sign-in and starter launch; unknown/passwordless participant logins do not increment it. Both paths expose configurable thresholds/windows and stable 429 details plus `Retry-After`; API gates run the admin path across memory, file, and SQLite, while restart tests cover file and SQLite persistence |
| Supported-browser warning | `SystemController::getConfig`, `UserAgentService`, upstream `b6a9777cd454` | done | P2 | IQB 19.2.0 pins Chrome and Edge 157–158, Firefox 140/160/161, and Safari and iOS Safari 27.1–27.2 in `definitions/browsers.json`. Both login implementations use this list. The minimum versions are inclusive and newer releases qualify. Firefox ESR 140 remains supported. The contract tests cover each family at and immediately below the threshold. Angular confines the accessible warning to the unauthenticated Participant login state, removes it from the global shell and signed-in Starter/Player, has no obsolete dismiss control, and resolves the current `login_unsupportedBrowser` default plus global placeholder overrides. A focused production Chromium gate proves the route boundary and exact outdated-Chrome copy |
| Central error report | `ErrorComponent`, `BugReportService` | done | P1 | application and Angular-global errors open an accessible central report surface with error ID, timestamp, build, browser/device, parameter-free URL, stack, and a bounded previous-error buffer. Users can inspect, copy, or download `bug-report.txt`; optional direct GitHub issue delivery is server-configured, rate-limited, timeout-bounded, and exposes neither its token nor raw provider failures to the browser. Shared client/server redaction removes URL credentials/query/fragment, Bearer/JWT values, passwords, cookies, tokens, secrets, and API keys before delivery, while operational request logs retain only paths rather than potentially sensitive query strings. Contract and API integration tests gate sanitization, size bounds, secret/config isolation, query-free logging, and the safe disabled configuration; a production SQLite/Chromium gate triggers the global handler, inspects the redacted report, confirms disabled direct delivery, and downloads the exact filename |
| Layered custom texts | `docs/pages/custom-texts.md` | partial | P2 | original file-level `CustomTexts` are parsed once, attached to every participant and operational login, persisted by every adapter, and returned on sign-in/resume. The exact current 41-key participant catalog from upstream `031b3313` is the versioned compatibility contract, including original defaults and sequential `%s` formatting. The removed `login_unsupportedBrowserBanner` is no longer accepted or rendered; current `login_unsupportedBrowser` carries its replacement default on Participant login. The current Original's four Starter action labels, two login-side texts, and two second-code error texts are applied in Angular. Matching upstream `fa2a1514`/`8bf6c9f8`, a protected block renders the global `booklet_codeToEnterPrompt` and authored `CodeToEnter` text separately and the removed `booklet_codeToEnterWarning` is neither advertised nor rendered. XML plus native JSON maps/value objects/key-text arrays support inherited defaults and participant overrides; Booklet XML/JSON now retains its own direct custom-text map. Angular applies matching text to booklet selection, second-code login, supported-browser warnings, fullscreen, code gates, task lists, Verona unit/block loading and failure guidance, the original page-navigation prompt, five-second timer start/expiry/cancellation notices, timer warnings, leave locks/prompts, navigation denials, pause, resume, and completion states. Leave/timer title and prompt keys now render together in labelled in-app dialogs instead of native browser prompts. The three current 2026-08-18 Original leave-prompt defaults omit their redundant final question because the dialog buttons already express that decision. The effective participant scope follows the original global < Testtakers/Login < active Booklet order; the Booklet layer starts only with the run, while system-check-specific text overrides global text on that surface. Production Chromium gates both separated code texts and current login/error/Starter labels on the real Participant path, plus both leave prompts on their real Verona page controls, check-specific text on SysCheck, and effective participant text on the active run. Matching upstream `a9166f32` and `623da15f`, the obsolete participant console warning and `booklet_console_warning` key are absent. The complete original 54-key `gm_*` catalog and defaults now form a second versioned contract. Imported Testtakers monitor text survives the password-redacted migration candidate, account creation, every store, and sign-in, then overrides global settings for the authenticated monitor. The focused Angular console actively applies all 54 keys to its headline, commands, core columns, summary/group context, profile view/filter presentation and pending/locked indicators, monitor-start and password-verified scheduled/expired labels, batch-selection counts, command tooltips and confirmed unlock feedback, target-timer state and confirmation, scroll/hide controls; the four broken-booklet messages follow the current fixed Original template and ignore removed overrides; sequential `%s`, `%date`, and `$date` substitution and original German defaults are contract-tested. Scheduled and expired operator accounts expose their concrete access boundary and login-scoped copy only after successful password verification, while unknown accounts and wrong passwords keep the generic credential response. Broken legacy runs remain visible and distinguish missing booklet IDs, missing release entries, malformed booklet snapshots, and unavailable releases without taking down healthy monitor rows; unsafe commands are withheld for those runs. The controller-error recovery action uses the current Original's fixed `Neu laden` label, and the non-catalog `booklet_reload` key is absent. Matching upstream `ccacee3a`, the obsolete misspelled locked-unit button key is absent and the code-input action uses the fixed `Weiter` label. Matching upstream `6ee8a53e`, the five ineffective granular loading keys are absent; the Verona host retains accessible queued, indeterminate, and exact 100%-loaded milestones with fixed UI copy, while only current `booklet_loading` remains customizable and the browser smoke gates the real phase order without inventing unavailable byte percentages. |

### Participant player and booklet runtime

| Capability | Original evidence | Rewrite status | Priority | Rewrite evidence / gap |
| --- | --- | --- | --- | --- |
| Independent Player-family gates | official ABI, Aspect, EVA, DAN, STARS, Speedtest, Lottie, and IB repositories plus Verona Player Testbed | partial | P0 | twelve provenance-pinned packages cover historical ABI 3.3.0, current ABI 5.0.0, current Aspect 2.12.6, EVA 1.0.0, historical DAN 3.0.0, current DAN 3.1.0, historical STARS 0.6.19, current official STARS 0.7.2, historical Speedtest 1.2.0, current official Speedtest 3.3.0, Lottie 1.2.2, and the IB 0.2 migration feasibility snapshot, importing and negotiating APIs 2.1, 4, 5.2, and 6. Historical ABI and EVA persist text/radio answers in string-valued `allResponses`; current ABI separates metadata spec 5.0 from runtime API 4 and persists an `iqb-standard@1.1` response array in string-valued `allData`; current Aspect executes the current byte-exact Original sample Unit, preserves three JSON-string `iqb-standard@1.0` data parts, and restores text, radio, and page state; EVA additionally validates historical HTML metadata and narrowly corrects its published module-version-as-API Ready bug; both DAN releases persist positioned multiline-text/multiple-choice answers in string-valued `all`, with 3.0.0 using legacy JSON-LD/API 2.1 and current 3.1.0 declaring metadata spec 5.0, negotiating runtime API 4, retaining the embedded `3.1.0-beta` module version, and preserving the historical `IQBVisualUnitPlayerV2.1.0` state type; STARS persists choices in string-valued `responses`, with 0.6.19 using `iqb-standard@1.1` and 0.7.2 gating `stars-unit-definition@5.3` plus `iqb-standard@2.0`; historical Speedtest persists its choice and elapsed time in string-valued `main`, while current Speedtest merges JSON-string question, summary, and active-index data parts, both using `iqb-standard@1.0`; Lottie publishes, extends, and restores Verona 6 test-wide shared parameters across Units while fetching its required nested avatar resource. Production Chromium/SQLite reloads all eleven released packages without Player-specific state rewriting. The twelfth IB snapshot pins the official feasibility source, generated Simple definition, deterministic `.itcr.zip`, and DIPF runtime 9.9.0. A SHA-256-pinned, immediate-parent-only delivery adapter preserves the package bytes and sandbox while Chromium proves nested resource delivery, visible controls, interaction-derived `iqb-standard@1.4` state capture, durable participant state, and runtime reload. Visual answer restoration remains an explicit upstream feasibility-snapshot limitation because that Player does not apply supplied Unit state. Historical Speedtest gates its mixed metadata-2.0/spec-5.0 declaration and runtime API-4 handshake, plain-text Unit definition, automatic forward request, and final-Unit navigation denial. Current Speedtest gates the official 3.3.0/API-5.2 asset, source-derived JSON definition with the published definition-type/version mismatch, multi-question save, next-question resume after reload, and automatic next-Unit navigation. Lottie gates a byte-pinned release plus a source-derived executable definition, automatic forward navigation, and explicit warning-bearing compatibility for its four metadata-3.1 legacy deviations. Separately, the complete current Original STARS 0.6.40 system-test graph executes its 28-alias Booklet and restores `iqb-standard@2.0` responses after Player-originated navigation. Further production families remain |
| Verona player integration | `test-controller`, `unithost` | partial | P0 | sandboxed `srcdoc` host imports embedded JSON and Testcenter ZIP players/definitions, exposes accessible queued, indeterminate document-loading, and exact 100%-loaded milestones before start, and exchanges ready/start/state/navigation/runtime-error/focus messages. Active load or Player failures now promote to the original-style route error guard: Angular removes the complete Unit surface, applies `booklet_errormessage` plus the fixed `Neu laden` recovery action, blocks every other participant command, and performs a full page recovery. Like the original `unithost`, it now updates navigation targets and other mutable Player config through `vopPlayerConfigChangedNotification` without restarting the iframe; disabled Player navigation receives the standardized presentation/response reasons through `vopNavigationDeniedNotification`. Player-originated `previous`, `next`, `first`, `last`, and `end` requests follow their own host-authorized path, so first/last remain usable when the Booklet deliberately hides its Unit menu and host controls. Angular now derives Player-End readiness from both live Player response completeness and the compiled `never`/`last_unit`/`always` Booklet policy, preventing a complete Player from bypassing an authored `OFF` rule while retaining draft-aware enablement without an iframe restart. Player `validPages` and `currentPage` reports now drive the original-style INDEX, LABEL, LIST, hidden, and read-only host controls, including legacy `page_navibuttons` mapping, and host page changes use `vopPageNavigationCommand`. Independently and partially reported Unit state is merged field-wise and data-part-wise like the original buffers, so a later progress-only notification cannot erase an answer or its legacy value-kind metadata. Retiring iframes retain their original session context long enough to accept final `window:unload` state and runtime-error reports; response/log delivery targets that Unit without changing or failing the new Player. Central active-Player and load failures persist the original test-wide `CONTROLLER=ERROR` state through the durable outbox, de-duplicate repeated notifications from one failed frame, and use a tab-local recovery marker to record `CONTROLLER=RUNNING` after a successful full-page Player restart; late retired-frame failures remain attached only to their original Unit and cannot fail the replacement Player. Player-reported runtime errors are bounded and persisted as original-compatible unit logs through the same durable, idempotent outbox as responses. The pinned original Verona 6 sample executes these transitions browser-side: its initially denied Player-End receives `responsesIncomplete`, a complete response enables `end` in the running Player without a second start, and a synthetic active runtime failure reaches the terminal error boundary before recovering the same run and response. That sample also gates its real unit definition, CORS-readable single- and multi-range resource delivery, raw response autosave from separate data/progress/page notifications, durable Player-log forwarding, 500 ms debounced test-wide `FOCUS` logging, adaptive route transition, background-close recovery, and reload restoration. The official Verona API-3 Player independently proves first/last plus previous/next navigation across two Units while both host navigation surfaces are hidden. The same original resource package is now separately uploaded and transitively resolved with its loose Booklet/Unit/definition/Player chain through immutable import and Participant delivery. A second executable gate loads the byte-exact original IQB Aspect 2.12.3 player and all three original 17.4 Unit/Voud pairs, including the 16.17 MB image definition; it combines separately emitted player/unit state, persists text plus radio `elementCodes` and page state, renders four embedded images, crosses all host units forward and backward, and restores the response after reload. A third executable gate combines the current official Aspect 2.12.6 release with the current byte-exact Original sample Unit/Voud/Vomd graph, persists `elementCodes`, `stateVariableCodes`, and `geometryVariableCodes` as distinct JSON strings, and restores its text, radio, and page state after reload. The original Test Controller `pagingMode=buttons` now survives policy compilation and is proven through the player's visible page control. Additional representative player families remain |
| Player API compatibility validation | workspace file admin and unithost | partial | P0 | runtime ready handshake gates Verona major versions 2–6; ZIP import performs version-aware structural validation for the experimental `$schema`-only format, legacy metadata 1.x/2.x, and strict metadata 3.0/3.1, rejects unsupported metadata/API versions and malformed type, identity, language, SemVer, dependency, maintainer, code, or unknown-property fields with stable diagnostics, and correctly distinguishes `player-id@module-version` from `specVersion`. Official Simple Player fixtures prove API 2.1, 3.0, 4.0, and 5.2 through import and browser execution; current ABI 5.0.0, current DAN 3.1.0, and historical Speedtest prove independently that metadata spec 5.0 and a runtime API-4 handshake remain separate declarations, while current DAN additionally proves that release tag 3.1.0 can carry an embedded `3.1.0-beta` SemVer under the same major/minor reference; current Speedtest 3.3.0 independently negotiates API 5.2; the original Aspect fixture proves that module `2.12.3` can negotiate Verona API `6.0`; and the current official Aspect `2.12.6` release independently declares metadata 2.0/spec 6.0 and negotiates runtime API `6.0`. The official Lottie 1.2.2 fixture proves a narrow metadata-3.1 compatibility path: legacy `$schema`, lowercase `player`, `notSupportedFeatures`, and singleton dependencies are structurally validated and reported together as an explicit import warning; unrelated unknown fields remain invalid. Metadata-free legacy players remain importable with a warning because their references cannot prove API compatibility; the official API-2 fixture proves that warning-to-runtime-handshake path, while additional player families remain |
| Booklet/unit navigation | `test-controller` | partial | P0 | ordered units, authored full and `labelshort` labels, current position, nested original `Testlet` hierarchy, and per-unit testlet paths persist. Imported `BookletConfig` compiles menu/button/player-end rules and server-side forward/backward eligibility. The distinct original 17.6 `unit_navibuttons` modes now survive compilation: `FULL` renders previous/next controls plus the direct short-label Unit strip, `ARROWS_ONLY` keeps only previous/next, `FORWARD_ONLY` renders the direct strip plus Next, and `OFF` hides the surface; modern Unit-label and control keys remain independent. Current 18.0 `navbar_backward_button` and `navbar_forward_button` compile independently as `HIDDEN`, `DYNAMIC`, `UNITS`, or `PAGES`; the separate accessible buttons either change the Verona page, change the Unit, or cross the Unit boundary dynamically at the first/last Player page. Contract and pinned import gates cover all eight official cases 19–26, while production Chromium proves dynamic two-page traversal, hidden rendering, and an official `UNITS` transition to the repeated-Unit alias. Direct jumps obey the same completeness, direction, and leave-lock authorization as other Unit navigation. Production-built Chromium gates prove the Aspect booklet's authored `1`/`2`/`3` strip and direct jump, plus the official BookletConfig package's legacy `LABEL` and `OFF` behavior. Original `browserBehaviour=preventNav` is now a typed runtime policy: an Angular popstate-only deactivate guard cancels browser Back/Forward exits during a running Unit while leaving normal test controls and imperative navigation untouched, and presents accessible guidance unless silent mode is active. Original `Show` rules remove inactive routes from the menu/navigation/completion path, Demo/Review/Trial participants can select a durable state override while retaining the automatic recommendation, and unit/testlet leave locks prevent and visibly mark re-entry. The historical 17-Booklet and current 27-Booklet Test-Controller packages are pinned; the current package imports and activates with its five current Units, Verona 6.0.5 Player, and exact 18.0 36-login roster. Representative official accounts gate navigation, code/time enforcement, session reuse/restart, and monitoring across memory, file, and SQLite. A production-built Angular browser gate repeats the complete historical import and proves block-code normalization, the running testlet timer, nested completion locks, and forward navigation with two original accounts. The official API-3 Player gate additionally proves browser navigation cancellation with an unchanged running Unit. The complete original three-unit Aspect booklet independently gates real-player navigation behavior |
| Response and run-state save | test routes and hot-mode E2E | partial | P0 | versioned Verona unit/player-state envelopes and Player logs persist through coalescing autosave, visible retry, navigation, reload, and Participant-view closure; independently emitted Verona unit/player state is merged before persistence, eager background saves yield to foreground navigation, and the Angular Participant facade caches typed state so large definitions are not repeatedly JSON-parsed during rendering. A monitor pause now tears down the Player and rejects participant resume/navigation; a response already secured before that command may drain without changing the paused status or resuming timers. Original `unit_responses_buffer_time`, `unit_state_buffer_time`, and `test_state_buffer_time` values compile with their 5000/6000/1000-ms defaults; the merged rewrite envelope uses the earliest applicable fixed window while every change is secured immediately in the local outbox. Navigation/completion keep the iframe alive through the Player's debounced `stateChanged` window, force the latest outbox payload to its explicit response Unit, and avoid overwriting that delivery with a stale empty foreground draft. The official TC-3 browser account proves that its authored 20,000,000-ms windows suppress background upload but preserve a just-selected answer and durably flush it on immediate Unit navigation. Failed or page-close-pending saves enter a bounded per-Unit local outbox, survive reload, restore the visible Unit first, and drain all persisted Units immediately after reconnect. Page closure mirrors every run entry into the validated IndexedDB Service-Worker queue for Background Sync instead of leaving non-current Units browser-local. Client delivery IDs and deterministic server log/audit IDs make concurrent foreground/worker redelivery idempotent across all stores; production SQLite/Chromium gates prove three-Unit recovery order, three-record offline worker handoff, complete delivery and queue cleanup across the official adaptive sample's active path, a separate close-before-buffer-expiry response that remains durable after the renewed Player handshake, run-isolated recovery of 56 pending responses across two simultaneous Original STARS runs, exact 21-entry retention after a hard reload interrupts a partially completed 28-Unit drain, and lossless rejection plus visible retry when a 201st independent Unit reaches the 200-entry browser-outbox boundary. Matching the Original's GeoGebra large-state fix (`5a2abef26`) and 2 GiB ingress boundary without exposing every command route to that attack surface, `save-progress` has its own configurable 64 MiB default JSON limit. A 2 MiB Verona/GeoGebra-shaped response persists and restores byte-exactly across memory, file, SQLite, and Postgres while the ordinary 1 MiB command boundary and an explicit oversized-progress `413` remain independently gated |
| Timed blocks and warnings | time-restrictions E2E | partial | P0 | server-authoritative timers start on actual entry in every execution mode, persist across reload/storage where the mode saves state, pause/resume durably, count down live in the Angular player when `unit_show_time_left` enables the clock, emit five-second alerts at compiled `unit_time_left_warnings` thresholds, and always record expiry. Enforcing modes expire into the next eligible unit, close against re-entry, and apply `forbidden`, `confirm`, and `allowed` navigation/completion rules; non-enforcing Demo/Review/Trial modes retain the same observable timer lifecycle without forced navigation or locking. Matching current upstream `90ec5884`, leaving a non-enforced `confirm` or `forbidden` block interrupts its server timer at the exact remaining second, suppresses the dialog in favor of the Original explanatory notice, and resumes the timer only on re-entry; `allowed` retains its cancel behavior. Operators can restore an audited selected remaining time, and monitoring plus CSV exports expose authored target limits, live timer labels, states, remaining time, leave policies, and lifecycle timestamps. Start, pause, resume, interruption, cancellation, expiry, completion, and operator timer changes also emit original-compatible test-wide `TESTLETS_TIMELEFT` snapshots keyed by Testlet ID with remaining time in minutes. Single and bounded-batch monitor jumps restore a closed target timer atomically with the requested remaining time, validate timed targets server-side, retain the previous lifecycle state in audit details, and use the original confirmation/timer copy in Angular. Participant confirm-leave uses an original-titled in-app dialog with a safe `Stay here` default and explicit `Leave anyway` continuation only when time restrictions are enforced. Returning from a saving-mode Unit to the Starter follows the current guard fix: a forbidden timer blocks before the general return question, while a confirm timer is merged with the test-return decision and one approval can apply an accompanying leave lock in the same atomic request. The complete original `CY_Bklt_TC-*` leave-policy matrix is import-gated, and the production Chromium/SQLite gate executes the official TC-6/TC-7/TC-8 accounts: confirm cancellation and continuation, immediate allowed leave, forbidden UI navigation plus direct-API rejection, durable timer cancellation, and closed-block re-entry protection. The same production gate now executes the complete TC-5 account matrix with real `Test_Ctrl-10/11/12/13/14` accounts: the Hot Return timer demonstrably continues while its leave-confirmation dialog remains open, all five start and expire the authored 12-second timer, Hot Return/Hot Restart automatically advance past and close the block, while Demo/Review remain in the timed Unit and permit navigation plus expired-block re-entry. Review additionally proves the current no-dialog interruption notice, stable paused time outside the block, and resumed countdown after re-entry. The byte-exact `frontend/src/app/test-controller/test/test-data.ts` Booklet from current upstream `21796aa` independently proves that one ten-minute Root timer takes precedence over nested five- and three-minute declarations while two nested code gates and the innermost presentation-only completeness override remain active; leaving that inner block restores the Root response-only rule. The complete sequence is gated across memory, file, and SQLite. Production-scale and adaptive-plus-timing fixtures remain |
| Presentation/response completion locks | booklet config E2E | partial | P0 | Verona progress drives visible forward/backward/completion denial and server-side `409` guards with direction-specific reasons; nested original `DenyNavigationOnIncomplete` values now inherit independently per presentation/response dimension and can override global booklet rules. Matching the current Original controller's `markedNo` handling, adjacent host Previous/Next buttons stay active under an enforced completeness lock: clicking presents the effective custom-text denial while retaining the current Unit and sending no navigation mutation. The embedded Player remains locked and direct API manipulation still receives the authoritative direction-specific `409`; code gates keep their separate disabled-plus-entry-control flow. The same request-without-transition behavior now covers an enforced forbidden timer. The official TC-14 browser flow proves that a required response alone retains this active host control, completing the player's `buttons`-paged presentation unlocks both host and player navigation, and navigation then reaches the next original Unit. The production Chromium/SQLite Test-Controller gate now also executes the complete official TC-9/TC-10/TC-11a/TC-11b Testlet-override matrix and TC-15/TC-16/TC-17a/TC-17b global BookletConfig matrix with the real `Test_Ctrl-18/19/20a/20b/24/25/26a/26b` accounts. It distinguishes unrestricted `OFF`, forward-only `ON`, and bidirectional `ALWAYS`, requires both response and presentation completion where authored, preserves repeated-Unit aliases, and proves denied forward/backward manipulation as direction-specific `409` responses. Demo/Review/Trial retain navigation and surface the exact would-block completeness reasons as a transient test-mode advisory, while Hot/Simulation remain enforced; API mode-matrix and production Angular browser gates cover both paths |
| Unlock code and leave-once rules | hot-mode and leave-block E2E | partial | P0 | original `CodeToEnter` gates block initial entry, navigation, and completion in every participant mode until the Angular participant flow records a per-run unlock. The current execution-mode `showCode` boundary reveals the authored value only for Demo, Review, and Trial, without pre-filling or bypassing the gate; saving Hot modes and Simulation expose neither the participant API value nor a DOM copy. Every successful saving-mode participant entry emits the original test-wide `TESTLETS_CLEARED_CODE` snapshot, and replaying an already accepted unlock does not duplicate it; non-saving re-entry closes the gate again. Original `LockAfterLeaving` unit/testlet scopes and optional confirmations persist and block re-entry. Their Unit/Testlet titles and prompts use labelled in-app dialogs; a production browser slice proves imported overrides, cancellation without state change, and explicit confirmation. When returning to the Starter, the leave-lock prompt is folded into the saving-mode test-return dialog; if a confirm timer is also active, its higher-priority prompt is shown once while both consequences are authorized together. The production Chromium/SQLite Test-Controller gate additionally executes official TC-12/TC-13 with their real `Test_Ctrl-21/22` accounts, proving safe confirmation cancellation, confirmed Unit locking, automatic Testlet locking only after its boundary, disabled backward controls, durable lock arrays, and direct-API re-entry rejection. Every participant navigation or completion that activates a lock also emits the original test-wide `UNITS_LOCKED_AFTER_LEAVE` sequence-ID or `TESTLETS_LOCKED_AFTER_LEAVE` testlet-ID snapshot. Supervised go-to clears target locks/codes and whole-run monitor unlock durably clears/bypasses both; monitor re-lock restores authored rules for subsequent actions without recreating already consumed one-time gates or cleared locks |
| Adaptive booklet states | adaptivity E2E | partial | P0 | original XML states select the first matching option and schema-aware import requires at least one conditionless fallback per State, matching the original file constraint instead of treating the final conditional option as an implicit default. The importer also enforces the original State/Option/If/source/aggregation/Is attribute and child surface, including Score-only `or`, rather than ignoring unsupported routing syntax. IQB-standard Verona variables are evaluated through `Value`, `Code`, `Score`, `Status`, `Sum`, `Mean`, `Median`, and nested `Count`; every tracked variable is initialized to the original `UNSET`/`null` response before the first save, including the configured Score fallback, present empty status values retain the Original's distinct nullish semantics instead of being treated as `UNSET`, and repeated IDs across ordered subform data parts follow the original ID-only last-write-wins behavior before coding. Server coding is proven to move those initial and repeated-ID routes plus textual `Status=CODING_COMPLETE` and its original numeric rank through persisted state selection. The Original `Mean` evaluation order is retained exactly: each summand is divided before accumulation and the result is then truncated to six decimal places. Full import/run/save/current-state gates prove the route-changing IEEE-754 boundary, null/boolean/sorted-array comparable values, aggregate `NaN`/`Infinity`, non-coercion of shallowly accepted malformed values, plus the current Original package's case-sensitive `iqb-standard` recognition, min/max boundary, and empty-status equality behavior across memory, file, and SQLite: lowercase Major 1 participates in adaptive selection, whereas Major 2+ and differently cased type names remain persisted for Player restoration but cannot change the route. `Show` routes are enforced server-side and the Angular unit menu is restricted to the active path; ZIP-relative `CodingSchemeRef` dependencies are retained in immutable releases and the current Original's pinned `@iqb/responses` 5.2.2 stack derives tracked codes, scores, and indirect variables from normalized schemes and tracked Base responses before routing. Its complete 188-document/75-case official coding corpus is executable, including all five post-3.6 cases and the changed numeric-null and intended-incomplete results; untracked or Player-supplied derived values remain restorable but cannot override the server coder. The historical byte-exact official 3.6.0 `test/coding/derive` tree remains pinned across 11 `CONCAT_CODE`/`COPY_VALUE`/`MANUAL`/`SOLVER`/`SUM_CODE`/`SUM_SCORE`/`UNIQUE_VALUES` scheme variants and all 23 inputs/outcomes, including versionless wrappers, aliases and same-ID variables, chained/manual/decimal derivation, copied arrays and unset values, derived code/score, every uniqueness processing combination, and exact status/value routing across memory, file, and SQLite. The pinned original `Booklet2.xml`, `Unit2.xml`, `coding-scheme.vocs.json`, and Verona 6 player form a separate executable import-to-routing compatibility gate; the server persists the original-equivalent `BOOKLET_STATES` snapshot at launch and after response saves, emits those complete snapshots as original-compatible test-wide logs with idempotent delivery replay, restores or backfills the durable state across memory/file/SQLite/Postgres stores, and uses it authoritatively for participant and monitor routing; original Testtakers `Booklet state="…"` presets and differently preset variants of one booklet are validated, assigned stable identities, and exposed consistently to starter, player, history, monitor, and CSV; broader production schemes and packages remain |
| Runtime display/fullscreen options | booklet config E2E | done | P1 | compiled policy drives unit menu/buttons, Verona paging/logging/page restore, configured booklet/block/unit headers and unit-title visibility. Current `header_hidden` policy removes the global Participant toolbar while retaining a standalone, actionable application logo, the independent Unit title, and essential runtime/leave controls; old runtime snapshots default safely to a visible header. Original `navbar_unit_label` now renders the active Unit as a position, authored label, or no navigation label while leaving its independently configured controls intact; contract/API gates cover all modes and the production official API-3 Chromium flow verifies the label updates across Player-originated navigation. Original `loading_mode=EAGER` blocks the first Player mount until a participant-scoped request has transferred every Booklet Unit definition and its deduplicated Player HTML; `LAZY` retains the small current-Unit request and immediate start, then deduplicates and retains the remaining Booklet assets in the background. The production API and official API-3 Chromium gates verify the asset sets and visible ready milestone; the LAZY Chromium gate additionally holds the background response until the Player is running. Active timed blocks honor time-left visibility and warning thresholds, while booklet-requested fullscreen prompts and toolbar controls enter/exit the browser API with a visible unsupported/error fallback. Original `silent_mode` suppresses participant denial notices plus timer lifecycle and warning messages without weakening server-authoritative restrictions, and `toolbar_show_reload_button` exposes a browser-tested full-page reload that restores the active session/run. All four original `CY_Bklt_BkltConfig_*` files now run as one activated package with the byte-exact official roster: their assigned accounts verify every authored policy variant, three- versus 120-second timer startup, repeated-unit aliasing, first/last/never Player-End eligibility, ordinary completion, termination locking, and monitor visibility across memory, file, and SQLite. A production-built Angular browser gate imports every current case 5–51 and independently opens all four legacy official accounts plus current cases 11–18 and 27–51 against the package, including a repeated-Unit transition, both completed and monitor-locked termination outcomes, and OFF/ON Player-page restoration after a round trip to the repeated-Unit alias, and all current Unit-label, Unit-control, Page-label, Page-control, Unit-title, Unit-list, fullscreen, reload, time-left, and silent-mode presentation variants, and verifies their actual menu, host-navigation, header, unit-title, fullscreen, time-left, alias, and Verona Player-End presentation. |
| Execution modes | `definitions/test-mode.json` | done | P0 | all six participant modes use a versioned copy of the original capability matrix; Testtakers XML plus JSON/CSV aliases persist the mode through roster, session, run, SQLite/Postgres migrations, runtime state, monitoring, and CSV exports. `alwaysNewSession`, response/Player-log persistence, code/timer/navigation enforcement, menu/time visibility, open-run/study-monitor visibility, remote-command eligibility, editable state options, and participant-authored test/unit/task-page review CRUD with original priorities, multi-category selection, and immutable browser/original-unit provenance are server-authoritative and API/browser-gated. The current `showCode` field is distinct from navigation enforcement: Demo, Review, and Trial show the code but remain locked until it is entered, while Hot Return, Hot Restart, and Simulation never receive it. Timer lifecycle tracking is likewise independent from enforcement, so non-enforcing Demo/Review/Trial modes still expose authored countdown and expiry while retaining unrestricted completeness navigation. Byte-exact SM-7/SM-8/SM-9 roster fixtures independently gate the original hot-return and hot-restart mappings, and the official TC-5 production-browser matrix gates timed Hot Return, Hot Restart, Demo, and Review behavior. The production Chromium/SQLite gate additionally executes the real `Test_Ctrl-1b` and `Test_Ctrl-2a` accounts: Demo 1b exposes its code but still requires explicit entry, its ephemeral Player answers survive forward/back navigation but reset with timers, the current Unit, and the closed code gate on same-run re-entry; Review 2a starts without a gate, while 2b and 2c gate the text-field and symbol-keypad variants. Review comments remain durable and Review Player responses/logs remain absent |

Latest P1 System Check network-profile closure: browser connection hints now
follow the Original standard/Mozilla/WebKit fallback chain, omit absent optional
fields, and emit the exact `bnni-fail` warning when the browser exposes no
profile API. Failed measurement is classified as `unstable`, while the rewrite's
separate measured application latency keeps its own unambiguous report label.
Production Chromium proves the unavailable profile first, repeats measurement
through `mozConnection`, and verifies the four Original IDs and values through
the durable report detail and semicolon CSV export.

Latest P1 System Check unstable-warning closure: the live network result still
highlights `unstable` as the Original does, but its download, upload, and overall
report entries no longer treat instability as the `warning` flag reserved for
an `insufficient` measured result. Production Chromium forces every speed-test
package request to return 503, verifies that split, removes the fault, and then
continues through the normal measured save/export flow.

Latest P1 System Check required-question closure: matching the Original, an
incomplete questionnaire no longer traps the participant. The report renders
the configured `syscheck_questionsRequiredMessage`, lists only unanswered
required prompts, and disables report saving until those answers are corrected
through Back navigation. Production Chromium gates the incomplete report,
correction, and successful save for anonymous-key and dedicated-login flows.

Latest P1 System Check participant-report closure: before report submission,
Angular now renders the complete captured environment, network, and
questionnaire sections under the Original headings instead of exposing only an
aggregate entry count. Entry warnings remain visible in context. Production
Chromium verifies mobile/browser-plugin and browser-network values plus the
completed questionnaire on this pre-save surface, including the dedicated
system-check-login path.

Latest P1 System Check Verona-response closure: participant report submission
now maps every Player data part to the Original `ResponsesForSysCheck` shape
(`id`, `content`, millisecond `ts`, and `responseType`) and leaves the legacy
`unit` section empty instead of inventing loading-time and raw-envelope rows.
Operator detail renders the real response payload. Production Chromium verifies
the `answers`/`iqb-standard@1.3` row and empty Unit section through durable JSON,
and follows the response text through semicolon CSV export.

Latest P1 System Check step-flow closure: the Original combines the welcome
copy and automatic system-data capture in one first step, then orders the
configured network, Verona Unit/Player, questionnaire, and report stages. The
rewrite now uses that same order and removes skipped optional stages from both
navigation and the visible counter. Production Chromium gates the measured
five-step flow, the `skipnetwork` four-step flow, and the protected
system-check-login three-step flow.

Latest P1 System Check report-availability closure: matching the Original
`canSave`/`savekey` step condition, a non-saveable check now finishes on its
last configured technical or questionnaire stage with disabled forward
navigation. It no longer invents a Report tab or local JSON-download substitute.
The production Chromium gate imports a schema-declared no-save check and proves
that terminal two-step path alongside the existing anonymous-key and protected
account report saves.

Latest P1 System Check report-save closure: matching the Original anonymous
flow, `Bericht senden` now opens a dedicated accessible dialog with blank key
and report-title fields, three-character validation, password visibility,
initial focus, Escape cancellation, and trapped keyboard navigation. Dedicated
system-check accounts retain their direct server-forced-login save. Both paths
show the Original `Bericht gespeichert` one-action confirmation and return to
the application start page 500 ms after acknowledgement. Production Chromium
gates invalid and valid anonymous values, focus restoration, both real saves,
the no-cancel success dialog, redirect, and subsequent protected-route guard.

Latest P1 System Check report-action closure: the participant report now keeps
the Original two-action boundary, `Bericht senden` and
`System-Check abbrechen`. Abort returns to the application start without a
save; the rewrite-only local JSON substitute has been removed, while protected
operator exports remain on their authorized read path. Production Chromium
proves the missing local action, performs a real abort, repeats the same
multi-stage check from clean component state, saves it normally, and retains
the anonymous plus dedicated-login save gates.

Latest participant-review export closure: the Participant starter now mirrors
the Original `Reviews downloaden` flow. Its route accepts only the opaque
participant session, rechecks `canReview` server-side, intersects reviews with
that session's exact run ids, and never accepts workspace, login, or group
filters from the browser. No comments produce `204`; persisted comments produce
the Original V2 dynamic-category CSV with semicolon separators, UTF-8 BOM,
`TRUE`/`FALSE` category flags, and the stable `testcenter-reviews.csv` filename.
API mode/isolation gates use two participants in the same group, while the
production Angular/SQLite smoke proves the starter action, empty feedback, and
the downloaded file after a participant edits a review.

Latest Participant Starter-return closure: the active test's header logo and
explicit action now settle pending Verona state before changing surfaces and
retain the signed-in participant session. Saving modes show a safe confirmation,
persist `CONTROLLER=TERMINATED`, pause at the same Unit for the Starter's
`Fortsetzen` equivalent, and do not race a configured termination lock.
Operator-paused runs can leave the Player without bypassing the pause and retain
the Original's `CONTROLLER=TERMINATED_PAUSED` state. The same server transition
rejects an enforcing `forbidden` timer exit, requires the authored timer/leave
confirmations, applies leave-once locks, and returns a locked Starter projection
when `lock_test_on_termination` is enabled. Demo,
Review, and Simulation instead reset the same run to its response-free initial
route while retaining explicit adaptive choices and Review comments. API gates
cover both execution-mode branches, forbidden timer denial, and whole-test
locking across the store matrix; production Angular/SQLite clicks the real logo,
checks cancellation, returns to the in-progress Starter card, and resumes the
same run ID.

Participant end-button correction: the saving-mode `Complete Test` action now
uses that same Starter-return transition instead of the separate, irreversible
complete API. This matches the upstream `lock_test_on_termination` OFF case:
the same run and responses remain available through `Weiter`; ON still applies
the authored lock. Explicit API/operator final completion remains final. The
browser regression checks draft persistence, unchanged run ID, and re-entry;
the Original BookletConfig OFF/ON expectations distinguish resume from locking.
The local MaP Aspect tryout additionally verified end, resume, and reload with
the existing response unchanged. This does not imply full acceptance of its ZIP.

### Import and content administration

Import validation now rejects unsupported attributes on all four original XML root types and non-empty namespaces on their roots and schema-owned descendants, matching the schemas' missing `targetNamespace`, while allowing namespace declarations and `noNamespaceSchemaLocation` by namespace identity rather than by the conventional `xsi` prefix. Schema references mirror the original backend's case-sensitive historical `v?o?_?Type.xsd` filename surface, so current `vo_Booklet.xsd` files and legacy forms such as `Booklet.xsd`, `v_Unit.xsd`, `o_SysCheck.xsd`, and `_Testtakers.xsd` remain importable without confusing differently cased types. The Unit schema's deliberately untyped `label`, `value`, and `ValuePositionLabel` payloads retain arbitrary embedded XML. Direct XML uploads and XML entries inside ZIP bundles share this boundary.

The same validator accepts the canonical 18.0 W3ID schema identifiers now
emitted by the Original for Booklet, Unit, Testtakers, and SysCheck documents,
while retaining the historical `definitions/*.xsd` form and rejecting W3ID
identifiers for the wrong document type or versions newer than 18.0.

Latest P0 IMS-path closure: XML manifest resource lookup now composes inherited
`xml:base` values across the complete `manifest` → `resources` → `resource` →
`file` hierarchy before resolving `href`. A nested ZIP integration gate places
the manifest below the archive root, distributes the path across the manifest,
resources container, and individual resources, and requires the resolved Unit
title and body to reach the staged runtime snapshot instead of accepting only a
synthetic organization entry. Local URI references additionally decode valid
percent-encoded UTF-8 path characters and discard query or fragment suffixes
before ZIP lookup, while malformed escapes remain literal. The same gate uses a
Unicode filename with encoded spaces plus an entry fragment and requires its
decoded canonical Unit key in the release.

Latest P0 Unit-URI closure: the same local-URI canonicalization now governs
Testcenter Unit cross-references inside packaged ZIPs and the automatic loose
workspace dependency graph, covering definition, variables, coding-scheme,
Player, dependency-resource, and SysCheck Unit paths through their shared
resolvers. The manifestless Original-style workspace gate now imports a
percent-encoded external `DefinitionRef` with a fragment and requires its HTML
in the activated Unit snapshot. The loose Booklet → Unit → definition → Player
→ original resource-package gate independently resolves an encoded definition
filename into the immutable automatic assembly and keeps Participant delivery
intact.

Latest P0 ZIP-integrity closure: every extracted archive entry must use an
unencrypted supported compression method, expand to its central-directory size,
and match its CRC-32 before it can participate in manifest, XML, or
nested-resource processing. Entries without the data-descriptor flag must also
carry identical CRC and size fields in their local and central-directory
headers, closing parser-differential ambiguity. Standard streaming ZIPs with
bit 3 set remain compatible: zero local placeholders plus a signed data
descriptor are accepted while the payload is still bounded and verified using
the authoritative central-directory values. Production API gates independently
cover corrupt payload metadata, all three local-header mismatches, and a
deflated manifest/Booklet/Unit package whose entries use data descriptors;
invalid XML entries fail staging with the stable
`source_document_zip_xml_unreadable` diagnostic instead of entering the
dependency graph as apparently valid content.

ZIP entry-name decoding now follows the archive flag instead of assuming every
package is UTF-8. Bit-11 names are decoded as strict UTF-8; malformed byte
sequences invalidate the complete archive with the stable
`source_document_zip_invalid` diagnostic, matching the Original's libzip-backed
archive-open boundary. Legacy entries without that flag use the required CP437
mapping. Production API gates reject a malformed flagged filename and encode
`units/Größe.xml` as raw CP437, references the Unicode path from the manifest,
and requires the resolved Unit XML to reach the staged runtime snapshot. The
Info-ZIP Unicode Path extra field (`0x7075`) is also honored when its version,
UTF-8 payload, and CRC-32 binding to the raw header name are valid; an invalid
binding falls back to CP437 instead of redirecting dependency resolution. A
second gate resolves the non-CP437 path `units/測定.xml` through that field and
retains its Unit content in the staged release.

EOCD discovery now accepts only a candidate whose declared ZIP-comment length
reaches the physical archive end, so an embedded `PK\x05\x06` sequence inside a
valid comment cannot shadow the real directory record. Imports also require a
single-disk entry count and an exact Central Directory extent; entry headers
and an optional Central Directory digital-signature record must stay inside
that extent. API gates accept a commented package containing the false
signature and reject both multi-disk metadata and a forged directory size with
`source_document_zip_invalid`.

Bounded Single-Disk-ZIP64 exports are now accepted without weakening those
limits. The parser validates the ZIP64 EOCD record and locator, resolves only
safe-integer entry counts, directory extents, per-entry sizes, and local-header
offsets from `0x0001` extra fields, then applies the existing 5/20/50 MiB
manifest/resource/aggregate ceilings, compression, CRC, and path checks.
Memory, file, and SQLite API gates import a deflated Booklet/Unit package with
ZIP64 sentinel fields; an inconsistent multi-disk locator remains a stable
`source_document_zip_invalid` failure.

Original root-level ZIP uploads no longer require an IMS manifest. Matching the
original workspace importer, an archive containing a Testcenter Booklet or
SysCheck root receives the same semantic resource-alias view used for reviewed
loose-file assembly. This resolves its Unit and resource dependencies across
arbitrary nested folders by metadata ID, exact path, basename, modern Verona
module/version aliases, and historical player stems while retaining the normal
ZIP path, schema, duplicate, compression, size, and checksum gates. A
production API gate assembles a manifestless Booklet, Unit, external
definition, Verona player, and the byte-exact original `.itcr.zip` sample into
one runtime snapshot. Validated Testtakers roots in the same archive are now
imported as one roster batch: participant passwords are hashed, operational
login candidates remain password-redacted, repeated imports update rather than
duplicate participants, and the API plus Angular activity feedback report the
source files and import counts. Multiple Testtakers files share one candidate
replacement operation, so later files cannot erase candidates from earlier
files. The same password-redacted summary is joined back into Import Job Detail
from its durable activity record, so it remains inspectable after a reload
without adding secret-bearing fields to the import entity. Arbitrary XML
archives still fail with
`source_document_zip_manifest_missing`, and an
explicitly named but unreadable manifest remains a hard integrity failure.

Nested `.itcr.zip` resource packages now apply the same safe relative-path
contract as the outer upload before resource projection. Traversal segments,
absolute and drive-qualified paths, backslashes, control characters, and
overlong names fail with `source_document_resource_path_invalid`; valid sibling
resources remain bounded and CRC-checked.

Latest SysCheck XSD closure: runtime snapshots preserve the signed values
allowed by the original `xs:integer` speed attributes instead of silently
clamping negative thresholds and retry limits to zero. Browser-side speed-test
package sizes retain their independent safety bounds.

Latest SysCheck questionnaire closure: header questions now follow the original
presentation precedence and render authored text content when present, falling
back to `prompt` only for an empty header body. The imported value is gated from
XML through the Angular questionnaire in SQLite/Chromium.

Latest Testtakers file-graph closure: matching the original
`XMLFileTesttakers::crossValidate`, every participant `<Booklet>` assignment is
now a case-insensitive dependency on the corresponding Booklet metadata ID.
Loose roster imports resolve those Booklets and their transitive Unit resources
into one immutable package before importing participants; missing Booklets stop
both loose and prebuilt-ZIP imports with
`source_document_testtakers_booklet_missing`, before any roster mutation.
Structurally invalid current JSON rosters stop earlier with
`source_document_testtakers_json_invalid` (or
`participant_roster_json_invalid` on direct intake), likewise before any
workspace roster mutation.

Latest tenant-wide Testtakers identity closure: matching the Original
`WorkspaceDAO::getGlobalIds()` upload boundary, every case-insensitive Group ID
and Login name declared by a valid standalone XML/current JSON roster or a
Testtakers entry in a prebuilt ZIP is reserved across all workspaces of the
same tenant. Upload, retry, and replacement paths fail with stable login- or
group-specific conflicts that identify the existing file and workspace, while
another tenant remains isolated. Rejected and deleted packages do not reserve
identities; a successfully accepted replacement supersedes its prior source,
and immutable generated dependency packages do not double-count their retained
root files. API gates cover cross-workspace XML/JSON/ZIP conflicts,
case-insensitive matching, accepted replacement lineage, active-version
attribution, and tenant isolation.

Latest workspace mutation-identity closure: direct upload, failed-import retry,
and immutable replacement now apply the same case-insensitive file-name,
standalone Booklet/Unit/SysCheck/Testtakers identity, and Verona resource-ID
guards before changing persisted source state. A replacement or retry excludes
only its own prior lineage, so another version of the selected file remains
valid while an unrelated third workspace file cannot be duplicated. Rejected
packages and sources superseded by an accepted replacement do not reserve an
active identity. API gates prove successful replacement lineage plus rejected
file-name and Booklet-ID collisions without partially mutating the retry target
across memory, file, and SQLite.

Latest current-schema intake closure: Unit declarations using either the legacy
`testcenter-unit-xml` or current `unit-xml` W3ID path select the same pinned
generation-aware compatibility profile. Current 18.0 Testtakers
`ViewSettings` validate `theme`, structured `codeInput` type/length, and
`monitorBookletVisibility` children, while the 17.6 visibility attribute stays
compatible. Unknown children, repeated singleton settings, invalid keypad
types, and undersized lengths fail before roster migration. Participant settings
now persist through file, SQLite, and PostgreSQL stores: Angular applies and
clears the per-login theme override and renders Original-style numeric, symbol,
or alternative-symbol keypads at both the second-login-code and `CodeToEnter`
block gates, auto-submitting at the configured length.

Current 18.0 intake also validates Group/Login `AssetAssignments`, rejects the
container in earlier generations, inherits group filenames into each login,
and lets a login replace individual slots. The effective filename map survives
all persistent roster adapters. The protected global registry, public image
delivery, global slot defaults, Participant override precedence, and all eight
Angular presentation targets are now implemented. Registry replacement keeps
stable identities. Default deletion refuses assets still assigned globally or by
persisted participant and operational roster entries across workspaces; the
Original adapter explicitly requests the atomic cascade described above.

Latest legacy-encoding alias closure: XML declarations now accept every
XML-`EncName`-compatible IANA alias registered for ISO-8859-10/Latin-6 and
ISO-8859-14/Latin-8, including the `iso-ir-*`, short `l*`, language, and `cs*`
spellings. Registered year-qualified names containing a colon remain malformed
XML declarations, matching libxml. All accepted aliases stay pinned to the
same single-byte decoder and pass the complete Original import projection with
Nordic and Celtic labels across memory, file, and SQLite; unrelated iconv
transport codecs remain rejected.

International EBCDIC intake now also accepts the IANA-registered IBM500
family (`IBM500`, `cp500`, `csIBM500`, `EBCDIC-CP-BE`, and
`EBCDIC-CP-CH`). The decoder remains an explicit complete single-byte map,
uses the XML EBCDIC signature only to discover the declaration, and then
re-decodes with IBM500 rather than silently treating its punctuation as
IBM037. Every XML-compatible alias imports an international-label Booklet
through memory, file, and SQLite.

| Capability | Original evidence | Rewrite status | Priority | Rewrite evidence / gap |
| --- | --- | --- | --- | --- |
| JSON/XML/ZIP package intake | `WorkspaceController`, file parsers | partial | P0 | staged immutable releases, retry diagnostics, IMS/Testcenter aliases, referenced ZIP content, manifest-resource-ID resolution for original unit references, ZIP-relative IQB coding-scheme dependencies, nested original `.itcr.zip` extraction/delivery, manifestless original root-ZIP assembly, bundled Testtakers roster import, and a pinned 14.3/15.1/17.4/17.6/18.0 corpus whose real adaptive, Session-Management, SysCheck, and complete three-unit Aspect samples bundle complete dependency sets. The Original's 120-byte basename ceiling is applied to direct upload, failed-import retry, immutable replacement, and the final reviewed-assembly `.zip` name; UTF-8 multibyte boundaries and relative-path prefixes are gated explicitly. ZIP entry names follow the declared flag: malformed bit-11 UTF-8 invalidates the package, while legacy CP437 and valid Info-ZIP Unicode Path names remain compatible. Source-package create/replace/retry routes use a separate bounded 72 MiB JSON-body limit, so the enforced 50 MiB extracted-package ceiling remains reachable for base64 uploads without weakening ordinary API commands. ZIP manifest reads remain capped at 5 MiB, while referenced resources use the intended 20 MiB per-entry ceiling: the original 16.17 MB Aspect definition imports byte-exactly and a declared resource above 20 MiB is rejected with a stable diagnostic. Bounded single-disk ZIP64 EOCD/locator records and per-entry size/offset extra fields are accepted within the same ceilings across memory, file, and SQLite; unsafe integers, inconsistent metadata, and multi-disk locators remain invalid. XSD-declared Units block staging when `DefinitionRef`, player, or player-targeted file dependencies are absent, while relative, manifest-backed, and unambiguous original workspace-style names resolve. Root ZIPs containing recognizable Testcenter XML use the same semantic aliases as loose-file assembly across nested folders without weakening arbitrary-archive or explicit-manifest rejection. Mixed ZIPs quarantine malformed, invalid-byte, or dependency-incomplete members before normalization: invalid Unit → Booklet → Testtakers and invalid Booklet → Testtakers cascades retain independent members and complete sibling graphs, while participant roster mutation is restricted to accepted entry paths. Package-wide path, manifest, and identity conflicts remain fatal. Validated Testtakers entries are imported as one password-safe batch and return explicit participant/update/operational-candidate counts. Angular and API accept a loose multi-file upload; importing a Booklet or SysCheck automatically follows uniquely matching Unit/player/definition/variables/coding/resource references, stores the closure as a CRC-valid immutable ZIP with member lineage, and imports it immediately. Ambiguous references expose exact source-package candidates for an operator-guided Angular choice; the validated choice and all remaining unique dependencies are captured in the same immutable snapshot. Automatic and explicit assemblies commit the package and its lineage event atomically only while the complete workspace source/activity revision remains current; a concurrent mutation fails closed without a partial aggregate. Explicit reviewed assembly remains available for deliberate whole-package composition and preserves or synthesizes compatible resource aliases, including modern `id@version-major.minor` and original `id-version-major.minor` player references, but not `id@specVersion`; production package variants remain |
| Text source encodings | XML file readers | partial | P0 | standalone uploads, loose dependency analysis, automatic assembly, file-type detection, and XML/manifest entries inside stored or deflated ZIPs share BOM-, XML-signature-, XML-declaration-, and Data-URL-charset-aware decoding. Base64 and byte-preserving percent-encoded Data URLs both retain legacy source bytes. UTF-8, UTF-16LE/BE, UTF-32LE/BE, ISO-8859-1, Windows-1252, and XML-signature-detected IBM037, German IBM273, international IBM500, and Euro-enabled IBM1140/1141 EBCDIC aliases are supported without corrupting labels; UTF-32 BOMs are resolved before their shared UTF-16 prefixes. Additional declaration-driven WHATWG legacy encodings use the same byte-preserving path; complete import projections explicitly gate ISO-8859-10, ISO-8859-14, ISO-8859-15, Windows-1251, Shift_JIS, GB18030, Big5, and EUC-KR. The allowlisted iconv fallback covers every XML-`EncName`-compatible registered Latin-6 and Latin-8 alias, ISO-8859-16, DOS CP437/CP775/CP850/CP852/CP858, and the IANA-registered IBM855/857/860/861/862/863/864/865/869 families with their XML-name-compatible registered aliases while rejecting transport codecs. XML-standard `ISO-10646-UCS-2` and `ISO-10646-UCS-4` aliases map to the signature-aware UTF-16/32 decoders. Unknown declarations fail explicitly as `source_document_xml_encoding_unsupported` instead of silently falling back to UTF-8. Authoritative BOM/signature conflicts with `encoding=` fail consistently as `source_document_xml_encoding_mismatch` for standalone Base64 and percent-encoded Data URLs as well as XML entries inside ZIPs, while generic UTF/UCS declarations remain valid for either byte order. Supported multibyte encodings are decoded with fatal validation before structural parsing; malformed declared/default UTF-8, UTF-16, UTF-32, Shift_JIS, and other WHATWG sequences fail as `source_document_xml_encoding_invalid_bytes` rather than becoming replacement characters. Original-corpus API gates cover these diagnostics together with standalone legacy bytes, declaration-free charset transport, BOM-less UTF-32, a big-endian UCS-2 Booklet, a little-endian UCS-4 Booklet, a UCS-4 ZIP manifest, Latin-6/Latin-8 aliases, DOS and IBM037/273/500/1140/1141 Booklets with international labels, the ten additional IBM codepages with Baltic, Cyrillic, Turkish, Portuguese, Icelandic, Hebrew, Canadian French, Arabic-presentation, Nordic, and Greek labels, a German IBM1141 IMS ZIP manifest, an EBCDIC declaration/signature mismatch, and mixed-ZIP invalid-byte isolation across memory, file, and SQLite. Remaining gaps are rarer IANA XML encodings outside the WHATWG and explicit fallback sets |
| Original Testtakers XML | `XMLFileTesttakers.class.php` | partial | P0 | the original sample fixture plus byte-exact `CY_Logins_SM.xml` gate participant-versus-operational login modes, groups, password-free and password-protected entry, valid-from/to/for group windows, ordered multiple-booklet assignments, per-booklet second-code mappings, original comma-separated multi-state presets, and distinct identities for differently preset variants of the same booklet. Operational `monitor-group`, `monitor-study`, and `sys-check-login` entries are no longer silently discarded: mixed imports return password-redacted migration candidates with group, profile, access-window, and per-login `monitorBookletVisibility` context, and operational-only imports succeed as explicit account-migration input with zero participant changes and audited classification. The Angular Runtime view previews both forms, disables participant-link generation for migration-only input, and renders the candidates in a dedicated migration card. The password-redacted candidate inbox is workspace-persistent across memory, file, SQLite, and PostgreSQL, returned with saved-roster reads, replaced by later roster imports, and automatically restored in Angular without copying password-bearing drafts into Local Storage; the production SQLite browser gate clears local candidate state before reload to prove server hydration. Referenced `Profiles/GroupMonitor` definitions resolve into their original column, density, auto-next, filter-enable, and filter settings, including lossless `not` negation for all XML Schema boolean spellings (`true`/`false` and `1`/`0`). XSD-declaring rosters now reject missing or duplicate profile IDs, dangling references, mixed Booklet/Profile assignments, invalid state syntax, duplicate custom-text keys, non-original column/view/filter/visibility enums, impossible/inverted access boundaries, and non-integer or unsafe `validFor` values; signed zero and negative values follow the Original parser/runtime and normalize to unlimited; omitted view and filter type normalize to the original `medium` and `equal` behavior. The structured Angular editor and guarded admin API use the same `full`/`medium`/`small` view contract. Resolved profiles and the original `visible`/`collapsed`/`hidden` Testheft-list setting are stored with the scoped monitor role in every adapter, returned at sign-in, manually editable in Angular, and applied to the monitor list; legacy role JSON defaults safely to `visible`. Profiles remain selectable in Angular and drive supported run filters, visible columns, booklet-state fields, density, and batch-visible selection, including the original `filterLocked` behavior. Booklet, current block, and current unit IDs/labels are projected from immutable releases for the corresponding original filters, columns, and CSV fields. Original file-level `CustomTexts` are copied to every participant login, persisted by every adapter, restored across sign-in/resume, and resolved against the exact current 41-key participant set throughout matching Angular login, Starter, and Player states; a real SQLite Verona gate covers imported copy, current split code-gate text, second-code error copy, Starter labels, placeholder formatting, code normalization, timer, leave-lock, navigation-denial, and controller-error reload rendering. The admin model supports explicit `group_monitor`, `study_monitor`, and workspace-scoped `system_check` accounts without elevating them to workspace administration; group scope is durable across all stores and assignable in Angular. Supported candidates prepare the exact scoped account form, including `validFrom`, `validTo`, `validFor`, and booklet-list presentation, in one action and complete account creation after the operator supplies a new password, so the source secret is never exposed or copied. Every store persists these access fields; sign-in rejects scheduled/expired accounts, starts relative validity on the first successful sign-in, and caps the session at the earlier configured deadline. Protected browser paths carry original monitor and system-check logins through migration and route isolation; system-check bearer sessions support concurrent devices and may save reports under their login name only in the assigned workspace, while admin and monitor APIs reject them. Contract, API, original-corpus, and browser gates verify classification, profile and custom-text persistence/application, mapping, password redaction, access enforcement, and the usable migration handoff |
| XML/XSD validation | file parser classes | partial | P0 | well-formed parsing and an executable original-schema compatibility profile now validate top-level XML and every XML entry in ZIP dependency bundles, rejecting wrong roots/metadata, missing identities/labels/definitions, Booklet/Unit/SysCheck `Metadata/Id` values that violate the Unicode XML `xs:ID` lexical space, document-wide Booklet Metadata/config/custom-text ID collisions, pre-14.10 Unit Metadata/variable ID collisions, SysCheck Metadata/custom-text ID collisions, unsupported login modes, case-insensitive type-local duplicate Booklet/Unit/SysCheck file IDs, duplicate group/login/testlet/unit-runtime/variable/question keys, invalid generation-specific `TimeMax` values/leave policies, completion enums, lock booleans/scopes, missing or incompatible coding-scheme targets, Unit definition/player/player-resource/VariablesRef targets, packaged SysCheck Unit targets, variable types/IDs/attributes/value structures, Testtakers monitor-profile identity/reference/enums and state presets, ordered SysCheck metadata/speed/question/custom-text config, and the Testtakers content model with stable diagnostics. Original XML with an orphaned XSI declaration now matches the source backend's missing-location fallback: it emits a warning and validates against the locally pinned 18.0 compatibility profile instead of bypassing semantic checks, across direct package, roster, and nested-ZIP intake; fully declaration-free legacy/native XML retains the existing permissive path. Booklet `TimeMax/@leave` follows the declared XSD boundary: absent through 15.1.5, restricted to `forbidden`/`confirm` from 15.1.6, and extended with `allowed` from 16.3; the accepted historical value is retained in the runtime snapshot across memory, file, and SQLite. Booklet validation now covers the complete generation-specific root `xs:all` member set and singleton cardinalities plus ordered Metadata, CustomTexts, and BookletConfig structures; direct XML and generated nested ZIP dependencies accept schema-valid root permutations while unknown attributes, invalid or document-wide duplicate `xs:ID` keys, nested elements in simple content, and unsupported root/container children fail before policy or custom-text normalization. Unit validation follows the official 14.3/15.1/17.6 schemas for ordered Metadata and its cardinalities, deprecated `Lastchange` plus current timestamp attributes, versioned Transcript/Reference/page/alias support, 14.3 XML-ID variable keys, exact nested attributes, and text-only schema-declared Definition/reference/dependency fields while preserving the explicitly untyped value payload elements. XSD-profiled rosters reject unsupported or out-of-order direct and nested children, repeated Metadata/Description/CustomTexts/Profiles/GroupMonitor or ViewSettings singletons, empty CustomTexts and Group login lists, assignments placed after ViewSettings, unknown attributes on every supported nested element, element children inside text-only Description/CustomText/Filter/Booklet/Profile fields, and character data in element-only Testtakers containers and monitor-profile definitions instead of silently merging or ignoring them. SysCheck validation applies the same lossless boundary to Metadata and Config ordering/cardinality, known attributes, safely representable integer speed settings, XML-ID custom-text keys, and text-only speed/question/custom-text values. Adaptive Booklet state graphs additionally require one `States` container, schema-compatible non-empty state/option IDs, at least one option per state, unique state and per-state option IDs, and every `Show if/is` edge to resolve to a declared state option instead of silently hiding content. Their recursive `If` trees require one variable or aggregate source followed by `Is`, executable `of`/`from` references, at least two homogeneous `Value`, `Code`, or `Score` inputs for `Sum`/`Median`/`Mean`, at least two conditions for `Count`, numeric fallbacks/bounds where the runtime performs numeric evaluation, and every `from` value to match the exact Booklet Unit runtime key (`alias`, otherwise `id`). Matching the Original backend test and parser, an attribute-free `Is` remains schema-valid and contributes no executable comparison or package-level variable dependency, so its enclosing option normalizes exactly like the source parser rather than failing import or inventing a truth value. Adaptive `Score/@or`, `Is/@greaterThan`, and `Is/@lowerThan` values now also honor the exact XML Schema float spellings `INF`, `-INF`, and `NaN`, while rejecting the non-schema `+INF` spelling. At package scope, every executable resulting `of` edge must resolve to a Base/Derived variable declared inline by the target Unit or in its relative/manifest-backed `VariablesRef`; the same validator covers prebuilt and automatically assembled loose ZIPs. The historical and current pinned E2E fixture generations explicitly gate these branches; the current 13-file set refreshes the declared Booklet, Testtakers, SysCheck, and Unit schema URLs, both valid Booklets, the same-ID collision, the valid alias counterpart, duplicate groups/logins/Testlets/Unit runtime keys, missing Metadata across all four XML document types, and the resource byte path across memory, file, and SQLite. Invalid metadata identifiers and invalid/dangling monitor profiles remain independently gated by the wider historical corpus. VariablesRef paths resolve relative to the Unit or through case-insensitive IMS resource identifiers, while Unit facets are selected from the declared 14.3/15.1/16+ schema generation and XML Schema boolean `1`/`0` values normalize correctly. Versioned schema references newer than the supported 18.0 major/minor boundary fail consistently for direct and packaged Booklet, Unit, SysCheck, and Testtakers XML, while 18.0 and older patch revisions plus historical unversioned references remain accepted; remaining gaps are other rare lexical/attribute facets and less-common file-graph constraints |
| Dependency graph and duplicate protection | `WorkspaceDAO`, files E2E | partial | P1 | package-level deletion readiness exposes active import/release, participant-session/test-run, and loose workspace-source reference blockers before removing a safe package with its unused derivatives. Matching the Original's recursive dependency rule, current unique loose relations are derived even before import; exact guided relations are recovered from the latest immutable assembly audit evidence, remain on the previously selected dependency while a replacement is ambiguous, and move only after a new guided import selects that replacement. A dependency becomes deletable after its referencing root is removed. Unique loose Booklet/SysCheck/Unit/player/definition/variables/coding/resource chains are resolved transitively across workspace files, copied into an automatic immutable aggregate, and audited; the aggregate and audit edge are reserved atomically against the exact workspace revision across all stores, preventing concurrent mutations or duplicate assembly from publishing stale lineage. Normal uploads reject case-insensitive filename collisions, duplicate standalone type-local XML IDs, duplicate semantically identical Testtakers rosters derived from their sorted case-insensitive group/login assignments when `Metadata/Id` is absent, and duplicate Verona-player resource IDs derived from metadata or the legacy filename fallback as module ID plus major/minor version, with a pointer to the explicit immutable replacement workflow. Prebuilt ZIP imports independently enforce the same typed XML, Testtakers-roster, IMS manifest-resource, and Verona-resource identities, reject case-insensitive duplicate archive paths, and reject traversal, absolute, drive-qualified, control-character, overlong, and backslash entry paths before staging. Generated assembly manifests deduplicate case-insensitive aliases for the same selected file. The explicit assembly fallback applies the same safe relative path rule. Automatic loose dependency resolution now gives an explicitly authored normalized path or unique basename precedence over colliding legacy metadata aliases; metadata-free historical HTML players additionally expose their basename without a dotted numeric SemVer suffix, matching the original `IQBVisualUnitPlayerV2.99.2.html` convention without weakening JSON-LD identity checks. Multiple matching legacy versions and true semantic ID collisions fail with a structured diagnostic that names every exact candidate file and source-package ID. Angular requires an explicit candidate action; the API validates prior and new selections, follows the remaining unique transitive graph, records the chosen IDs in the assembly audit, and excludes unchosen alternatives from the immutable snapshot. API and SQLite browser coverage gate this path. Source detail turns both lineage modes plus the latest imported structure into typed graph nodes and directed `assembled_from`, booklet, system-check, unit, player, definition, coding-scheme, and resource edges, including the resolved Systemcheck item; direct/transitive requirements and dependents are calculated, bounded Angular relationship cards link back to related stored files, and the real loose original corpus plus SQLite browser smoke gate both paths. Remaining gaps are rarer cross-file graph and mixed-success batch mutations rather than automatic guessing. |
| Draft validation before activation | workspace admin | done | P1 | import jobs, persisted diagnostics, staged release readiness, roster warnings, activation guard |
| File browser/upload/download/delete | workspace admin files module | partial | P1 | source-package cards expose content-derived original file type, stored byte size, import/release counts, and deletion safety; protected routes serve uploads byte-exactly, preview exact blockers, and require the file name before a store-rechecked aggregate deletion. File type is an exact API/CSV filter, and Angular presents grouped type cards with a persisted type filter. Like the Original workspace sidebar and type panels, a server-derived full-workspace health view now distinguishes valid, pending, invalid, and warning-bearing files overall and per type without undercounting behind the current filter or limit; the list separately reports the complete filtered match count. Selected package detail adds a relationship graph with direct/transitive counts, concrete directed edges, and related-file handoff. Replacement creates and imports a new immutable package while retaining the prior version and auditing lineage. Matching the Original's unfiltered workspace file input, the lazy Angular content route accepts every resource suffix and up to 200 original loose dependencies in one best-effort operation. It reads and uploads them sequentially as byte-preserving Data URLs instead of retaining every large source payload, maps `.voud`/`.vomd` to JSON and HTML files independently of browser MIME guesses, falls back to `application/octet-stream`, reports live processed/selected progress, the exact current file, a distinct refresh phase, every accepted or rejected file, and a refresh failure separately, continues after duplicates and validation errors, and selects successful uploads for reviewed assembly as they arrive. The input remains disabled until the batch and refresh finish. API tests cover classification and every local store, while production SQLite/Chromium holds the final request and proves the intermediate 3/4 progress state after a successful first upload causes the next differently cased filename to collide inside the same operation; the real `.voud` definition and byte-exact binary resource still complete and remain selected for assembly. Browser smoke also covers full health/type counts across a limited filtered window, type views/filtering, dependency rendering, multi-select, exact ZIP download, replacement, readiness, and cascade deletion. Original result data is database-backed rather than a workspace file type and is covered by the separate result-report archive workflow |

Latest Testtakers access-window closure: XML `Group/@validFor` follows the
official signed `xs:integer` lexical space and the Original PHP parser/runtime
split. Explicitly positive values such as `+45` persist as a relative lifetime;
zero and negative values import successfully but normalize to unlimited, while
non-integers and values outside the safely representable runtime range still
fail with a stable diagnostic. Contract and Original-corpus API coverage gate
all three normalization branches.

Latest historical Testtakers schema closure: the validator now follows the
official version boundaries for login roles and identifier types. `monitor-study`
starts at 14.7, `run-simulation` and unrestricted string-valued Login names and
CustomText keys start at 15.1, and `sys-check-login` starts at 15.2; older
declared schemas reject those modes and still require the two former `xs:ID`
values to be lexically valid and document-wide unique, while 15.1 permits the
same string in the two separate key spaces. Positive boundary imports and
negative immediately preceding versions run through the Original-corpus API
gate across memory, file, and SQLite.

Latest Testtakers ViewSettings schema closure: schema 17.6 retains the legacy
`ViewSettings/@monitorBookletVisibility` form, while 18.0 removes that attribute
and accepts only the nested `theme`, `codeInput`, and
`monitorBookletVisibility` elements. The compatibility validator now rejects
the retired attribute under 18.0 instead of silently normalizing it, while a
current nested view-settings import preserves its theme and keypad definition.
The nested `codeInput/length` projection also retains XML Schema's leading-plus
integer spelling (for example `+4`) as the intended safe numeric keypad length
instead of silently falling back to the Rewrite's five-character default;
integers outside JavaScript's exact safe range fail import rather than being
persisted as a corrupt or misleading length.

Latest Testtakers element-content closure: the compatibility validator now
distinguishes the schema's simple-content leaves from element-only complex
containers. Non-whitespace character data in Testtakers, Metadata, CustomTexts,
Profiles, GroupMonitor, monitor-profile definitions, Groups, Logins,
AssetAssignments, ViewSettings, and code-input containers fails with a stable
diagnostic, while text remains valid in the Original's Description, CustomText,
Booklet/Profile reference, Filter, Asset, theme, visibility, type, and length
leaves. Original-corpus API cases pin both the monitor-profile and ViewSettings
boundaries.

Latest remaining XML element-content closure: the same XSD boundary now covers
Booklet, Unit, and SysCheck documents. Character data is rejected in Booklet
root, metadata/config/state/condition/testlet/restriction containers and
attribute-only Booklet Unit entries; in Unit root, Metadata, Dependencies, variable
containers, Variables, Values, and structured Value entries; and in SysCheck
root, Metadata, and Config. Simple-content leaves remain text-capable, as do the
Unit schema's deliberately untyped `label`, `value`, and ValuePositionLabel
payloads. Six Original-corpus negative cases pin root and nested failures across
all three document types without weakening those payload boundaries.

Latest XML enumeration lexical closure: Original enumeration facets derived
from `xs:string` retain exact whitespace instead of applying token-style
normalization. Whitespace-padded Booklet timer-leave, navigation, and leave-lock
values; Unit variable types and dependency targets; SysCheck question types;
and Testtakers login modes, code-input types, and booklet visibility now fail
with their existing stable diagnostics rather than being silently trimmed into
a different valid value. Store-matrix corpus cases pin every affected document
type while numeric and boolean XML Schema types keep their required whitespace
collapse behavior.

Latest adaptive-state element closure: matching Original commit `ca2d3e96a`
and the pinned 17.6 schema, XSD-declared Booklets now reject the retired
`DefaultOption` element. The fallback remains the first ordinary `Option`
without an `If`, which is already required and compiled by the runtime.
Declaration-free legacy XML keeps the existing permissive parser path, so this
tightening applies only where the source explicitly opts into Original schema
validation. An Original-corpus negative case pins the removed element.

Latest historical Booklet-schema closure: adaptive `States`, conditional
`Show`, and `LockAfterLeaving` are accepted from their actual Original 15.4
introduction instead of being incorrectly delayed until 17.x. The independent
16.3 boundary changes `TimeMax/@minutes` from `xs:positiveInteger` to the
positive runtime subset of `xs:double` and adds `leave="allowed"`; 15.4–16.2
retain integer minutes plus `forbidden`/`confirm`. XSD-validated 15.4 and 16.3
positive imports pin compiled states and the fractional allowed-leave timer,
while 15.3 and 16.2 negative cases pin both transition edges.

Latest patch-accurate Booklet-schema closure: Booklet-level `CustomTexts`
starts with schema 13.3, and `TimeMax/@leave` starts at the exact 15.1.6 patch
instead of the whole 15.1 minor line. A 13.3 custom text and a 15.1.6
`leave="forbidden"` timer survive complete import projection, while 13.2.2 and
15.1.5 declarations reject the same elements or attributes across memory,
file, and SQLite.

Latest historical Unit-schema closure: the compatibility profile now follows
the Original's independent 14.x/15.x transitions instead of treating 15.0 and
16.0 as coarse feature boundaries. `Metadata/Transcript` and `Reference` start
at 14.9; arbitrary 1–50 character variable IDs, `Variable/@page`, and
`VariablesRef` start at 14.10; `ValuePositionLabels` starts at 15.1.6;
`Variable/@alias` starts at 15.3; and `json`/`no-value` variable types start at
15.5. Five XSD-declared positive package imports exercise the supported edges,
while the immediately preceding 14.8, 14.9, 15.1.5, 15.2, and 15.4 cases
retain stable version diagnostics.

The pinned import corpus now also reconstructs the original backend's
cross-file Testtakers fixtures. ZIP validation rejects case-insensitive reuse of
a login name or group ID across distinct Testtakers entries with separate stable
diagnostics, even when the complete roster digests differ. The check applies to
one immutable package graph, so historical loose uploads and replacement
versions are not misclassified as concurrently active roster files.

### Monitoring and control

The scoped Angular Group Monitor now reproduces the Original's session-local
custom filter editor in addition to imported profile filters. Operators can
author up to 50 profile-local exclusion predicates across the original
participant, group, mode, Booklet, block, Unit, super-state, detailed test-state,
and Booklet-state targets; `equal`, `substring`, `regex`, sub-value, and inverted
matching use the same shared filter engine as imported Testtakers profiles.
Filters start active and can be toggled, edited, or removed without mutating the
stored account profile; every visibility change clears the exact batch selection.
A production-built SQLite/Chromium gate proves create, immediate exclusion,
disable, edit/reactivate, and delete against a real scoped open run.

Latest P1 monitor presentation closure: a separate adaptive-visible Unit path
retains root Units, top-level Block grouping, authored labels, current position,
and answered markers without coupling presentation to Go-to targets. The reusable
Angular record card renders a labeled full strip and collapses small density to
the current `position/count`, matching the Original's three-stage presentation
intent. The official Group-Monitoring fixture pins the complete five-Unit path;
production SQLite/Chromium pins the server-authoritative current marker.

The operator's Participant Player Preview now also exposes the persisted pause
source. A monitor-authored pause is no longer an unexplained `none` action set:
the preview states that Participant Resume is intentionally unavailable and
directs the operator to Monitor Resume, while participant-authored pauses retain
their Participant Resume action. The focused production SQLite/Chromium gate
pins `running -> monitor-paused -> running` across both the operator preview and
the live Participant route.

| Capability | Original evidence | Rewrite status | Priority | Rewrite evidence / gap |
| --- | --- | --- | --- | --- |
| Group/study overview | group monitor and study monitor modules | done | P1 | group/booklet/unit/participant/run read models, attention queue, expected/not-started roster counts. Authenticated `study_monitor` roles can read and control the full assigned workspace, while `group_monitor` roles can only list, stream, export, and control open runs in assigned groups and open their exact group detail; both are denied general workspace-admin routes, and SSE access is revalidated for scope changes. The Angular shell now derives these access modes from the live session, hides and route-guards workspace/content/admin-management surfaces, skips admin-only participant-detail reads even during `Select + Sync`, and presents a focused scoped command console; a protected browser gate proves route redirection, group isolation, selection, and command readiness with a real `group_monitor` account. The byte-exact original `CY_Logins_GM.xml` plus `CY_Bklt_GM-1.xml` path now proves monitor-candidate migration, profile preservation, assigned-group isolation against a live outside-group run, and an exact scoped command lifecycle across memory, file, and SQLite. Imported monitor profiles, localized view/filter descriptions and selection feedback, original booklet-species projection, profile-driven filter/column/density behavior, adaptivity-aware block choices, and original `autoselectNextBlock` jump preparation are available. Open runs now also project the latest bounded original test-wide state map, advance their server-owned activity timestamp for those updates, derive the complete original monitor super-state priority including the five-minute `idle` fallback, apply `testState`/`state` profile filters to their real values, and visibly surface idle/controller-error/recovery transitions in run, group, and summary views; SQLite/Chromium covers the SSE-driven priority changes without a five-minute wall-clock wait. Their cards additionally expose the current Unit's structured presentation/response progress plus resolved Player page position, label, id and count from the already persisted Verona state, including the same fields in open-run CSV; legacy raw responses remain unprojected instead of receiving fabricated completion. Angular shows these signals as compact always-visible badges and expanded Unit rows. Their Angular cards now reproduce the original neutral paused surface, striped pending/locked and error surfaces, and deterministic Booklet-species hues whenever multiple species are visible; the production Chromium gate covers live Unit progress/page projection, pause projection, and multi-species differentiation. The scoped Runtime view adds a profile-aware summary of visible runs, unique participants, running/paused/idle/locked states, and authorized groups plus actionable group aggregation with booklet, block, timer, and latest-activity context; the real SQLite browser gate proves outside-group exclusion, group-filter handoff, localized presentation, and live pause/resume updates. The study-wide Angular dashboard already renders status distribution, prioritized unit/group/booklet attention, review readiness, explicit not-started participant cards, and matrix/runtime handoffs with browser coverage. The 13 active upstream Group-Monitor command/participant scenarios plus the Study-Monitor start scenario are explicitly traced through protected API and production SQLite/Chromium gates: login/scope, control-all selection, pause, resume, per-run go-to, confirmed terminate/lock, unlock, participant-visible state transitions, study selection, and the study table all execute end to end. The richer attention, matrix, drill-down, review, scale, SSE, and audit surfaces exceed that functional baseline. |
| Participant-by-unit drill-down | study monitor | done | P1 | matrix, filtered drill-downs, response/review handoff, CSV exports, and a 200-row source window kept separate from the operator-selected visible-card limit |
| Near-real-time refresh | broadcaster/group monitor | done | P1 | an authenticated workspace-scoped Server-Sent Events channel publishes versioned initial snapshots, material open-run changes, and heartbeats; the Angular Runtime view exposes connecting/live/reconnecting/polling-fallback/offline state, coalesces push-triggered reads, reconnects automatically, and retains periodic polling only when the channel is unavailable. A separate session-scoped Participant channel now publishes stable current-run revisions and makes monitor pause/resume/go-to/lock/complete transitions visible in an already-open Player without manual refresh; it coalesces state reads, stops with the Participant route, and degrades to quiet three-second refreshes while reconnecting. The Player exposes the channel as an accessible connecting/live/reconnecting/offline status without blocking work, explains automatic recovery and the independent answer-outbox protection, and clears the degraded state after a successful reconnect. Matching the Original controller, semantic channel changes persist as test-wide `CONNECTION=POLLING` or `CONNECTION=WEBSOCKET` logs through that durable outbox and drive the monitor's real super-state without a synthetic operator update. Volatile computed timer countdown seconds and loaded assets are deliberately excluded from stream revisions so they do not create repository/read-model churn. API integration gates both snapshot/change contracts; production-built SQLite/Chromium deliberately fails the first Participant stream request, proves the visible reconnect plus monitor `CONNECTION_POLLING` state, releases the retry, proves automatic live recovery plus `CONNECTION_WEBSOCKET`, then verifies pause, resume, and locked completion while the operator page remains open |
| Pause/resume/complete | monitor routes | done | P1 | The complete original command catalog is mapped semantically: `pause`, `resume`, and `goto` are direct; `terminate` maps to `complete`; and the Group Monitor's `terminate lock`/finish-everything path is an explicit atomic `complete_and_lock` command. It closes running timers and the participant session, records `completedAt`, persists the whole-test lock and both controller log states, and retains previous/next lock state in the command audit. Single- and bounded selected-run batch APIs support it. Matching the original `commandFinishEverything`, the original-labeled Angular finish control now confirms the destructive session-wide action, clears active request/profile/custom/quick filters, and submits a dedicated all-unlocked scope instead of depending on the selected run or the 100-row view. The server derives every target from the authenticated workspace/group scope without a client-supplied ID cap, leaves already locked runs untouched, and returns per-run failures; the official Group-Monitoring package proves that a scoped monitor finishes its assigned run while an outside-group run remains active. Production-built Chromium/SQLite additionally proves the exact request and filter-reset workflow. Original `debug` is now supported as a selected-run command with immutable arguments and receipts. It only changes the local diagnostic pane; production accepts an explicit command while automatic preference restoration remains development-only. |
| Go-to block, unlock, lock | monitor routes and E2E | done | P1 | audited go-to sets runs to running, targets an exact unit, bypasses completion navigation guards, clears target code/leave locks, and reopens closed timed blocks with an operator-confirmed replacement duration in the same command; the Angular console keeps this operator-entered target separate from the participant's current unit for single and batch commands, persists it across reloads with backward-compatible hydration, presents target timer state from the read model, and browser-verifies the resulting server transition. Matching the Original's `groupForGoto`, batch go-to and timer changes now treat the selected block key as the shared intent, resolve that block's first currently visible Unit separately for every selected run, group the existing bounded requests by the resulting Unit key, and leave incompatible runs unchanged with an explicit confirmation warning. A production Chromium interception gate proves two same-species runs with different first-Unit aliases receive distinct target payloads. Original whole-test lock/unlock is independent of progress status, blocks participant writes, is visible in starter/monitor/CSV projections, honors `lock_test_on_termination`, and supports continuation after monitor unlock; the separate navigation unlock/re-lock preserves status and controls the durable bypass for code, leave-lock, and completeness guards. The official Group-Monitoring package gates go-to from Startseite to Aufgabe2 plus whole-test lock/unlock against the participant runtime. Selected timed units accept replacement rest time without moving, and every command supports bounded multi-run dispatch with per-run results |
| Profiles, filters, columns, view density | monitor profiles E2E | done | P2 | the byte-exact original `all` and `small` `Profiles/GroupMonitor` definitions persist with the migrated scoped monitor account and drive supported exclusion/inclusion filters, pending/locked visibility, booklet-state fields, columns, density, batch-visible selection, and `autoselectNextBlock`. The Angular profile summary renders the imported pending/locked flags with their original customizable labels, while the open-run collection turns the original `full`/`medium`/`small` setting into one-column, responsive medium, and compact responsive card layouts; `small` additionally suppresses the original detail fields, and a SQLite browser gate proves the imported density reaches the rendered collection. Matching the original monitor menus, operators can temporarily toggle every imported profile filter plus the base pending/locked filters, restore their complete imported baseline atomically, and clear stale batch selection whenever that visible set changes; the effective runtime profile also feeds overview counts, group aggregation, open-run cards, and select-all without mutating the reusable profile. The same controls temporarily toggle group, booklet, block, Unit, and currently available booklet-state columns, switch full/medium/small activity density, and reset the presentation to the active imported profile. The open-run list now also starts with the Original participant-ascending order and can sort ascending or descending by current batch selection, status, every currently displayed core column, activity timestamp, and displayed booklet-state values; selection-ascending matches the Original by placing checked runs first, and stable input order resolves equal values. Protected SQLite/Chromium coverage proves active imported filters, runtime reset, locked-run exclusion, imported display baselines, overrides, reset, selection order, and multi-row sorting. The Original-style case-insensitive quick filter then composes on top of server scope and the effective profile filters before sorting, clears stale batch selection when its visible set changes, and has an explicit one-click reset; Chromium proves no-match, case-insensitive match, and restoration. The original `Alle Tests gleichzeitig steuern` mode is now an explicit transient operator toggle: it is available only for one visible Booklet species, continuously derives the complete command-safe selection from the current authorized/filter-visible run set, includes later live updates automatically, and disables conflicting manual selection controls while active. A production SQLite/Chromium gate proves activation, exact selection, manual-control suppression, and clean return to an empty manual selection. When several species are visible, each eligible run now exposes an Original-equivalent species-cohort action that atomically replaces the batch with all authorized, filter-visible runs of that species; pending, locked, and broken-booklet runs are excluded from every automatic selection path. The same production gate proves a two-run cohort remains isolated from a second visible species. Matching the Original's clickable Testlet strip, every eligible rendered block is now a keyboard-accessible jump-target action: its first activation adds the origin run, the second selects the complete compatible visible species cohort, and the third clears that cohort while retaining the run-specific block target. As in the Original, selected compatible rows render their same-species target with an orange marker and expose the state through `aria-pressed`; clearing the selection removes every marker without losing the prepared target. Pointer hover and keyboard focus now also reproduce the Original's transient cross-row marker for the same block and Booklet species, clear on leave or blur, and never bleed into another species. The production multi-species gate proves the transient pointer/keyboard preview, species isolation, all three click stages, the cohort-wide target presentation, and the target selection before exercising grouped go-to. Per-login `ViewSettings/@monitorBookletVisibility` now follows the original `visible`/`collapsed`/`hidden` contract from XML import through the migration draft, durable role/session data, manual admin editing, and the monitor Testheft-list presentation. Open runs project ordered visible block targets from the effective adaptive route; the scoped console uses them as block choices, prepares the next block only after a successful jump when enabled, and clears the choice after the final block. Booklet Species follows the original top-level-testlet count, appears in cards/CSV/direct queries, and participates in imported profile filters. Request filters persist locally, and the scoped dashboard derives its status and group totals from the same profile-filtered read model. A structured Angular editor now authors, edits, and removes reusable monitor profiles and nested exclusion filters for either a new monitor account or an existing scoped role; original `state` filters use a real Super-State multi-select, persist as bounded arrays through the guarded admin API, and exclude every selected state in the live monitor. Its saved draft library survives reloads, same-scope assignment updates the durable profile set, and SQLite browser gates cover exact saved settings, multi-state filter persistence, plus the two-click automatic-next-block lifecycle. The seven active upstream profile scenarios are explicitly traced: two-profile selection, small/full density, profile-specific columns, imported filter application, and custom-filter creation all have production browser coverage. The sole additional upstream scenario is itself `it.skip` with a TODO and is not treated as a functional parity requirement; Rewrite additionally persists profile authoring, editing, deletion, multi-state exclusion, and automatic-next-block behavior. |
| Command audit trail and bulk safety | monitor behavior | done | P1 | exact selected run ids are previewed in a labelled in-app confirmation before dispatch; operators can select all, clear, or reproduce the Original monitor's inversion of the currently visible, command-safe run set, while profile and quick-filter changes clear stale selection. Single timed go-to, bulk commands, and finish-all retain their original/customized warning copy without browser-native dialogs. The bounded bulk API deduplicates ids, returns per-run successes/failures, retains failed selections for retry, and preserves an actor/time/details activity event for every successful command |

### Results, review, admin, and operations

Current superadmin workspace parity includes protected Angular/API rename and
permanent-delete workflows. Rename trims and bounds the display name, rejects
case-insensitive duplicates inside one tenant, preserves the stable workspace
key/ID and all dependent data, refreshes directory/overview/activity read
models, and records the acting admin plus old/new names. Delete is restricted
to platform admins, requires the exact workspace key, and atomically removes
the workspace plus scoped roles, content/import/release state, participants,
results, reports, attachments, and activity while retaining a global audit
event and exact aggregate counts. The contract runs against memory, file, and
SQLite integration stores; a production-built protected SQLite browser gate
also proves reload-safe platform access, confirmed deletion, directory cleanup,
audit retention, and return to the original workspace.

The Original Superadmin's symmetric permission presentation is now reproduced
in both directions. Angular can project all visible administrators for one
workspace or every visible workspace in one tenant for a selected
administrator. Both matrices distinguish direct RO/RW assignments from
inherited tenant/platform write access and route grant, mode change, and
confirmed revocation through the same delegated, audited role boundary. A
production SQLite/Chromium gate exercises RO to RW to RO, revoke, and fresh RO
grant from the administrator-centred direction in addition to the existing
workspace-centred gate.

| Capability | Original evidence | Rewrite status | Priority | Rewrite evidence / gap |
| --- | --- | --- | --- | --- |
| Response inspection/export | workspace results | done | P1 | detailed filters, explicit session/test-run identity on response cards, run drill-down, CSV |
| Result group administration | workspace results table | partial | P1 | an authenticated API and Angular card view reproduce the original group rows with started-booklet count, minimum/maximum/average distinct answered units per run, and latest test activity; response/review/log counts extend the original view. Operators can use one group as the detailed inspection scope or select multiple/all visible groups for individual CSV exports, a combined Original-compatible archive, or workspace-key-confirmed aggregate deletion. Repeated `groupKey` filters preserve the existing single-group API while providing the original selection semantics; selected exports use a separate bounded 50,000-row window instead of the 500-row inspection limit, and both single and aggregate deletion remain audited. Source27 production HTTP proves distinct created/opened/stateful inclusion and saved Unit rows (including unanswered/review-only Units). The current canonical summary counts all Runs and answer keys and uses Run.updatedAt, so full Original group/count/time semantics and the native table remain incomplete. |
| Original result report archive | `WorkspaceController::getReport`, `ResponseReportOutput.php`, `LogReportOutput.php`, `ReviewReportOutput.php` | partial | P1 | the selected-group API and Angular action download one ZIP containing response, log, and enhanced-review reports in both compact JSON and UTF-8-BOM/semicolon CSV plus a versioned manifest. Response projection restores Verona `dataParts` entries and separates remaining unit state as `laststate`, preserves raw legacy responses as `all`, and resolves authored unit IDs from the run's immutable content release. Logs retain original fields and chronological order; reviews restore dynamic `category_*` values, priority, page/browser/reviewer metadata, entries, and release-resolved unit/booklet labels. Existing modern CSV endpoints remain stable. Omitting the group filter exports every workspace group, matching Original `eedae4184`; an explicit empty service selection returns empty reports and never widens to all groups. Explicit selections retain the 100-group cap, while every report retains its 50,000-row bound; API/auth and real SQLite browser gates inspect the archive members and schemas before the selected results are deleted. Source27 verifies four individual selected report formats, state/review-only Unit inclusion and Unit retention after comment deletion. The current archive correction covers empty response arrays and scoped persisted review identities, but exact native Unit state keys, response clocks, configured review times, current-file label resolution and the four native download actions still need qualification. |
| Review create/edit/delete/export | review routes and review E2E | done | P1 | participant-authored test/unit/task-page comments are `canReview`-gated and browser-tested; numeric page plus manual page label, original priorities `0–3`, simultaneous `tech`/`content`/`design` categories, server-captured browser identification, and authored unit IDs persist across memory/file/SQLite/Postgres storage, participant editing, operator cards, category filters, audit activity, and CSV. Alias-backed units retain their original `Unit/@id`, and both provenance values remain immutable when a review target is edited. Review-capable Starters expose the Original `Reviews downloaden` action, return its exact `Keine Kommentare verfügbar.` feedback for an empty participant-isolated export, and otherwise download the BOM/semicolon report as `testcenter-reviews.csv`. Participant deletion uses the same accessible in-player confirmation surface as irreversible leave actions instead of a browser-native dialog |
| Group result deletion | results E2E | done | P1 | typed confirmation, counts, audit activity |
| Test logs export | `ReportType::LOG`, `LogReportOutput.php`, `docs/pages/logging.md` | partial | P1 | the current Original TestLog catalog is represented: `LOADCOMPLETE`, `CONNECTION`, test-wide TestState transitions, `command executed`, and `locked by monitor`; UnitLogs retain `PLAYER=LOADING/RUNNING`, page/progress state, runtime failures, and Player-defined entries. Protected monitor actions derive the event actor from the authenticated account rather than caller metadata, and original remote commands retain their space-joined `pause`, `resume`, `goto id …`, `terminate`, and `terminate lock` spelling. Logs persist through the durable response outbox/repository paths across every store, support scoped operator filters and Angular inspection, export the original BOM/semicolon column layout, and are deleted with their group results. API gates prove monitor command/lock contents and actor integrity; the production SQLite/Chromium gate observes both Player lifecycle states after the real handshake, de-duplicates a repeated active-frame controller error, observes successful controller recovery, and queries the later retired-frame runtime failure by Unit. The separate workspace activity CSV remains available as an extended audit export The actual-buffer completion oracle and Memory/File/SQLite differential witness now qualify separate normal native/remote completion with its captured completion timestamp; real Angular/SQLite proves held reconciliation, lost reply and exact Starter-reload replay. Native Debug additionally matches the Original fulfilled-handler microtask in reference, logger and production browser gates. Full mixed-command/buffer/lock/navigation ordering and complete mixed-version acceptance remain open. |
| System-check reports | sys-check module/routes | done | P1 | the pinned original definition plus a real Unit/coding/player dependency chain import into one typed immutable configuration; public direct links run environment/network/questionnaire/player stages with per-check custom texts, and the SQLite browser gate starts Verona API 6, records a real item response, and retains it in the saved report. The Original server-time welcome check is reproduced through a cache-disabled typed endpoint: browser clock skew and IANA timezone are compared with the configured participant timezone, warnings start at the Original 60-second threshold or any timezone mismatch, and both entries persist in the environment report. API coverage verifies configured timezone and timestamp bounds; Chromium forces both warnings and verifies their rendered report entries. The same gate forces an Android mobile user agent and browser plugin, verifies the Original CPU/device/browser-version/operating-system/navigator labels and IDs, then follows the values through durable report detail and CSV export. Save-key validation protects durable reports across every store, and scoped operators can list/filter/export them, inspect OS/browser/overall-rating distributions, drill into report values, and delete selected check report sets behind typed workspace confirmation with an audit event. The byte-exact starter `SysCheck-Report.json` now has a first-class admin migration route; Angular accepts up to 200 selected JSON files or a report directory in one best-effort batch, reports individual invalid/missing-check files, and makes reruns idempotent by filename plus a server-derived semantic digest. Migration accepts modern plus deprecated section names, binds each report to its imported check, and retains original filename, file modification time, source date, check label, and values in durable activity-backed storage. CSV export matches the original `Titel`/`SysCheck-Id`/`SysCheck`/`Responses`/`DatumTS`/`Datum`/`FileName` order, BOM/semicolon encoding, boolean conversion, dynamic section order, and no trailing row; JSON export emits the original report array with synthesized `fileData`. API compatibility and a multi-check SQLite browser gate cover migration resume and both downloads. Imported sys-check accounts support concurrent sessions, force the report title to the login name, resolve their assigned workspace, and activate the original instance-wide mode that replaces anonymous key saving in both UI and API. Matching all six active upstream scenarios, Angular resolves that mode before rendering the entry: no configured account exposes the general anonymous System Check action, while any configured account removes it and offers only an explicitly protected account sign-in. Anonymous submission now reproduces the Original save dialog with blank key/title inputs, three-character validation, password reveal, accessible cancellation/focus handling, and no-cancel success confirmation; protected accounts save directly, and both acknowledged successes return to Start after 500 ms. Production SQLite/Chromium gates both states, multiple-check selection, single-check auto-selection, required-question validation, both real saves, success redirects, and route isolation with the server-forced login title |
| Platform/tenant/workspace admins | superadmin module, `user-management.cy.ts`, `workspace-management.cy.ts`, `settings.cy.ts` | partial | P1 | Reopened on 2026-10-20: the actual Original deletes assigned assets with cascading assignments, while Rewrite still rejects in-use deletion; separate settings replacement writes also lack a concurrent merge/CAS contract. German settings controls and ordinary real-API workflows are implemented, but complete Source settings semantics remain open. scoped users, roles, passwords, status, sessions, audits, tenant/workspace directories, durable study/group monitor assignments with imported view profiles, password-safe operational-login-to-account creation in Angular, and persisted/enforced absolute plus first-login-relative access windows. Original workspace-admin `RW`/`RO` assignments normalize into durable `read_write`/`read_only` modes across file, SQLite, and Postgres storage: legacy assignments default safely to RW, RO may use every scoped read/export/SSE route, and mutations return a stable write-role error. Delegation now follows the target hierarchy: platform admins manage all accounts; tenant admins manage tenant/workspace/monitor/system-check roles only inside their tenant; RW workspace admins manage study/group monitor and system-check accounts only inside their workspace; RO workspace admins cannot delegate. User, role, password, status, session, CSV, and audit reads/mutations share that boundary, mixed higher-scope accounts cannot be captured by a lower admin, and failed role validation no longer leaves orphaned users. Angular limits role choices to the signed-in admin's delegation level. Matching the original workspace-centred Superadmin table, Angular now also projects every visible account against one selected workspace, distinguishes direct RO/RW from inherited tenant/platform write access, summarizes access counts, and applies direct RO/RW changes or confirmed revocation through the existing audited delegation boundary. A protected production SQLite/Chromium gate changes one workspace administrator from RO to RW and back through this matrix while verifying the durable role. Its status batch workflow keeps an exact bounded selection and preview, excludes the signed-in account, confirms the target state, dispatches best-effort per-account updates through the same server authorization boundary, and retains failed selections with concrete error codes. Disabling an account now formally revokes every active target session, leaves expired sessions unchanged, and records the exact revoked count and IDs in the user-update audit event; API coverage and the real SQLite batch-status browser gate prove token rejection plus revoked-directory visibility for two delegated accounts. The same selection can apply one exact role/scope to up to 50 accounts: identical assignments stay idempotent, each target is reauthorized, every created or updated assignment is audited by the existing server use case, successes leave the selection, and concrete failures remain for retry; a SQLite browser gate assigns the same scoped system-check role to two delegated accounts. The original superadmin password step-up now also protects every platform-admin role change: account creation, individual and batch assignment, and revocation require the acting administrator's password at the server boundary, with stable missing/invalid error codes. Matching current upstream `49c0843e`, an invalid confirmation is handled as a recoverable inline field error: the transient password and pending action remain available for immediate retry, editing clears the alert, and the generic technical-error surface stays closed. Success clears both password and error; neither request secrets nor confirmations enter persistent shell state or audit details. API coverage and a protected Chromium/SQLite gate prove rejection, inline retry, success, clearing, and audit redaction. Signed-in administrators can now also reproduce the original self-service password change from every operator shell: Angular requires current password, policy-valid double entry, and keeps all fields transient; the server re-verifies the current hash unless an administrator-set mandatory change is pending, then revokes every active session and retains the existing password-change audit without secrets. The same global navigation keeps sign-out available across admin and monitor shells, terminates the live bearer session at the server, clears its browser state, and returns protected views to operator access instead of leaving stale administration visible. Matching the original header account menu, a global account panel exposes the live username, display name, effective access mode, every role and scope, session expiry, and build identity without requiring diagnostics access. Direct protected links now resolve the live auth mode, retain an internal return URL, avoid protected probes while signed out, and resume after successful authentication; the signed-out Ops route exposes only credentials plus explicit first-deployment bootstrap rather than the administrative and diagnostic consoles. API and protected SQLite/Chromium gates prove rejection, success, sign-out, old-password invalidation, renewed sign-in, and protected-route return. Manual administrator password reset now also reproduces the original double-entry guard: Angular blocks missing or mismatched confirmation, keeps both values out of persistent shell state, clears both after success, and a protected Chromium/SQLite gate proves the old-password rejection plus the existing mandatory next-login change. The selection also supports a bounded password handoff without reusing secrets: Angular generates a distinct 24-character CSPRNG password for each account, submits every reset through the same delegation and audit boundary, removes successes while retaining concrete failures for retry, and keeps successful credentials only in memory until a CSV download clears them. A SQLite browser gate proves uniqueness, old-password rejection, new-password sign-in, exact CSV contents, and post-download cleanup. Session revocation has an independent bounded 50-target selection, exact-ID preview, current-session exclusion, confirmation, per-target reauthorization and audit trail, with successful targets removed and concrete failures retained for retry; API coverage verifies deduplication plus mixed success/self/missing results, and a SQLite browser gate revokes two live delegated sessions. Permanent user deletion now reuses the same 50-account exact selection and per-target delegation boundary, prevents self-delete, requires irreversible-action confirmation, removes every successful account with all sessions and role assignments in one store transaction, retains concrete failures for retry, and records a standalone audit snapshot with the deleted username, display/status/roles, and exact removal counts. API coverage proves authentication, self-protection, session invalidation, repeat-delete behavior, directory cleanup, and audit retention across the durable stores; a real SQLite browser gate deletes two delegated accounts and verifies their directory/session absence plus both retained audits. All Ops account, role, password, session, access-window, custom-text, and monitor-profile confirmations now share a labelled in-app alert dialog with safe initial focus, trapped keyboard navigation, Escape cancellation, focus restoration, and explicit action-specific confirmation. The protected production browser gates exercise the no-request cancel path and the representative single and batch confirmation sequence through account deletion. Original workspace lifecycle parity now covers creation, RW/RO assignment, rename, and platform-admin-only permanent deletion. Deletion requires the exact workspace key, atomically clears every workspace aggregate and scoped role, retains the global audit record, and is gated across memory/file/SQLite plus protected Chromium/SQLite. Matching the original three-tab system administration, platform admins now switch through one responsive, keyboard-visible `Admins` / `Workspaces` / `Settings` navigation shared by Ops and Workspace routes. Admin and Settings panels are mutually exclusive, the selected panel is URL-stable, and production Chromium gates the complete settings-to-workspace-to-admin round-trip. The workspace directory now also reproduces the Original table's `MAX(files.modification_ts)` signal from currently stored source-package upload times, keeps empty workspaces explicit, exports the value, and sorts interactively by name or latest file modification in either direction. The 18 upstream Superadmin E2E scenarios are now explicitly traced: all settings controls plus maintenance-warning set/clear; user action availability, creation, invalid/valid Superadmin step-up, RO/RW enforcement, password mismatch/success, and deletion; and workspace action availability, creation, user-centred RO/RW assignment, rename, and deletion. Rewrite API and production SQLite/Chromium gates cover every path, so the Original Superadmin surface is functionally closed; the additional tenant hierarchy, access windows, batch operations, session administration, CSVs, and audit evidence exceed that baseline. |
| Branding/settings/custom texts | settings module, `e2e/src/e2e/Super-Admin/settings.cy.ts` | done | P2 | imported per-login participant, Booklet, monitor, and system-check texts are durable and applied. The original instance application title, expiring global warning, resettable 20 MiB logo, `Primar`/`Sekundar`/`Erwachsene` themes, bounded start-page HTML plus independently bounded `Impressum`, `Datenschutz`, and `Barrierefreiheit` HTML, and bounded global custom-text overrides are public, platform-admin editable, validated, audited, and durable across every adapter. The eight current Original presentation slots ship with the byte-exact upstream logo, login, code-input, companion, completion, loading, and confirmation images; registered global or per-login assignments override those built-ins, while the `Sekundar` code-input illustration follows the Original theme-specific fallback. Angular applies branding to participant and operator shells, switches real CSS variables immediately, removes the global banner at expiry, presents sanitized configured HTML on participant entry and three separate public information routes, and resolves participant text in the original global < Testtakers/Login < active Booklet order. System-check configuration remains more specific than global text; authenticated monitor login text likewise overrides global settings, with the complete 54-key `gm_*` defaults exposed in the editor and all 54 keys rendered across headline, commands, columns, summaries, profile view/filter text and status flags, scheduled/expired access boundaries, selection counts, tooltips and confirmed unlock feedback, target-timer state/confirmation, scroll/hide controls. The four broken-booklet diagnostics use fixed current Original copy and ignore removed overrides. Legacy file/SQLite/Postgres migrations, API/store tests, and production SQLite browser gates cover custom branding, separate public documents, layered participant text, imported monitor-account text, placeholder formatting, access-window copy, sanitizer enforcement, and full reset. |
| Attachments and QR capture | `AttachmentController`, `AttachmentFiles`, attachment-manager frontend | partial | P1 | Every Original BaseVariable attachment projects a typed slot per started run, including `image`, `audio`, `ggb-file`, custom, and omitted formats; only `capture-image` exposes the implemented missing/captured camera controls. Authenticated admins and scoped monitors can list the complete inventory, upload validated PNG/JPEG capture images, preview/download them inline, delete them, and use a stable copyable attachment code in Angular; files and audit events are durable across every adapter. Unsupported capture attempts and QR pages fail explicitly instead of silently treating another authored type as a photograph. The same upload endpoint accepts the original `multipart/form-data` `attachment` field and `type=image` request shape in addition to JSON/Base64. The manager downloads one selected or up to 500 role-scoped A4 capture QR pages as PDF, with the original seven configurable label placeholders and generation-time scope enforcement. The lazy mobile capture route implements live-camera/QR-image scans, camera/flash selection and manual fallback, server-scoped target lookup, A4 capture/device photo, preview and protected upload. Four production Chrome/Chromium sequences pass image and generated live-camera decoding through the unchanged owned worker, normal/inverted/error recovery, scoped lookup, actual A4 preview, upload, native manager preview/deletion and observed worker closure at 1280/390 pixels. Conditional lifecycle tests and an independent raw-Chrome native component/scanner/worker probe pass: actual minimization hides the document, ends the old stream and clears video; native restoration starts a distinct stream without SDK focus emulation or visibility overrides. The complete built Angular application also passes native minimize/stop and restore/resume with synthetic media and real operator authentication. Physical-camera acceptance remains open. The current printed A4/QR-region and camera-facing crop now share one geometry; native workers select only the padded printed region and retain the selected QR in both facing cases' encoded photos. Built Angular image/rear/front flows separately gate upload, preview, deletion and worker closure at 1280/390 pixels. Physical hidden-window acceptance and complete Original capture layout remain open; manual fallback cannot close them. |
| Durable storage | deployment stack | partial | P0 | File, SQLite and PostgreSQL persistence, migrations and doctor/preflight pass. Live writer probes and HTTP/SSE shutdown drainage are qualified. File version-three process/namespace markers coordinate access and preview/apply compaction; SIGKILL before sidecar/manifest publication and after the manifest switch retains old/old/new committed data and allows safe cleanup. Active/unknown access, unrelated files and directory symlinks are preserved/refused. Actual power-loss and broader operating/performance qualification remain open. |
| CI and deployability | deployment scripts | done | P0 | the repository-root workflow is the single GitHub-executable authority for static, unit, original-compatibility, memory/file/SQLite/Postgres storage, browser, startup/shutdown, metadata-required runtime preflight, standalone Docker-image, and demo-disabled/demo-enabled Compose gates; the former nested workflow has been removed so documented release checks cannot be silently ignored by GitHub. All seven Angular feature surfaces compile into independent lazy chunks. After the Angular 21 upgrade, the frontend relies on the framework's default zoneless change detection instead of shipping the redundant Zone.js runtime. The root shell hydrates only shared browser/session state and resolves Workspace, Content, Runtime, and Ops services on demand, so no eager shared feature chunk returns. Global error capture and confirmation state remain immediately available, while the standalone dialog surfaces load on first use: the current production build is 448.35 kB raw initial JavaScript/CSS (114.33 kB estimated transfer), down from the 563.85-kB eager-feature baseline. Dedicated Chromium gates cover the public Start route, auth-aware protected-route return, signed-out diagnostic isolation, mobile overflow, async application settings, central error reporting, open-auth direct entry, Participant offline reload/SSE reconnect, Content navigation, and live monitor commands. Production budgets now warn at 450 kB and fail at 470 kB, guarding both root-shell and shared-feature regressions while every complete flow remains lazy-loadable |

Angular no longer delegates destructive workspace, content, result, review,
monitor, system-check, or administrator decisions to browser-native
`confirm`/`prompt` UI. A shared labelled alert dialog supplies Escape handling,
focus containment/restoration, safe initial focus, action-specific copy, and an
embedded exact-value gate for workspace keys, group keys, and file names.
Participant review deletion reuses the Player's accessible confirmation layer.
Production Chromium coverage proves wrong-text rejection, cancellation without
an API request, focus restoration, exact-text acceptance, and representative
ordinary confirmation paths.

The platform/tenant/workspace-admin slice now also reproduces the original
next-login password handoff. Admin-created tenant/workspace accounts and
passwords reset by another administrator carry a durable change requirement
across file, SQLite, and PostgreSQL storage. Their temporary session may only
inspect itself, sign out, or set a compliant replacement password; every other
admin/business route returns a stable `403 admin_password_change_required`.
The non-dismissible Angular handoff clears the flag through the self-service
route, revokes every active account session, records a dedicated audit event,
and signs the browser out. The scoped Admin Users directory exposes each
pending handoff as both a badge and an explicit status row. API and protected
Chromium/SQLite gates cover the complete flow.

The Angular administrator directory now also exposes the existing scoped
display-name update contract. Selecting an account hydrates its stable user ID
and current display name into a dedicated transient editor; the confirmed
mutation preserves username, status, roles, and sessions, refreshes the
directory, and records the previous and next values in the admin audit trail.
A protected production Chromium/SQLite gate proves the complete handoff.

Administrative access windows now have the same post-creation lifecycle as
the other account attributes. A scoped administrator can hydrate, validate,
replace, or explicitly clear absolute start/end boundaries and the relative
first-sign-in duration from the Angular directory. The server preserves omitted
fields, audits every previous/next boundary, revokes active sessions when the
new window is already unavailable, and shortens sessions that extend past a new
effective end without extending sessions when a boundary is relaxed. API and
protected production Chromium/SQLite gates prove invalid-order rejection,
scheduled-login denial, active-session invalidation, and boundary clearing.

Login-specific administrator and monitor custom texts now have the same
post-creation lifecycle. A scoped administrator can hydrate the current map
from the directory, validate it against the server's key, entry, and byte
limits, and replace or clear it atomically from a transient JSON editor. The
update preserves every unrelated account attribute and active session; its
audit event retains only previous/next counts and changed keys, never the
authored values. API and protected production Chromium/SQLite gates prove
invalid-key rejection, normalization, refreshed sign-in copy, and audit
redaction.

The protected administrator directory and its CSV export can now isolate
accounts by their current server-evaluated access state (`available`,
`scheduled`, or `expired`) and by pending/completed password handoff. These
filters compose with username, enabled status, role, scope, and limit, use one
consistent server timestamp per directory read, reject ambiguous query values,
and persist across Angular reloads. API coverage pins all three access classes
and both handoff states; a protected production Chromium/SQLite gate proves the
combined scheduled-plus-pending review workflow.

All administrator password mutation paths now enforce the shared 8–60
character policy. The 60-character ceiling preserves the original
Testcenter's protection against excessively expensive password hashing while
retaining the rewrite's stronger eight-character minimum; API boundary tests
prove that 60 characters are accepted and 61 are rejected, and the Angular
create, reset, and required-change controls expose the same bounds.

Latest file-store deployability closure: the local durable adapter no longer
rewrites all production-sized original package data for every participant,
monitor, audit, or session mutation. Its small atomic core file now commits an
authoritative manifest while each source package and content release occupies
an independently replaced sidecar. Existing monolithic JSON state migrates on
the next write or through `db:migrate:file`; readiness rejects a missing
manifest member, guarded deletion removes stale sidecars, and backups are
documented as the core file plus its `.objects` directory. The complete
119-test File integration matrix that previously exceeded twelve minutes and
5.1 GB peak memory now passes in 54 seconds with an approximately 2.2 MB core
file, including all production-sized original Aspect and Verona resources.

## Exit criteria for “presentable with high parity”

The application may be presented as high-parity only when:

1. representative original Testcenter packages pass an automated import corpus;
2. real Verona players can load, exchange state/responses, resume, and fail visibly;
3. booklet timing, navigation, completion, and adaptive policies have executable compatibility tests;
4. group operators can perform the original supervised control commands with an audit trail;
5. participant access windows and login protection are production-ready;
6. response, review, log, and system-check exports are reconciled against original fixtures;
7. the Postgres and container release gates remain green.

Update this document in the same change that materially changes a capability status.

Latest participant-group parity closure: Original `Testtakers` group labels are
no longer collapsed into technical IDs. XML `Group/@label`, current and native
JSON label fields, and delimited `groupLabel` aliases flow through roster and
password-redacted operational-login imports, file/SQLite/Postgres persistence,
Participant identity, study/group monitoring, result groups, attention items,
and roster/session/matrix/run CSV exports. Stable group keys remain unchanged
for authorization, filtering, URLs, commands, and destructive confirmation.
Contract corpus tests, API integration, SQLite restart coverage, and the local
demo Chromium gate pin the distinction.

The original Aspect 17.4 package gate now includes its byte-exact companion `testtaker1.xml`: contract and API tests pin its SHA-256, three participant modes, password policy, Custom Text propagation, and password-redacted monitor candidate. The production browser smoke imports that roster and executes the real passwordless `testuser1` account through all three Aspect Units instead of using a synthetic participant.

The original 17.6 showcase is now pinned as one complete seven-file package rather than as separate partial fixtures. Cross-store API coverage uploads the real Booklet, both Units, external HTML definition, Verona 6 player, coding scheme, and nested resource ZIP as loose files; it then proves automatic immutable dependency assembly, both player-reference spellings, deduplication of the repeated player/editor resource dependency, the repeated Unit alias, the original roster, and Participant resource delivery. The importer treats a schema-valid empty `CodingSchemeRef` with `schemer` as a schemer selection instead of a missing packaged scheme, while non-empty references retain strict resolution and version checks. The production Angular smoke executes the external-definition Unit with the original player and passwordless `test-no-pw` account, persists a real form response, fetches the nested resource, and restores the response after reload.


## Selected-run Debug diagnostics (2026-10-12)

The pinned Original revision `ee2ab9ab64bd91209ef8534bbe6005838024e46d`
now has an executable Debug command contract in the rewrite. Monitor delivery
keeps the existing selected-run ACK/application protocol and immutable argument
identity. Debug application bypasses the answer drain and does not change the
Run, parent session, controller status, timers, answers or their clocks. Native
`window.tc.debug()` uses the existing log-only endpoint with stable entry IDs,
scoped offline retry and restart recovery. Stable delivery log IDs preserve
the first persisted contents and server receipt time in all four adapters;
ordinary non-delivery repository upserts retain their former behavior.

A deferred participant pane provides all ten Source windows, persisted
`tc-debug` window selection, native pointer dragging, raw configuration and
mode fields, booklet/Unit properties, tracked variables, adaptive states,
Custom Text token selection, real rewrite service status and XML condition
testing. Local pending, optimistic, durable-outbox and non-saving ephemeral
responses feed the diagnostic projection without advancing their delivery.
A selected-run snapshot binds tenant, workspace, participant, Run, release and
booklet; controller replacement aborts old reads and clears prior metadata.
Parser errors are rendered as escaped text. The existing distributed
`assets/ORIGINAL-UI-LICENSE.txt` retains the Original MIT notice.

Fresh local validation passed 1,742 unit/frontend checks, 1,195 complete
PostgreSQL integration checks, 498 HTTP integration checks across Memory, File
and SQLite, and 61 Original compatibility checks. Typecheck and production build
passed with the unchanged 470 kB initial limit (469.96 kB); the 450 kB warning,
four existing style warnings and two CommonJS warnings for the pinned IQB
coding libraries remain visible. Nine protected production Chromium/SQLite
scenario groups exercised all ten windows, offline variables, remote delivery,
paused native logging, production reload, a held former-run snapshot across
booklet replacement, and Debug after controller ERROR. The existing browser
regression matrix and clean-archive container gates are recorded separately
after their authoritative completion.

This closes the missing Debug keyword and basic diagnostic workflow, not the
full Original UI or production acceptance. Remaining work includes a live
Original-pane visual comparison, inherited lock/property details, the other
four native `window.tc` commands and command-service lifetime audit, diagnostics
when initial loading fails before a complete current-state view exists, and
Debug behavior/performance with large real Original coding/player packages.
No push, remote CI, release, deployment or production confirmation is implied.


### Native Session error wire and private diagnostic correlation (2026-10-31, R40)

A fresh real Apache/PHP/Redis/PostgreSQL capture of pinned Original `eedae418` records 35 native Session cases, with all 137 runtime files checked before/after and all 19 production Composer packages checked against the Source lock. The committed `native-session-wire` oracle includes login, absolute windows, the actual six-attempt lock and HTTP roster reimport, missing/escaped fields, malformed JSON, unsupported methods and missing/empty/invalid bearers. Native errors now use the Source HTML-escaped raw text and content type, `Error-ID` and `Test-Mode: NO`; known login/window/rate messages and Source timezone formatting are retained. Invalid bearers return Source HTTP403 while retaining the existing security boundary: their literal bearer is never echoed. Typed non-string credentials remain rejected with400 and the existing payload budget retains413. Canonical RPC envelopes and authorization are unchanged.

Fresh opaque error IDs are generated by the server and join the existing server-generated request ID in private structured process logs. Only fixed error codes and route/status context are logged; credentials and messages are excluded. These correlation events are excluded from the public runtime diagnostics DTO. Both real native visual surfaces receive one explicitly declared genuinely Source-observed opaque diagnostic ID through a server-owned dependency for the500 scene; this is fixture input, with no response interception, masks, pixel normalization, Source modification or client-controlled production ID. Full viewport RGBA, native white repaint, real reload and runtime material gates remain mandatory.

The new38-case HTTP regression fails36 cases on the prior implementation and passes38/38 after the change. Broader local evidence:533/533 participant-authentication checks,139/139 native session/window checks including real isolated PostgreSQL schemas, and368 CI policy tests (364pass, four existing platform-only skips on macOS). Typecheck and production build pass at418.61kB against the unchanged470kB cap. Current native visual evidence for this change remains pending until its exact committed tree is captured. Previous published `a461ad5c` production CI41217173107 is terminal120/122: the dialogs Source reference rejected the unqualified runner image before app capture and acceptance failed. It is not a green merge qualification. No runtime admission, approval, merge, deployment or whole-Original completion is claimed. All49 broad requirements and eight broad visual rows retain their original scope.


### Protected native name step and Session field errors (2026-10-31, R41)

A new pinned Source HTTP capture contains41 actual exchanges: eight real setup operations (configuration/admin/workspace/grant/Player/Unit/Booklet/roster) and33 protected Session exchanges. It verifies137 unchanged runtime files and19 production Composer packages, solves actual Source ALTCHA challenges, and preserves literal raw response hashes with explicit credential aliases. Strict XML schema/dependency validation rejected three preliminary fixture setups; their diagnostics are retained, and the completed capture uploads all dependencies successfully. Its owned Docker project and volumes are removed.

With Source protection enabled for login/person, four actual Source responses prove that an empty or omitted password can enter passwordless coded, code-free and Monitor accounts directly. The native HTTP adapter now decides login challenge requirements from the submitted password, preserving that empty-secret first step. Nonempty passwords and second codes still require the configured proof. The production authentication service still rejects passwordless entry when global password-required mode is enabled. Missing solution fields now retain the actual Source required-field messages before the existing strict cryptographic/type/one-use checks. No encrypted-ticket, replay, authorization, payload or canonical RPC gate is weakened.

The original eight new subcases plus their parent fail9/9 before the fix and pass after it. The final focused suite adds a real second production server with global password-required mode and passes10/10. Authentication passes543/543 without skips, typecheck and production build pass with the unchanged418.61kB initial bundle/470kB cap, and policy passes364/368 with four existing platform-only macOS skips. Nineteen real Chrome protected protocol/UI cases pass, including three actual native name-step flows with one credential write and no challenge (metadata GETs remain allowed). These tests use isolated passwordless fixture members, and the browser runner owns its child server across IPC disconnects.

Published e113cbc9 CI41221571910 is terminal118/122. The JSON-roster UI check saved a real comment successfully but found it hidden after the overview action; its actual screenshot, verified314227-byte ZIP and full log are retained. The same required local headed Chrome command completes through its requested generate-entry-links boundary, so the CI failure remains unexplained and is not marked fixed. Bounded real click/panel-identity/hidden-state diagnostics now retain the next occurrence on pass or failure without forcing visibility or altering responses/assertions. Native time-dialog and Monitor-bulk jobs separately rejected unqualified20261018.96.1 before application capture; acceptance failed. No unchanged rerun, runtime waiver, merge or deployment. Full Original parity remains open with the unchanged49-requirement scope and eight broad visual rows.
