// Hosts the muse.ai web app. Authentication is the user's own muse.ai session cookie;
// the worker's header rule lets only this extension's pages frame muse.ai.
import {MUSE_URL, ensureMuseRule} from './muse-rule.js'
const main = document.querySelector('main')
const loading = document.getElementById('loading')
const notice = document.getElementById('notice')
const tips = document.getElementById('tips')

function mount() {
  main.querySelector('iframe')?.remove()
  loading.hidden = false
  const frame = document.createElement('iframe')
  frame.title = 'Muse'
  frame.allow = 'microphone; clipboard-read; clipboard-write'
  frame.referrerPolicy = 'strict-origin'
  frame.src = MUSE_URL
  frame.addEventListener('load', () => { loading.hidden = true })
  main.append(frame)
}

function showTips(open) {
  notice.hidden = !open
  tips.setAttribute('aria-expanded', String(open))
}

document.getElementById('reload').onclick = mount
document.getElementById('signin').onclick = () => chrome.tabs.create({url: MUSE_URL})
tips.onclick = () => showTips(notice.hidden)

// Make sure the framing rule exists before loading (the worker may have been asleep).
ensureMuseRule().catch(error => { console.warn('muse rule', error); showTips(true) }).finally(mount)

// First visit: show the sign-in hint once.
try {
  if (!localStorage.getItem('museSeen')) { showTips(true); localStorage.setItem('museSeen', '1') }
} catch {}
