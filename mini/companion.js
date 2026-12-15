(() => {
  const alive = () => { try { return !!chrome.runtime?.id } catch { return false } }
  // A previous copy may still be on the page: either live (double injection - keep it)
  // or orphaned by an extension reload (replace it so the rabbit comes back without a refresh).
  const previous = window.__whiteRabbitMini
  if (previous && previous.alive?.()) return
  try {previous?.retire?.()} catch {}
  document.querySelectorAll('white-rabbit-mini').forEach(node => node.remove())
  const size = 76
  const MAX_INPUT = 20000
  const host = document.createElement('white-rabbit-mini')
  const root = host.attachShadow({mode:'closed'})
  const style = document.createElement('style')
  style.textContent = `
    button {all:initial;position:relative;display:block;width:76px;height:76px;cursor:grab;
      border-radius:50%;touch-action:none;user-select:none;-webkit-user-select:none}
    button:focus-visible {outline:2px solid #55ed93}
    button:active {cursor:grabbing}
    .figure {pointer-events:none;position:absolute;inset:0;image-rendering:pixelated;
      background:url("${chrome.runtime.getURL('mini/sprites.png')}") 0 0 / 800% 100%;
      animation:poses 2.4s steps(8,end) infinite;filter:drop-shadow(0 3px 1px #07231688)}
    button:active .figure {animation-duration:.8s}
    @keyframes poses {to{background-position-x:114.285714%}}
    section {position:absolute;width:min(290px,calc(100vw - 8px));box-sizing:border-box;
      color:#d5ffdd;background:#08190f;border:1px solid #37714c;border-radius:10px;
      padding:10px;box-shadow:0 5px 22px #0006;font:13px/1.4 Consolas,monospace}
    section[hidden],output[hidden],small[hidden]{display:none}
    small.model {display:block;margin:-4px 0 6px;color:#7fae8b;font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    header {display:flex;align-items:center;justify-content:space-between;color:#94f9ad}
    section button {all:unset;cursor:pointer;padding:4px 6px;color:#abf3bc}
    section button:focus-visible,textarea:focus-visible{outline:2px solid #85ed9f}
    output {display:block;white-space:pre-wrap;overflow-wrap:anywhere;max-height:min(132px,20vh);
      overflow:auto;padding:8px 0;color:#e3f4e6}
    textarea {width:100%;box-sizing:border-box;background:#10271a;color:#e3f4e6;border:1px solid #40694a;
      border-radius:5px;padding:7px;resize:none;font:inherit}
    footer {display:flex;align-items:center;justify-content:space-between;gap:6px}
    footer span {color:#96b99e;font-size:11px}
    section button:disabled {opacity:.5;cursor:default}
    section button[hidden] {display:none}
    header span {display:flex;gap:2px}
    .copy,.muse,.compact,.save,.info {font-size:11px}
    header strong {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .compact[data-level="high"] {color:#ffd38a}
    .compact[data-level="full"] {color:#ffb4a8}
    .halt {color:#ffd38a;border:1px solid #6b5a2e;border-radius:5px}
    output[data-error="1"] {color:#ffb4a8}
    footer span {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    @media(prefers-reduced-motion:reduce){.figure{animation:none}}
  `
  const button = document.createElement('button')
  button.type = 'button'
  button.title = 'Chat with WHITE RABBIT MINI • Drag to move'
  button.setAttribute('aria-label',button.title)
  const figure = document.createElement('span')
  figure.className = 'figure'
  const box = document.createElement('section')
  box.hidden = true
  box.innerHTML = '<header><strong>WHITE RABBIT MINI</strong><span><button type="button" class="muse" title="Open Muse (muse.ai) panel" aria-label="Open Muse">Muse</button><button type="button" class="compact" hidden>Compact</button><button type="button" class="copy" title="Copy reply" aria-label="Copy reply" hidden>Copy</button><button type="button" class="save" title="Save conversation as Markdown" aria-label="Save conversation as Markdown" hidden>Save</button><button type="button" class="info" title="Diagnostics" aria-label="Diagnostics">ⓘ</button><button type="button" class="close" title="Close" aria-label="Close">×</button></span></header><output aria-live="polite" hidden></output><small class="model" hidden></small><textarea rows="2" maxlength="20000" placeholder="Ask or give a task…" aria-label="Message WHITE RABBIT MINI"></textarea><footer><span role="status"></span><button type="button" class="full" title="Open full chat">Full chat</button><button type="button" class="halt" hidden></button><button type="button" class="send">Send ↵</button></footer>'
  const input = box.querySelector('textarea')
  const answer = box.querySelector('output')
  const status = box.querySelector('[role=status]')
  const modelLabel = box.querySelector('small.model')
  const [copy, close, full, halt, submit, compact, saveButton, info] = ['.copy','.close','.full','.halt','.send','.compact','.save','.info'].map(name => box.querySelector(name))
  const LABELS = {idle:'Ready',running:'Working…',awaiting_user:'Needs you in full chat',interrupted:'Interrupted',
    done:'Done',failed:'Failed',stopped:'Stopped',capped:'Paused at step limit'}
  // Which control the halt button becomes in each run state.
  const HALT = {running:['stop','Stop ■'],awaiting_user:['stop','Stop ■'],capped:['continue','Continue ▶'],interrupted:['resume','Resume ▶']}
  let port
  let ready = false
  let attempts = 0
  let state = 'idle'
  let context = null
  let shown = false
  const history = []
  let cursor = -1
  function render() {
    const control = HALT[state]
    halt.hidden = !control || !ready
    if (control) {halt.dataset.action = control[0];halt.textContent = control[1]}
    submit.disabled = !ready || state === 'running' || state === 'awaiting_user'
    copy.hidden = answer.hidden || !answer.textContent
    modelLabel.hidden = answer.hidden || !modelLabel.textContent
    saveButton.hidden = !ready || copy.hidden
    const percent = context?.window > 0 ? Math.min(100,Math.round(context.used/context.window*100)) : null
    compact.hidden = !ready || percent === null
    if (percent !== null) {
      compact.textContent = `${percent}% ⇊`
      compact.dataset.level = percent >= 90 ? 'full' : percent >= 65 ? 'high' : ''
      compact.title = `Context: ${context.used.toLocaleString()} of ${context.window.toLocaleString()} tokens. Click to compact.`
      compact.setAttribute('aria-label',`Compact conversation, context ${percent}% used`)
    }
  }
  function post(message) {
    if (!port) return false
    try {port.postMessage(message);return true} catch {return false}
  }
  // After an extension reload/update this orphaned script can no longer talk to the
  // background; remove the rabbit instead of throwing on every interaction.
  function retire() {
    try {port?.disconnect()} catch {}
    port = null
    host.remove()
  }
  window.__whiteRabbitMini = {alive, retire}
  function connect() {
    ready = false
    render()
    status.textContent = 'Connecting…'
    if (!alive()) return retire()
    let active
    try { active = chrome.runtime.connect({name:'rabbit-chat'}) }
    catch { return retire() }
    port = active
    active.onMessage.addListener(event => {
      if (active !== port) return
      if (!event || typeof event !== 'object') return
      if (event.ready) {ready = true;attempts = 0}
      if (typeof event.text === 'string') {answer.textContent = event.text;answer.hidden = !event.text;answer.dataset.error = ''}
      // Which model wrote the reply shown above; textContent only.
      if ('model' in event) {
        const name = typeof event.model === 'string' ? event.model : ''
        modelLabel.textContent = name ? `via ${name}` : ''
        modelLabel.title = name ? `Reply written by ${name}` : ''
      }
      // Status from the background (offline queue and so on): shown in the status line, never as page DOM.
      if (typeof event.notice === 'string') status.textContent = event.notice
      if (event.export && typeof event.export.markdown === 'string') download(event.export.filename, event.export.markdown)
      if ('context' in event) context = event.context?.window > 0 ? event.context : null
      if (typeof event.state === 'string') {state = event.state;status.textContent = LABELS[state] || state}
      if (event.error) {answer.textContent = String(event.error);answer.hidden = false;answer.dataset.error = '1';modelLabel.textContent = '';status.textContent = 'Message needs attention'}
      render()
    })
    active.onDisconnect.addListener(() => {
      if (port !== active) return
      port = null
      ready = false
      render()
      if (!alive()) return retire()
      if (!box.hidden && host.isConnected && attempts < 6) {
        const delay = Math.min(8000,500*2**attempts++)
        setTimeout(() => {if (!port && !box.hidden && host.isConnected) connect()},delay)
      } else if (!box.hidden) status.textContent = 'Disconnected - close and reopen to retry'
    })
  }
  function toggle(open) {
    box.hidden = !open
    button.setAttribute('aria-expanded',String(open))
    if (open) {attempts = 0;if (!port) connect();place();input.focus()}
    else {
      const old = port
      port = null
      try {old?.disconnect()} catch {}
      button.focus()
    }
  }
  close.onclick = () => toggle(false)
  // Saves through a temporary link in this page; the file never leaves the computer.
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], {type:'text/markdown'}))
    const link = document.createElement('a')
    link.href = url
    link.download = String(name || 'conversation.md').replace(/[\/:*?"<>|]+/g, '-')
    root.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    status.textContent = 'Saved to Downloads'
  }
  saveButton.onclick = () => { if (post({action:'export'})) status.textContent = 'Preparing file…' }
  info.onclick = async () => {
    try {await chrome.runtime.sendMessage({type:'rabbit.openDebug'})} catch {status.textContent = 'Could not open diagnostics - reload the extension.'}
  }
  compact.onclick = () => {
    if (post({action:'compact'})) status.textContent = state === 'running' ? 'Compacting at the next step…' : 'Compacting…'
  }
  halt.onclick = () => {
    const action = halt.dataset.action
    if (!action || !post({action})) return
    halt.disabled = true
    status.textContent = action === 'stop' ? 'Stopping…' : 'Continuing…'
    setTimeout(() => {halt.disabled = false},800)
  }
  // Clipboard API needs a secure context; fall back to execCommand on plain http pages.
  async function writeClipboard(text) {
    try {await navigator.clipboard.writeText(text);return true} catch {}
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly','')
    area.style.cssText = 'position:fixed;opacity:0;left:-9999px'
    root.append(area)
    area.select()
    let ok = false
    try {ok = document.execCommand('copy')} catch {}
    area.remove()
    return ok
  }
  box.querySelector('.muse').onclick = async () => {
    let result
    try {result = await chrome.runtime.sendMessage({type:'rabbit.openMuse'})} catch {result = {ok:false}}
    if (result?.ok === false) status.textContent = 'Could not open Muse - reload the extension.'
  }
  copy.onclick = async () => {
    const ok = await writeClipboard(answer.textContent)
    copy.textContent = ok ? 'Copied ✓' : 'Copy failed'
    setTimeout(() => {copy.textContent = 'Copy'},1200)
    input.focus()
  }
  full.onclick = async () => {
    let result = null
    try {result = await chrome.runtime.sendMessage({type:'rabbit.openChat'})} catch {}
    if (!result?.ok) status.textContent = 'Open full chat from the toolbar.'
  }
  function send() {
    const text = input.value.trim().slice(0,MAX_INPUT)
    if (submit.disabled || !text) return
    if (!post({text})) {status.textContent = 'Could not send - reconnecting…';return}
    if (history[history.length-1] !== text) history.push(text)
    if (history.length > 30) history.shift()
    cursor = -1
    input.value = ''
    status.textContent = 'Sending…'
  }
  submit.onclick = send
  // Keep every keyboard event inside the composer so page hotkeys (video players, editors) stay quiet.
  for (const type of ['keyup','keypress']) box.addEventListener(type,event => event.stopPropagation())
  box.addEventListener('keydown',event => {
    event.stopPropagation()
    if (event.key === 'Escape') toggle(false)
    // Up/Down recalls earlier messages when the box is empty or already browsing history.
    if (event.target === input && !event.isComposing && history.length &&
        ((event.key === 'ArrowUp' && (!input.value || cursor >= 0)) || (event.key === 'ArrowDown' && cursor >= 0))) {
      event.preventDefault()
      cursor = event.key === 'ArrowUp' ? Math.min(history.length-1,cursor+1) : cursor-1
      input.value = cursor < 0 ? '' : history[history.length-1-cursor]
    }
    if (event.target === input && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {event.preventDefault();send()}
  })
  button.append(figure)
  root.append(style,button,box)
  for (const [name,value] of Object.entries({all:'initial',position:'fixed',display:'block',
    width:size+'px',height:size+'px','z-index':'2147483646'})) host.style.setProperty(name,value,'important')
  // Without the scrollbar, so nothing sits underneath it.
  const viewWidth = () => document.documentElement.clientWidth || window.innerWidth
  let point = {x:.97,y:.87}
  let drag
  let moved = false
  function place() {
    const x = Math.round(point.x*Math.max(0,viewWidth()-size))
    box.style.left = Math.max(4-x,Math.min(0,viewWidth()-x-box.offsetWidth-4))+'px'
    const above = point.y*(innerHeight-size) >= innerHeight/2
    box.style.bottom = above ? '100%' : 'auto'
    box.style.top = above ? 'auto' : '100%'
    box.style.maxHeight = Math.max(60,above ? point.y*(innerHeight-size)-4 : (1-point.y)*(innerHeight-size)-4)+'px'
    box.style.overflowY = 'auto'
    host.style.setProperty('left',Math.round(point.x*Math.max(0,viewWidth()-size))+'px','important')
    host.style.setProperty('top',Math.round(point.y*Math.max(0,innerHeight-size))+'px','important')
  }
  function show(visible) {
    shown = visible
    if (visible) {place();document.documentElement?.append(host)}
    else {if (!box.hidden) toggle(false);host.remove()}
  }
  function clamp(value) {return Math.max(0,Math.min(1,value))}
  function validPoint(value) {
    return value && Number.isFinite(value.x) && Number.isFinite(value.y) ? {x:clamp(value.x),y:clamp(value.y)} : null
  }
  function save() {try {if (alive()) chrome.storage.local.set({rabbitPosition:point})} catch {}}
  button.addEventListener('pointerdown', event => {
    if (!event.isTrusted || event.button !== 0 || !event.isPrimary) return
    const bounds = host.getBoundingClientRect()
    moved = false
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, dx:event.clientX-bounds.left, dy:event.clientY-bounds.top}
    button.setPointerCapture(event.pointerId)
  })
  window.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return
    moved ||= Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>4
    if (!moved) return
    point = {x:clamp((event.clientX-drag.dx)/Math.max(1,viewWidth()-size)), y:clamp((event.clientY-drag.dy)/Math.max(1,innerHeight-size))}
    place()
  }, true)
  function endDrag() {
    if (drag && moved) save()
    drag = undefined
  }
  window.addEventListener('pointerup',endDrag,true)
  button.addEventListener('lostpointercapture',endDrag)
  button.addEventListener('click',async event => {
    if (!event.isTrusted || (moved && event.detail !== 0)) return
    toggle(box.hidden)
  })
  // Keyboard users can nudge the rabbit with arrow keys (Shift = bigger step, Home = reset).
  button.addEventListener('keydown',event => {
    const step = event.shiftKey ? .1 : .02
    const move = {ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key]
    if (event.key === 'Home') point = {x:.97,y:.87}
    else if (move) point = {x:clamp(point.x+move[0]),y:clamp(point.y+move[1])}
    else return
    event.preventDefault();event.stopPropagation();place();save()
  })
  window.addEventListener('resize',place)
  // Stay out of fullscreen video and printouts; re-attach if a page script removed us.
  const display = () => host.style.setProperty('display',document.fullscreenElement ? 'none' : 'block','important')
  document.addEventListener('fullscreenchange',display)
  window.addEventListener('beforeprint',() => host.style.setProperty('display','none','important'))
  window.addEventListener('afterprint',display)
  document.addEventListener('visibilitychange',() => {if (shown && !host.isConnected && document.documentElement) document.documentElement.append(host)})
  chrome.storage.onChanged.addListener((changes,area) => {
    if (!alive()) return retire()
    if (area !== 'local') return
    if (changes.rabbitPosition && !drag) {point=validPoint(changes.rabbitPosition.newValue) || {x:.97,y:.87};place()}
    if (changes.rabbitVisible) show(changes.rabbitVisible.newValue !== false)
  })
  chrome.storage.local.get(['rabbitVisible','rabbitPosition']).then(state => {
    point = validPoint(state.rabbitPosition) || point
    show(state.rabbitVisible !== false)
  }).catch(() => {})
})()

