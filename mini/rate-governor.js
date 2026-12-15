// Keeps model calls under a provider's per-minute limits.
//  - Reads the wait a provider asks for, including Gemini's, which is only in the error body.
//  - Learns the input-token and request limits from the refusal and paces later calls over a rolling minute.
//  - Tells the user the real reason for a wait: its own pacing, or the quota the provider named.
//  - Shares one queue per model, so parallel conversations do not collide.
// Nothing happens for a model that has never refused a call, so local models are unaffected.
const WINDOW_MS = 60_000
// Fill at most this much of a known limit. Providers refill continuously, so a rolling minute is already
// strict; the 5% covers the chars/4 estimate a request is paced on before the provider's count replaces it.
const SAFETY = 0.95
const MAX_WAIT_MS = 120_000             // a longer wait is reported, not slept through
const MAX_TOTAL_WAIT_MS = 300_000       // per model call
const MAX_REFUSALS = 6                  // per model call
const LIMIT_TTL_MS = 7 * 86_400_000     // relearn now and then: tiers change
const STORE_KEY = 'rabbit.rateLimits'

const number = text => Number(String(text).replaceAll(/[,_]/g, ''))

// "28.78s", "850ms", "1m2.5s", "2m", "20 seconds" -> milliseconds
export function durationMs(text) {
  const match = /^\s*(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?(?!s))?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?)?\s*(?:(\d+(?:\.\d+)?)\s*ms)?\s*$/i.exec(text ?? '')
  if (!match || !match.slice(1).some(Boolean)) return
  const [hours = 0, minutes = 0, seconds = 0, millis = 0] = match.slice(1).map(part => part ? Number(part) : 0)
  return hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + millis
}

export function retryDelayMs(text) {
  const body = String(text ?? '')
  const info = /"retryDelay"\s*:\s*"([^"]+)"/i.exec(body)
  const phrase = /(?:retry|try again) (?:in|after) ((?:\d+(?:\.\d+)?\s*(?:ms|hours?|h|minutes?|min|m|seconds?|sec|s)\s*)+)/i.exec(body)
  return durationMs(info?.[1]) ?? durationMs(phrase?.[1])
}

// What a 429 says: a per-minute throttle, or something waiting a minute cannot fix.
export function readRefusal(text) {
  const body = String(text ?? '')
  const quotaIds = [...body.matchAll(/"quotaId"\s*:\s*"([^"]+)"/g)].map(match => match[1])
  if (quotaIds.some(id => /PerDay/i.test(id)) || /requests per day|tokens per day|\((?:RPD|TPD)\)/i.test(body)) return {kind:'daily'}
  if (/insufficient_quota|billing_hard_limit|credit balance is too low/i.test(body)) return {kind:'billing'}
  if (/"quotaValue"\s*:\s*"0"/.test(body) || /\blimit: 0\b/.test(body)) return {kind:'unavailable'}
  let limit
  // Gemini: each violation pairs a quotaId with its value. Only token quotas count here.
  for (const part of body.matchAll(/\{[^{}]*"quotaId"\s*:\s*"[^"]*Token[^"]*"(?:[^{}]|\{[^{}]*\})*\}/gi)) {
    const value = number(/"quotaValue"\s*:\s*"([\d,]+)"/.exec(part[0])?.[1] ?? '')
    if (value > 0) limit = Math.min(limit ?? Infinity, value)
  }
  limit ??= number((/input_token_count, limit:\s*([\d,]+)/i.exec(body)                                  // Gemini, message only
    ?? /(?:tokens per min(?:ute)?)[^.]{0,40}?limit:?\s*([\d,]+)/i.exec(body)                            // OpenAI, Groq
    ?? /rate limit of ([\d,]+) input tokens per minute/i.exec(body))?.[1] ?? '') || undefined           // Anthropic
  // Requests per minute: Gemini pairs it with a quotaId like GenerateRequestsPerMinutePerProjectPerModel.
  let requests
  for (const part of body.matchAll(/\{[^{}]*"quotaId"\s*:\s*"[^"]*Requests?PerMinute[^"]*"(?:[^{}]|\{[^{}]*\})*\}/gi)) {
    const value = number(/"quotaValue"\s*:\s*"([\d,]+)"/.exec(part[0])?.[1] ?? '')
    if (value > 0) requests = Math.min(requests ?? Infinity, value)
  }
  requests ??= number((/requests per min(?:ute)?[^.]{0,40}?limit:?\s*([\d,]+)/i.exec(body)              // OpenAI, Groq
    ?? /rate limit of ([\d,]+) requests per minute/i.exec(body))?.[1] ?? '') || undefined               // Anthropic
  limit = limit > 0 ? limit : undefined
  requests = requests > 0 ? requests : undefined
  const reason = limit ? 'tokens' : requests ? 'requests' : undefined
  return {kind:'throttle', limit, requests, reason, tooLarge: /request too large/i.test(body)}
}

const fmt = value => value.toLocaleString('en-US')

