// Loads the real service worker (mini-worker.js -> background.js -> every mini module) the way an
// MV3 worker sees the world: a `chrome` object, `self`, `navigator`, but no `document`, no `window`.
// Any module that touches the DOM while starting up makes this test fail.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {dirname, join, resolve} from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// A chrome object that accepts any call: events record listeners, functions resolve to empty values.
function anything(path = 'chrome') {
  const fn = function () {}
  return new Proxy(fn, {
    get(target, key) {
      if (key === 'then') return undefined                       // not a promise itself
      if (key === Symbol.toPrimitive) return () => ''
      if (key === 'addListener' || key === 'removeListener') return () => {}
      if (key === 'hasListener') return () => false
      if (key === 'id') return 'abcdefghijklmnopabcdefghijklmnop'
      if (key === 'getURL') return p => `chrome-extension://abcdefghijklmnopabcdefghijklmnop/${String(p).replace(/^\//, '')}`
      if (key === 'getManifest') return () => JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))
      if (key === 'lastError') return undefined
      if (!(key in target)) target[key] = anything(`${path}.${String(key)}`)
      return target[key]
    },
    // storage reads answer {} and queries [], as an empty profile would
    apply() { return Promise.resolve(/\.(get|getAll)$/.test(path) ? {} : /\.query$/.test(path) ? [] : undefined) }
  })
}

test('the service worker graph starts with no DOM', async () => {
  assert.equal(typeof globalThis.document, 'undefined')
  assert.equal(typeof globalThis.window, 'undefined')
  globalThis.chrome = anything()
  globalThis.self = globalThis
  const errors = []
  const onError = e => errors.push(e)
  process.on('unhandledRejection', onError)
  process.on('uncaughtException', onError)
  await import(pathToFileURL(join(root, 'mini-worker.js')).href)
  await new Promise(r => setTimeout(r, 300))                  // let start-up promises settle
  process.off('unhandledRejection', onError)
  process.off('uncaughtException', onError)
  const domErrors = errors.filter(e => /document|window|localStorage|requestAnimationFrame/i.test(String(e?.message ?? e)))
  assert.deepEqual(domErrors.map(String), [], 'start-up touched the DOM')
  // Anything else start-up raised counts too: a worker that throws while starting is
  // broken even when the throw has nothing to do with the DOM.
  const otherErrors = errors.filter(e => !domErrors.includes(e))
  assert.deepEqual(otherErrors.map(String), [], 'start-up raised errors')
})

test('no worker-side mini module refers to DOM globals', () => {
  // Modules imported by background.js / mini-worker.js (the content script and pages are excluded).
  const workerSide = ['chat-engine.js', 'circuit-breaker.js', 'tab-watcher.js', 'offline-queue.js', 'rate-governor.js', 'prune-history.js',
    'compact-tools.js', 'context-use.js', 'context-budget.js', 'lm-context.js', 'muse-rule.js']
  for (const file of workerSide) {
    const code = readFileSync(join(root, 'mini', file), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    // `window` is also this project's word for a model's context window, so only the global's use counts: window.x / window[...]
    assert.doesNotMatch(code, /\bdocument\b|(?<![.\w])window\s*[.[]|\blocalStorage\b|\brequestAnimationFrame\b/, file)
  }
  // and every module the worker imports is one of those
  for (const file of ['background.js', 'mini-worker.js', ...workerSide.map(f => 'mini/' + f)]) {
    const head = readFileSync(join(root, file), 'utf8').slice(0, file === 'background.js' ? 2000 : Infinity)
    for (const [, spec] of head.matchAll(/(?:import|from)\s*['"]\.\/(?:mini\/)?([\w-]+\.js)['"]/g)) {
      if (spec === 'background.js') continue
      assert.ok(workerSide.includes(spec), `${file} imports ${spec}, which is not checked as worker code`)
    }
  }
})

test('every extension script parses as an ES module', async () => {
  const {execFileSync} = await import('node:child_process')
  const {mkdtempSync, copyFileSync, rmSync} = await import('node:fs')
  const {tmpdir} = await import('node:os')
  const dir = mkdtempSync(join(tmpdir(), 'wrm-parse-'))
  try {
    const files = ['mini-worker.js', 'background.js', ...readdirSync(join(root, 'mini')).filter(f => f.endsWith('.js')).map(f => 'mini/' + f)]
    for (const file of files) {
      const copy = join(dir, file.replace(/\//g, '_') + '.mjs')
      copyFileSync(join(root, file), copy)
      execFileSync(process.execPath, ['--check', copy], {stdio:'pipe'})
    }
  } finally { rmSync(dir, {recursive:true, force:true}) }
})

test('no telemetry: no shipped file names an analytics service, key or endpoint', () => {
  const shipped = ['background.js', 'mini-worker.js', 'manifest.json', ...readdirSync(root).filter(f => f.endsWith('.html')),
    ...readdirSync(join(root, 'chunks')).map(f => 'chunks/' + f), ...readdirSync(join(root, 'mini')).filter(f => /\.(js|html)$/.test(f)).map(f => 'mini/' + f)]
  const banned = /posthog|phc_[A-Za-z0-9]{20,}|\/i\/v0\/e\/|google-analytics|googletagmanager|sentry\.io|amplitude\.com|mixpanel|segment\.(io|com)|plausible\.io|sendBeacon/i
  for (const file of shipped) assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), banned, file)
})
