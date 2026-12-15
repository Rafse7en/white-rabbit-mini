// Tells listeners when a tab navigates, finishes loading or closes.
// Event-driven (chrome.tabs.onUpdated / onRemoved): no polling, so nothing to leak.
// One pair of Chrome listeners is shared by every watch and removed when the last watch ends.
export function createTabWatcher(tabs = globalThis.chrome?.tabs) {
  const watches = new Map()   // tabId -> Set(callback)
  let listening = false

  const notify = (tabId, type, data) => {
    for (const callback of [...(watches.get(tabId) ?? [])]) {
      try { callback(type, data) } catch (error) { console.warn('[tab-watcher]', error) }
    }
  }
  const onUpdated = (tabId, change, tab) => {
    if (!watches.has(tabId)) return
    if (change.url) notify(tabId, 'navigated', {url:change.url, title:tab?.title ?? ''})
    if (change.status === 'complete') notify(tabId, 'loaded', {url:tab?.url ?? '', title:tab?.title ?? ''})
  }
  const onRemoved = tabId => {
    if (!watches.has(tabId)) return
    notify(tabId, 'closed', {})
    watches.delete(tabId)
    sync()
  }
  function sync() {
    const want = watches.size > 0
    if (want === listening || !tabs) return
    listening = want
    if (want) { tabs.onUpdated.addListener(onUpdated); tabs.onRemoved.addListener(onRemoved) }
    else { tabs.onUpdated.removeListener(onUpdated); tabs.onRemoved.removeListener(onRemoved) }
  }

  return {
    // Returns an unwatch function; calling it more than once is harmless.
    watch(tabId, callback) {
      if (!Number.isInteger(tabId) || typeof callback !== 'function') return () => {}
      if (!watches.has(tabId)) watches.set(tabId, new Set())
      watches.get(tabId).add(callback)
      sync()
      let active = true
      return () => {
        if (!active) return
        active = false
        const set = watches.get(tabId)
        set?.delete(callback)
        if (set && !set.size) watches.delete(tabId)
        sync()
      }
    },
    get size() { return watches.size },
    get listening() { return listening }
  }
}
