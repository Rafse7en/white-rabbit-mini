// Every agent step re-sends the whole history, and each tool result (a page snapshot) can be 8,000
// characters. Old snapshots describe pages the agent has already moved past, yet they are paid for again
// on every step: input tokens per minute grow with steps × history. This keeps the newest results whole
// and shortens older ones to their start. Tool calls, the model's own text and the user's messages are
// never touched, so the model still knows everything it did. The stored conversation is unchanged.
import {estimateTokens} from './rate-governor.js'

const KEEP_WHOLE = 3      // newest tool results sent in full
const HEAD = 300          // characters kept from an older one
const NOTE = '\n… [older result shortened to save tokens; call the tool again if you need it]'

export function pruneHistory(messages, keep = KEEP_WHOLE) {
  if (!Array.isArray(messages)) return messages
  let seen = 0
  const out = messages.slice()
  for (let m = out.length - 1; m >= 0; m--) {
    const message = out[m]
    if (message?.role !== 'tool' || !Array.isArray(message.content)) continue
    let changed = false
    const content = message.content.slice()
    for (let p = content.length - 1; p >= 0; p--) {
      const part = content[p]
      if (part?.type !== 'tool-result') continue
      const value = part.output?.value
      if (typeof value !== 'string' || value.length <= HEAD + NOTE.length) continue   // short ones cost little
      if (++seen <= keep) continue
      content[p] = {...part, output:{...part.output, value:value.slice(0, HEAD) + NOTE}}
      changed = true
    }
    if (changed) out[m] = {...message, content}
  }
  return out
}

// How many tokens pruning took off, for the rate governor's estimate.
export function savedTokens(before, after) {
  return before === after ? 0 : Math.max(0, estimateTokens({messages:before}) - estimateTokens({messages:after}))
}
