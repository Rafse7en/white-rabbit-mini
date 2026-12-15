# Tests

Node 20 or newer, no packages.

| Command | What it checks |
|---|---|
| `node --test tests/unit.test.mjs tests/worker-load.test.mjs` | Circuit breaker, tab watcher, offline queue, the rabbit bridge (including the model label on replies), rate governor (wait reasons, request limits, history cap), slim tools. Loads the real service worker (`mini-worker.js` → `background.js`) with a fake `chrome` and **no DOM**, as in an MV3 worker; fails if start-up touches `document`/`window`. Parses every shipped script as an ES module (the reference-only `unwired/` folder is not parsed; three of its files currently fail module parsing, which is one reason it stays unwired). Fails if any shipped file names an analytics service, key or endpoint. |
| `node tests/e2e-brave.mjs` | Headless Brave with this folder loaded and a mock model server: worker starts cleanly, the rabbit sends a task (real clicks and keys) and labels the reply with its model, Save downloads the transcript, the diagnostics page reads live state, the full chat labels its reply, the circuit breaker opens after provider outages. With the old analytics switches turned on, records every request the worker makes and fails if any goes to a host other than the model server, or if analytics data is stored. Set `BRAVE` to another Chromium browser if needed. |
| `node tests/perf-brave.mjs` | CPU cost in headless Brave with a mock model streaming at cloud speed: ms of work per second for the worker, the full chat and pages with the rabbit, plus the whole browser as Windows counts it, idle and over several replies in one conversation. Fails if the full chat's cost grows with conversation length, passes 150 ms/s while streaming, or is busy when idle. `ROUNDS=n` sets the number of replies, `CONTROL=1` adds an idle measurement with animations off, `PROFILE=1` writes `.cpuprofile` files. |

The offline queue is covered by the unit tests only: a headless browser cannot switch a service worker offline reliably.
