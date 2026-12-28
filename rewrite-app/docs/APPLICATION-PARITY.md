# Application parity checks

The [source feature matrix](../../rewrite-feature-matrix.md) defines 111
`v1 parity` requirements. [The executable plan](../scripts/application-parity-targets.mjs)
uses P001 through P111 in that document's order. These IDs are independent
of the historical functional and visual ledgers. A renamed, reordered,
added or removed requirement requires reviewing the plan.

P017 and P036 open the group monitor's own preview from the starter.
With `toolbar_show_unit_list=FALSE`, IQB 19.0 uses the forward button.
IQB 19.2 also shows the Unit menu and the browser navigates through it.
The profile-specific flag comes from the two releases' respective
`definitions/testtaker/test-mode.json` files. The ordinary participant's
menu still follows the booklet configuration.

P036 through P038 also repeat a long Unit label in the header, navigation
and toolbar with the Unit menu enabled. The browser checks that the menu
and the Player remain visible. At 640 × 320, Arrow Down and Arrow Up
must scroll exactly one line of each overflowing caption. End and Home
reach its boundaries. At 320 pixels wide, each line of the full name
must fit within the menu button's rounded corners. Selecting the second
task removes the extra tab stops and any text from the previous Unit.

The [timed trial](../scripts/native-review-toolbar-smoke.mjs) combines
P015, P027, P036–P038 and P074. It enables the calculator, comments,
progress, timer, full-screen and reload actions on one six-page task.
The title and tools must remain visible together at eight sizes. When
only a short strip is left for the Player, the review form can use the
viewport. The browser types once, rotates the display, resizes to desktop
and back, saves the Unit comment and opens it again through the list.
When a Unit hint disappears, it must stop intercepting clicks before
its animation ends. After saving, the test immediately reopens the form with the confirmation
still visible. Both action buttons must fit above the notice. For P076,
Tab then Enter opens the saved comment. The text must remain readable
even when the delete button needs another line.
The name field must be in view and directly reachable after reopening
the scrolled form, returning from the list and starting a new comment.
Back retains the draft. New clears it and removes the delete action.
The test uses the same independent calculator fixture as the widget
tests. It runs with `npm run smoke:ui:booklet-config:built`.

The [review browser test](../scripts/native-participant-review-smoke.mjs)
also deletes a booklet comment and immediately presses “Schließen” on
the list. Run `npm run smoke:ui:original-review:built` at the supplied
1280 and 390 pixel sizes. While the deletion confirmation replaces the
previous notice, the button must remain under the pointer. Releasing
the mouse closes the panel. The remaining Unit comment must still be
available in the list and the exported reports.

For P073 through P076, the [save-order test](../scripts/native-review-save-order.mjs)
uses a separate trial login. It holds a Unit comment until the author
has started another comment for the booklet. It then holds the booklet
comment until the author has opened the overview and seen the earlier
Unit entry. Both writes receive real HTTP 201 responses. Their order
must preserve the new draft, author, target and priority and refresh
the open list without a second click.

These are intentional corrections to IQB 19.0.0 and 19.2.0. In both
originals, a delayed receipt could clear the next draft. A read before
the write completed could also leave a saved comment absent from the
overview until the author reopened it. Two separate failure controls
return HTTP 503 on each of five attempts. A failed submission returns
to the unmodified editor. If a newer draft exists, the notice shows
the unconfirmed text and leaves that draft intact. Closing the notice
must keep the form usable without reloading. The notice asks the
author to check the list before submitting again, since a missing
receipt does not establish whether the server committed a write.

The same test selects a priority and starts a new comment within one
browser frame. It then selects "dringend/kritisch" and "Technisches"
and immediately submits, twice in succession. A third entry leaves both
choices empty. The next editor must always start with cleared controls.
The test verifies priorities 1, 1 and 0 in the requests and checks both
priority and category in the stored comments. This covers a fast reset
that could leave the radio visibly selected while sending priority 0.
The next entry may be saved while the drawer is still opening. The
request starts immediately. The drawer finishes opening before it
closes, so the browser cannot leave focus in an invisible editor or
keep a closed panel on screen. The test checks both focus and visibility.

The booklet chooser and the system check chooser share the Starter.
At 1024 pixels and above, the booklet chooser keeps the original sticky
scroll hint beside the cards, including its effect on the scroll range
and its inset from a visible scrollbar. Compare both the ordinary and
the image-based booklet list at 1280 pixels in the Starter reference
tests. The system check list has separate requirements described below.

P022 covers navigation before an outlet has mounted its Unit component.
The guard must consult the leave check with the actual destination even
when there is no Player to hold. The same row checks that an existing
frame stays inert until the route settles, including cancelled and
overlapping navigations.

The participant-entry browser also holds the first real Player file request
while inspecting the loading screen at 1280×800, 390×844, 320×568 and
640×320. The heading, progress indicator, illustration and percentage must
fit in the area below the toolbar. The value of the named progress bar must
match the visible percentage. After release the same run must open its Unit.
The compact layout keeps the illustration inside the bar at both ends.
IQB 19.0 and 19.2 can clip the heading and percentage on short screens.
The `verona-loading` and `participant-auto-start` commands run this full
native entry sequence. The `participant-confirmation` command also checks
authored exit and logout text through the starter-access scenarios.

The loading caption depends on how the participant arrived. A first
navigation through a short link has no preceding sign-in heading. An
automatic start from the sign-in form retains “Anmelden” until the Unit
opens. After a selection the Starter clears its header, while the
browser tab retains the chooser's subtitle during loading. The transient
information belongs to one Test and one current access scope. It is
absent on reload. Once the Unit host publishes its label, the tab uses
that label even if the visible toolbar uses the Booklet label. Leaving
the Test releases the Unit subtitle.

P098 and P102 follow an administrator managing two newly created accounts
in the same workspace. The browser selects their two active sessions,
reviews the selection and checks the directory again after revocation
and a full reload. It cancels the password batch once, then confirms it
for those accounts only. The test verifies the download's columns and
account selection, removes the temporary download and checks that no
second handoff remains. No generated password is included in the report.
The native system administration tests separately check matching and
mismatching reset fields, the configured minimum and the UTF-8 byte limit.
Run `npm run smoke:ui:admin-password-policy:built` for the additional
twelve-character minimum in the isolated server.

For P102 and P103 the voluntary and required password dialogs set their
initial focus as the fields appear. Finishing the opening animation must
not move focus back to the current password after the administrator has
started typing in the next field. `npm run smoke:ui:operator-auth:built`
uses Tab and starts the new password during opening, checks focus after
the transition and completes a real change in the isolated workspace.

The delegated activity page uses the same server filters for the account
selection and its CSV. The two controls filter by the effective access
window and whether a password change is pending. A new search clears
the selected account and its audit. A failed search disables the CSV
until a fresh directory is available. The limit of 500 applies to both
requests. The export evaluates the filters at download time. Run
`npm run smoke:ui:admin-lifecycle-filters:built` to compare the names and
order-independent membership in five combinations, including an empty
result, and to check recovery after an interrupted request.

The scoped profile form also covers the former display name and
account text commands. Open **Anzeigename und eigene Texte** in the
selected account. The test checks cancellation, duplicate keys, empty
and whitespace-sensitive values, explicit removal and persistence.
A second session changes the profile while the first confirmation is
open. The first editor keeps its draft and asks the operator to reload.
The client rereads the fields before sending the changes. This guard
does not provide an atomic compare-and-swap between GET and PATCH.
These controls belong to the Rewrite's delegated administration.

For P053, `npm run smoke:ui:operational-only-roster:built` uses a separate
workspace with a single study monitor Login in an Original Testtakers
document. Import and directory listing must expose exactly one operational
candidate with its profile, validity and wording, and zero participants.
The browser signs in with that Login, sees one study card and opens the
study monitor on both UI versions. The SQLite HTTP test also covers the
migration response for two different operational roles. The old shell's
local draft and migration preview are outside this workflow.

The starter-access browser suite also checks the IQB 19.2 error dialog
when loading a Test. The login and Test creation are real. The browser
supplies one controlled failure for the Test read, including the normal
retries where applicable, then lets the service handle recovery. A 403
retires the current session before the dialog appears. A 410 returns the
participant to sign-in. A simulated 423 recovers through the dispatcher
after the lock is removed, and a 500 in a group monitor preview returns
the supervisor to the chooser. The browser distinguishes the authored
participant texts from operator guidance. These checks cover presentation
and recovery, while the independent lock and access tests cover enforcement.

P001 and P106 follow four direct logins in the same document. The
participant changes from a primary theme with a personal logo to a
secondary theme with the group logo, then a code screen with the personal
logo and finally the first starter. The browser checks the login replies,
the displayed theme, the loaded image, the available booklets and the
restored starter after a reload. No test may start during the switches.
The native monitor suite includes this browser check. To run it separately
use `npm run smoke:ui:native-assets:built`.

P002 requires the sign-in header and main landmarks and a labelled welcome
region. At 900 pixels and wider, the welcome panel scrolls independently.
It takes keyboard focus so a reader can use Page Down and End before
tabbing to the name field. Below 900 pixels, the introduction follows the
form and scrolls with the page. Tab goes directly from the logo to the
name field. The check crosses the 899/900 boundary in both directions
and verifies that these keyboard actions make no login request.

