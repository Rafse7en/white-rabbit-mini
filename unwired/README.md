These files were in the Desktop copy (added 2026-11-21) but nothing in the extension loaded them,
and several could not run where they were meant to (DOM code aimed at the service worker, a syntax
error in debug-view.js, a Node test that needs a browser DOM). They are kept for reference only.
The working replacements are mini/circuit-breaker.js, mini/tab-watcher.js, mini/offline-queue.js,
mini/debug.html and the tests in tests/.