// Rough size of a request, for callers that have no better estimate.
export function estimateTokens({system = '', messages = [], tools} = {}) {
  let chars = String(system).length
  for (const message of messages) {
    if (typeof message.content === 'string') { chars += message.content.length; continue }
    for (const part of message.content ?? []) {
      if (part.type === 'image' || part.type === 'file') chars += 6000
      else if (part.type === 'tool-result') chars += String(part.output?.value ?? '').length
      else if (part.type === 'tool-call') chars += JSON.stringify(part.input ?? {}).length
      else chars += String(part.text ?? '').length
    }
  }
  for (const [name, tool] of Object.entries(tools ?? {})) chars += name.length + JSON.stringify([tool.description, tool.parameters] ?? '').length
  return Math.ceil(chars / 4)
}

const defaults = {
  now: () => Date.now(),
  random: Math.random,
  // Abortable. The periodic extension call stops Chrome suspending the worker mid-wait.
  sleep: (ms, signal) => new Promise(resolve => {
    if (signal?.aborted) return resolve()
    const beat = setInterval(() => { try { globalThis.chrome?.runtime?.getPlatformInfo?.(() => void globalThis.chrome.runtime.lastError) } catch {} }, 20_000)
    const finish = () => { clearInterval(beat); clearTimeout(timer); signal?.removeEventListener('abort', finish); resolve() }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish, {once:true})
  }),
  store: () => globalThis.chrome?.storage?.local
}

export class RateGovernor {
  #models = new Map()
  #loaded
  constructor(options = {}) { this.options = {...defaults, ...options} }

  // No key or account data in here: quotas are per model.
  key(spec) { return `${spec?.kind ?? ''} ${spec?.baseUrl ?? ''} ${spec?.modelName ?? ''}` }

