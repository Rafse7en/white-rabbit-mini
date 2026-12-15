// Trim only automatically captured outlines in the model-facing copy.
// The conversation journal, user attachments and action receipts stay intact.
export function limitOutlines(entries, cap, clip) {
  if (!Number.isFinite(cap)) return entries
  return entries.map(entry => {
    if (entry.message?.role !== 'user') return entry
    // An entry from an older format may have no parts array; pass it through as-is.
    if (!Array.isArray(entry.message.parts)) return entry
    const parts = entry.message.parts.map(part =>
      part.attached?.kind === 'outline' && part.type === 'text' && part.text.length > cap
        ? {...part,text:clip(part.text,cap,'[Outline shortened. Request a fresh snapshot for more.]')}
        : part)
    return {...entry,message:{...entry.message,parts}}
  })
}

export class ContextBudget {
  outlineCap = Infinity
  replyCap = Infinity
  reportedWindow = Infinity

  tighten(message, requestedOutput) {
    const text = String(message || '')
    // Providers quote the request's own size too, e.g. llama.cpp: "request (5000 tokens) exceeds the
    // available context size (4096 tokens)". Only a number that follows the limit's name counts.
    const match = /(?:maximum context length(?: is| of)?|maximum number of tokens allowed|context window(?: is| of)?|n_ctx\w*|context (?:size|length)(?: of| is| limit)?)\s*[=:]?\s*\(?\s*(\d[\d,]{2,})/i.exec(text)
    const limit = Number((match?.[1] || '').replaceAll(',',''))
    if (limit > 0) this.reportedWindow = Math.min(limit,this.reportedWindow)
    const asked = Number.isFinite(requestedOutput) && requestedOutput > 0 ? requestedOutput : 1024
    const cap = Math.max(128,Math.floor(Math.min(asked,this.reportedWindow / 8) / 2))
    this.replyCap = Math.min(this.replyCap,cap)
    this.outlineCap = this.outlineCap > 512 ? 512 : 128
  }
}