P004 uses number and symbol grids with five positions and the alternative
picture grid with three. It checks all three at 1280, 900, 768, 667, 390
and 320 pixels in both profiles. The browser checks the positions, touch
targets, keypad images and header, enters one symbol by keyboard, removes
it, then submits a complete code. The three assigned booklets must appear
after a single person request. Run `npm run smoke:ui:starter-access:built`.

P028 follows each of these three logins into the same six locked blocks.
A compatible code must keep the participant's keypad. Shorter release
words use fewer slots. In IQB's review booklet TC-2c, the participant
has a four-position symbol keypad and the block requires three symbols.
The host test checks the slot count. The browser also uses five-position
logins with three-position blocks, checks the intermediate selections
and waits for the task after the third key. Letters, longer words and
missing digits use a text field. Each block must present its own prompt, accept the
specified word and open its unit. The one-character block word is valid
under the booklet schema. The two-character minimum on the login form
stays in place. This covers the conflict in IQB's ASPECT booklet1.xml,
where two of the test participants use symbol keys but the second unit
requires the word `sample`.

The same suite also exercises feedback in the three keypads and the
ordinary Code text field. For this layout check only, the browser returns
a single synthetic 400 for a valid fixture value before submitting the
same value to the real server. Each mode must keep the instructions, form,
buttons and alert inside the available width. The test checks the main
landmark, the named clear button, the white bubble and its border. At small
widths the alert moves below the input, without a decorative tail. This
follows the IQB accessibility and error display changes in 35c7a4d45,
b6a9777cd and 0a9340f33.

P010 also covers a two-line sign-out message containing a long German
compound noun. In the 19.2 participant starter the sign-out dialog must
show the complete illustration and both actionable buttons at 390, 360
and 320 pixels. Cancel returns to the same starter. Confirm ends the
session with HTTP 205 and returns to the login form without starting
either assigned booklet. IQB 19.0 uses the fixed sign-out text.

P010 includes an authored, multi-line prompt at the 900-pixel two-column
boundary. Its appearance must leave the form width unchanged. Both IQB
tags expose `login_codeInputErrorTitle` in the settings but their template
uses `login_codeInputErrorHeading`. Rewrite accepts both. At each level
(booklet, login, global) the original Heading has priority, including an
explicitly empty value, then Title. Clearing the current scope reveals
the next level.

Each row requires specific observations from the Rewrite. For example, P016
checks transient evaluation of incomplete work and the real simulation timer.
The browser enters a scored branch, unlocks it, observes expiry, checks that
the block is locked and verifies that no response request or saved response
part was produced. A saving run checks the same instrumentation.

P023 and P025 include the exact IQB sample definition and the Simple 6.0.5
player shipped in both tags. Their external resource normally replaces
the whole form, discarding an edit made while the file is in flight.
For this pair of SHA-256 digests only, the participant host adapts the
player's rendering step to append the resource without replacing the form.
Neither stored file nor the Verona start message changes. The test holds
the live resource request, types before delivery and checks focus, value,
continued typing, storage and reload. A separate fresh browser repeats
the ordinary flow. Use `npm run smoke:ui:native-original-sample:built`.

The same check compares the actual viewport with the persisted player
data. The eight visible, unchanged controls on the first page must be
`DISPLAYED` and the edited input must remain `VALUE_CHANGED`. This catches
lost input observers even if the answer text survives a resource append.

After reload the test also scrolls the actual document from page 1 to 2
and back twice. It compares the first visible fieldset with the single
highlighted page, each acknowledged Unit state update, the persisted
index, number and page count and the saved answer. Both profiles use
the same 19.0 sample Booklet with `page_navibuttons=FULL` (numbered list).
The 19.2 sample Booklet uses named pages instead.

The same command runs [the radio answer check](../scripts/smoke-native-radio-answer.mjs)
with the unmodified IQB Unit 102 and Simple 6.0 in both profiles. It checks
the initial answer, a return from Unit 103, a reload after a confirmed
write and a return with neither field selected. Each comparison covers
the actual controls, the Player message, the submitted answer and the next
read from storage. This Player reports even an empty field as
`VALUE_CHANGED` after restoring the previous data. The field must remain
empty. Its status alone cannot establish that a participant edited it.
If the participant leaves before the Player reports a restored state,
the previous saved `DISPLAYED` status can remain. The test waits for the
specific message in each step and compares the complete answer bytes.

P020 and P022 include a small independent Verona widget that displays
the toolbar parameters and the previous calculation sent to its frame.
A second task overrides the journal setting. Returning to the first
restores its own calculation. Reloading clears it. The check names both
close buttons, verifies the preview image and reads all nine open,
calculation and close events from SQLite in order, including their unit
identifiers. The separate P068 report checks cover CSV delivery.

P022, P023 and P032 cover the last edit just before a task change. The
adaptive test enters 1 and 2, then clicks Next with no wait after the last
keystroke. The sum must exceed 2 to reach the professional branch. The
test also reads both values and their changed status from the original
decision unit in SQLite. Run `npm run smoke:ui:adaptive-runtime:built`.

The same command checks P032 with an additional local Player fixture in
each profile. It returns an IQB response array with spaces before the
colons, then one with a Unicode escape in the variable ID. Both encode
the tracked variable `points`. A value of 8 must open Bonus and 2 must
open Basis. Each branch uses the same Unit under a different alias.
It must open with an empty input. The test enters an opposite score
there and checks the stored answer and active alias. Returning to
the decision task and reloading must restore the original decision
and preserve the separate branch answer. The transport must keep the
bytes of each answer unchanged when it reads the value for the branch.

The controller test also submits three Units together. Changes from
both tracked Units must be applied before evaluating the branch once.
The last Unit has no tracked variables and must still be saved. Repeating
the same values must leave the branch unchanged.

The same command covers P033 in Demo, Review and Trial. Each login
offers the original adaptive booklet under a separate ID with two preset
choices for bonus material. Choose the variant with bonus material and
open the task list. The initial beginner task and bonus task must be
available. Switch off the bonus, select the advanced level, select the
professional level and restore the bonus. After each change the menu
must contain the decision task, the selected level and only the
requested bonus task. Open the professional task and go forward to the
bonus task. SQLite must contain all five booklet states in order and
the final choice in Trial. Demo and Review keep the selection local.

Then select the variant without a bonus in a fresh browser context.
Enable the professional level and bonus, open the professional task
and switch to the advanced level while the task is still open. The
menu must now list the advanced task instead of the professional task,
but the player keeps the open task until forward navigation. Forward
opens the advanced task. On reload, the original preset and calculated
level apply again. With no answers the menu offers the decision and
beginner tasks. Demo and Review return to the decision task. Trial
records the advanced task in the history and resumes at the visible
beginner task.

The five SHA-256-pinned Simple releases support an extra input request
inside the participant frame. Before a regular move, the host waits for
the current frame to send its own pending state and then acknowledge the
request on the same message queue. This handles a click that reached the
host before the last change from the frame. The acknowledgement carries
no response data. A replaced frame or superseded move cancels the wait.
Forced navigation retains priority. A silent player can hold navigation
for at most 1.25 seconds, after which only received data can be used.

P023 also starts with a confirmed keyboard edit and inserts another
character while the field keeps focus. The browser observes one trusted
`input` event without a `keyup`, `change` or `blur`. All five Simple releases
must report the new value and return it through the unit API. P025 adds
another character while the field is still focused and reloads the
browser immediately. Both the restored field and the stored answer must
contain the complete value. All five releases previously lost that last
character. The participant frame now sends the player's own delta on
trusted text input. A shared trailing report still handles later keyboard
and log changes. This path excludes untrusted and composing input, and is
limited to the five recorded Simple releases. It cannot cover a shutdown
before the browser delivers the message or edits an unknown player keeps
to itself.

The `Neu laden` menu entry also asks the current player for outstanding
changes and waits for save completion. A retired session or replaced
player cancels the reload. The application worker refreshes the shell
and its referenced entry assets even when the document is unchanged.
An older worker can delay the request by up to 1.5 seconds. An unavailable
shell or incomplete download leaves the existing offline copy in place.
This keeps the refresh local to the application. The IQB 19.0
`POST /clear-cache` endpoint, which could also target other site data,
is absent from IQB 19.2 and from both Rewrite profiles.

Browser reloads can request scripts and styles in the default cache
mode. These requests now use the browser's HTTP freshness rules and
fall back to the current shell cache on a network or server failure.
P025 also runs `smoke:ui:offline-shell:built` to check offline startup
and online recovery with a registered worker.

The same browser check first loads the login page, then restricts the
disposable Chromium origin to 1 KiB of storage. It verifies a real
`QuotaExceededError` on a new cache entry before opening the public
Systemcheck selection for P087. At least one new module must load
through the worker and the selection must appear. The check restores
the quota and returns to the login page. An online request can still
use a successful network response if the browser cannot open, read or
write the cache. An explicit refresh reports a failed write so the
application does not promise a new offline copy.

P025 also checks the foreground answer journal when the worker cannot
store a background grant or update its IndexedDB copy. The native
monitor suite runs three named tests before the browser scenarios.
One uses an actual Chromium quota and an existing local answer. The
others check reconciliation of readable receipts, continued locking
of foreground recovery and propagation of unrelated storage errors.
The verifier requires a passing TAP result for each name. A worker
without a durable grant does not take over delivery.

