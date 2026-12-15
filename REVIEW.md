# White Rabbit Mini — full review, 2026-12-14

Five-reviewer line-by-line pass over the shipped tree (95 files), consolidated by Vera.
Scope honesty: `background.js` is a 2.3 MB minified bundle with no source map; it was
reviewed at its API boundaries, listeners, storage calls and named features. Anyone
claiming full line coverage of that file in this form would be pretending. Everything
else was read line by line.

## Headline findings (act on these first)

1. **The shipped test panel is an unauthenticated control channel (high).**
   The `test-panel` runtime port in background.js checks only the port name, no sender
   validation at all. Its 23 RPC methods include `session.raw` (arbitrary Chrome
   DevTools Protocol commands to any attached tab), `layer.setPolicy`,
   `layer.setConfirmPolicy` and `layer.setCapabilities` (rewrites the agent's URL
   policy, confirmation policy and capability set, persisted to storage), and
   `prompt.answer` (answers user-confirmation prompts). The extension's content script
   runs on every http/https page and content scripts share the extension ID, so this
   surface is reachable from any page context the companion runs in. The production
   `nb-panel` port in the same file validates sender ID and exact URL, and the
   diagnostics handler's own comment names this exact hazard. The test port does not.
   The whole test harness is ~380 KB, 16% of the shipped worker, initialized at every
   cold start. Recommendation: remove the test panel, its chunks, its manifest command
   and the RPC listener from the release build; keep them in a dev build.

2. **The delete-all data handler is under-validated (high).**
   The `nb.data` / `delete-all` message handler checks only `sender.id`, which every
   extension context shares, including content scripts. It deletes all conversations,
   runs and blobs, plus settings, providers, API keys and site rules. The confirmation
   click exists only in the options UI; nothing at the handler enforces that the
   request came from that UI. Recommendation: require the exact options-page URL, the
   way the production panel does.

3. **muse.ai's full CSP is stripped to frame it (disclose, now disclosed).**
   `mini/muse-rule.js` removes the entire Content-Security-Policy header for muse.ai
   sub-frames the extension creates, not just the framing directives. Well scoped
   (domain, initiator, resource type), but it was undisclosed. A disclosure sentence
   has been added to README's Safety & Privacy section as part of this review.

## Bugs in shipped code

mini/ core (careful code overall; no crash-on-startup or data-loss bug found):
- lm-context.js: fallback endpoints (older LM Studio /api/v0, vLLM /props) are
  unreachable if the fetch wrapper throws on HTTP errors, so context detection fails
  for exactly the servers the fallback exists for.
- context-budget.js: one journal entry without a `parts` array throws the whole send.
- circuit-breaker.js: failures from calls admitted while closed keep extending the
  open period; recovery after an outage exceeds the designed cooldown and the
  failure count inflates.
- rate-governor.js: `refused()` throws a TypeError if the caller omits the state
  argument, so the rate-limit handler can itself crash while throttling.
- compact-tools.js: a NaN context window returns the full text while telling the
  model the oldest steps were omitted.
- Plus: a queued offline message can be dropped while reported sent (tab closing
  mid-drain); a hung queue item wedges the offline queue permanently; the muse.ai
  session rule never heals if a previous version installed a different one;
  update-time re-injection of companion.js into every open tab (mini-worker.js
  onInstalled also fires on update); a storage-migration path that can silently drop
  some legacy values despite its "nothing is lost" comment.

background.js bundle:
- Panel `send` commands are dereferenced without validation; a malformed send throws
  inside the listener and is dropped with no error reply (the bundle ships Zod and
  validates provider payloads, but not panel commands).
- The download-completion waiter has no timeout and an unhandled rejection path;
  a failed downloads.search hangs the save_file tool until the run is stopped.
- Unhandled rejection on first install if the welcome tab fails to open.
- No storage quota handling anywhere; session-storage journal persistence failures
  are swallowed, so a full session store degrades run-restore silently.
- No hardcoded API keys. Analytics is bundled but hard-disabled in this build.
  FIXES.md's checkable claims verify (grep counts match its predictions).

## unwired/ — dead subsystem, misleading docs

Proven unreferenced by the shipped extension (manifest, worker imports, HTML,
string search across the bundle and chunks: zero hits), corroborated by the
project's own README history. It contains 26 logged bugs, including three files
that cannot parse as ES modules (debug-view.js, devtools-engine.js, ui-tools.js),
integration examples importing from nonexistent paths, and an error handler that
can only be constructed in a DOM page, never in the service worker it targets.
Its docs claim integration, readiness and results that never shipped (catalog
totals of ~1,200 models vs 64 actual entries; a 2.3 MB to 600 KB optimization
that did not happen; wrong defaults throughout). All eight docs in unwired/docs/
now carry a REFERENCE ONLY banner. Recommendation: delete the folder from the
repo, or keep it only with the banner; do not let the docs read as live manuals.

## Tests

Genuinely good. The unit suite tests the real shipped modules with meaningful
assertions (fake clocks, exact breaker sequences, listener-leak accounting).
Findings: one vacuous assertion (unit.test.mjs:24 passes without ever opening
the breaker); worker-load.test.mjs silently discards non-DOM startup errors, so
it can pass over a worker that threw at startup; its import scan reads only the
first 2,000 characters of the bundle against a hand-maintained allowlist;
e2e/perf are Windows-only in practice and do not say so plainly; the e2e breaker
check hard-codes a fail threshold of 4 that nothing pins. Chunk set is fully
consistent: nothing missing, no orphans; the zh_CN/zh_TW chunks are reachable
only via a dynamic-import map and should be protected from cleanup sweeps.

## Documentation changes made in this review

- README.md: added the muse.ai header-strip disclosure to Safety & Privacy.
- tests/README.md: scoped the "parses every script" claim to shipped scripts.
- unwired/docs/*.md (all 8): REFERENCE ONLY banner prepended.
- FIXES.md: noted the baseline-recovery path/commit are from the original dev
  machine, not this repo.
- Still open: README footer links to github.com/WhiteRabbitMini/WhiteRabbitMini,
  which is not the owner's account. Point it at the real repo once created.

## Note on the manifest

manifest.json and the three _locales messages.json files arrived as 0-byte files
through the download tool; they were re-fetched and restored intact (manifest
parses: WHITE RABBIT MINI 1.9.0, service worker mini-worker.js). Not a defect in
the source package.
