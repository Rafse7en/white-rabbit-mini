// Browser-realistic end-to-end check: the unpacked extension in a throwaway headless Brave profile,
// a mock OpenAI-compatible model server, and real mouse/keyboard input through the DevTools protocol.
//   node tests/e2e-brave.mjs            (set BRAVE=path\to\brave.exe or chrome.exe if not the default)
// Exit code 0 only when every check passes.
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtempSync, rmSync, readdirSync, readFileSync, existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve, dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const ext = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const browser = process.env.BRAVE || 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'
const port = 9600 + Math.floor(Math.random() * 300), web = port + 1000
const sleep = ms => new Promise(r => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

// ---- mock model server: answers like an OpenAI-compatible endpoint; can be switched to "down"
let mode = 'ok', calls = 0
const page = n => `<!doctype html><title>Page ${n}</title><h1>Page ${n}</h1><p>Hello from page ${n}.</p><button>Go</button>`
const server = createServer((req, res) => {
  let body = ''
  req.on('data', d => body += d).on('end', () => {
    if (!req.url.startsWith('/v1/chat/completions')) {
      if (req.url.startsWith('/v1/models')) { res.writeHead(200, {'content-type':'application/json'}); return res.end('{"data":[{"id":"mock"}]}') }
      res.writeHead(200, {'content-type':'text/html'}); return res.end(page(1))
    }
    calls++
    if (mode === 'down') { res.writeHead(503, {'content-type':'application/json'}); return res.end('{"error":{"message":"upstream unavailable"}}') }
    const j = JSON.parse(body), agent = !!j.tools?.length
    res.writeHead(200, {'content-type':'text/event-stream'})
    const send = o => res.write('data: ' + JSON.stringify(o) + '\n\n'), base = {id:'x', object:'chat.completion.chunk', created:1, model:'mock'}
    send({...base, choices:[{index:0, delta:{role:'assistant', content:agent ? 'E2E-DONE' : 'summary'}, finish_reason:null}]})
    send({...base, choices:[{index:0, delta:{}, finish_reason:'stop'}], usage:{prompt_tokens:100, completion_tokens:5, total_tokens:105}})
    res.end('data: [DONE]\n\n')
  })
}).listen(web, '127.0.0.1')

const profile = mkdtempSync(join(tmpdir(), 'wrm-e2e-')), downloads = mkdtempSync(join(tmpdir(), 'wrm-dl-'))
const proc = spawn(browser, [`--user-data-dir=${profile}`, `--load-extension=${ext}`, `--disable-extensions-except=${ext}`, `--remote-debugging-port=${port}`, '--headless=new', '--no-first-run', '--window-size=1200,800', 'about:blank'], {stdio:'ignore'})
const list = async (p, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${p}`, {method})).json()
async function cdp(url) {
  const ws = new WebSocket(url); let id = 0; const pend = new Map(), events = []
  await new Promise((a, b) => { ws.onopen = a; ws.onerror = b })
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id) } else events.push(m) }
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({id:i, method, params})) })
  return {send, events, close:() => ws.close(), eval: async (expression, extra = {}) => { const r = await send('Runtime.evaluate', {expression, awaitPromise:true, returnByValue:true, ...extra}); return r.result?.exceptionDetails ? 'EXC ' + (r.result.exceptionDetails.exception?.description ?? '').slice(0, 300) : r.result?.result?.value }}
}
const click = async (c, x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', {type, x, y, button:'left', clickCount:1}) }

try {
  let sw; for (let i = 0; i < 40 && !sw; i++) { try { sw = (await list('/json/list')).find(t => t.url.includes('mini-worker')) } catch {} if (!sw) await sleep(500) }
  check('service worker starts', !!sw)
  if (!sw) throw Error('extension did not load')
  const id = new URL(sw.url).host
  const w = await cdp(sw.webSocketDebuggerUrl); await w.send('Runtime.enable'); await w.send('Network.enable'); await sleep(800)
  // Every request the worker makes, two ways: the DevTools network log and a wrapper around fetch.
  await w.eval(`self.__net=[];{const f=self.fetch;self.fetch=(u,o)=>{self.__net.push(String(u?.url??u));return f(u,o)}}`)
  const thrown = w.events.filter(e => e.method === 'Runtime.exceptionThrown')
  check('no uncaught errors in the worker', !thrown.length, thrown.map(e => e.params.exceptionDetails.exception?.description?.split('\n')[0]).join(' | '))

  // configure a provider pointing at the mock server
  const opt = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/options.html`), 'PUT'); await sleep(1500)
  const o = await cdp(opt.webSocketDebuggerUrl)
  await o.eval(`(async()=>{const s=(await chrome.storage.local.get('nb.settings'))['nb.settings']??{};await chrome.storage.local.set({'nb.providers':[{id:'mock',kind:'openai-compatible',name:'Mock',baseUrl:'http://127.0.0.1:${web}/v1',models:[{name:'mock',overrides:{contextWindow:131072}}]}],'nb.settings':{...s,defaultMode:'ask',defaultModel:{providerId:'mock',model:'mock'},analyticsPing:true,analyticsStats:true}})})()`)

  // ---- the rabbit: real click, real typing, real Enter
  const tab = await list('/json/new?' + encodeURIComponent(`http://127.0.0.1:${web}/p`), 'PUT'); await sleep(2500)
  const p = await cdp(tab.webSocketDebuggerUrl)
  await p.send('Page.enable'); await p.send('DOM.enable')
  await p.send('Browser.setDownloadBehavior', {behavior:'allow', downloadPath:downloads}).catch(() => {})
  const host = await p.eval(`(r=>r?JSON.stringify([r.x+r.width/2,r.y+r.height/2]):null)(document.querySelector('white-rabbit-mini')?.getBoundingClientRect())`)
  check('rabbit is on the page', !!host)
  await click(p, ...JSON.parse(host)); await sleep(1200)
  await p.send('Input.insertText', {text:'say done'})
  for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', {type, key:'Enter', code:'Enter', windowsVirtualKeyCode:13})
  // read the closed shadow root through the DOM domain
  const shadowText = async () => { const {result:{root}} = await p.send('DOM.getDocument', {depth:-1, pierce:true}); const out = []; const walk = n => { if (n.nodeType === 3) out.push(n.nodeValue); for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) walk(k) }; const find = n => n.localName === 'white-rabbit-mini' ? n : (n.children || []).map(find).find(Boolean); const h = find(root); if (h) walk(h); return out.join(' ') }
  const nodeCenter = async label => { const {result:{root}} = await p.send('DOM.getDocument', {depth:-1, pierce:true}); let hit; const walk = n => { const a = n.attributes || []; const i = a.indexOf('aria-label'); if (i >= 0 && a[i + 1] === label) hit = n; for (const k of [...(n.children || []), ...(n.shadowRoots || [])]) walk(k) }; walk(root); if (!hit) return null; const m = (await p.send('DOM.getBoxModel', {nodeId:hit.nodeId})).result?.model?.border; return m ? [(m[0] + m[4]) / 2, (m[1] + m[5]) / 2] : null }
  let text = ''; for (let i = 0; i < 40 && !text.includes('E2E-DONE'); i++) { await sleep(500); text = await shadowText() }
  check('rabbit sends a task and shows the reply', text.includes('E2E-DONE'), text.slice(0, 120))
  check('rabbit labels the reply with the model that wrote it', /via mock\b/.test(text), (text.match(/via \S+/) || ['no label'])[0])

  // ---- Save: the transcript downloads as Markdown
  const save = await nodeCenter('Save conversation as Markdown')
  if (save) { await click(p, ...save); for (let i = 0; i < 20 && !readdirSync(downloads).some(f => f.endsWith('.md')); i++) await sleep(300) }
  const md = readdirSync(downloads).find(f => f.endsWith('.md'))
  check('Save downloads the conversation', !!md && readFileSync(join(downloads, md), 'utf8').includes('E2E-DONE'), md || 'no file')

  // ---- diagnostics page
  const dbg = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/mini/debug.html`), 'PUT'); await sleep(2500)
  const d = await cdp(dbg.webSocketDebuggerUrl)
  const dtext = await d.eval(`document.body.innerText`)
  check('diagnostics page shows live state', /Rabbit composers connected\s+1/.test(dtext) && /Network\s+online/.test(dtext), dtext.replace(/\s+/g, ' ').slice(0, 160))

  // ---- full chat: each finished reply names its model
  const fullPage = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/sidepanel.html`), 'PUT'); await sleep(2500)
  const fp = await cdp(fullPage.webSocketDebuggerUrl)
  // A panel opened as its own tab starts a new chat: send one there with real keystrokes.
  await fp.eval(`document.querySelector('textarea')?.focus()`)
  await fp.send('Input.insertText', {text:'label check'})
  for (const type of ['keyDown', 'keyUp']) await fp.send('Input.dispatchKeyEvent', {type, key:'Enter', code:'Enter', windowsVirtualKeyCode:13, ...type === 'keyDown' ? {text:'\r'} : {}})
  const shown = await fp.eval(`(async()=>{for(let i=0;i<60;i++){const el=document.querySelector('[data-role=reply-model]');if(el)return el.textContent;await new Promise(r=>setTimeout(r,250))}return 'none: '+document.body.innerText.replace(/\\s+/g,' ').slice(0,200)})()`)
  check('full chat labels the reply with the model that wrote it', shown === 'mock', shown)
  fp.close()

  // ---- circuit breaker: provider outage -> after 4 failed calls, further calls are refused without hitting the server
  mode = 'down'
  const panel = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/sidepanel.html`), 'PUT'); await sleep(1500)
  const sp = await cdp(panel.webSocketDebuggerUrl)
  await sp.eval(`(async()=>{window.ev=[];window.port=chrome.runtime.connect({name:'nb-panel'});port.onMessage.addListener(e=>ev.push(e));const t=(await chrome.tabs.query({})).find(t=>t.url.includes('127.0.0.1:${web}'));window.tid=t.id;port.postMessage({type:'subscribe',tabId:t.id,conversationId:null})})()`)
  const runOnce = async () => { const before = await sp.eval(`ev.filter(e=>e.type==='run_status'&&['failed','done'].includes(e.status)).length`); await sp.eval(`port.postMessage({type:'send',tabId:tid,conversationId:ev.findLast(e=>e.conversationId)?.conversationId??null,text:'again',attachments:[],context:[],mode:'ask',model:{providerId:'mock',model:'mock'},reasoning:'none'})`); for (let i = 0; i < 60; i++) { await sleep(500); if (await sp.eval(`ev.filter(e=>e.type==='run_status'&&['failed','done'].includes(e.status)).length`) > before) break } return sp.eval(`ev.filter(e=>e.type==='run_status').at(-1)?.reason??''`) }
  for (let i = 0; i < 4; i++) await runOnce()
  const callsBefore = calls
  const reason = await runOnce()
  check('breaker opens after repeated outages and stops calling the provider', calls === callsBefore && /paused/.test(reason), `server calls during 5th run: ${calls - callsBefore}; reason: ${reason.slice(0, 120)}`)
  const dtext2 = await d.eval(`(async()=>{await new Promise(r=>setTimeout(r,2200));return document.body.innerText})()`)
  check('diagnostics shows the open breaker', /Breaker: mock\s+open/.test(dtext2), (dtext2.match(/Breaker[^\n]*/) || [''])[0])

  // ---- no telemetry: with the old analytics settings switched on, nothing leaves for any host but the model server
  await sleep(1500)
  const logged = w.events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url)
  const wrapped = await w.eval(`self.__net`) ?? []
  const outside = [...new Set([...logged, ...wrapped])].filter(u => !/^(https?:\/\/127\.0\.0\.1[:/]|chrome-extension:|data:|blob:)/.test(u))
  check('no telemetry: the worker contacts no host but the model server', outside.length === 0, outside.length ? outside.join(' , ').slice(0, 200) : `${logged.length + wrapped.length} requests, all local`)
  const stored = await w.eval(`chrome.storage.local.get(null).then(all=>Object.keys(all).filter(k=>/analytics/i.test(k)))`)
  const settings = await w.eval(`chrome.storage.local.get('nb.settings').then(r=>r['nb.settings'])`)
  check('no telemetry: no analytics data is stored and both switches are off', stored.length === 0 && settings?.analyticsPing === false && settings?.analyticsStats === false,
    `stored keys: ${JSON.stringify(stored)}; ping ${settings?.analyticsPing}, stats ${settings?.analyticsStats}`)
} catch (error) {
  check('test harness', false, String(error?.stack || error).slice(0, 300))
} finally {
  proc.kill(); server.close(); await sleep(1500)
  for (const dir of [profile, downloads]) try { rmSync(dir, {recursive:true, force:true}) } catch {}
  const failed = results.filter(ok => !ok).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exit(failed ? 1 : 0)
}
