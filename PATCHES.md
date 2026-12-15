# White Rabbit Mini — patches, 2026-12-15

Every fix from REVIEW.md that can be made in this built tree, applied by Vera's
agent and verified by the test suites. After every patch the tree still loads:
the unit/worker suites pass and the full e2e passes in a real browser (below).

## A. mini/ source fixes

1. **mini/lm-context.js** — *fallback endpoints unreachable (REVIEW: bugs in shipped code).*
   Added a `probe()` helper that turns a rejected `get` into `undefined`, and routed
   all four probes through it (`/api/v1/models`, `/api/v0/models`, `/props`,
   `/v1/models`). A server that answers 404 on the current endpoint now falls
   through to the legacy one instead of the failure escaping.

2. **mini/context-budget.js** — *one entry without `parts` threw the whole send.*
   `limitOutlines` now returns an entry unchanged when `entry.message.parts` is not
   an array.

3. **mini/circuit-breaker.js** — *straggler failures extended the open period.*
   `failure()` now ignores failures that arrive while `openedUntil` is set and the
   call is not the trial call: they no longer extend the cooldown or inflate the
   failure count. Trial-call failures still re-open with a doubled cooldown.

4. **mini/rate-governor.js** — *`refused()` could throw on omitted arguments.*
   The signature is now `refused(spec, ticket, {status, text, headerDelay} = {}, state = {})`.

5. **mini/compact-tools.js** — *NaN window kept the text but claimed it was trimmed.*
   `newest()` returns the text unchanged, with no "oldest steps were left out"
   prefix, when the computed cap is not finite.

6. **mini/offline-queue.js** — *a hung send wedged the queue permanently.*
   `drain()` races each `item.run()` against a per-item timeout (30 s, new
   `runTimeoutMs` option); a timeout rejects into that item's own `onError` and the
   queue moves on.

7. **mini/muse-rule.js** — *a stale session rule never healed.*
   `ensureMuseRule()` no longer returns early when a rule exists; it always calls
   `updateSessionRules`, which removes rule 7301 before adding it, so the call is
   idempotent and self-healing.

8. **mini/chat-engine.js** — *diagnostics assumed `engine.connections`; a second
   `attachMini` double-registered the diagnostics listener.*
   The diagnostics listener now lives at module level, registered once via a flag,
   and reads whichever attachment is current (`diagnosticsSource`, updated by each
   `attachMini` call). The answer uses `engine.connections?.size ?? 0`.

9. **mini-worker.js** — *companion re-injected into every open tab on update.*
   The `onInstalled` handler now returns unless `details.reason === 'install'`.

10. **mini-worker.js** — *storage migration could delete un-migrated values.*
    `migrateSplitStorage` only pushes an `nr.*` key onto the remove list when its
    value was actually copied or merged into the `nb.*` key. Values that cannot be
    migrated stay in storage.

## B. background.js bundle patches (surgical, each verified unique before replacing)

1. **Test-panel channel closed** (REVIEW headline 1). The `runtime.onConnect`
   listener that checked only the port name now checks for `test-panel-disabled`,
   so nothing can connect to the RPC surface. The one other `test-panel` string
   (inside the `open-test-panel` command name in the commands handler) was left
   alone. Deleted from the tree: `testpanel.html`,
   `chunks/testpanel-DiCpdD99.js`, `assets/testpanel-CA3LZuf0.css`. Removed the
   `open-test-panel` command from manifest.json (JSON re-validated; commands are
   now `open-muse` and `open-panel`). Note: the ~380 KB test harness code remains
   inside the bundle, unreachable; removing it properly is a rebuild-from-source
   job, not a string patch.

2. **nb.data handler pinned to the options page** (REVIEW headline 2). The handler
   now also requires `t.url===chrome.runtime.getURL("options.html")` alongside the
   sender-id check, so only the options page can invoke `delete-all`.

3a. **Download waiter timeout** (REVIEW: bundle bugs). `dve()` now races a 60 s
   timer that settles the wait as `{state:'interrupted', error:'timeout'}` and
   clears the listener, and the `downloads.search` promise has a rejection handler.
   Pattern was clean and unique; applied.

