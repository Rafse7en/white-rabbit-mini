// Reproduction: provider "List models" must populate the model-name datalist on the settings page.
//   node tests/repro-dropdown.mjs
// Exit 0 only if every provider's datalist ends up with the mock models as <option> children.
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join, resolve, dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const ext = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const browser = process.env.BRAVE || join(process.env.HOME, 'workspace/tools/browsers/chrome/linux-158.0.8127.107/chrome-linux64/chrome')
const port = 9600 + Math.floor(Math.random() * 300), web = port + 1000
const sleep = ms => new Promise(r => setTimeout(r, ms))
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`) }

const MODELS = ['alpha-1', 'beta-2', 'gamma-3']
const server = createServer((req, res) => {
  if (req.url.startsWith('/v1/models')) { res.writeHead(200, {'content-type': 'application/json'}); return res.end(JSON.stringify({data: MODELS.map(id => ({id}))})) }
  res.writeHead(404); res.end()
}).listen(web, '127.0.0.1')

const profile = mkdtempSync(join(tmpdir(), 'wrm-repro-'))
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
  await o.eval(`chrome.storage.local.set({'nb.providers':[
    {id:'lm',kind:'lmstudio',name:'LM Studio',baseUrl:'http://127.0.0.1:${web}/v1',models:[]},
    {id:'oc',kind:'openai-compatible',name:'Cloud Mock',baseUrl:'http://127.0.0.1:${web}/v1',models:[]}
  ]})`)
  await o.eval(`location.reload()`); await sleep(2500)
  // open the Providers section if the settings app has one
  await o.eval(`[...document.querySelectorAll('button,a,[role=tab]')].find(e=>/^providers$/i.test(e.textContent.trim()))?.click()`); await sleep(800)

  for (const pid of ['lm', 'oc']) {
    const before = await o.eval(`(()=>{const w=[...document.querySelectorAll('.wr-model-wrap')].find(x=>x.closest('li')?.querySelector('datalist#models-${pid}')||x.closest('li')?.innerText.includes('${pid}'==='lm'?'LM Studio':'Cloud Mock'));return w?0:-1})()`)
    // click this provider's "List models" button (same <li> as its model input)
    const clicked = await o.eval(`(()=>{const inp=[...document.querySelectorAll('.wr-model-wrap input')].find(x=>x.closest('li')?.innerText.includes('${pid}'==='lm'?'LM Studio':'Cloud Mock'));const li=inp?.closest('li');const b=li&&[...li.querySelectorAll('button')].find(x=>/list models/i.test(x.textContent));b?.click();return !!b})()`)
    check(`provider ${pid}: List models button found and clicked`, clicked)
    await sleep(1500)
    const list = await o.eval(`(()=>{const inp=[...document.querySelectorAll('.wr-model-wrap input')].find(x=>x.closest('li')?.innerText.includes('${pid}'==='lm'?'LM Studio':'Cloud Mock'));const wrap=inp?.closest('.wr-model-wrap');const items=wrap?[...wrap.querySelectorAll('.wr-model-item')].map(d=>d.textContent):[];return {items, datalist: !!inp?.closest('li')?.querySelector('datalist')}})()`)
    check(`provider ${pid}: custom dropdown lists the models`, !!list && list.items.length === MODELS.length && MODELS.every(m=>list.items.includes(m)), JSON.stringify(list))
    check(`provider ${pid}: native datalist is gone`, !!list && !list.datalist, '')
    await o.eval(`(()=>{const inp=[...document.querySelectorAll('.wr-model-wrap input')].find(x=>x.closest('li')?.innerText.includes('${pid}'==='lm'?'LM Studio':'Cloud Mock'));const item=inp?.closest('.wr-model-wrap')?.querySelector('.wr-model-item');item?.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));return true})()`); await sleep(500)
    const filled = await o.eval(`(()=>{const inp=[...document.querySelectorAll('.wr-model-wrap input')].find(x=>x.closest('li')?.innerText.includes('${pid}'==='lm'?'LM Studio':'Cloud Mock'));return inp?.value ?? ''})()`)
    check(`provider ${pid}: choosing a suggestion fills the input`, filled === MODELS[0], `input value: ${filled}`)
    const status = await o.eval(`(()=>{const inp=[...document.querySelectorAll('.wr-model-wrap input')].find(x=>x.closest('li')?.innerText.includes('${pid}'==='lm'?'LM Studio':'Cloud Mock'));return inp?.closest('li')?.innerText.replace(/\\s+/g,' ').slice(0,200) ?? ''})()`)
    console.log(`   status text: ${status}`)
  }
  // flip-up behavior: field near the viewport bottom must open the list upward
  await o.send('Emulation.setDeviceMetricsOverride', {width: 900, height: 420, deviceScaleFactor: 1, mobile: false})
  await sleep(300)
  const flipped = await o.eval(`(()=>{const inp=[...document.querySelectorAll('.wr-model-wrap input')].find(x=>x.closest('li')?.innerText.includes('LM Studio'));inp?.scrollIntoView({block:'end'});inp?.focus();inp?.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));const w=inp?.closest('.wr-model-wrap');const list=w?.querySelector('.wr-model-list');const lr=list?.getBoundingClientRect();const ir=inp?.getBoundingClientRect();return {up: !!w?.classList.contains('wr-up'), listAboveInput: !!lr && !!ir && lr.bottom <= ir.top + 2, cssRule: [...document.querySelectorAll('style')].some(s=>s.textContent.includes('.wr-up')), focused: document.activeElement===inp, bottom: ir?.bottom, ih: window.innerHeight}})()`)
  check('flip-up: wr-up class applied near viewport bottom', !!flipped && flipped.up === true, JSON.stringify(flipped))
  check('flip-up: list renders above the field', !!flipped && flipped.listAboveInput === true, JSON.stringify(flipped))
  check('flip-up: CSS rule present', !!flipped && flipped.cssRule === true, '')
  await o.send('Emulation.clearDeviceMetricsOverride', {})
  const thrown = o.events.filter(e => e.method === 'Runtime.exceptionThrown')
  check('no uncaught errors on the settings page', !thrown.length, thrown.map(e => e.params.exceptionDetails.exception?.description?.split('\n')[0]).join(' | '))
} catch (error) {
  check('repro harness', false, String(error?.stack || error).slice(0, 300))
} finally {
  proc.kill(); server.close(); await sleep(1000)
  try { rmSync(profile, {recursive: true, force: true}) } catch {}
  const failed = results.filter(ok => !ok).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exit(failed ? 1 : 0)
}
