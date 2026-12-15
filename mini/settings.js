customElements.define('rabbit-settings', class extends HTMLElement {
  async connectedCallback() {
    this.innerHTML = '<section class="rabbit-card"><label><span><strong>Mini assistant</strong><small>Show the animated rabbit on webpages. Click it to chat or drag it to move.</small></span><input type="checkbox" aria-label="Show mini assistant"></label></section>'
      + '<section class="rabbit-card"><div class="rabbit-row"><span><strong>Clear cache</strong><small>Resets hidden state that can cause problems: learned rate limits, context stats, diagnostics, tab and session state. Keeps API keys, providers, settings and chat history. Stops any running task and restarts the extension.</small></span><button type="button" class="rabbit-danger">Clear cache</button></div></section>'
    const input = this.querySelector('input')
    input.disabled = true
    const key = 'rabbitVisible'
    const sync = (changes, area) => {
      if (area === 'local' && key in changes) input.checked = changes[key].newValue !== false
    }
    this.unsubscribe?.()
    chrome.storage.onChanged.addListener(sync)
    this.unsubscribe = () => chrome.storage.onChanged.removeListener(sync)
    input.checked = (await chrome.storage.local.get(key))[key] !== false
    input.disabled = false
    input.onchange = () => chrome.storage.local.set({[key]: input.checked}).catch(() => { input.checked = !input.checked })

    const clear = this.querySelector('.rabbit-danger')
    clear.onclick = async () => {
      if (!confirm('Clear cache? API keys, providers, settings and chat history are kept. Any running task stops and the extension restarts.')) return
      clear.disabled = true
      clear.textContent = 'Clearing…'
      try {
        const {clearCache} = await import(chrome.runtime.getURL('mini/clear-cache.js'))
        await clearCache()          // restarts the extension, which closes this page
      } catch (error) {
        clear.disabled = false
        clear.textContent = 'Clear cache'
        alert(`Clear cache failed: ${error?.message ?? error}`)
      }
    }
  }
  disconnectedCallback() { this.unsubscribe?.() }
})