3b. **Welcome tab on install** (REVIEW: bundle bugs). The bare
   `chrome.tabs.create(.../welcome.html)` in the install branch now ends with
   `.catch(()=>{})`. Pattern was clean and unique; applied.

Nothing in section B was skipped.

## C. Test fixes

1. **tests/unit.test.mjs** — the breaker refusal assertion was vacuous (it matched
   a fresh, closed breaker against `/being tested|paused/`). It now drives a
   breaker open (one failure at threshold 1, fake clock), asserts the state is
   `open`, and asserts the refusal text matches `/paused/`.

2. **tests/worker-load.test.mjs** — start-up errors are no longer filtered down to
   DOM errors and the rest discarded. The DOM assertion stands on its own, and a
   second assertion now fails the test with any other start-up error reported.

## D. README

Added to the Features list, under Inline Composer: "**Optional Companion**: The
rabbit is an extra, not a requirement: it can be turned off entirely in settings."
The GitHub footer link was deliberately not touched; it changes at upload.

## Test evidence

- `node --version` → v24.22.1.
- `node --test tests/unit.test.mjs tests/worker-load.test.mjs` →
  **27 tests, 27 pass, 0 fail.** (The worker logs one handled line during the
  load test — "[runs] restore failed ReferenceError: indexedDB is not defined" —
  which is the bundle's own `.catch` in a Node environment with no IndexedDB, not
  a test failure.)
- Every edited JS file also passes `node --check` as an ES module, including the
  patched background.js.
- **e2e** (`node tests/e2e-brave.mjs`): the script honors `BRAVE`. The VM runs as
  root and Chrome refuses to start as root without `--no-sandbox`, which the
  script does not pass, so the first attempt failed with "extension did not
  load" — a sandbox refusal, not an extension fault. Re-run with `BRAVE` pointed
  at a shim that adds `--no-sandbox` to the VM's Chrome for Testing
  (linux-158.0.8127.107): **12/12 checks passed**, including service worker
  starts, no uncaught worker errors, the rabbit sending a task, diagnostics
  showing live state, the breaker opening after outages (with the "paused"
  refusal text), and both no-telemetry checks.
- perf-brave.mjs was not run (Windows-only CPU counters), per instructions.

## Still owed at source level (cannot be done honestly in a bundle)

- Remove the test harness (~380 KB) from the shipped worker at build time and
  ship the test panel only in a dev build.
- Panel `send` commands are dereferenced without schema validation in the bundle;
  add the same Zod validation the provider payloads get, in source.
- Storage quota handling: no `getBytesInUse`/quota-error branch exists; session
  journal persistence failures are swallowed. Source-level work.

## Addendum, 2026-12-15: in-app GitHub links pointed at a phantom repo

Found by Rafael from the panel screenshot after the first upload: every GitHub link inside the app pointed at `github.com/WhiteRabbitMini/WhiteRabbitMini`, an organization/repo that is not his. 12 occurrences patched to `github.com/Rafse7en/white-rabbit-mini`: 7 in background.js, 2 in chunks/sidepanel-D_P8j7Ad.js (including the repo URL constant behind the "Star us on GitHub" chip), and 1 each in the en/zh_CN/zh_TW starter-prompt chunks where the star prompt embeds the URL. Unit + worker-load suites re-run after the patch: 27/27 pass.

## Addendum 2, 2026-12-15: in-app website links pointed at the old Netlify host

Found the same way, on Rafael's instruction to make sure the extension links to cybersalazar.com: the app carried `cyber-salazar-enterprises.netlify.app` in 5 places and cybersalazar.com in none: the OpenRouter HTTP-Referer header (background.js and chunks/BrowserFeaturesCard), the links chunk's base-URL helper, and the options page's site constant and its displayed link (2). All 5 now read cybersalazar.com; zero netlify references remain in the code. Suites re-run: 27/27 pass.

## Addendum 3, 2026-12-15: pointer sweep and support contact

