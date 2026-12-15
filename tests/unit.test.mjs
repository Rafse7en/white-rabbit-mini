// node --test tests/          (Node 20+; no packages needed)
import {test} from 'node:test'
import assert from 'node:assert/strict'

const {CircuitBreaker, isOutage, refusal} = await import('../mini/circuit-breaker.js')
const {createTabWatcher} = await import('../mini/tab-watcher.js')
const {createOfflineQueue} = await import('../mini/offline-queue.js')
const {RateGovernor, readRefusal, retryDelayMs} = await import('../mini/rate-governor.js')
const {slimTools} = await import('../mini/compact-tools.js')

// ---------------------------------------------------------------- circuit breaker
test('breaker: refuses while open, one trial when half-open, longer cooldown after a failed trial', () => {
  let t = 0
  const b = new CircuitBreaker({failThreshold:3, cooldownMs:1000, now:() => t})
  for (let i = 0; i < 2; i++) { assert.ok(b.allow()); b.failure('ECONNREFUSED') }
  assert.equal(b.state, 'closed')
  assert.ok(b.allow()); b.failure('ECONNREFUSED')
  assert.equal(b.state, 'open')
  assert.equal(b.allow(), false, 'open breaker must not let calls through')
  assert.equal(b.allow(), false)
  t = 999; assert.equal(b.allow(), false)
  t = 1000; assert.equal(b.state, 'half-open')
  assert.equal(b.allow(), true, 'one trial')
  assert.equal(b.allow(), false, 'only one trial at a time')
  b.failure('still down')
  assert.equal(b.state, 'open'); assert.equal(b.retryInMs(), 2000, 'cooldown doubles')
  t = 3000; assert.ok(b.allow()); b.success()
  assert.equal(b.state, 'closed'); assert.ok(b.allow()); assert.equal(b.failures, 0)
  const opened = new CircuitBreaker({failThreshold:1, cooldownMs:1000, now:() => 0})
  opened.failure('ECONNREFUSED')
  assert.equal(opened.state, 'open', 'one failure at threshold 1 opens the breaker')
  assert.match(refusal('m', opened), /paused/, 'an open breaker says calls are paused')
})
test('breaker: a stopped trial frees the slot; success resets the count; cooldown is capped', () => {
  let t = 0
  const b = new CircuitBreaker({failThreshold:1, cooldownMs:100, maxCooldownMs:250, now:() => t})
  b.failure(); t = 100
  assert.ok(b.allow()); b.release(); assert.ok(b.allow(), 'released trial can be retried')
  b.failure(); assert.equal(b.retryInMs(), 200)
  t = 300; b.allow(); b.failure(); assert.equal(b.retryInMs(), 250, 'capped')
})
test('breaker: only outages count', () => {
  assert.equal(isOutage({error:{network:true}}), true)
  assert.equal(isOutage({error:{status:503}}), true)
  assert.equal(isOutage({error:{status:408}}), true)
  assert.equal(isOutage({error:{status:400}}), false)
  assert.equal(isOutage({error:{status:429}}), false)
  assert.equal(isOutage({text:'ok'}), false)
})