P025 and P032 exercise a simultaneous network outage, a full browser
cache and a full local answer store in a disposable Chromium profile.
The answer changes the booklet route. Saving the derived route can
fail independently of saving the answer. Both profiles must send
the original answer bytes, keep the page protected against unloading
and offer “Erneut speichern” inside the error dialog. A retry while
offline must keep that protection. The first recovery restores only
the connection. The test clicks “Erneut speichern” while storage is
still full and requires a server receipt before freeing any space.
It then reloads, checks the exact answer and follows the branch to
“Bonus”.

Both profiles also exercise the opposite order with localStorage and
sessionStorage exhausted. The browser regains local space while the
server is unreachable. After the online event, the dialog may offer
“Schließen und neu laden” as soon as the original answer is durable.
The test checks the exact queued bytes and zero server receipts before
reconnecting the server and reloading. The page or its service worker
must deliver the original payload exactly once with status 201. This
path also checks the restored input, server data and “Bonus” branch.

For both profiles the suite also fills localStorage while the server
remains reachable. It checks for an empty journal and fills the store
in the same browser task. This prevents a new startup packet from
reserving space for the pending change between these two operations.
The test observes the actual pending BOOKLET_STATES packet
in sessionStorage, lets the request continue to the real server, and
checks for the matching server state and the removal of the local copy.
The participant must reach “Bonus”, reload there, go back and see the
exact answer while the local quota is still exhausted. The test holds
the initial Unit state request across the back click. The participant
must remain on the task until receipt, then reach the previous one
without another click. A newer navigation, a new unsecured answer, a
cancelled action or retirement must prevent a delayed move. A third run
exhausts sessionStorage too before disconnecting. The memory-only
answer must remain protected until a successful retry. Closing a tab
forcibly while the answer exists only in memory can still lose it.

Another case fills localStorage while the first Test state is awaiting
a receipt. The adaptive route must be queued with the earlier state
intact, survive both directions of navigation and reopen with the
confirmed answer. The active Test journal allows up to 4,096 characters
for an ordinary small local snapshot, including trailing JSON whitespace
for growth. This space counts toward the shared journal budget. The
compact write is still attempted when the larger allocation cannot fit.
The mirror, background handoff and outgoing packets retain their compact
form. A later update larger than the available space can still fail.
The prior durable bytes must remain intact and the failure visible.

Run `node --test scripts/native-test-journal.test.mjs scripts/native-participant-lifecycle.test.mjs`
for the journal and transport controls. These cover the same-tab reload,
the original causal order, a second failed retry, an active peer, prior
durable entries and errors unrelated to quota. They also verify that a
retired view cannot submit an earlier tab's pending writes.

The Player may log a keystroke or send an answer while the first Unit
state is still in flight. A log needs that Unit as a foreign key. A
response also needs an existing Unit. The client keeps both deliveries
in the journal until the first state is acknowledged. If there is no
state in flight or it was cancelled, an empty state patch can establish
the Unit. Recovery uses the same operation for an orphaned log as for
an orphaned answer. The state receipt never acknowledges the PUT.
Subsequent edits to an established Unit and writes for other Units
remain independent. The original API errors for missing Units are
preserved for callers that send a PUT before creating the Unit.

Run `UI_SMOKE_ONLY_CASE=Primar-desktop-hidden-forbidden CI=true node scripts/smoke-original-player-exit.mjs`
after building and provisioning the XML schemas. This case holds the
first state before the API until both a log and a response are ready
for delivery. It checks the identities on the wire, the acknowledgement
order, removal from the journal, the saved answer and the absence of
server failures. The lifecycle and background runtime tests also cover
failure, retry, cancellation, session changes and a sealed log.

On the first visit a document can import modules before the worker
controls the page. The worker follows static imports between the
build's hashed entry modules and caches the UI fonts in the app
stylesheet. It skips dynamic imports. The host of an active run sends
its own worker the filenames of the additional JavaScript chunks
already loaded without a worker. It stops sending when the view is
destroyed. The worker validates the filenames, copies only missing
local chunks without credentials and finishes transfers independently
of a reload. Blocked storage or a failed copy leaves the online test
usable. Offline recovery requires the worker and the cached files.
The browser checks each required cache entry before interrupting the
first reload. A second participant uses a fresh browser context to
choose both branches and exercise subsequent interruptions.

For an active participant test, the adaptive browser check disconnects
the owned server from all clients, including the Service Worker. The
participant edits a response while disconnected. After a failed PUT the
test reloads the document from the worker. The original address must
remain visible with a public retry screen and no player or login form.
An interrupted session read on this route leaves the previous bookmark
in place. A fresh server check must succeed before a test can open.
An explicit denial still retires the bookmark. The test verifies both
the automatic return and “Erneut versuchen” while the browser still
reports a network connection. A transport error during the public system
check must leave that button usable.

WebKit can emit a page diagnostic for the same failed write reported
by the network layer. Only during the deliberate disconnection can one
failed answer PUT or state PATCH explain one matching diagnostic for
that exact origin, test and unit. A separate interruption starts with
no outstanding matches. The controls in `scripts/offline-browser-errors.test.mjs`
also cover other URLs, methods, engines and JavaScript exceptions.

On return, the test verifies the exact answer on the server. It clicks
at the previously measured field position and adds a space with the
keyboard. The active player and the next PUT must contain the entire
restored value plus the space. The edit must survive a second reload.
Run `npm run smoke:ui:adaptive-runtime:built` for both profiles. The
standard Chromium run also puts the browser offline before reloading.
The optional Firefox run exercises the same case, including recovery
when the local online flag changes without an event. In Playwright
WebKit the offline switch can abort navigation before the worker gets
the request. Its separate `online-after-reload` scenario disconnects
the server first and changes the device flag on the retry screen.
These cases require an installed worker, browser storage, the same
participant and a valid session. They cover a reload in saving mode.
One more case holds the session read until its real 20-second deadline.
The router must allow the request to finish and show the retry screen.
The browser retries and verifies the exact address and retained input.
When WebKit reports an AbortError for an expired request, the session
service uses the deadline's reason only if that deadline actually
aborted the combined signal. An ordinary cancellation remains distinct.

P026 checks returning to a page, switching pages and units immediately
and reloading as soon as the page controls change. The last two cases
use Simple 5.2.0 and 6.0.5. Both report their own state immediately on
a host page command. The browser checks the page requested at restart,
the visible page and the retained answer. The smoke test installs a
passive observer in the test frame before the player starts. The stored
HTML and the downloaded files remain unchanged. The participant frame
contains the compatibility code described above.

P016, P028, P030, P040 and P041 also run a two-unit Verona player from
the imported workspace. Its buttons follow the host's advertised targets.
The default and ON expose the end action on the first unit, LAST_UNIT
exposes it on the second and OFF exposes it on neither. IQB 19.0 ends
directly. IQB 19.2 asks first, so the browser checks cancellation and
confirmation. With locking enabled the finished booklet cannot restart.
The simulation case requires a complete response and an unlock code to
advance. Reload must return to the first unit with a blank answer.
Neither unit may have saved response data. Run these checks on their own
with `npm run smoke:ui:native-player-end:built`.

P027 exercises an 18-second block with two nested testlets in both IQB
profiles. The test enters an answer, reloads the page and checks the same
deadline and answer. Expiry must lock both nested testlets. Navigation
prefers an accessible next unit, falls back to the previous one, and ends
the test if neither exists. The last case runs with and without a final
booklet lock. These choices follow IQB change `66ed7fe50`, which is newer
than the 19.2.0 tag. The regression checks the running clock, every expiry
reply and the persisted result. Run it on a built checkout with
`npm run smoke:ui:native-nested-expiry:built`.

P043 includes the native player and the live group monitor at desktop and
mobile participant widths. In the 19.0 profile the zero-clock disconnect
entry cannot supersede a newer connection state. The 19.2 profile uses
server time for the state change, so the monitor displays the disconnect.
Both profiles retain zero in the log. The check closes a copied tab, closes
the editor, reopens the test with the WebSocket server unavailable, then
observes recovery and verifies the saved response. The separate `/api/v1`
check covers both entry methods, concurrent SSE clients, export, and the
real 60-second lease. Run both with `npm run smoke:ui:participant-presence:built`.

P025, P043 and P068 check both arrival orders after a 19.2 reload.
When a browser update restores `POLLING` first, the command endpoint has
no further state change to record. If the command poll arrives first it
records a separate server transition at timestamp zero. Tests verify
these two outcomes, the current page receipt, a competing update to a
different field and stale acknowledgements. Run
`node --test scripts/original-command.test.mjs scripts/native-participant-lifecycle.test.mjs scripts/native-test-journal.test.mjs`
after building. See [connection recovery](ORIGINAL-SESSION.md) for the
distinction between a reload and a disconnect within the current page.

The 19.2 participant presence smoke also reopens the test after the
previous tab has closed. It waits for the real command read and the
initial state write in the browser, then releases one request at a time.
The desktop case sends the state first. The narrow viewport sends the
command read first. Both require the correct number of server transitions,
the acknowledgement for the page's state packet, the live group monitor
row, a working command channel and the original saved answer without
another response upload. The browser test controls only the order of the
two requests. All replies come from the production API using SQLite.

