// Holds messages typed while the browser is offline and sends them when it is back.
// Service-worker safe: reads navigator.onLine (available to workers), listens for the
// worker's own online event where the browser fires one, and otherwise re-checks every few
// seconds, but only while something is waiting. The periodic extension call keeps Chrome
// from suspending the worker while messages are queued.
export function isOnline(nav = globalThis.navigator) {
  return nav?.onLine !== false
}

export function createOfflineQueue({maxSize = 20, pollMs = 5000, runTimeoutMs = 30_000, online = () => isOnline(), scope = globalThis, onDrain} = {}) {
  const items = []
  let timer = null
  let draining = false

  const stop = () => {
    if (timer !== null) clearInterval(timer)
    timer = null
    scope.removeEventListener?.('online', check)
  }
  // One stuck send must not wedge everything queued behind it: a run that does not
  // settle in time fails that item alone, through its own error path.
  const runItem = item => new Promise((resolve, reject) => {
    const limit = setTimeout(() => reject(Error(`Queued message did not send within ${runTimeoutMs / 1000} s`)), runTimeoutMs)
    Promise.resolve().then(() => item.run()).then(
      () => { clearTimeout(limit); resolve() },
      error => { clearTimeout(limit); reject(error) })
  })
  async function drain() {
    if (draining) return
    draining = true
    stop()
    try {
      while (items.length && online()) {
        const item = items.shift()
        try { await runItem(item) } catch (error) { item.onError?.(error) }
      }
      onDrain?.(items.length)
    } finally {
      draining = false
      if (items.length) start()
    }
  }
  function check() { if (online()) drain() }
  function start() {
    if (timer !== null) return
    scope.addEventListener?.('online', check)
    timer = setInterval(() => {
      try { globalThis.chrome?.runtime?.getPlatformInfo?.(() => void globalThis.chrome.runtime.lastError) } catch {}
      check()
    }, pollMs)
  }

  return {
    // false when full. `owner` lets a closed tab or panel drop only its own messages.
    enqueue(run, {owner, onError} = {}) {
      if (items.length >= maxSize) return false
      items.push({run, owner, onError})
      start()
      return true
    },
    drop(owner) {
      for (let i = items.length - 1; i >= 0; i--) if (items[i].owner === owner) items.splice(i, 1)
      if (!items.length) stop()
    },
    count(owner) { return owner === undefined ? items.length : items.filter(item => item.owner === owner).length },
    drain,
    get waiting() { return timer !== null }
  }
}