// ---------------------------------------------------------------- tab watcher
function fakeTabs() {
  const make = () => { const fns = new Set(); return {addListener:f => fns.add(f), removeListener:f => fns.delete(f), fire:(...a) => [...fns].forEach(f => f(...a)), get count() { return fns.size }} }
  return {onUpdated:make(), onRemoved:make()}
}
test('watcher: reports navigation, load and close; listeners are shared and removed', () => {
  const tabs = fakeTabs(), w = createTabWatcher(tabs), seen = []
  const off1 = w.watch(7, (type, data) => seen.push(['a', type, data.url]))
  const off2 = w.watch(7, type => seen.push(['b', type]))
  const off3 = w.watch(8, type => seen.push(['c', type]))
  assert.equal(tabs.onUpdated.count, 1, 'one Chrome listener for all watches')
  tabs.onUpdated.fire(7, {url:'https://x/1'}, {url:'https://x/1', title:'X'})
  tabs.onUpdated.fire(7, {status:'complete'}, {url:'https://x/1', title:'X'})
  tabs.onUpdated.fire(7, {title:'only a title change'}, {url:'https://x/1', title:'Y'})
  tabs.onUpdated.fire(9, {url:'https://other'}, {})
  assert.deepEqual(seen, [['a','navigated','https://x/1'], ['b','navigated'], ['a','loaded','https://x/1'], ['b','loaded']])
  off1(); off1()
  tabs.onRemoved.fire(7)
  assert.deepEqual(seen.at(-1), ['b','closed'])
  off2(); off3()
  assert.equal(tabs.onUpdated.count, 0, 'no listeners left behind'); assert.equal(tabs.onRemoved.count, 0); assert.equal(w.size, 0)
})
test('watcher: 200 watch/unwatch cycles leave nothing behind', () => {
  const tabs = fakeTabs(), w = createTabWatcher(tabs)
  for (let i = 0; i < 200; i++) w.watch(i % 5, () => {})()
  assert.equal(w.size, 0); assert.equal(tabs.onUpdated.count, 0); assert.equal(w.listening, false)
})

// ---------------------------------------------------------------- offline queue
test('offline queue: holds while offline, sends in order when online, drops per owner', async () => {
  let up = false
  const listeners = new Set(), scope = {addEventListener:(t, f) => listeners.add(f), removeEventListener:(t, f) => listeners.delete(f)}
  const sent = [], q = createOfflineQueue({maxSize:3, pollMs:20, online:() => up, scope})
  assert.ok(q.enqueue(async () => sent.push(1), {owner:'A'}))
  assert.ok(q.enqueue(async () => sent.push(2), {owner:'B'}))
  assert.ok(q.enqueue(async () => sent.push(3), {owner:'A'}))
  assert.equal(q.enqueue(async () => sent.push(4)), false, 'full')
  q.drop('B'); assert.equal(q.count(), 2)
  await new Promise(r => setTimeout(r, 60)); assert.deepEqual(sent, [], 'nothing sent while offline')
  up = true; for (const f of listeners) f()
  await new Promise(r => setTimeout(r, 30))
  assert.deepEqual(sent, [1, 3]); assert.equal(q.count(), 0); assert.equal(q.waiting, false, 'timer stopped'); assert.equal(listeners.size, 0)
})
test('offline queue: polling alone recovers (no online event), and a failing item does not block the rest', async () => {
  let up = false; const sent = [], errors = []
  const q = createOfflineQueue({pollMs:15, online:() => up, scope:{}})
  q.enqueue(async () => { throw Error('boom') }, {onError:e => errors.push(e.message)})
  q.enqueue(async () => sent.push('ok'))
  setTimeout(() => { up = true }, 30)
  await new Promise(r => setTimeout(r, 120))
  assert.deepEqual(errors, ['boom']); assert.deepEqual(sent, ['ok']); assert.equal(q.waiting, false)
})

