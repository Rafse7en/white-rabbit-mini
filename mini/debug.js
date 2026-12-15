// Extension page (has a DOM). Asks the service worker for its state; renders with textContent only.
const rows = document.getElementById('rows')

function row(label, value, tone = '') {
  const tr = document.createElement('tr')
  const th = document.createElement('th')
  const td = document.createElement('td')
  th.textContent = label
  td.textContent = value
  if (tone) td.className = tone
  tr.append(th, td)
  return tr
}

async function refresh() {
  let info
  try { info = await chrome.runtime.sendMessage({type:'rabbit.diagnostics'}) } catch (error) { info = {error:String(error?.message || error)} }
  const out = []
  if (!info || info.error) out.push(row('Background worker', info?.error || 'No answer', 'bad'))
  else {
    out.push(row('Version', info.version))
    out.push(row('Network', info.online ? 'online' : 'offline', info.online ? 'ok' : 'warn'))
    out.push(row('Rabbit composers connected', String(info.rabbitPorts)))
    out.push(row('Engine connections', String(info.engineConnections)))
    out.push(row('Messages waiting for network', String(info.queuedOffline), info.queuedOffline ? 'warn' : ''))
    out.push(row('Tabs watched', String(info.watchedTabs)))
    const breakers = Object.entries(info.breakers ?? {})
    if (!breakers.length) out.push(row('Provider circuit breakers', 'none yet (no model calls)'))
    for (const [key, b] of breakers) {
      const name = key.trim().split(' ').pop() || key
      const detail = b.state === 'open' ? `open · retry in ${Math.ceil(b.retryInMs / 1000)} s` : `${b.state} · ${b.failures} recent failures`
      out.push(row(`Breaker: ${name}`, detail + (b.lastError ? ` · ${b.lastError}` : ''), b.state === 'closed' ? 'ok' : b.state === 'open' ? 'bad' : 'warn'))
    }
  }
  rows.replaceChildren(...out)
}

refresh()
setInterval(refresh, 2000)
