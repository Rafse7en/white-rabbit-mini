// "Clear cache" in settings: a reset for when something is acting up.
// Keeps API keys, providers, settings, site rules, user choices and chat history. Removes everything else
// in extension storage (learned rate limits, context-use stats, diagnostics, tab/session state, positions,
// test-panel state, anything unknown), then restarts the extension so in-memory state is dropped too.
// Chats, their files and shortcuts in IndexedDB are not touched.
const KEEP = new Set([
  'nb.keys', 'nb.providers', 'nb.settings', 'nb.siteRules',
  'nb.analytics', 'nb.rating', 'nb.rating.answer', 'nb.whatsNew', 'nb.upgrade',   // choices already made
  'rabbitVisible',
])
const isChat = key => key === 'chat_sessions_meta' || key.startsWith('chat_messages_') || key.startsWith('chat_agent_step_')
const KEEP_PAGE = new Set(['nb.theme', 'museSeen'])   // page localStorage

export const keeps = key => KEEP.has(key) || isChat(key)

// Returns the storage.local keys it removed.
export async function clearCache({
  local = chrome.storage.local,
  session = chrome.storage.session,
  localStorage = globalThis.localStorage,
  reload = () => chrome.runtime.reload(),
} = {}) {
  const removed = Object.keys(await local.get(null)).filter(key => !keeps(key))
  if (removed.length) await local.remove(removed)
  await session?.clear()
  if (localStorage) {
    const page = []
    for (let i = 0; i < localStorage.length; i++) page.push(localStorage.key(i))
    for (const key of page) if (key != null && !KEEP_PAGE.has(key)) localStorage.removeItem(key)
  }
  reload()
  return removed
}