// ---------------------------------------------------------------- bridge (chat-engine) with a fake engine and fake chrome
function fakeChrome(providers) {
  const ev = () => { const fns = new Set(); return {addListener:f => fns.add(f), removeListener:f => fns.delete(f), fns} }
  return {runtime:{id:'me', onConnect:ev(), onMessage:ev(), getManifest:() => ({version:'test'}), getURL:p => 'chrome-extension://me/' + p},
    storage:{local:{get:async () => ({'nb.providers':providers})}}, tabs:{onUpdated:ev(), onRemoved:ev()}}
}
function fakePort(tabId = 7) {
  const out = [], msg = [], disc = []
  return {out, name:'rabbit-chat', sender:{id:'me', tab:{id:tabId}, frameId:0}, postMessage:m => out.push(m), disconnect() {},
    onMessage:{addListener:f => msg.push(f)}, onDisconnect:{addListener:f => disc.push(f)}, fire:m => msg.forEach(f => f(m)), close:() => disc.forEach(f => f())}
}
const tick = (ms = 10) => new Promise(r => setTimeout(r, ms))
async function bridge({online = true, providers = [{id:'cloud', kind:'openai', baseUrl:''}], providerId = 'cloud'} = {}) {
  globalThis.chrome = fakeChrome(providers)
  const {attachMini} = await import('../mini/chat-engine.js?' + Math.random())
  const calls = [], net = {up:online}
  const engine = {connections:new Set(), async handle(conn, m) {
    calls.push(m)
    if (m.type === 'subscribe') { conn.conversationId = 'c1'; conn.sink({type:'snapshot', status:'idle', conversation:{mode:'ask'}}) }
    if (m.type === 'export') conn.sink({type:'export', filename:'c1.md', markdown:'# hi'})
  }}
  const queue = createOfflineQueue({pollMs:10, online:() => net.up, scope:{}})
  attachMini(engine, async () => ({model:{providerId, model:'m'}, reasoning:'none'}), async () => ({}), {online:() => net.up, queue})
  return {engine, calls, net, queue, connect:p => { [...globalThis.chrome.runtime.onConnect.fns][0](p); return p }}
}
test('bridge: sends, exports, compacts; refuses foreign ports', async () => {
  const b = await bridge(), p = b.connect(fakePort()); await tick()
  p.fire({text:'  hello  '}); await tick()
  assert.equal(b.calls.find(c => c.type === 'send').text, 'hello')
  p.fire({action:'export'}); await tick()
  assert.deepEqual(p.out.find(m => m.export).export, {filename:'c1.md', markdown:'# hi'})
  p.fire({action:'compact'}); await tick()
  assert.ok(b.calls.some(c => c.type === 'compact'))
  const bad = fakePort(); bad.sender.id = 'evil'; let cut = false; bad.disconnect = () => { cut = true }; b.connect(bad); assert.ok(cut)
})
test('bridge: each reply carries the name of the model that wrote it', async () => {
  const b = await bridge(), p = b.connect(fakePort()); await tick()
  const conn = [...b.engine.connections][0]
  conn.sink({type:'snapshot', status:'idle', entries:[
    {kind:'assistant', text:'old', model:{providerId:'g', model:'gemma-4-31b'}},
    {kind:'assistant', text:'newer', model:{providerId:'g', model:'gemini-3.1-pro'}}]})
  assert.deepEqual([p.out.at(-1).text, p.out.at(-1).model], ['newer', 'gemini-3.1-pro'])
  conn.sink({type:'message_update', text:'stream'})
  assert.equal(p.out.at(-1).model, null, 'a reply still streaming has no model label yet')
  conn.sink({type:'message_end', entry:{kind:'assistant', text:'done', model:{providerId:'g', model:'gemma-4-31b'}}})
  assert.deepEqual([p.out.at(-1).text, p.out.at(-1).model], ['done', 'gemma-4-31b'])
  conn.sink({type:'message_end', entry:{kind:'notice', text:'Stopped.'}})
  assert.equal(p.out.at(-1).model, null, 'notices are not attributed to a model')
})
test('bridge: offline cloud message waits and then sends; closing the page drops it', async () => {
  const b = await bridge({online:false}), p = b.connect(fakePort()); await tick()
  p.fire({text:'later'}); await tick()
  assert.equal(b.calls.filter(c => c.type === 'send').length, 0)
  assert.match(p.out.at(-1).notice, /Offline/)
  b.net.up = true; await tick(60)
  assert.equal(b.calls.filter(c => c.type === 'send').length, 1)
  assert.match(p.out.at(-1).notice, /Back online/)
  b.net.up = false; p.fire({text:'never'}); await tick(); assert.equal(b.queue.count(), 1)
  p.close(); assert.equal(b.queue.count(), 0, 'dropped with its page')
})
test('bridge: offline but local model sends at once', async () => {
  const b = await bridge({online:false, providers:[{id:'lm', kind:'lmstudio', baseUrl:'http://127.0.0.1:1234'}], providerId:'lm'})
  const p = b.connect(fakePort()); await tick(); p.fire({text:'local'}); await tick()
  assert.equal(b.calls.filter(c => c.type === 'send').length, 1)
})
test('bridge: diagnostics answer extension pages only', async () => {
  const b = await bridge(); b.connect(fakePort()); await tick()
  const handler = [...globalThis.chrome.runtime.onMessage.fns][0]
  let answer; handler({type:'rabbit.diagnostics'}, {id:'me', tab:{id:3}, url:'chrome-extension://me/mini/debug.html'}, a => { answer = a })
  assert.equal(answer.rabbitPorts, 1); assert.equal(answer.online, true); assert.ok(!JSON.stringify(answer).includes('hello'))
  let fromPage; handler({type:'rabbit.diagnostics'}, {id:'me', tab:{id:1}, url:'https://evil.example/'}, a => { fromPage = a }); assert.equal(fromPage, undefined, 'a content script on a web page gets nothing')
})

