// Stops calling a provider that keeps failing, then lets one test call through.
// Runs in the service worker: no DOM, no timers (state is worked out from the clock on each call).
//
//   closed     calls go through; consecutive failures are counted
//   open       calls are refused at once until the cooldown ends
//   half-open  one test call goes through; success closes, failure re-opens with a longer cooldown
//
// Only failures that say "the provider is unreachable or broken" count: network errors,
// timeouts and 5xx. A 4xx or a rate-limit reply proves the provider is up, so it counts as success.
export class CircuitBreaker {
  constructor({failThreshold = 4, cooldownMs = 30_000, maxCooldownMs = 300_000, now = () => Date.now()} = {}) {
    Object.assign(this, {failThreshold, cooldownMs, maxCooldownMs, now})
    this.failures = 0
    this.openedUntil = 0
    this.cooldown = cooldownMs
    this.trial = false
    this.lastError = ''
  }

  get state() {
    if (this.openedUntil === 0) return 'closed'
    return this.now() < this.openedUntil ? 'open' : 'half-open'
  }

  // true: go ahead. false: refuse now (see retryInMs).
  allow() {
    const state = this.state
    if (state === 'closed') return true
    if (state === 'open' || this.trial) return false
    this.trial = true
    return true
  }

  success() {
    this.failures = 0
    this.openedUntil = 0
    this.cooldown = this.cooldownMs
    this.trial = false
  }

  failure(message = '') {
    this.lastError = String(message).slice(0, 200)
    if (this.trial) {
      // the test call failed: open again, for longer
      this.trial = false
      this.cooldown = Math.min(this.maxCooldownMs, this.cooldown * 2)
      this.openedUntil = this.now() + this.cooldown
      return
    }
    // A call admitted while closed that fails after the breaker has opened is a
    // straggler: counting it would push the cooldown out and inflate the count.
    if (this.openedUntil !== 0) return
    this.failures++
    if (this.failures >= this.failThreshold) this.openedUntil = this.now() + this.cooldown
  }

  // A call that ended without a verdict (stopped by the user) frees the test slot.
  release() { this.trial = false }

  retryInMs() { return this.state === 'open' ? this.openedUntil - this.now() : 0 }

  snapshot() {
    return {state:this.state, failures:this.failures, retryInMs:Math.max(0, this.retryInMs()), lastError:this.lastError}
  }
}

const breakers = new Map()
export function breakerFor(key, options) {
  let breaker = breakers.get(key)
  if (!breaker) breakers.set(key, breaker = new CircuitBreaker(options))
  return breaker
}
export function breakerSnapshots() {
  return Object.fromEntries([...breakers].map(([key, breaker]) => [key, breaker.snapshot()]))
}

// Did this model-call result fail because the provider is down or unreachable?
export function isOutage(result) {
  const error = result?.error
  return !!error && (error.network === true || error.status === 408 || error.status >= 500)
}

export function refusal(name, breaker) {
  const seconds = Math.ceil(Math.max(breaker.retryInMs(), 1000) / 1000)
  const reason = breaker.lastError ? ` Last error: ${breaker.lastError}` : ''
  return breaker.state === 'open'
    ? `${name} failed ${breaker.failures} times in a row, so calls are paused for ${seconds} s.${reason}`
    : `${name} is being tested after repeated failures; try again in a few seconds.${reason}`
}
