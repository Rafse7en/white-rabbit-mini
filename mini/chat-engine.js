// Bridge between the rabbit's composer (content script) and the agent engine.
// Runs in the MV3 service worker: no document, no window. Everything the user should see
// goes back over the port and is shown by the composer.
import {createOfflineQueue, isOnline} from './offline-queue.js'
import {createTabWatcher} from './tab-watcher.js'
import {breakerSnapshots} from './circuit-breaker.js'

const MAX_TEXT = 20000
const ACTIVE = new Set(['running','awaiting_user'])
// Engine commands the companion may issue, mapped to the run states in which they make sense.
const ACTIONS = {stop: ACTIVE, continue: new Set(['capped']), resume: new Set(['interrupted'])}

const LOCAL_KINDS = new Set(['ollama','lmstudio'])
// Local model servers keep working without internet, so their messages are never held back.
export function isLocalProvider(provider) {
  if (!provider) return false
  if (LOCAL_KINDS.has(provider.kind)) return true
  try {
    const host = new URL(provider.baseUrl ?? '').hostname.replace(/^\[|\]$/g,'')
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' ||
      /^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  } catch { return false }
}
async function providerOf(pair) {
  const id = pair?.model?.providerId
  if (!id) return null
  const providers = (await chrome.storage.local.get('nb.providers'))['nb.providers'] ?? []
  return providers.find(provider => provider.id === id) ?? null
}

// attachMini can run more than once in a worker's life (an engine restart, say). The
// diagnostics listener is registered once, at module level, and reads whichever
// attachment is current, so a second attach never double-registers it.
let diagnosticsSource = null
let diagnosticsListenerReady = false
function ensureDiagnosticsListener() {
  if (diagnosticsListenerReady) return
  diagnosticsListenerReady = true
  // Diagnostics for mini/debug.html. Read-only numbers; no conversation text, no keys.
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    // Only the diagnostics page itself may ask (content scripts share the extension id, so check the page URL).
    if (message?.type !== 'rabbit.diagnostics' || sender.id !== chrome.runtime.id ||
        !String(sender.url ?? '').startsWith(chrome.runtime.getURL('mini/debug.html'))) return
    const source = diagnosticsSource
    if (!source) return
    respond({
      version: chrome.runtime.getManifest().version,
      online: source.online(),
      rabbitPorts: source.ports.size,
      engineConnections: source.engine.connections?.size ?? 0,
      queuedOffline: source.queue.count(),
      watchedTabs: source.watcher.size,
      breakers: breakerSnapshots()
    })
  })
}

export function attachMini(engine, resolveModel, settings, deps = {}) {
  const online = deps.online ?? (() => isOnline())
  const queue = deps.queue ?? createOfflineQueue({online})
  const watcher = deps.watcher ?? createTabWatcher()
  const ports = new Set()

  diagnosticsSource = {engine, queue, watcher, ports, online}
  ensureDiagnosticsListener()

  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== 'rabbit-chat') return
    const tabId = port.sender?.tab?.id
    if (port.sender?.id !== chrome.runtime.id || !Number.isInteger(tabId) || port.sender.frameId !== 0) {
      port.disconnect()
      return
    }
    let connected = true
    let mode
    let status = 'idle'
    const send = data => {
      if (!connected) return
      try { port.postMessage(data) } catch { connected = false }
    }
    const notice = text => send({notice:text})
    const reply = entry => entry && ['assistant','notice'].includes(entry.kind) && entry.text
    // The model that wrote a reply, as recorded on the entry; notices and streaming text have none.
    const modelOf = entry => entry?.kind === 'assistant' && typeof entry.model?.model === 'string' && entry.model.model || null
    const connection = {tabId:null, conversationId:null, sink(event) {
      try {
        switch (event?.type) {
          case 'snapshot': {
            mode = event.conversation?.mode
            if (event.status) status = event.status
            const entries = Array.isArray(event.entries) ? event.entries : []
            const last = event.streaming?.text ? null : entries.findLast(reply)
            send({state:status, text:event.streaming?.text || last?.text || '', model:modelOf(last), ready:true, context:event.contextUse ?? null})
            break
          }
          case 'conversation': mode = event.conversation?.mode; break
          case 'message_update': send({text:event.text ?? '', model:null}); break
          case 'message_end': if (reply(event.entry)) send({text:event.entry.text, model:modelOf(event.entry)}); break
          case 'run_status': if (event.status) {status = event.status;send({state:status})} break
          case 'context_usage': send({context:{used:event.used, window:event.window}}); break
          case 'export': send({export:{filename:String(event.filename || 'conversation.md'), markdown:String(event.markdown ?? '')}}); break
          case 'error': send({error:String(event.message || 'Something went wrong.')}); break
        }
      } catch (error) { console.warn('rabbit sink', error) }
    }}
    engine.connections.add(connection)
    ports.add(port)
    // A closed tab takes its unsent messages with it.
    const unwatch = watcher.watch(tabId, type => { if (type === 'closed') queue.drop(port) })
    port.onDisconnect.addListener(() => {
      connected = false
      ports.delete(port)
      engine.connections.delete(connection)
      unwatch()
      if (queue.count(port)) queue.drop(port)
      try { connection.unsubscribe?.() } catch {}
    })
    const fail = error => send({error:error?.message || String(error)})
    let chain = engine.handle(connection,{type:'subscribe',tabId,conversationId:null}).catch(fail)

    const deliver = async text => {
      const conversationId = connection.conversationId
      const pair = await resolveModel(conversationId)
      if (!pair) throw Error('Choose a model in Settings → Providers, then send again.')
      const currentMode = mode || (await settings())?.defaultMode || 'ask'
      if (connected) await engine.handle(connection,{type:'send',tabId,conversationId,
        text,attachments:[],context:[],mode:currentMode,...pair})
    }

    port.onMessage.addListener(message => {
      if (!message || typeof message !== 'object') return
      if (typeof message.action === 'string') {
        const conversationId = connection.conversationId
        // Compacting is safe in any state: a running task does it before its next step.
        if (message.action === 'compact') {
          if (conversationId) engine.handle(connection,{type:'compact',conversationId}).catch(fail)
          return
        }
        // The engine writes the transcript as Markdown and answers through the sink ('export').
        if (message.action === 'export') {
          if (conversationId) engine.handle(connection,{type:'export',conversationId}).catch(fail)
          else notice('Nothing to export yet.')
          return
        }
        const allowed = Object.hasOwn(ACTIONS,message.action) && ACTIONS[message.action]
        if (!allowed) return
        // Stop must not wait behind a queued send, so it bypasses the chain.
        if (!conversationId || !allowed.has(status)) return send({state:status})
        engine.handle(connection,{type:message.action,conversationId}).catch(fail)
        return
      }
      if (typeof message.text !== 'string') return
      const text = message.text.trim().slice(0,MAX_TEXT)
      if (!text) return
      if (ACTIVE.has(status)) return send({error:'Still working on the last task. Stop it first, or use Full chat to queue.'})
      chain = chain.then(async () => {
        if (!online()) {
          const provider = await providerOf(await resolveModel(connection.conversationId))
          if (!isLocalProvider(provider)) {
            const queued = queue.enqueue(() => deliver(text).then(() => notice('Back online: message sent.')), {owner:port, onError:fail})
            notice(queued ? 'Offline: your message will send when the connection is back (keep this page open).' : 'Offline and too many messages are waiting. Try again when you are back online.')
            return
          }
        }
        await deliver(text)
      }).catch(fail)
    })
  })
}