// ---------------------------------------------------------------- rate governor (kept from 1.5–1.7)
test('governor: Gemini, OpenAI, Groq refusals', () => {
  const gem = JSON.stringify({error:{code:429, details:[{violations:[{quotaId:'GenerateContentPaidTierInputTokensPerModelPerMinute', quotaValue:'2000000'}]}, {retryDelay:'28.78s'}]}})
  assert.deepEqual(readRefusal(gem), {kind:'throttle', limit:2000000, requests:undefined, reason:'tokens', tooLarge:false})
  assert.equal(Math.round(retryDelayMs(gem)), 28780)
  assert.equal(readRefusal('on tokens per minute (TPM): Limit 12000, Used 9821, Requested 3071. Please try again in 4.46s.').limit, 12000)
  assert.equal(readRefusal('requests per day (RPD): Limit 1000').kind, 'daily')
  const g = new RateGovernor({now:() => 0, random:() => 0.5, sleep:async () => {}, store:() => undefined})
  const r = g.refused({modelName:'q'}, null, {status:413, text:'Request too large ... tokens per minute (TPM): Limit 6000, Requested 9000'}, {})
  assert.equal(r.overflow, true)
})

// ---------------------------------------------------------------- rate governor 1.9: honest waits, request limits, no over-compaction
function clockGovernor() {
  const clock = {t:0}, saved = {}
  const g = new RateGovernor({now:() => clock.t, random:() => 0, sleep:async ms => { clock.t += ms },
    store:() => ({get:async key => ({[key]:saved[key]}), set:async patch => Object.assign(saved, patch)})})
  return {g, clock, saved}
}
const GEM_TOKENS = JSON.stringify({error:{code:429, details:[{violations:[{quotaId:'GenerateContentInputTokensPerModelPerMinute-FreeTier', quotaValue:'250000'}]}, {retryDelay:'2s'}]}})
const GEM_REQUESTS = JSON.stringify({error:{code:429, details:[{violations:[{quotaId:'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue:'10'}]}, {retryDelay:'25s'}]}})

test('governor: reads request-per-minute quotas and says which quota was hit', () => {
  assert.deepEqual(readRefusal(GEM_REQUESTS), {kind:'throttle', limit:undefined, requests:10, reason:'requests', tooLarge:false})
  assert.deepEqual(readRefusal(GEM_TOKENS), {kind:'throttle', limit:250000, requests:undefined, reason:'tokens', tooLarge:false})
  const groq = readRefusal('Rate limit reached for model `x` on requests per minute (RPM): Limit 30, Used 30, Requested 1. Please try again in 2s.')
  assert.equal(groq.requests, 30); assert.equal(groq.reason, 'requests')
  assert.equal(readRefusal('Too Many Requests').reason, undefined)
})

test('governor: a wait after a request-quota refusal does not blame the learned token limit', async () => {
  const {g, clock} = clockGovernor(), spec = {kind:'gemini', modelName:'gemini-3.1'}
  let ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:GEM_TOKENS}, {})            // learns 250,000 tokens a minute
  clock.t += 5000
  ticket = await g.acquire(spec, 20000)
  assert.deepEqual(g.refused(spec, ticket, {status:429, text:GEM_REQUESTS}, {}), {retry:true})
  const shown = []
  await g.acquire(spec, 20000, null, m => shown.push(m))
  assert.equal(shown.length, 1)
  assert.match(shown[0], /10 requests a minute/)
  assert.doesNotMatch(shown[0], /250,000/)
})

test('governor: a refusal that names no quota says so instead of quoting an old limit', async () => {
  const {g, clock} = clockGovernor(), spec = {kind:'gemini', modelName:'m'}
  let ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:GEM_TOKENS}, {})
  clock.t += 5000
  ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:'Too Many Requests', headerDelay:10_000}, {})
  const shown = []
  await g.acquire(spec, 100, null, m => shown.push(m))
  assert.doesNotMatch(shown[0], /250,000/)
  assert.match(shown[0], /did not say which/)
})

test('governor: token pacing says it is pacing, not that the provider refused', async () => {
  const {g, clock} = clockGovernor(), spec = {kind:'gemini', modelName:'gemma'}
  let ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:GEM_TOKENS.replace('250000', '16000'), headerDelay:1}, {})
  clock.t += 1000
  const shown = []
  for (let i = 0; i < 3; i++) { await g.acquire(spec, 6844, null, m => shown.push(m)); clock.t += 8000 }
  assert.equal(shown.length, 1)
  assert.match(shown[0], /16,000 input tokens a minute/)
  assert.doesNotMatch(shown[0], /refused/)
})

