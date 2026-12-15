import './background.js'
import {ensureMuseRule} from './mini/muse-rule.js'

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'rabbit.openChat' || sender.id !== chrome.runtime.id || !sender.tab?.id) return
  const tabId = sender.tab.id
  // Open in the gesture handler, just as the upstream toolbar action does.
  const options = chrome.sidePanel.setOptions({tabId, path: 'sidepanel.html', enabled: true})
  const open = chrome.sidePanel.open({tabId})
  Promise.all([options, open]).then(() => respond({ok:true}), () => respond({ok:false}))
  return true
})

// Migrate any data written by v1.4.1 under `nr.*` back to `nb.*` so nothing is lost.
async function migrateSplitStorage() {
  const all = await chrome.storage.local.get(null)
  const patch = {}
  const remove = []
  for (const [k, v] of Object.entries(all)) {
    if (!k.startsWith('nr.')) continue
    const nbKey = 'nb.' + k.slice(3)
    const cur = all[nbKey]
    // The old key goes away only once its value has actually been carried over;
    // a value that could not be migrated stays where it is rather than vanishing.
    if (cur === undefined || (Array.isArray(cur) && cur.length === 0 && Array.isArray(v) && v.length > 0)) {
      patch[nbKey] = v
      remove.push(k)
    } else if (k === 'nr.settings' && v && typeof v === 'object' && cur && typeof cur === 'object') {
      patch[nbKey] = {...v, ...cur}
      remove.push(k)
    }
  }
  if (Object.keys(patch).length) await chrome.storage.local.set(patch)
  if (remove.length) await chrome.storage.local.remove(remove)
}
migrateSplitStorage().catch(console.warn)

// No telemetry (1.9.0): the analytics endpoint is gone from the build. Here, anything an older version stored for it
// is deleted and its two switches are kept off, including when a page from an older version writes them back.
const ANALYTICS_KEYS = ['nb.analytics', 'nb.analytics.counts', 'nb.analytics.queue']
async function purgeTelemetry() {
  const {'nb.settings':settings} = await chrome.storage.local.get('nb.settings')
  if (settings && typeof settings === 'object' && (settings.analyticsPing !== false || settings.analyticsStats !== false)) {
    await chrome.storage.local.set({'nb.settings':{...settings, analyticsPing:false, analyticsStats:false}})
  }
  const stored = Object.keys(await chrome.storage.local.get(ANALYTICS_KEYS))
  if (stored.length) await chrome.storage.local.remove(stored)
}
purgeTelemetry().catch(console.warn)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return
  const settings = changes['nb.settings']?.newValue
  if (ANALYTICS_KEYS.some(key => changes[key]?.newValue !== undefined) || (settings && (settings.analyticsPing || settings.analyticsStats))) {
    purgeTelemetry().catch(console.warn)
  }
})

// Refresh only the groups recorded as belonging to this extension.
async function refreshGroupNames() {
  const scope = (await chrome.storage.session.get('nb.scope'))['nb.scope']
  for (const group of Object.values(scope?.groups || {})) {
    const current = await chrome.tabGroups?.get(group.groupId).catch(() => null)
    if (current && /^(?:[●!] )?Nanobrowser(?: · |$)/.test(current.title || '')) {
      await chrome.tabGroups.update(group.groupId,{title:current.title.replace('Nanobrowser','WHITE RABBIT MINI')}).catch(() => {})
    }
  }
}
refreshGroupNames().catch(console.warn)

// ---- Muse (muse.ai) panel -------------------------------------------------
const MUSE_PAGE = 'mini/muse.html'
ensureMuseRule().catch(error => console.warn('muse rule', error))

async function openMuse() {
  const key = 'rabbit.museWindow'
  const known = (await chrome.storage.session.get(key))[key]
  if (Number.isInteger(known)) {
    const existing = await chrome.windows.get(known).catch(() => null)
    if (existing) return chrome.windows.update(known, {focused:true})
  }
  const current = await chrome.windows.getLastFocused().catch(() => null)
  const width = 440, height = Math.min(820, current?.height || 820)
  const left = current ? Math.max(0, current.left + current.width - width - 16) : undefined
  const top = current ? current.top + 60 : undefined
  const created = await chrome.windows.create({url: MUSE_PAGE, type:'popup', width, height, left, top, focused:true})
  await chrome.storage.session.set({[key]: created.id})
  return created
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message?.type !== 'rabbit.openMuse') return
  openMuse().then(() => respond({ok:true}), error => respond({ok:false, error:String(error?.message || error)}))
  return true
})

chrome.commands.onCommand.addListener(command => {
  if (command === 'open-muse') openMuse().catch(console.warn)
})

// Content scripts only reach pages loaded after install/reload. Put the rabbit
// straight onto tabs that were already open, so nobody has to refresh. Install only:
// on update the freshly loaded content scripts reach pages as they load, and
// re-injecting into every open tab would double the rabbit on pages already served.
chrome.runtime.onInstalled.addListener(async details => {
  if (details.reason !== 'install') return
  const tabs = await chrome.tabs.query({url:['http://*/*','https://*/*']}).catch(() => [])
  await Promise.all(tabs.map(tab => chrome.scripting.executeScript({target:{tabId:tab.id}, files:['mini/companion.js']}).catch(() => {})))
})

// Diagnostics page, opened from the rabbit's composer.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'rabbit.openDebug' || sender.id !== chrome.runtime.id) return
  chrome.tabs.create({url:chrome.runtime.getURL('mini/debug.html')}).then(() => respond({ok:true}), () => respond({ok:false}))
  return true
})
