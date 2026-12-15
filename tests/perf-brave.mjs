// CPU cost of the extension, measured in a throwaway headless Brave profile with a mock cloud-speed model.
//   node tests/perf-brave.mjs            (BRAVE=path\to\brave.exe to override; PROFILE=1 writes .cpuprofile files)
// Reports busy time (ms of main-thread work) per second of wall time, for each part of the extension:
// the service worker, the full-chat panel and the pages that carry the rabbit. Idle first, then while a reply streams.
import {spawn, execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve, dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const ext = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const browser = process.env.BRAVE || 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'
const port = 9300 + Math.floor(Math.random() * 300), web = port + 1000
const sleep = ms => new Promise(r => setTimeout(r, ms))
const PAGES = 4, STREAM_TOKENS = 1500, TOKEN_MS = 8, ROUNDS = Number(process.env.ROUNDS || 5)   // ~100+ tokens a second, like a fast cloud model

const words = 'the quick model streams **markdown** with `code`, lists and links to keep the renderer honest'.split(' ')
const server = createServer((req, res) => {
  let body = ''
  req.on('data', d => body += d).on('end', async () => {
    if (req.url.startsWith('/v1/models')) { res.writeHead(200, {'content-type':'application/json'}); return res.end('{"data":[{"id":"mock"}]}') }
    if (!req.url.startsWith('/v1/chat/completions')) { res.writeHead(200, {'content-type':'text/html'}); return res.end(`<!doctype html><title>P</title><h1>Page</h1><p>${'Some page text. '.repeat(200)}</p><button>Go</button>`) }
    res.writeHead(200, {'content-type':'text/event-stream'})
    const base = {id:'x', object:'chat.completion.chunk', created:1, model:'mock'}
    const send = o => res.write('data: ' + JSON.stringify(o) + '\n\n')
    for (let i = 0; i < STREAM_TOKENS; i++) {
      const w = words[i % words.length]
      send({...base, choices:[{index:0, delta:{content:(i % 40 === 39 ? '\n\n- ' : ' ') + w}, finish_reason:null}]})
      await sleep(TOKEN_MS)
    }
    send({...base, choices:[{index:0, delta:{}, finish_reason:'stop'}], usage:{prompt_tokens:900, completion_tokens:STREAM_TOKENS, total_tokens:900 + STREAM_TOKENS}})
    res.end('data: [DONE]\n\n')
  })
}).listen(web, '127.0.0.1')

const profileDir = mkdtempSync(join(tmpdir(), 'wrm-perf-'))
const proc = spawn(browser, [`--user-data-dir=${profileDir}`, `--load-extension=${ext}`, `--disable-extensions-except=${ext}`, `--remote-debugging-port=${port}`, '--headless=new', '--no-first-run', '--window-size=1200,800', 'about:blank'], {stdio:'ignore'})
const list = async (p, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${p}`, {method})).json()
async function cdp(url) {
  const ws = new WebSocket(url); let id = 0; const pend = new Map()
  await new Promise((a, b) => { ws.onopen = a; ws.onerror = b })
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id) } }
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({id:i, method, params})) })
  return {send, close:() => ws.close(), eval: async x => (await send('Runtime.evaluate', {expression:x, awaitPromise:true, returnByValue:true})).result?.result?.value}
}
const metric = async c => Object.fromEntries(((await c.send('Performance.getMetrics')).result?.metrics ?? []).map(m => [m.name, m.value]))
const FIELDS = ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration']

// CPU time of every process of this browser instance (all threads: script, paint, raster, GPU), from Windows itself.
function browserCpuMs() {
  const ps = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${profileDir.split('\\').pop()}*' } | ForEach-Object { $_.KernelModeTime + $_.UserModeTime } | Measure-Object -Sum | ForEach-Object { $_.Sum }`
  const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], {encoding:'utf8'}).trim()
  return Number(out || 0) / 10_000      // 100 ns units -> ms
}