test('governor: a learned request limit paces calls before the provider refuses again', async () => {
  const {g, clock, saved} = clockGovernor(), spec = {kind:'gemini', modelName:'gemini-3.1'}
  let ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:GEM_REQUESTS.replace('25s', '1s')}, {})
  clock.t += 2000
  const starts = []
  for (let i = 0; i < 10; i++) { const t = await g.acquire(spec, 1000); starts.push(t.startedAt) }
  // 90% of 10 a minute = 9 calls in any rolling minute
  assert.ok(starts[9] - starts[0] >= 60_000, `10th call started ${starts[9] - starts[0]} ms after the 1st`)
  assert.equal(saved['rabbit.rateLimits'][g.key(spec)].requests, 10, 'request limit is remembered')
  const g2 = new RateGovernor({now:() => clock.t, store:() => ({get:async k => ({[k]:saved[k]}), set:async () => {}})})
  await g2.load(); assert.equal(g2.requestLimitOf(spec), 10, 'and reloaded after a restart')
})

test('governor: a 250k token limit does not squeeze a 1M-token conversation to 25k', async () => {
  const {g} = clockGovernor(), spec = {kind:'gemini', modelName:'gemini-3.1'}
  const ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:GEM_TOKENS}, {})
  assert.ok(g.softCap(spec, 8000) >= 115_000, `softCap ${g.softCap(spec, 8000)}`)
  assert.ok(g.softCap(spec, 8000) <= 250_000 * 0.8, 'still leaves one request under the limit')
})

test('governor: history trimmed to softCap runs two steps a minute, even with a large fixed part', async () => {
  const {g, clock} = clockGovernor(), spec = {kind:'anthropic', modelName:'m'}
  const ticket = await g.acquire(spec, 100)
  g.refused(spec, ticket, {status:429, text:'rate limit of 8,000 input tokens per minute', headerDelay:1}, {})
  const cap = Math.floor(g.softCap(spec, 2500))
  assert.ok(cap >= 3500, `softCap ${cap} wastes the budget`)
  clock.t += 120_000
  const start = clock.t
  for (let i = 0; i < 2; i++) { await g.acquire(spec, cap); clock.t += 2000 }
  assert.ok(clock.t - start < 10_000, `two capped steps took ${clock.t - start} ms`)
})

// ---------------------------------------------------------------- slim tools keep required arguments
test('slim tools: required arguments survive, scroll keeps its top/bottom choice', () => {
  const tools = [{name:'scroll', parameters:{type:'object', properties:{to:{anyOf:[{type:'string', enum:['top','bottom']}, {anyOf:[{type:'object', properties:{ref:{type:'string'}}}, {type:'object', properties:{role:{type:'string'}}}]}]}, intent:{type:'string'}}, required:['to']}}]
  const slim = slimTools(tools, 8192)
  assert.ok(slim[0].parameters.properties.to.anyOf.some(o => o.enum), 'top/bottom kept')
  assert.equal(slim[0].parameters.properties.intent, undefined)
  assert.deepEqual(slimTools(slim, 8192), slim, 'idempotent')
})

