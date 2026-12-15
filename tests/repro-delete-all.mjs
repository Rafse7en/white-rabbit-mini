// Reproduction: settings "Delete everything" must remove nb.keys (API keys) via the nb.data channel.
//   node tests/repro-delete-all.mjs
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve, dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const ext = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const browser = process.env.BRAVE || join(process.env.HOME, 'workspace/tools/browsers/chrome/linux-158.0.8127.107/chrome-linux64/chrome')
const port = 9600 + Math.floor(Math.random() * 300)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

const profile = mkdtempSync(join(tmpdir(), 'wrm-del-'))
const proc = spawn(browser, [`--user-data-dir=${profile}`, `--load-extension=${ext}`, `--disable-extensions-except=${ext}`, `--remote-debugging-port=${port}`, '--headless=new', '--no-first-run', '--no-sandbox', '--disable-dev-shm-usage', '--window-size=1200,900', 'about:blank'], {stdio: 'ignore'})
const list = async (p, method = 'GET') => (await fetch(`http://127.0.0.1:${port}${p}`, {method})).json()
async function cdp(url) {
  const ws = new WebSocket(url); let id = 0; const pend = new Map(), events = []
  await new Promise((a, b) => { ws.onopen = a; ws.onerror = b })
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id) } else events.push(m) }
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({id: i, method, params})) })
  return {send, events, close: () => ws.close(), eval: async (expression, extra = {}) => { const r = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true, ...extra}); return r.result?.exceptionDetails ? 'EXC ' + (r.result.exceptionDetails.exception?.description ?? '').slice(0, 300) : r.result?.result?.value }}
}

try {
  let sw; for (let i = 0; i < 40 && !sw; i++) { try { sw = (await list('/json/list')).find(t => t.url.includes('mini-worker')) } catch {} if (!sw) await sleep(500) }
  check('service worker starts', !!sw)
  if (!sw) throw Error('extension did not load')
  const id = new URL(sw.url).host
  const opt = await list('/json/new?' + encodeURIComponent(`chrome-extension://${id}/options.html`), 'PUT'); await sleep(1500)
  const o = await cdp(opt.webSocketDebuggerUrl); await o.send('Runtime.enable')
  await o.eval(`chrome.storage.local.set({'nb.keys':{gem:'SECRET-KEY-123'},'nb.providers':[{id:'p',kind:'gemini',name:'Google Gemini',models:[]}],'nb.settings':{x:1}})`)
  const seeded = await o.eval(`chrome.storage.local.get('nb.keys').then(r=>JSON.stringify(r))`)
  check('seeded API key present', /SECRET-KEY-123/.test(seeded), seeded)
  const resp = await o.eval(`chrome.runtime.sendMessage({type:'nb.data',op:'delete-all'}).then(r=>'RESP '+JSON.stringify(r)).catch(e=>'ERR '+e.message)`)
  console.log('   sendMessage result:', resp)
  await sleep(1000)
  const after = await o.eval(`chrome.storage.local.get(null).then(r=>JSON.stringify(Object.keys(r)))`)
  check('delete-all removed nb.keys', !/nb\.keys/.test(after), `remaining keys: ${after}`)
  check('delete-all removed nb.providers', !/nb\.providers/.test(after), '')
} catch (error) {
  check('repro harness', false, String(error?.stack || error).slice(0, 300))
} finally {
  proc.kill(); await sleep(1000)
  try { rmSync(profile, {recursive: true, force: true}) } catch {}
  const failed = results.filter(ok => !ok).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exit(failed ? 1 : 0)
}