Full sweep for remaining placeholder pointers (emails, docs URLs, support references, placeholder domains). Findings: no email address existed anywhere in the shipped code; the `example.com` hits in background.js are a URL-parsing utility using it as a dummy base, never user-facing; the `placeholder` hits are input attributes; no separate docs URL exists beyond this README. Per Rafael's instruction, the README Support & Community section now states that support is limited and gives contact@cybersalazar.com. Still owed at source level: the in-app equivalent (a support line in the options About page), since the shipped HTML files are empty JS shells and the About page is rendered from the minified options chunk; injecting UI into it from the built tree is not safe surgery.

## Addendum 4 (2026-12-15, hands-on regression): delete-everything silently did nothing

Rafael's hands-on test found that Settings → Delete everything reported success but
deleted nothing; his API keys survived. Root cause was Vera's own Addendum-era security
patch (item B2): the `nb.data` handler required `sender.url` to equal
`chrome.runtime.getURL("options.html")` exactly. The settings app is hash-routed, so by
the time the user is on the Data section the page URL is `options.html#/data` and
`sender.url` carries the hash. The strict equality failed, the handler never ran, the
message resolved `undefined`, and the settings UI shows its done state on any
resolution, so the failure was silent. The `deleteAll()` implementation itself was
correct (it removes `nb.keys` explicitly) but unreachable.

Fix: the handler now also accepts the options page URL with a `#` or `?` suffix (same
page, in-app navigation); the `sender.id` check is unchanged, so content scripts and
other pages still cannot invoke it. Verified by a new regression test,
`tests/repro-delete-all.mjs`, run against both the plain and `#/data` page URLs: the
handler answers `{ok:true}` and `nb.keys`/`nb.providers` are removed in both. A second
test, `tests/repro-dropdown.mjs`, covers the provider List models → datalist flow.

## Addendum 5 (2026-12-15): model dropdown options get label and text content

Rafael's retest on the current build confirmed delete-everything fixed (Addendum 4)
and the model dropdown still not displaying in Brave, with the status reading
"29 of 70 models listed": the fetch, classification, and datalist population were all
working; the native datalist popup was not painting. The options were created with a
value only (the JSX call's third argument is the React key, not children), leaving
each option with no label and no text content, the one nonstandard part of the markup.
Patch: options are now created as {value, label, children} so every option carries a
label and text as well as its value, the form browsers are documented to display.
tests/repro-dropdown.mjs now asserts label and text on every option (8/8). Unit 23/23,
worker-load 4/4, delete-all repro 4/4. Hypothesis until Rafael's Brave retest confirms
the popup paints; if it does not, the native datalist gets replaced with a custom
dropdown rather than further bundle patches.

## Addendum 6 (2026-12-15): native datalist replaced with a custom dropdown

The Addendum 5 label/text patch did not make the popup paint in Rafael's Brave, so
the native datalist is removed entirely. The model-name field now renders its own
suggestion list in the page: same data (listed models, plus hidden ones when Show all
is on), substring filtering as you type, click a suggestion to fill the field, Enter
and the Add button unchanged. The list opens while the field is focused (CSS
:focus-within, no extra state), is styled with the app's own theme variables, and has
no dependence on any browser's native datalist popup, which is the component that was
failing. Research note: datalist popup behavior and filtering are browser-controlled
and unstyleable, and Brave has a long history of datalist quirks; a custom combobox
is the standard definitive answer. tests/repro-dropdown.mjs rewritten for the custom
list: 10/10 (lists render, selection fills the input, no datalist remains, no page
errors). Unit 23/23, worker-load 4/4, delete-all repro 4/4.

## Addendum 7 (2026-12-15): dropdown flips up near the window bottom

Rafael's screenshot of the working custom dropdown showed the list running off the
bottom of the window when the model field sits low on the screen. The field now
measures the space below it on focus: with less than ~248px remaining, the list
opens upward instead. Verified in tests/repro-dropdown.mjs (13/13): with the field
at the very bottom of a short viewport, the flip class applies and the list's
geometry lands above the field. Unit 23/23, worker-load 4/4, delete-all 4/4.
