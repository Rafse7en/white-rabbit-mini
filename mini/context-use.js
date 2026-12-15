// The last known context size of each conversation, for the meter beside Compact.
// Numbers only, kept for the browser session so a suspended worker does not lose them.
const KEY = 'rabbit.contextUse'
const MOST = 100
const known = new Map()
let loading

const area = () => globalThis.chrome?.storage?.session
const load = () => loading ??= (async () => {
  for (const [id, use] of Object.entries((await area()?.get(KEY))?.[KEY] ?? {})) if (!known.has(id)) known.set(id, use)
})().catch(() => {})

export function usage(used, window) {
  return {used:Math.max(0, Math.round(used) || 0), window:Math.max(0, Math.round(window) || 0)}
}

export async function rememberUse(id, {used, window}) {
  known.delete(id)
  known.set(id, {used, window})
  await load()
  while (known.size > MOST) known.delete(known.keys().next().value)
  await area()?.set({[KEY]:Object.fromEntries(known)}).catch(() => {})
}

export async function recallUse(id) {
  await load()
  return known.get(id) ?? null
}
