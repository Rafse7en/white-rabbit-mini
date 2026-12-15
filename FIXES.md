# Rate-limit and context fixes

This repo starts from a commit of White Rabbit Mini exactly as it was before these
fixes ("Baseline…"), so the old version can always be recovered:

```powershell
git -C "C:\Users\Jim2\Desktop\CYBER-SALAZAR\WHITE RABBIT PROJECT\WHITE RABBIT MINI V2" show 8ad47a2:background.js > background.js

(Note: that path and commit are from the original development machine's checkout; in this repo, recover the baseline from the repo's own first commit instead.)
```

## What was wrong

1. **Pacing fought its own sizing.** The governor aimed each request at half the
   learned per-minute limit, but let only 90% of that limit through a rolling
   minute, so two requests never fit and every step waited ~59 s.
2. **Old page snapshots were re-sent forever.** Every step re-sent every tool
   result (up to 8,000 characters each), so tokens per minute grew with
   steps × history and hit the provider's real limit on every model.
3. **No way to clear stale state.** A learned limit is kept for 7 days; if it was
   wrong, only the service worker console could clear it.

## Where the fixes live

| Change | Files |
|---|---|
| Fill 95% of a learned limit, size each request at half of that | `mini/rate-governor.js` |
| Shorten old tool results before each request | `mini/prune-history.js`, `background.js` |
| Clear cache button in Settings → General | `mini/clear-cache.js`, `mini/settings.js`, `mini/matrix.css` |

## If you rebuild background.js

`background.js` is a build output, not hand-written source. Rebuilding it from the
original source **drops the pruning hook**. Re-apply these three edits:

1. After the `rate-governor.js` import, add:
   `import {pruneHistory,savedTokens} from './mini/prune-history.js';`
2. `l=!1,u=e.messages,d=!1` → `l=!1,u=pruneHistory(e.messages),d=!1`
3. `governor.acquire(e.chat.spec,e.estimate??estimateTokens(e),` →
   `governor.acquire(e.chat.spec,Math.max(1,(e.estimate??estimateTokens(e))-savedTokens(e.messages,u)),`

`node --test tests/unit.test.mjs tests/worker-load.test.mjs` fails if the hook is
missing from the worker-module list, but it cannot tell whether the two call-site
edits are present — check with `grep -c pruneHistory background.js` (expect 2).

## Tests

```powershell
node --test tests/unit.test.mjs tests/worker-load.test.mjs
```

27 tests, all passing at the tip of this repo. The browser tests
(`tests/e2e-brave.mjs`, `tests/perf-brave.mjs`) have not been run against these
changes.