P046 and P047 use the settings button to change the activity view three
times and toggle the group column twice. The monitor smoke records actual
button rectangles during opening animations and at pointer down, verifies
the ten pressed menu items in order and checks both live rows after each
choice. The original theme retains the fade without scaling the controls
between pointer down and release.

P044, P045, P047, P058 and P061 include an end-to-end change to the
monitor profiles in an uploaded Testtakers file. A workspace writer
uploads two successive versions of the same XML, reopens the file page
and downloads the stored bytes each time. The first profile shows only
the first of two live participants. The second version keeps the profile
ID and reverses the filter, shows the group and changes the view. In
IQB 19.2 the hidden commands also change. The group monitor must show
the respective participant both before and after reload. Selecting
`Alle anzeigen` must recover both original run IDs in full view. Run
`npm run smoke:ui:monitor-profile-upload:built` after the build.

The profile check holds the first read, releases the real request and
later returns one controlled 503 on reload. No commands, including
finish, may be visible during the wait or after the error. A new
selection of `Alle anzeigen` restores all five commands. The 19.2 check
wraps long labels onto separate lines and verifies that the end button
can be reached by scrolling at 920 by 390 pixels.

For P043 and P045, the same test opens the 19.0 inline search or focuses
the 19.2 search box. Tab must leave the field while the matching row stays
filtered. Clearing the query restores both rows. At 320 and 390 pixels
the side panel opens first, as in IQB. Its toggle stays focused when
activated by keyboard. Tabbing from the last command to the search
reveals the table when the available panel width is under 320 pixels.
The desktop view keeps the controls and table open together.

The P050 check in `npm run smoke:ui:monitor-auto-next:built` scrolls to
the selected block before keyboard sorting. The checkbox and sort button
must remain separate. The left, centre and right points of the focused
button must all belong to it even when other columns have scrolled behind
the selection column. The IQB 19.0 layout keeps the original width for the
sort arrow. It uses the brighter polling stripe and block accent with
the default contrast preference. The split identity layout, Live indicator
and higher contrast setting use the darker colours.

P032 and P046 exercise an optional block in the group monitor. IQB
19.0 applies the booklet's `Show` rule in full view only. IQB 19.2
also applies it in medium view. The profile browser checks the
default state, sets the participant's `BOOKLET_STATES` through the Test
API and observes the live display with the block enabled and disabled.
Switching between the two views must preserve that state. The paired
check uses the unstarted Adaptive Booklet from the IQB sample files,
where the default for the bonus block is `no`.

P045 also checks the activity editor on both uploads. The XML supplies
one state with `type="equal"`. A cancelled edit must preserve just that
state. Saving and reopening the same filter must show both selected states.
The paired browser study checks this workflow against IQB 19.2.0. IQB
19.0.0 opens a second error dialog for the scalar value. Both Rewrite
profiles allow the edit so the older profile also has a regression check.

P044 and P050 exercise a jump from block 1 into timed block 2 with
`autoselectNextBlock` set to both `yes` and `no`. Both versions advance
to block 3 in automatic mode. In manual mode 19.0 keeps block 2 and
19.2 clears the selection after success. The 19.2 receipt names the
requested block independently of the current selection. The browser
also checks the clock before and after the jump, including the padding
around the icon in 19.2. The paired command study checks the jump
receipts and the version-specific restart warning on unlock (P052).

The P027 and P050 browser check `smoke:ui:monitor-timed-goto:built`
holds a real poll after a 69-second nested block expires. The monitor
must still show a running clock. A fresh read before confirmation and
another before dispatch must identify the expired block. Only the
visible target receives a one-minute grant. The test verifies its
acknowledgement and the persisted clock, then checks the other person's
unchanged state. `smoke:ui:monitor-auto-next:built` separately exercises
advancing selections and a two-minute grant. Clock assertions inspect
the SVG rendered for the current icon because a bound Angular input
does not leave a static `svgIcon` attribute in the DOM.

P048–P052 and P068 check the paired report comparator with both valid
and reordered rows. The live `compare:iqb-browser-commands` and
`compare:iqb-browser-restart` runs also require a 16-step participant
timeline in the downloaded CSV, from the first running state through the
timed unit and alias to the restored alias after unlocking. Clock ties
are allowed. Server events with timestamp zero have separate count checks.
The first saved progress may precede the reload in the rewrite, and the
navigation receipt may precede or follow the first timer event. The
offline comparison tests do not start an IQB reference deployment.

For P034 and P035, `npm run smoke:ui:booklet-config:built` adds a
16-page Unit with an unbroken title to the 56 original booklet options.
At 320 pixels the browser steps forward to the last page, changes
orientation and returns through all pages before switching Unit.
It checks both pairs of arrows, whole page numbers at the edges, the
current page and the Player frame. The label strip follows the active
page without scrolling the surrounding Test. A Player's own internal
layout remains under the control of the published Player and its author.

P064 compares schema diagnostics in the workspace upload dialog on
desktop and mobile. An unsupported major version includes the declared
version and the supported range. A known XSD for a different root
identifies that mismatch. For a Unit with an invalid schema, the report
also names a missing DefinitionRef. A present definition is excluded
from the errors. Rejected files leave both catalog and activity unchanged.
Run `npm run smoke:ui:original-xml-schema:built` after building.

P064 also checks declared XML encodings through the Original 19 schema
validator, including Latin7, ISO-IR-203, MS-ANSI, MacRoman, CP949, BIG-5,
EUCJP, UCS-2LE, UCS-2BE and UCS-4BE. A valid import must retain the
display label and question prompt after reopening storage. Unsupported
byte sequences, conflicting byte order and supplementary characters
declared as UCS-2 must fail without publishing a check. EUC-JP distinguishes
the JIS wave dash from the full-width tilde. The unassigned CP949 pair
`A2 E8` remains rejected even where the reference XML parser drops the
bytes and returns an empty value.

P059, P063 and P065 cover the IQB 19.2 handling of package names.
`Archiv.iTcR.zIp` is downloaded by its actual name. A participant reads
`Archiv/read.txt` from the current revision. A loose resource named
`Archiv` cannot occupy that directory. Conflicts in one ZIP are rejected
on both sides while independent files are imported. Two spellings of
the same package suffix can receive individual errors without installing
either package. Other ambiguous paths still reject the whole archive.
For conflicting spellings the additional duplicate ID message identifies
the first ZIP member in the rewrite. IQB 19.2 reads the extracted files
with `readdir`, so a filesystem can choose a different first member.
The same files are rejected. IQB 19.0 can lose the download when the
suffix contains uppercase letters. The rewrite keeps the original file
and retains the legacy directory naming in that profile.
The tests also race two uploads for the same directory. Run
`npm run test:native-resource-packages:built` and repeat with
`FIRST_SLICE_STORE=postgres` and a disposable `FIRST_SLICE_POSTGRES_URL`.

P062 returns to the operator starter immediately after cancelling a file
deletion, reopens the workspace and checks the same file is present. The
content smoke then confirms deletion and clicks the logo without waiting
for a network request or the closing animation. A confirmed request must
be registered before the view is destroyed. The smoke holds the real
DELETE until the operator has also confirmed sign-out. It requires the delete
response before the sign-out request, then reads the remaining catalogue
with a separate administrator. The wait follows the same signed-in operator
across routes. Failed requests release the wait and a different operator
never inherits it. After ten seconds a stalled request yields to sign-out.
The server still checks permissions at write time. A file can therefore
remain in place after a timeout or external revocation.

P071, P072 and P096 repeat the immediate return with a selected result
group, a single test session and a system check report. Each test delays
the outgoing DELETE until the starter opens. For the report, sign-out is
also confirmed before the request is released. The tests compare the
remaining records on re-entry and check the response from the server.
For both legacy result routes the browser must finish receiving the
empty HTTP 200 response. A matching status alone does not pass the test.
Run `npm run smoke:ui:original-workspace-files:built` after the build to
exercise all three flows.

Pending reads are cancelled on navigation. A result deletion that has
already been submitted retains its 30-second network deadline. The
10-second limit for delaying sign-out is independent. A retired view
cannot confirm another write or display a late response. A selection
with mixed result sources still requires the exact workspace key.

P097 holds the application asset request after an administrator signs in
at `/app/ops?ui=original`. The form must stay visible with its submit button
disabled until navigation completes. The first account button must belong
to the operator overview. A single click must open the account details
and leave the signed-in name visible. Both profiles run this check.

P097 also follows the sign-out dialog in system administration. Cancel
and return to the starter to keep the current session. Confirm and return
while the sign-out request is held to revoke that session exactly once.
The browser must show the login page again after reload. The independent
setup session must remain valid. A closed or replaced dialog must not
revoke a later operator session.

P053 checks that the heading and link to the start page in the study
monitor remain separate at seven widths in both profiles. P054 checks
a real result row. At 320, 390 and 720 pixels each sort control must be
reachable with Tab and Shift+Tab. The focused heading, its value and the
group name must remain visible together.