// ---------------------------------------------------------------- clear cache keeps keys, settings and chats
test('clear cache: removes hidden state, keeps keys, settings, chat history and the theme', async () => {
  const {clearCache} = await import('../mini/clear-cache.js')
  const keep = {'nb.keys':1, 'nb.providers':1, 'nb.settings':1, 'nb.siteRules':1, 'nb.analytics':1, 'nb.rating':1,
    'nb.rating.answer':1, 'nb.whatsNew':1, 'nb.upgrade':1, rabbitVisible:1,
    chat_sessions_meta:1, chat_messages_abc:1, chat_agent_step_abc:1}
  const drop = {'rabbit.rateLimits':1, 'rabbit.contextUse':1, 'rabbit.diagnostics':1, 'rabbit.museWindow':1,
    rabbitPosition:1, 'nb.analytics.counts':1, 'nb.analytics.queue':1, 'testPanel.urlPolicy':1, 'something.unknown':1}
  const area = data => ({data, get:async () => ({...data}), remove:async keys => { for (const k of [].concat(keys)) delete data[k] },
    clear:async () => { for (const k in data) delete data[k] }})
  const local = area({...keep, ...drop}), session = area({'nb.scope':1, x:2})
  const ls = new Map([['nb.theme', 'dark'], ['museSeen', '1'], ['junk', 'x']])
  const localStorage = {get length() { return ls.size }, key:i => [...ls.keys()][i] ?? null, removeItem:k => ls.delete(k)}
  let reloaded = false
  const removed = await clearCache({local, session, localStorage, reload:() => { reloaded = true }})
  assert.deepEqual(Object.keys(local.data).sort(), Object.keys(keep).sort())
  assert.deepEqual(session.data, {})
  assert.deepEqual([...ls.keys()].sort(), ['museSeen', 'nb.theme'])
  assert.deepEqual(removed.sort(), Object.keys(drop).sort())
  assert.ok(reloaded, 'restarts the extension so in-memory state goes too')
})

// ---------------------------------------------------------------- old tool results are shortened before each step
test('prune history: keeps the newest tool results whole, shortens older ones, leaves calls and input alone', async () => {
  const {pruneHistory, savedTokens} = await import('../mini/prune-history.js')
  const page = n => `snapshot ${n} ` + 'x'.repeat(8000)
  const messages = [{role:'user', content:'goal'}]
  for (let n = 1; n <= 10; n++) {
    messages.push({role:'assistant', content:[{type:'tool-call', toolCallId:`c${n}`, toolName:'read', input:{n}, providerOptions:{google:{thoughtSignature:'s'}}}]})
    messages.push({role:'tool', content:[{type:'tool-result', toolCallId:`c${n}`, toolName:'read', output:{type:'text', value:page(n)}}]})
  }
  messages.push({role:'tool', content:[{type:'tool-result', toolCallId:'e', toolName:'click', output:{type:'error-text', value:'short error'}}]})
  const before = JSON.stringify(messages)
  const out = pruneHistory(messages)
  assert.equal(JSON.stringify(messages), before, 'input not mutated')
  const results = out.filter(m => m.role === 'tool').flatMap(m => m.content)
  assert.equal(results.length, 11)
  for (const r of results.slice(0, 7)) assert.ok(r.output.value.length < 600, `old result kept ${r.output.value.length} chars`)
  assert.match(results[0].output.value, /^snapshot 1 /, 'old result keeps its start')
  assert.match(results[0].output.value, /shortened/)
  assert.equal(results[7].output.value, page(8)); assert.equal(results[9].output.value, page(10))
  assert.equal(results[10].output.value, 'short error')
  assert.deepEqual(out.filter(m => m.role === 'assistant'), messages.filter(m => m.role === 'assistant'), 'tool calls untouched')
  assert.ok(savedTokens(messages, out) > 7 * 1900, `saved ${savedTokens(messages, out)}`)
})