async function measure(label, targets, seconds, during) {
  const cpuBefore = browserCpuMs()
  const before = await Promise.all(targets.map(t => metric(t.c)))
  const profiling = process.env.PROFILE ? await Promise.all(targets.map(async t => { await t.c.send('Profiler.enable'); await t.c.send('Profiler.start') })) : null
  const started = Date.now()
  await Promise.all([sleep(seconds * 1000), during?.()])
  const wall = (Date.now() - started) / 1000
  const after = await Promise.all(targets.map(t => metric(t.c)))
  const whole = (browserCpuMs() - cpuBefore) / wall
  console.log(`\n${label} (${wall.toFixed(1)} s wall)`)
  console.log('target'.padEnd(16) + FIELDS.map(f => f.replace('Duration', '').padStart(12)).join('') + '   busy ms/s')
  let total = 0
  targets.forEach((t, i) => {
    const d = Object.fromEntries(FIELDS.map(f => [f, ((after[i][f] ?? 0) - (before[i][f] ?? 0)) * 1000]))
    total += d.TaskDuration
    console.log(t.name.padEnd(16) + FIELDS.map(f => d[f].toFixed(0).padStart(12)).join('') + (d.TaskDuration / wall).toFixed(0).padStart(13))
  })
  console.log('ALL'.padEnd(16) + ' '.repeat(48) + (total / wall).toFixed(0).padStart(13) + '   (1000 = one core fully busy)')
  console.log('WHOLE BROWSER'.padEnd(16) + ' '.repeat(48) + whole.toFixed(0).padStart(13) + '   (all processes and threads, from Windows)')
  const busy = Object.fromEntries(targets.map((t, i) => [t.name, ((after[i].TaskDuration ?? 0) - (before[i].TaskDuration ?? 0)) * 1000 / wall]))
  busy.whole = whole
  if (profiling) for (const t of targets) {
    const {result} = await t.c.send('Profiler.stop')
    writeFileSync(join(ext, `tests/${label.replace(/\W+/g, '-')}-${t.name}.cpuprofile`), JSON.stringify(result.profile))
  }
  return busy
}
const verdicts = []
const verdict = (name, ok, detail) => { verdicts.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  — ${detail}`) }

try {
  let sw; for (let i = 0; i < 40 && !sw; i++) { try { sw = (await list('/json/list')).find(t => t.url.includes('mini-worker')) } catch {} if (!sw) await sleep(500) }
  if (!sw) throw Error('extension did not load')
  const id = new URL(sw.url).host
  const w = await cdp(sw.webSocketDebuggerUrl)
  const opt = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/options.html`), 'PUT'); await sleep(1500)
  const o = await cdp(opt.webSocketDebuggerUrl)
  await o.eval(`(async()=>{const s=(await chrome.storage.local.get('nb.settings'))['nb.settings']??{};await chrome.storage.local.set({'nb.providers':[{id:'mock',kind:'openai-compatible',name:'Mock',baseUrl:'http://127.0.0.1:${web}/v1',models:[{name:'mock',overrides:{contextWindow:131072}}]}],'nb.settings':{...s,defaultMode:'ask',defaultModel:{providerId:'mock',model:'mock'}}})})()`)
  o.close(); await fetch(`http://127.0.0.1:${port}/json/close/${opt.id}`)

  const targets = [{name:'service-worker', c:w}]
  for (let i = 0; i < PAGES; i++) {
    const t = await list('/json/new?' + encodeURIComponent(`http://127.0.0.1:${web}/p${i}`), 'PUT')
    targets.push({name:`page-${i}`, c:await cdp(t.webSocketDebuggerUrl)})
  }
  const panelTarget = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/sidepanel.html`), 'PUT')
  const panel = await cdp(panelTarget.webSocketDebuggerUrl)
  targets.push({name:'full-chat', c:panel})
  // Count what the background sends the panel, by message type, so re-render causes are visible.
  await panel.send('Page.enable')
  await panel.send('Page.addScriptToEvaluateOnNewDocument', {source:`(()=>{window.__msgs={};const c=chrome.runtime.connect.bind(chrome.runtime);chrome.runtime.connect=(...a)=>{const p=c(...a);p.onMessage.addListener(m=>{const k=(m&&(m.type||Object.keys(m).join('+')))||'?';__msgs[k]=(__msgs[k]||0)+1;if(k==='agent_end')window.__ends=(window.__ends||0)+1});return p}})()`})
  await panel.send('Page.reload'); await sleep(3000)
  const messages = async label => console.log(`panel messages ${label}:`, JSON.stringify(await panel.eval(`(()=>{const m=window.__msgs;window.__msgs={};return m})()`)))
  await sleep(3000); await messages('during start-up')
  for (const t of targets) await t.c.send('Performance.enable', {timeDomain:'threadTicks'})

  const idle = await measure('IDLE: rabbit on every page, full chat open', targets, 10)
  await messages('while idle')
  if (process.env.CONTROL) {      // what idle costs with every animation off, for comparison
    await panel.send('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion', value:'reduce'}]})
    await measure('CONTROL: idle with animations off (reduced motion)', targets, 10)
    await panel.send('Emulation.setEmulatedMedia', {features:[]})
  }

  const stream = async () => {
    await panel.eval(`document.querySelector('textarea')?.focus()`)
    await panel.send('Input.insertText', {text:'write a long answer'})
    for (const type of ['keyDown', 'keyUp']) await panel.send('Input.dispatchKeyEvent', {type, key:'Enter', code:'Enter', windowsVirtualKeyCode:13, ...type === 'keyDown' ? {text:'\r'} : {}})
  }
  // Each reply is measured from send until the run ends, in one growing conversation, so the cost of a long
  // conversation shows up as a trend across rounds.
  const ended = () => panel.eval(`window.__ends||0`)
  const rounds = []
  for (let round = 1; round <= ROUNDS; round++) {
    const before = await ended()
    const untilDone = async () => { await stream(); for (let i = 0; i < 240 && await ended() === before; i++) await sleep(250) }
    rounds.push(await measure(`STREAMING reply ${round} of ${ROUNDS}: ${STREAM_TOKENS} tokens`, targets, 0, untilDone))
    await messages(`reply ${round}`)
  }
  const after = await measure('AFTER: last reply finished, everything open', targets, 10)
  await messages('after the replies')

  console.log('')
  const chat = rounds.map(r => Math.round(r['full-chat']))
  verdict('full chat cost does not grow with conversation length', chat.at(-1) <= chat[0] * 1.5, `ms/s per reply: ${chat.join(' → ')}`)
  verdict('full chat stays under 150 ms/s while a reply streams', Math.max(...chat) < 150, `worst ${Math.max(...chat)} ms/s`)
  verdict('full chat is quiet when idle', idle['full-chat'] < 15 && after['full-chat'] < 15, `idle ${idle['full-chat'].toFixed(0)}, after ${after['full-chat'].toFixed(0)} ms/s`)
  const pages = targets.filter(t => t.name.startsWith('page-')).map(t => Math.max(idle[t.name], ...rounds.map(r => r[t.name])))
  verdict('pages with the rabbit stay under 5 ms/s', Math.max(...pages) < 5, `worst ${Math.max(...pages).toFixed(1)} ms/s`)
  if (verdicts.includes(false)) process.exitCode = 1
} catch (error) {
  console.log('perf harness failed:', error?.stack || error)
  process.exitCode = 1
} finally {
  proc.kill(); server.close(); await sleep(1500)
  try { rmSync(profileDir, {recursive:true, force:true}) } catch {}
}