P066 checks the file counters for each import type and the number of
participants after upload, deletion and reload. The native file list
requests `?view=original-workspace-files` on the protected catalogue to
get the deployed profile's module types. IQB 19.0 checks the player API
range on all reported module versions. IQB 19.2 applies that range only
to players. An editor or widget can still have its own validation errors.
The unqualified catalogue continues to use its original response shape.

P067–P069 and P071 exercise the export bar and the six sortable columns
with a remaining group and after deleting the last group. In the compact
layout the selection and group stay pinned during horizontal scrolling.
The same layout applies with zero rows. The desktop layout starts at
720 CSS pixels. The browser checks that the buttons fit, keyboard focus
reveals each heading, and the empty table cannot export or delete data.

P098, P100, P107 and P108 also exercise the Rewrite's delegated account
management in `npm run smoke:ui:native-delegation:built`. The two tenants
and their workspaces deliberately have the same display names. An operator
with a single destination must retain its authored label. Where a menu
presents both, the operator must be able to distinguish them before
selection and see the same name after navigation. The browser checks
workspace cards, both delegation menus and the actual account lists for
tenant and workspace administrators. The latter can manage monitors but
cannot edit peer workspace administrators.

The same isolated directory verifies a new tenant grant, cancellation,
read-only and read-write assignments, a saved access window, granting and
revoking a group role and changing two selected accounts in a batch.
It reopens the directory after writes. Four downloaded CSVs must contain
the scoped users, the chosen user's four workspace events, an empty
session list for this unused account, and the correct workspace's creation
event. The directory and audit exports intentionally exclude unrelated
destinations and account-wide events. This additional tenant hierarchy
has no equivalent in a single IQB instance.

P104 through P106 include the public effects of changes made by an
administrator. A fresh browser with no administrative session opens the
login at 1280 and 390 pixels. It verifies the configured welcome text,
theme, warning, title and the actual bytes of both images, then opens and
returns from all three public notices. A reset followed by four distinct
saves must produce four matching settings audit events. The command
`npm run smoke:ui:application-settings:built` uses the shipped system
administration and the two welcome text fields in place of the old
single-page operator demo and its separate HTML intro field.

P104 also runs `npm run smoke:ui:original-administration-190:built`.
The 19.0 editor uses all 102 labels and defaults from the release, including
the warning displayed after an unlock. Its reset button must use the 19.0
default. The ordinary editor retains the 127 fields from the pinned 19.2
development snapshot, including the two starter search fields added after
the 19.2.0 tag. The browser checks that the long monitor text keys do not
overlap the input and reset control at 320 and 390 pixels.

P105 and P106 exercise concurrent edits to the general settings and image
assignments. Saving a title leaves another editor's theme, warning and
precise deadline intact. The image editor supplies the full snapshot of
stable asset IDs it originally read as `expectedAssetAssignmentIds` with
its replacement `assetAssignmentIds`. A conflicting replacement returns 409
and leaves the winner's selection unchanged. Clients omitting the optional
snapshot retain the existing replacement semantics. The browser checks the
German conflict message and the selection after reload. The protected API
test submits two writes from the same snapshot and checks that exactly one
succeeds on each store. Changes to the same general setting still follow
the order in which the server applies the edits.