  #model(spec) {
    const key = this.key(spec)
    let model = this.#models.get(key)
    if (!model) this.#models.set(key, model = {ledger:[], blockedUntil:0, blockReason:'', limit:undefined, learnedAt:0, requests:undefined, requestsAt:0})
    return model
  }

  load() {
    return this.#loaded ??= (async () => {
      const saved = (await this.options.store()?.get(STORE_KEY))?.[STORE_KEY] ?? {}
      const fresh = at => this.options.now() - at < LIMIT_TTL_MS
      for (const [key, entry] of Object.entries(saved)) {
        const tokens = entry?.limit > 0 && fresh(entry.at)
        const requests = entry?.requests > 0 && fresh(entry.requestsAt)
        if (!tokens && !requests) continue
        const model = this.#models.get(key) ?? {ledger:[], blockedUntil:0, blockReason:''}
        if (tokens && !(model.limit > 0)) Object.assign(model, {limit:entry.limit, learnedAt:entry.at})
        if (requests && !(model.requests > 0)) Object.assign(model, {requests:entry.requests, requestsAt:entry.requestsAt})
        this.#models.set(key, model)
      }
    })().catch(() => {})
  }

  #save() {
    const out = {}
    for (const [key, model] of this.#models) {
      if (!(model.limit > 0) && !(model.requests > 0)) continue
      out[key] = {...model.limit > 0 ? {limit:model.limit, at:model.learnedAt} : {},
                  ...model.requests > 0 ? {requests:model.requests, requestsAt:model.requestsAt} : {}}
    }
    Promise.resolve(this.options.store()?.set({[STORE_KEY]:out})).catch(() => {})
  }

  limitOf(spec) {
    const model = this.#model(spec)
    if (model.limit > 0 && this.options.now() - model.learnedAt >= LIMIT_TTL_MS) model.limit = undefined
    return model.limit
  }

  requestLimitOf(spec) {
    const model = this.#model(spec)
    if (model.requests > 0 && this.options.now() - model.requestsAt >= LIMIT_TTL_MS) model.requests = undefined
    return model.requests
  }

  // The request size to aim for once a token limit is known: half of what pacing lets through in a minute,
  // so two steps always fit. Anything larger leaves room for only one, and every step then waits for the
  // previous one to age out of the window (about a minute each). `fixedTokens` is kept for callers; when
  // the fixed part alone is bigger than this, compaction cannot help and pacing decides.
  softCap(spec, fixedTokens = 0) {
    const limit = this.limitOf(spec)
    if (!limit) return Infinity
    return limit * SAFETY / 2
  }

  #used(model) {
    const since = this.options.now() - WINDOW_MS
    while (model.ledger.length && model.ledger[0].at <= since) model.ledger.shift()
    return model.ledger.reduce((sum, entry) => sum + entry.tokens, 0)
  }

  // {wait, why}: the longest of the provider's own block, token pacing and request pacing.
  #delay(model, tokens) {
    const now = this.options.now()
    let wait = Math.max(0, model.blockedUntil - now), why = wait > 0 ? 'blocked' : ''
    const used = this.#used(model)                         // also drops entries older than the window
    if (model.limit > 0) {
      // A request bigger than the whole budget goes alone, when the window is empty.
      const room = Math.max(model.limit * SAFETY, tokens)
      let left = used
      for (const entry of model.ledger) {
        if (left + tokens <= room) break
        left -= entry.tokens
        const until = entry.at + WINDOW_MS - now + 1
        if (until > wait) { wait = until; why = 'tokens' }
      }
    }
    if (model.requests > 0) {
      const room = Math.max(1, Math.floor(model.requests * SAFETY))
      const over = model.ledger.length + 1 - room
      if (over > 0) {
        const until = model.ledger[over - 1].at + WINDOW_MS - now + 1
        if (until > wait) { wait = until; why = 'requests' }
      }
    }
    return {wait, why}
  }

  #waitMessage(model, wait, why) {
    const seconds = Math.ceil(wait / 1000)
    if (why === 'tokens') return `Waiting ${seconds} s to stay under this model's limit of ${fmt(model.limit)} input tokens a minute, then continuing.`
    if (why === 'requests') return `Waiting ${seconds} s to stay under this model's limit of ${fmt(model.requests)} requests a minute, then continuing.`
    return `Waiting ${seconds} s because the provider refused the last call (${model.blockReason || 'rate limit'}), then continuing.`
  }

  // Waits for room, then reserves it. Returns null when the run was stopped.
  async acquire(spec, tokens, signal, onWait) {
    await this.load()
    const model = this.#model(spec)
    let told = false
    for (;;) {
      if (signal?.aborted) return null
      const {wait, why} = this.#delay(model, tokens)
      if (wait <= 0) break
      if (!told && wait >= 1500) {
        told = true
        try { onWait?.(this.#waitMessage(model, wait, why)) } catch {}
      }
      // Jitter so waiting conversations do not all wake together.
      await this.options.sleep(wait + 100 + this.options.random() * 900, signal)
    }
    const entry = {at:this.options.now(), tokens:Math.max(0, Math.ceil(tokens) || 0)}
    model.ledger.push(entry)
    return {model, entry, startedAt:entry.at}
  }

  // The provider's own count replaces the estimate.
  settle(ticket, inputTokens) {
    if (ticket && inputTokens > 0) ticket.entry.tokens = inputTokens
  }

  // Call for every failed attempt. Returns null unless this was a 429.
  // `state` lives as long as one model call: {refusals, waited}.
  refused(spec, ticket, {status, text, headerDelay} = {}, state = {}) {
    // Groq refuses a request bigger than the minute's budget with 413 instead of 429.
    if (status !== 429 && !(status === 413 && /per min|\(TPM\)/i.test(String(text ?? '')))) return null
    const model = this.#model(spec)
    const tokens = ticket?.entry.tokens ?? 0
    if (ticket) { const at = model.ledger.indexOf(ticket.entry); if (at >= 0) model.ledger.splice(at, 1) }
    const refusal = readRefusal(text)
    const name = spec?.modelName || 'This model'
    if (refusal.kind === 'daily') return {retry:false, message:`${name} has used up its daily quota. Waiting a minute will not help: choose another model, or try again after the quota resets.`}
    if (refusal.kind === 'billing') return {retry:false, message:`The provider refused ${name} because of the account's credit or spending limit. Check billing with the provider.`}
    if (refusal.kind === 'unavailable') return {retry:false, message:`${name} has a quota of zero on this account's plan. Choose another model or change plan.`}
    const now = this.options.now()
    if (refusal.limit) { model.limit = refusal.limit; model.learnedAt = now }
    if (refusal.requests) { model.requests = refusal.requests; model.requestsAt = now }
    if (refusal.limit || refusal.requests) this.#save()
    // Name only the quota this refusal named, never an older learned one.
    const named = refusal.reason === 'tokens' ? `${fmt(refusal.limit)} input tokens a minute`
      : refusal.reason === 'requests' ? `${fmt(refusal.requests)} requests a minute` : ''
    model.blockReason = named ? `limit of ${named}` : 'rate limit; the provider did not say which'
    const limitText = named ? ` of ${named}` : ''
    if (refusal.tooLarge || (refusal.limit && tokens > refusal.limit)) {
      return {retry:false, overflow:true, message:`This request (about ${tokens.toLocaleString('en-US')} tokens) is larger than the rate limit${limitText} for ${name}.`}
    }
    state.refusals = (state.refusals ?? 0) + 1
    const hinted = headerDelay ?? retryDelayMs(text)
    const wait = Math.max(500, hinted ?? Math.min(60_000, 4000 * 2 ** (state.refusals - 1)) * (0.75 + this.options.random() * 0.5))
    state.waited = (state.waited ?? 0) + wait
    if (wait > MAX_WAIT_MS || state.refusals > MAX_REFUSALS || state.waited > MAX_TOTAL_WAIT_MS) {
      return {retry:false, message:`${name} is still over its rate limit${limitText}${wait > MAX_WAIT_MS ? `; the provider asks for a ${Math.ceil(wait / 60_000)} minute wait` : ` after ${state.refusals} attempts`}. Something else may be using the same quota. Your transcript is saved; continue when the limit clears.`}
    }
    model.blockedUntil = Math.max(model.blockedUntil, this.options.now() + wait)
    return {retry:true}
  }
}

export const governor = new RateGovernor()