For P054, P067, P071 and P072, use the additional
[group reuse comparison](IQB-STUDY-COMPARISON.md#reuse-a-group-name-after-retiring-a-roster)
against each IQB release. This is separate from the local regression
checks. The test removes the first roster, reuses its group ID under
a different label and checks both workspaces before and after the
first result set is deleted.

For P080, P082 and P083, `npm run smoke:ui:attachments:built` uses two
people in one group, each with a distinct PNG on the same variable. It
sorts by person in both directions and checks all six rows against the
displayed details, preview bytes and download name. The test removes
one file and reopens its row while the real list response is held. There
must be no second request for the removed file. The other image must
remain intact. A failed preview disables deletion until a successful
retry. A failed list refresh must retain the confirmed deletion. Reloading
the list after another upload updates the open row and keeps its sort.

For P080 through P083 the same browser scenario uploads three different
PNGs to one response without waiting between requests. A delayed second
preview must not replace the third after moving on. Deletion is disabled
while the second image is loading. Check the names and bytes of the third
and second downloads, remove the middle file and reload. The two neighbours
and the other person's photo must remain intact. The tests in
`scripts/original-attachment-response.test.mjs` also exercise same-second
writes, rollback and concurrent deletion using the storage adapters.

The original releases timestamp these updates in whole seconds in
`backend/src/helper/AttachmentFiles.class.php`. The update in
`backend/src/dao/TestDAO.class.php` requires a strictly greater timestamp.
For close writes, compare the attachment list and response export with
the stored files. An HTTP success code alone can miss an unlinked file
or a stale reference to a deleted image.

For P084 and P085, run `node --test scripts/attachment-pages-pdf.test.mjs`.
The original PDF layout retains the 20 mm top and left offsets, 40 mm
square code, font, line breaks and bookmark destinations. In IQB 19.0 and
19.2, the 450-character `long` and `kerning` captions from the reference
fixtures print through the QR modules. On rendered A4 sheets this can
prevent decoding. The Rewrite moves the final label block below the code
when the second or a later line would enter its reserved area. Other
blocks retain their original coordinates. The tests compare the four
affected fixtures against the measured TCPDF positions with a 165 point
vertical shift. A block of 40 to 50 affected lines is split across two
sheets, retaining the bookmark on the first and the QR on the last.
The tests also cover 39, 40, 50, 89 and 90 lines followed by another
person's page.

For P081 and P086, entering a different code clears the previous
assignment immediately. A failed scan leaves the manual field empty. The
capture test accepts a new photo only after the new code was checked.
The upload checks the code again after reading the bytes. Run
`node --test scripts/attachment-capture-lifecycle.test.mjs` together with
the attachment browser check above.

The live camera run uses a named Y4M input device. A
second scan on a narrow screen requires an explicit review step. It checks
the image and review control at 320, 390, 667, 768 and 900 pixels. The
first mobile submission receives a simulated HTTP 503. The error stays
inside the open panel, the preview survives and the real list is unchanged.
After a manual retry against the real server, the panel closes, the receipt
is visible and keyboard focus returns to the menu. The test downloads the
new file and compares the bytes with the preview. It also checks that the
first image and other targets are still present. Run both camera directions
after a build.

```sh
npm run smoke:ui:attachments-live:built
UI_SMOKE_ATTACHMENT_CAMERA_FACING=front npm run smoke:ui:attachments-live:built
```

The separate `smoke:ui:attachments-visibility:built` check requires a headed
browser with a window manager that can minimize and restore its window.
Both checks supply the camera pixels, so physical optics and lighting need
device testing.

P022 includes a malformed Booklet after a successful Test read. The
starter-access check substitutes only the XML in that response, then
opens **Fehlerdetails** and verifies the parser's title and description.
Closing the dialog must load the real task on the next read. HTTP errors
and parser errors both belong to the run that started the request.

P024 and P025 exercise the order of native Test-state deliveries. A
second state naming a pending predecessor waits for the first request
and its retries. The HTTP deadline includes this wait. Independent logs
can still be delivered. A separate case retires the browser owner while
the second write is queued and verifies that the next owner can restore
both packets with their original IDs. Use
`node --test scripts/native-participant-lifecycle.test.mjs` to run the
transport tests.

For P023–P025, `npm run smoke:ui:native-original-sample:built` also
holds the first outgoing Test-state PATCH in the browser in both UI
profiles. With the original Simple sample open, the participant enters
text, presses Tab and confirms exit via the logo. The real API must
accept that exact answer (201) before the held request is released.
Every dependent state must follow its predecessor's acknowledgement
without a retry. The check compares both the server value and the
visible answer after choosing **Weiter**. All responses come from the
running application.

P024 and P025 also use `npm run smoke:ui:native-shared-parameters:built`.
The original 19.2 controller accepts an empty string as a new value.
Publishing an empty selection must update the active frame, preserve
the other keys and remain empty on reload. The check includes a peer
in the same group and asserts the exact sequence of stored log entries.
The 19.0 controller historically ignored empty values. That behavior is
limited to the explicit 19.0 UI profile. A missing or non-string value
cannot clear a previous selection.

P039 uses `npm run smoke:ui:native-fullscreen:built` in both 19.0 and
19.2 profiles. The browser checks the version declared by the running
app. The initial dialog and toolbar must both enter and exit native
fullscreen in Chromium. Separate simulated cases exercise success,
missing browser support, a rejected request and a rejected exit.
For each entry path the menu must close and a real click must reach
the Player. The input field, the Player's state message and the data
part in the PUT request must all contain the exact same answer. The first
matching response must be HTTP 201.
After a reload, declining the prompt must preserve the last answer.
One more check changes the configured prompt while the dialog is open.
The standalone script still accepts an optional JSON output path for
diagnostic runs. The parity command requires native success even if a
diagnostic run might legitimately report that the browser refused it.

P041, P042 and P048 include `npm run smoke:ui:native-paused-exit:built`.
After a real monitor command, wait for **Der Test wurde kurz angehalten.**
and leave via the logo. The 19.2 profile asks for confirmation even
when paused, except for a silent exit from a resumable test. Cancellation
retains the pause. Confirming a permanent lock shows **Fertig**. The
19.0 profile returns to **Weiter** without ending the paused test in
normal mode and uses the confirmation in silent mode. Every **Weiter**
path must restore the pause.

P056, P057, P060, P063 and P094 distinguish a Unit's optional
`Metadata/Reference` from its playback dependencies. In IQB 19.0 and
19.2, `XMLFileUnit::checkIfResourcesExist` checks the definition, coding
scheme and player resources. A native upload with a valid Unit and
Player can be used by a SysCheck and a Booklet even if the separate
metadata document is absent. A missing definition still blocks the
Unit, including a replacement and a definition whose name is also used
for the metadata. The checks read the original player and definition
again after the failed replacement. The separate API for assembling a
release from loose sources continues to require the metadata document.
It is covered by the SQLite integration test for the full ASPECT package.

P094 checks the system check navigation before the browser can scroll
an off-screen target into view. The complete Player frame including both
borders must already fit before the first resize. At 320 × 700, 390 × 844 and 667 × 375
the ASPECT page selector must fit below the Player. A separate embedded
fixture reports 24 pages and selects page 19. At widths of 721, 1280,
320, 667 and 390 pixels the arrows must remain reachable on a single
row, below the Player. Each visible number must fit in full so that a
clipped 15 cannot be mistaken for 5. Requesting the next page must keep page 19
selected until the Player acknowledges page 20. A jump to page two
and a subsequent shorter page list check the other end of the strip.
These are browser viewport changes, with no physical device attached.

The three-page ASPECT Unit also tests keyboard navigation in P094.
With the first page number focused, press Right twice and Left twice.
Check the page heading inside the Player after each key, the selected
number, keyboard focus and the four page commands received by the
Player. In both original releases a number could look selected before
the Player had received any command. The first page must still contain
the text entered earlier, and the final report must retain both answers.

P094 and P095 also exercise the three-page ASPECT sample Unit in a
public system check. Change the text on page one, follow the button
inside the Player to page two, select option two and use the host to
visit pages three, two and one. Edit the text again and immediately
continue to the report. The saved SQLite report must contain both
the last text and the radio selection. The fixture uses the IQB
19.x XML checksum and the unmodified 2.12.3 Player and definition.

ASPECT defers its regular notifications. The inline check therefore
requests the current three response parts over a one-use message port
before navigation. This applies only to the exact 2.12.3, 2.12.6 and
3.1.2 distributions identified in `native-player-html.ts`. Locally
altered Players, participant runs and other versions do not receive
the check adapter. Unit tests use both 2.12.x fixtures. For 3.1.2,
repeat the comparison separately with the 19.2.0 sample files
`system-test/resources/iqb-player-aspect-3.1.2.html` and
`system-test/load-player/aspect/CY-AspectUnit-001.{xml,voud}`.

P089 checks the public directory and the chooser for an authenticated
system check. The fixture uploads `syscheck.xml`, `syscheck-unit.xml` and
`flow-check.xml` in the reverse of their directory order, alongside seven
recorded network checks and a restart fixture. The browser compares all
eleven buttons with the public
entries for the same workspace at sign-in and after reloading. The
refreshed session must return matching `access.sysCheck` and
`claims.sysCheck` arrays. A separate workspace with one check takes the
direct path. Run `npm run smoke:ui:native-system-check:built` to repeat
the comparison on a built checkout.

On a 320-pixel wide system check chooser, the browser moves a real entry to the
bottom of the list. **Unten geht es weiter** must have its own space
below the list and scroll the entries when clicked. It disappears at
the end of the list and returns on scrolling back. Its removal must
leave the last card at the same position, including when a pointer is
already down. The card must still receive clicks and open the selected
check. Repeat the position measurement at widths 721 and 1280. In the
wide layout the control keeps the original bottom-right position but
no longer contributes its height to the scrolling content.

P092 and P095 also use the restart fixture in this command. With the
first packet held, both charts must show the original black grid on
300 × 240 canvases with the border outside the content box. The two
rates reset and both **Weiter** and **Neustart** stay disabled until
the measurement ends. The browser shortens one download by a byte,
returns HTTP 503 for a second run and acknowledges one byte too few
in the next upload. Each run must report **sehr instabil**. A fresh
run then sends three rounds in each direction and reports **gut**.
The restart button must remain still under the pointer. The final
report must contain a single set of results from the latest run.

The published OpenAPI schema and the Rewrite use a number for
`packageReceivedSize`. Both IQB servers return the same byte count as
a decimal string. A separate restart answers all nine uploads with
the string form and the measured request body length. Both forms
must produce the same successful network rating.

The two IQB releases keep earlier samples inside the open view.
With two configured repetitions, the first measurement uses 21 packets
and a restart after success uses seven. The Rewrite deliberately clears
earlier samples on **Neustart** and sends 21 again. The original seven
recordings remain unchanged.

### Tab labels after resizing

For P055, P099 and P104, open the workspace Tests tab or system Settings
at desktop width and resize through 320, 390, 568 and 768 pixels. The
selected label must remain readable between the pagination buttons.
At 320 pixels, increase the letter spacing of the first label and
restore it without resizing. This reproduces the layout change when
the bundled font arrives after the initial render. The last label must
remain visible through both changes. In the 390-pixel directory comparison,
Material can leave part of the selected tab's padding outside the strip.
Keep its original position if the entire label still fits. Move the strip
when the label would be clipped or the focused button needs room for its
outline. For P072 the browser also opens
the original Tests bookmark in a workspace without sessions. The full
empty-list notice must fit the panel without horizontal scrolling at
320, 390, 568 and 1280 pixels.

Move focus one tab to the left without activating it and repeat the
resize. The focused label must stay visible while the selected route
stays unchanged. At a constant width of 320 pixels press Home and use
Right Arrow to reach the last tab. Each focused label must stay visible
without a second native scroll inside the Material tab viewport.
On the settings page both “Allgemein” and
“Bildersetzungen” must fit at 320 pixels. The original workspace
comparison still checks the separate desktop and mobile paint criteria.

### Account details and keyboard access

For P008, focus “Nutzerinformationen” on the workspace overview and open
it once with Enter and once with Space. The account information has a
description list and buttons. In the IQB releases the first Tab closes
the menu and skips both actions. In the Rewrite the same overlay opens
as a named dialog with focus inside. Tab reaches “Nutzerinformationen
schließen”, then “Abmelden”. Shift+Tab goes back. Escape returns focus
to the trigger without signing out. Check the focus indicator before
opening and after closing. The separate visual comparison checks the
account layout against the original menu and the starter underneath.

Choose “Abmelden” in the account dialog. The closing panel must become
inert before the confirmation appears. After “Abbrechen”, focus returns
to the account button. The starter and monitor suites observe changes
throughout the transition. They require both actions in sequence, with
no point at which both “Abmelden” buttons are exposed together.

### File deletion and catalog refresh

The P062 browser check also opens the first deletion dialog for two
resources while another writer replaces one of them. The file names and
the corresponding source IDs travel together on the first attempt and
on a retry. The server checks every ID before deleting the first file.
A changed ID returns 409. Both resources must still be downloadable
with their current bytes. The view drops the obsolete selection and
offers “Erneut laden”. Once the list has reloaded, both rows must be
unchecked. The test selects only the unchanged file and verifies that
the replacement survives. A client using the original name-only request
can still address the current file by name.

For P062, select an unused file and a referenced Unit in the same workspace.
Confirm “Löschen”. The deletion report must list one successful deletion
and one protected file while the next workspace read is still pending.
Keep writing disabled until that read succeeds. This matches the order in
IQB's `workspace-admin/files/files.component.ts` and avoids making the
notice depend on the duration of a second server operation.

The workspace files browser test holds the read in each of the three
themes. At 1280 pixels the read completes normally. At 390 pixels the
test returns 503 for just the overview, checks that the obsolete entries
are unavailable, then selects “Erneut laden”. Both paths require exactly
one DELETE, the retained Unit and the absence of the unreferenced file.
The controller tests also cover the canonical API and a workspace switch.

For P055, both IQB profiles request the file view of the existing
workspace and catalog routes. The workspace request includes
`?view=original-workspace-files`. Under the same access checks it returns
the tenant and workspace needed by the file view, without loading every
source, compiling releases or evaluating test timers. The catalog supplies
the file totals. The unqualified overview and the CSV still include their
full statistics. The test compares the workspace identity from both views
after a real upload and reload. A separate test uses the same workspace
key in two tenants to check isolation.

P055, P062, P063 and P066 check the file list at 1,000 entries, after
adding one more file and after deleting that file. At 1,000 the browser
distinguishes an unused resource from a referenced Unit and highlights
the Booklet using the Unit. With 1,001 files the list skips size and
dependency calculations. The Rewrite explains this once and suppresses
the misleading unused indicators seen in IQB 19.0.0 and 19.2.0. After
returning to 1,000 the indicators are derived from the new list. The
server resolves dependencies for runtime use and deletion independently
of this display limit.

The same catalog smoke test can run with Playwright's WebKit or Firefox.
After the build and browser installation (`npx playwright install webkit firefox`),
run `CATALOG_BROWSER=webkit node scripts/smoke-native-catalog-statistics.mjs`
and repeat with `CATALOG_BROWSER=firefox`. Use `CI=true` to run headlessly.
The default browser in the plan is Chromium. The output includes the time
to reload the 1,000-row list and select a Unit. Compare measurements under
the same conditions. The time includes the API request and rendering.

P002 and P017 verify the light background of both native sign-in forms on
a dark system. Their shared login wrapper limits the work needed for the
body style when unrelated views insert many elements. In particular, keep
the 1,000-row catalog responsive in WebKit when changing the login theme.

For P062 and P063 the deletion preview and the write both resolve the
current file graph, even if the source has never been imported. A loose
file without any import jobs skips reading unrelated releases. An import
without a release skips reading sessions and runs. The test includes an
unrelated active release, a queued import, and a superseded release that
still has a linked session and run. The latter two files must stay
protected. Only the unrelated loose file can be deleted. At commit time
the store still checks the dependency revision and related records.
When a Unit reference is missing, the resolver reads the Booklet's Unit
metadata for the diagnostic. Resolved links need no extra XML pass.

For P055, P057, P059 and P062, IQB accepts a new file selection immediately
after a deletion notice or the close of an upload report. Examples include
`Workspace-Admin/files.cy.ts` at lines 301 and 346 in both releases. Hold
the next workspace read and select a file via “Hochladen”. The selection
appears as pending. The server must receive no upload while the previous
catalog refresh is outstanding. At 1280 pixels repeat the choice after
dismissing the new report and verify the bytes of the second file. At
390 pixels, fail the refresh and check the warning and the absence of a
write, including after “Erneut laden”. Controller tests also drop the
selection on a workspace switch, a change in the workspace identity or
withdrawal of the write permission. A completed report must survive a
failed refresh until dismissed.

### Navigation, data tables and settings

The browser checks for P034 and P035 distinguish all four navigation
arrows by their accessible names in the main content area. P055 checks
that each file table identifies the category affected by its selection
checkbox. P106 matches “Datenschutz”, “Barrierefreiheit” and “Impressum”
to the respective text boxes in both settings profiles.

In the monitor's multi-booklet scenario, select two of three visible
tests using the same target block. Tab from “Alle Tests markieren” to
“Nach Auswahl sortieren”. Press Enter twice and check the row order
and sort direction after each press. The same two tests must remain
selected. Only they may receive the subsequent jump commands. Use
`npm run smoke:ui:monitor-auto-next:built` for the real browser,
command and persistence checks.

## Checking the complete release sample directories

This additional migration check needs an unmodified IQB checkout for
each tag. Preserve the file bytes and paths in `sampledata/` and
`backend/src/workspace/WorkspaceInitializer.class.php`. Run from
`rewrite-app` after the build and offline XML schema provisioning.

```sh
npm run parity:samples -- 19.0.0 /path/to/iqb190
npm run parity:samples -- 19.2.0 /path/to/iqb192
```

The command verifies a digest over every path and file before reading
the workspace mapping as data. Each run starts a private SQLite API on
loopback, creates two workspaces and removes the temporary directory
after shutdown. It accepts no address or credentials for another server.

| IQB release | Standard | System tests | Separate ASPECT workspace | Report | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| 19.0.0 | 11 | 106 | 14 | 1 | 132 |
| 19.2.0 | 11 | 130 | 14 | 1 | 156 |

Both presets are uploaded to the first workspace under the filenames
specified by the original initializer. Each catalog entry is downloaded
and checked against its source bytes. The sample system-check report is
imported twice. The second request must find the same report. Exactly one
copy must appear in the overview. The complete JSON and CSV downloads
must match the original IQB export hashes. The comparison supplies the
recorded modification time of the original report file because the
exports include that value separately from the date inside the report.

Successful runs end with an `iqb_sample_parity` event identifying the
source commit, file counts and report digests. This optional comparison
is separate from the self-contained matrix and Cypress inventory.

## Mapping the original Cypress scenarios

Use unmodified source directories for the IQB tags, including
`e2e/src/e2e`. No original application or Cypress installation is required
for this inventory.

```sh
npm run --silent parity:cypress -- 19.0.0 /path/to/iqb190 > /tmp/iqb190-inventory.json
npm run --silent parity:cypress -- 19.2.0 /path/to/iqb192 > /tmp/iqb192-inventory.json
```

The command checks the paths and bytes of all `.cy.ts` files before reading
the TypeScript syntax tree. Each key contains the release, path, source line
and, for generated cases, the repetition. Keep the key and declaration SHA
in any execution report. Repeated titles alone cannot identify a run.

| IQB tag | Files | Test declarations | Expanded cases | Marked skipped upstream |
|---|---:|---:|---:|---:|
| 19.0.0 | 49 | 321 | 420 | 101 |
| 19.2.0 | 54 | 343 | 442 | 143 |

StarS has three sequences of 28 units and Speedtest has three sequences of
seven. The mapping retains the upstream skip flag even when a case is run
independently. `targets` lists related functionality in the Rewrite plan.
The inventory executes no test. Record each side's result, test method and
any fixture or navigation adaptations separately. Supplement the original
specs for features such as attachments, which have no dedicated Cypress
suite in these tags.

### Login protection and role separation

The four `Session-Management/login-sink.cy.ts` cases remain excluded from
the original browser run. Their assertions check for the presence of
an error marker by code. A separate comparison used the released integration data,
isolated decisions at fixed times and the original error handlers and
templates. It does not claim four additional Cypress passes.

| IQB release and line | What the fixture actually exercises | Matching markers with the IQB test clock | Matching markers with Rewrite defaults |
| --- | --- | ---: | ---: |
| 19.0.0 L32 | Administrator threshold, followed by a ten-second pause | 15/15 | 10/15 |
| 19.2.0 L27 | Administrator threshold | 7/7 | 7/7 |
| 19.0.0 L51 | Unknown participant name | 7/7 | 7/7 |
| 19.0.0 L61 | Unknown name in both roles | 8/8 | 8/8 |

Both releases and the Rewrite normally limit administrator access after
five failures for 30 minutes. Only the IQB 19.0 test environment shortens
the window to five seconds. Lines 42–46 expect it to have expired after
ten seconds. The matching comparison used a five-second window only in
isolated test state. Keep the 30-minute default for both profiles.

The two 19.0 cases at L51 and L61 use a name absent from both account
tables in a fresh `prepare-integration` dataset. An unknown participant
does not increment the participant counter. Neither case establishes
how a registered participant is treated. L61 checks error responses
despite its logout title.

Keep the following differences when checking registered accounts.

- IQB increments the participant counter for the two monitor modes in
  the released mode definitions. The Rewrite also counts invalid
  credentials on a password-protected trial login. Count server-side
  decisions separately from passwords typed in the two-step form.
- IQB can store an administrator and a participant with the same name.
  With the cache enabled both roles read the same failure state. The
  Rewrite keys administrators by name and participants by tenant,
  workspace and login. A failure or reset for one must leave the other
  unchanged. Check this with the same name, a second workspace and a
  second tenant. Reopen each persistent store before checking resets.

P002 and P097 cover the participant and administrator policies. P008
also covers distinct session identities and logout in the browser.
Keep these checks separate from the historical Cypress count.

### Demo completion warnings

The final assertion in the case at `Test-Controller/demo.cy.ts:226` looks
for an incomplete-Unit warning after returning from Aufgabe2 to Aufgabe1.
When the case runs alone, it fails on both IQB releases and the Rewrite.
The Player reports complete presentation and response for Aufgabe2.

Running the two cases in the source suite together can change this result.
In a direct 19.2 Cypress run, a warning from leaving the previous demo
survived the login route change. The test dismissed that older warning.
The forward warning was still visible at the next click. Its DOM element
was the same before and after the backward navigation. Record the suite
result separately from the isolated assertion. A visible warning alone
cannot establish which action triggered it.

`smoke:ui:original-exit-completeness:built` also runs
[demo navigation](../scripts/smoke-native-demo-navigation.mjs) in both
profiles with the original 1e and 1f Booklets. The check reads the Player's
progress events and records the rendered warnings. For `ON` and `ALWAYS`,
advancing from incomplete Aufgabe1 issues a warning about both presentation
and response. After dismissing it, returning from complete Aufgabe2 is
silent. In a separate session, returning from incomplete Aufgabe1 warns
only with `ALWAYS`. The two additional checks leave incomplete Aufgabe1
via the logo. The first participant gets a warning on the starter, signs
out and sees the login screen. The next participant starts a different
demo in the same document without inheriting that warning. All ten
observations must pass for P011, P029 and P030.

## Account menu and narrow starters

The additional account comparison needs the same verified Original build,
headed Chromium, compiled candidate and environment as the login visual job.
Use a new external evidence directory. Run both entries and the source
self-controls with the matching 19.0 profile.

```sh
export FIRST_SLICE_ORIGINAL_UI_VERSION=19.0 NATIVE_LOGIN_SCENE=account
out="$(mktemp -d)"
for entry in participant monitor; do
  for side in source-self-control rewrite; do
    NATIVE_LOGIN_ENTRY="$entry" UI_SMOKE_ARTIFACT_DIR="$out/$entry-$side" \
      xvfb-run -a node scripts/smoke-native-login-visual.mjs "$side" --compare-starter || exit 1
  done
done
```

Omit `--compare-starter` for the default strict full-viewport comparison.
The additional comparison captures the actual starter after the menu has
closed and returned focus. It checks every label, the menu geometry and
the unchanged layout beneath the reopened menu. Desktop and self-control
frames still require exact pixels. Only a narrow starter with measured
clipping in the Original can qualify for the responsive layout.

The open menu must match exactly inside its opaque surface. At the rounded
edges and outside the menu, an existing per-channel difference may only
stay the same or shrink towards zero. Each frame retains its original
pixel counts, bounds and digests. A responsive result with differences
still reports `exactParity: false`. These measurements check the effect
of the overlay on this particular background. They cannot establish
identical compositing on arbitrary backgrounds.

## Selected result groups

For P075, P076 and P077, run `npm run smoke:ui:original-review:built`.
The trial and review fixtures save separate comments on a Unit and the
whole booklet. The check changes the booklet comment to priority three
and a multiline entry containing quotes and a semicolon. Adding a design
category must introduce its column for both rows. Removing the booklet
comment must remove that column without changing any field of the Unit
comment. The test compares each CSV byte with the expected header and
quoted cells built independently from the JSON export. It also checks
the actual file downloaded from the Review starter.

P067, P068, P069, P077 and P109 cover the native response, log and both
comment downloads. The browser sends the checked group names. With 101
or 102 selected groups, both IQB releases returned the requested CSV and
JSON reports. The Rewrite previously rejected those requests at 100.
Native reports now share the 5,000-group selection bound and the
50,000-row limit per report. The native lookup uses the original
case-insensitive, accent-sensitive group comparison. Archive exports
still use exact stored keys. Deletion limits and archive defaults have
their own tests.

The IQB query parameter `dataIds` is comma-separated. A user who chooses
one group called `North,South` must get that group's rows even when the
workspace also has separate groups `North` and `South`. The workspace
browser test creates all three, starts a test and saves responses, logs
and comments for each. It checks all four downloaded CSV files for the
selected login and verifies that the two other logins are absent.

Ordinary selections use the original GET request. The Rewrite also
supports a read-only `POST /workspace/{id}/report/{type}` for `response`,
`log` and `review`. The native UI uses this when a name contains a comma
or the encoded query exceeds 4,096 characters. The request uses the
same workspace grant, `AuthToken` and `Accept` headers as GET. Send
`Content-Type: application/json` and a body such as
`{"groupKeys":["North,South"],"useNewVersion":false}`. The group list
must be nonempty. An invalid list or a simultaneous query returns 400.
The response uses the existing report writer, including the optional
second review format. The final access check still precedes delivery.
This additional request is specific to the Rewrite. The versioned IQB
OpenAPI files retain the original GET description.

Run `node --test scripts/original-test-administration.test.mjs` after the
build. The report tests compare each format with its single-group result
when another hundred IDs have no matching data. They also check the
combined result with two real groups, unselected comments with missing
history, and the group and row limits. The protected HTTP checks use
SQLite and, when selected, PostgreSQL.

### P070 and P096 · Long system-check report selections

The report table uses one CSV download for the entire selection. This
preserves a single set of dynamic headers while excluding columns that
only occur in other reports. Short selections continue to use GET. When
the encoded query exceeds 4,096 characters the browser sends a JSON
object with a nonempty `checkIds` array to the same URL with POST.
This works on the native `/workspace/{id}/report/sys-check` route and
the workspace `exports/system-check-reports.csv` route. Both support
read-only access. The native endpoint preserves exact archived IDs. The
workspace endpoint keeps its usual case-insensitive filter. Mixing a
query with a posted list or supplying an empty or malformed list fails
before the report is generated.

Run `node --test scripts/{original-system-check-http,system-check-report-selection,original-system-check-reports-controller}.test.mjs`
in Bash after building. The browser check
`node scripts/smoke-original-system-check-reports.mjs` uses a read-only
account at 390 pixels. It selects 44 long IDs, leaves two checks out and
compares the CSV bytes to an independent local GET for the same IDs.

## Local verification

Use a clean checkout with Node 22, npm, the project's Chromium installation,
the XML schemas and browser fixtures used by CI, and a running Docker engine.
Run from `rewrite-app`. Use a disposable checkout with local test defaults.
The storage tests create and reset local fixtures. The Docker smoke builds a
uniquely tagged local image and starts a temporary container. Its log records
the image tag. Browser artifacts and raw logs can contain local test data.
Keep the evidence directory private and outside the checkout.

```sh
npm ci
npx playwright install chromium
npm run test:application-parity
npm run --silent parity:application -- plan
evidence="$(mktemp -d)/application"
npm run parity:application -- run "$evidence"
npm run --silent parity:application -- report "$evidence" > "$evidence/summary.json"
```

`plan` lists the requirements, command names and exact expected observations
without running them. `run` creates a fresh directory and runs the suites in
order, starting with the static checks and application build. The native
monitor suite also runs the participant, WebSocket and system check browsers.
The workspace files suite includes the system check reports and results views.
P027 includes [the Speedtest exercise](../scripts/smoke-native-speedtest.mjs).
Run `npm run smoke:ui:native-speedtest` for both interface profiles.
The test checks the hashes of all seven files in the IQB 19.0.0 sample
directory, imports the ZIP, signs in and enters the three timed blocks.
The seven digits in each sequence start at 0, 3 and 6 respectively and
wrap after 9. On each exit it clicks **Trotzdem weiter**, checks the
closed timer and reloads the next instruction. It reads back every
completed appearance of the repeated Unit by alias and verifies each
answer, coding status, time value, score and the two totals. An earlier
package-import fixture has a legacy schema URL. The separate SQLite
integration case covers that source-package path.

The [Player release suite](../scripts/smoke-native-player-releases.mjs) can
also run separately with `npm run smoke:ui:native-player-releases`. It uses
the pinned player bytes for Verona 2 through 6. The Simple fixtures verify
return to the second page, reload and a subsequent Unit replacement that
removes the saved page while keeping the answer. The API 2 fixture uses the
legacy resource name documented in its driver. Lottie checks shared
parameters. The ItemBuilder fixture checks persisted state and scores.
The worker restart test requires the full Chromium browser.

After an interruption, inspect the failed attempt's `output.log`. Use
`npm run parity:application -- resume "$evidence"` on the same clean checkout
with its build products still present. Successful receipts are reread and
checked. An unsuccessful attempt remains in its own directory. Start a
fresh run after any source change.

`report` checks the recorded commit, schema and plan. The start, elapsed
time, command, folder and exit status in the receipt must match the attempt
on disk. The verifier rereads the logs and the system check browser result,
verifies their digests and requires every named observation. Each Node
test process must have a complete TAP plan with matching top-level and
nested counts. This includes all four processes in `ci:static`.
A missing receipt, a nonzero exit, incomplete TAP results
or a missing browser marker fails verification. The JSON maps each row's
check IDs to the corresponding command and observation. It contains no raw
browser requests. The local receipts are intended for repeatable development
checks and do not provide a signed attestation.

## P110 and the Docker image

`npm run smoke:docker:runtime` builds an image and checks the metadata
stored in it. The application plan supplies the expected commit and
timestamp as build arguments. During the check the container inherits
both values from the immutable image ID. Passing the expected values
again to the running container could mask a stale image.

The public version, manifest, readiness, health, HTML, headers and
unprivileged runtime user must agree on first start and after restart.
The history read from SQLite must still have the same ordered versions,
names and timestamps. This checks a restart with the same filesystem.
Replacing the container and recovering a separate database are different
operations. The application plan also includes the SQLite integration
test for production transport settings and idempotent bootstrap.

An independent negative control uses `npm run smoke:docker:runtime:built`
with `DOCKER_IMAGE_TAG` set to the just-built image and `APP_BUILD_SHA` set
to a different revision. It must exit unsuccessfully before creating a
container. Repeat with the correct revision but a different build time.
With both values correct, all three Docker observations must be present.

## P111 and storage probes

The local plan checks the public version and service-status contract as
well as File and SQLite writer failures, recovery and shutdown. Separately,
with a PostgreSQL test database configured in `FIRST_SLICE_POSTGRES_URL`,
run `node --test scripts/api-postgres-readiness.test.mjs` after the build.
This also runs in `npm run test:integration:postgres:built`. It creates a
temporary schema and changes only the test connection's settings. A
read-only connection rejects an empty UPDATE. Losing access to the schema
also prevents saving. Each condition must yield HTTP 503 at `/readyz`,
followed by HTTP 200 on recovery. The process must stay live and the IQB
service status must continue to report the configured services throughout.
This probe cannot establish disk capacity or future write success.

## Interpreting a passing run

The result covers the named checks on that revision. Additional comparisons
with the tagged IQB releases remain necessary. Use the
[paired study](IQB-STUDY-COMPARISON.md) for shared data, monitor actions,
exports and deletion, and record the precise release, inputs and any observed
behavioural differences. Keep the two original version profiles separate.
Retain data-protection differences explicitly, including cases where a
reference build drops an edit or returns a protected value.

The 26 `v1 improved` items, broader visual comparisons, PostgreSQL and
deployment qualification, and acceptance by domain reviewers have separate
criteria. The regression count alone cannot establish equivalence in those
areas or certify a release.
