/**
 * Error UI Module - WHITE RABBIT MINI
 * Provides error toasts, error display, offline detection, and user feedback
 */

// === Error Display Component ===
class ErrorDisplay {
  constructor(options = {}) {
    this.container = options.container ?? document.getElementById('error-display');
    this.maxErrors = options.maxErrors ?? 10;
    this.autoClear = options.autoClear ?? true;
    this.callbacks = {
      onError: options.onError ?? (() => {}),
      onClear: options.onClear ?? (() => {})
    };
  }

  mount() {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'error-display';
      this.container.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 2147483647;
        max-width: 400px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 13px;
      `;
      this.container.innerHTML = `
        <div class="error-display-header">
          <span>What went wrong?</span>
          <button id="clear-errors" style="
            background: none;
            border: none;
            color: #666;
            cursor: pointer;
            font-size: 16px;
            padding: 0;
            line-height: 1;
          ">×</button>
        </div>
        <div class="error-display-list"></div>
      `;
      document.body.appendChild(this.container);
      
      const clearBtn = this.container.querySelector('#clear-errors');
      clearBtn.addEventListener('click', () => this.clear());
    }
  }

  add(error, context = {}) {
    if (!this.container) this.mount();

    // Limit number of errors
    const existing = this.container.querySelector('.error-display-list');
    if (existing && existing.children.length >= this.maxErrors) {
      existing.removeChild(existing.firstChild);
    }

    const item = document.createElement('div');
    item.className = 'error-item';
    item.style.cssText = `
      background: #fff;
      border-left: 4px solid #dc3545;
      border-radius: 4px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      margin-bottom: 8px;
      padding: 12px;
      animation: errorSlideIn 0.3s ease;
      cursor: pointer;
      transition: all 0.2s ease;
    `;
    item.addEventListener('mouseenter', () => item.style.boxShadow = '0 4px 16px rgba(0,0,0,0.15)');
    item.addEventListener('mouseleave', () => item.style.boxShadow = '0 2px 8px rgba(0,0,0,0.1)');
    item.addEventListener('click', () => this.showDetails(error, context));

    item.innerHTML = `
      <div class="error-code">${error.code ?? 'ERROR'}</div>
      <div class="error-message">${this.escapeHtml(error.message ?? 'Unknown error')}</div>
      ${context.hint ? `<div class="error-hint" style="color: #666; font-size: 11px; margin-top: 4px;">${this.escapeHtml(context.hint)}</div>` : ''}
    `;

    existing?.appendChild(item);

    // Auto-clear if enabled
    if (this.autoClear) {
      setTimeout(() => this.remove(item), 15000);
    }

    this.callbacks.onError?.(error, context);
  }

  showDetails(error, context) {
    if (!confirm(`Error: ${error.message ?? 'Unknown'}\n\n${context.hint ?? ''}\n\nShow details?`)) {
      return;
    }

    const dialog = document.createElement('div');
    dialog.style.cssText = `
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: white;
      border-radius: 8px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.2);
      padding: 24px;
      max-width: 500px;
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    `;
    dialog.innerHTML = `
      <h3 style="margin-top: 0; color: #333;">Error Details</h3>
      <div style="margin: 16px 0;">
        <strong>Code:</strong> ${error.code ?? 'UNKNOWN'}<br>
        <strong>Message:</strong> ${this.escapeHtml(error.message ?? 'No message')}
      </div>
      ${context.details ? `
      <div style="background: #f5f5f5; padding: 12px; border-radius: 4px; font-family: monospace; font-size: 12px; white-space: pre-wrap;">
        ${this.escapeHtml(JSON.stringify(context.details, null, 2))}
      </div>
      ` : ''}
      ${context.action ? `
      <div style="margin-top: 16px;">
        <button onclick="document.getElementById('error-detail-dialog').remove()" style="
          padding: 8px 16px;
          background: #dc3545;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
        ">Close</button>
      </div>
      ` : ''}
    `;
    document.body.appendChild(dialog);
  }

  remove(item) {
    if (item.parentNode) {
      item.parentNode.removeChild(item);
    }
  }

  clear() {
    const list = this.container.querySelector('.error-display-list');
    if (list && list.children.length > 0) {
      list.innerHTML = '';
      this.callbacks.onClear?.();
    }
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// === Error History Store ===
class ErrorHistory {
  constructor(options = {}) {
    this.storageKey = options.storageKey ?? 'nr.errors';
    this.maxSize = options.maxSize ?? 50;
    this.errors = [];
    this.callbacks = {
      onError: options.onError ?? (() => {}),
      onBatch: options.onBatch ?? (() => {})
    };
  }

  record(error, context = {}) {
    const entry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      error,
      context
    };

    this.errors.unshift(entry);

    // Trim if over max size
    if (this.errors.length > this.maxSize) {
      this.errors = this.errors.slice(0, this.maxSize);
    }

    this.save();
    this.callbacks.onError?.(entry);
  }

  async save() {
    try {
      await chrome.storage.local.set({ [this.storageKey]: this.errors });
    } catch (e) {
      console.warn('[ErrorHistory] Save failed', e);
    }
  }

  async load() {
    try {
      const result = await chrome.storage.local.get(this.storageKey);
      if (result[this.storageKey]) {
        this.errors = result[this.storageKey].slice(0, this.maxSize);
      }
    } catch (e) {
      console.warn('[ErrorHistory] Load failed', e);
    }
  }

  async getAll() {
    await this.load();
    return [...this.errors];
  }

  getRecent(limit = 10) {
    return this.errors.slice(0, limit);
  }

  getByCode(code) {
    return this.errors.filter(e => e.error.code === code);
  }

  clear() {
    this.errors = [];
    this.save();
  }

  getStats() {
    const byCode = {};
    this.errors.forEach(e => {
      const code = e.error.code ?? 'UNKNOWN';
      byCode[code] = (byCode[code] ?? 0) + 1;
    });
    return byCode;
  }
}

// === Offline Indicator ===
class OfflineIndicator {
  constructor(options = {}) {
    this.container = options.container ?? document.getElementById('offline-indicator');
    this.isOnline = navigator.onLine;
    this.callbacks = {
      onStatusChange: options.onStatusChange ?? (() => {}),
      onOffline: options.onOffline ?? (() => {}),
      onOnline: options.onOnline ?? (() => {})
    };
  }

  mount() {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'offline-indicator';
      this.container.style.cssText = `
        position: fixed;
        top: 80px;
        right: 20px;
        z-index: 2147483647;
        padding: 8px 16px;
        background: white;
        border-radius: 20px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        font-size: 12px;
        display: none;
        align-items: center;
        gap: 8px;
      `;
      this.container.innerHTML = `
        <span>🌐</span>
        <span>You're offline. Actions will queue until connection is restored.</span>
      `;
      document.body.appendChild(this.container);
    }
  }

  showOffline() {
    this.mount();
    this.container.style.display = 'flex';
    this.callbacks.onOffline?.();
  }

  hideOnline() {
    this.container.style.display = 'none';
    this.callbacks.onOnline?.();
  }

  update(isOnline) {
    if (isOnline) {
      this.hideOnline();
    } else {
      this.showOffline();
    }
    this.callbacks.onStatusChange?.(isOnline);
  }

  isOnline() {
    return this.isOnline;
  }
}

// === Error Summary Widget ===
class ErrorSummary {
  constructor(options = {}) {
    this.container = options.container ?? document.getElementById('error-summary');
    this.updateInterval = options.updateInterval ?? 10000;
    this.callbacks = {
      onUpdate: options.onUpdate ?? (() => {})
    };
  }

  mount() {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'error-summary';
      this.container.style.cssText = `
        position: fixed;
        top: 120px;
        right: 20px;
        z-index: 2147483646;
        background: white;
        border-radius: 8px;
        box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        padding: 12px 16px;
        font-size: 12px;
        min-width: 200px;
        display: none;
      `;
      this.container.innerHTML = `
        <div style="font-weight: 600; margin-bottom: 8px;">Error Summary</div>
        <div id="error-summary-content"></div>
      `;
      document.body.appendChild(this.container);
      this.startAutoUpdate();
    }
  }

  async update() {
    const history = new ErrorHistory();
    await history.load();
    
    if (history.errors.length === 0) {
      this.hide();
      return;
    }

    this.show();
    const content = this.container.querySelector('#error-summary-content');
    
    const stats = history.getStats();
    const recent = history.getRecent(5);

    content.innerHTML = `
      <div style="margin-bottom: 8px;">
        <strong>${recent.length} recent</strong>
      </div>
      <div style="font-size: 11px; color: #666;">
        ${Object.entries(stats)
          .map(([code, count]) => `• ${code}: ${count}`)
          .join('<br>')
        }
      </div>
    `;

    this.callbacks.onUpdate?.(history);
  }

  startAutoUpdate() {
    this.update();
    setInterval(() => this.update(), this.updateInterval);
  }

  show() {
    this.container.style.display = 'block';
  }

  hide() {
    this.container.style.display = 'none';
  }
}

// === Error Actions Button ===
class ErrorActionsButton {
  constructor(options = {}) {
    this.container = options.container ?? document.getElementById('error-actions');
    this.callbacks = {
      onShow: options.onShow ?? (() => {}),
      onHide: options.onHide ?? (() => {})
    };
  }

  mount() {
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'error-actions';
      this.container.style.cssText = `
        position: fixed;
        bottom: 20px;
        left: 20px;
        z-index: 2147483647;
      `;
      this.container.innerHTML = `
        <button id="error-actions-btn" style="
          position: absolute;
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: #17a2b8;
          color: white;
          border: none;
          font-size: 20px;
          cursor: pointer;
          box-shadow: 0 2px 8px rgba(0,0,0,0.2);
          display: none;
          align-items: center;
          justify-content: center;
        ">!</button>
        <div id="error-actions-panel" style="
          position: absolute;
          bottom: 50px;
          left: 0;
          width: 320px;
          background: white;
          border-radius: 8px;
          box-shadow: 0 4px 16px rgba(0,0,0,0.15);
          padding: 16px;
          font-size: 13px;
          display: none;
        ">
          <h4 style="margin-top: 0;">Error History</h4>
          <div id="error-actions-list"></div>
          <div style="margin-top: 12px; display: flex; gap: 8px;">
            <button id="error-actions-clear" style="
              flex: 1;
              padding: 6px;
              background: #dc3545;
              color: white;
              border: none;
              border-radius: 4px;
              cursor: pointer;
            ">Clear All</button>
            <button id="error-actions-close" style="
              flex: 1;
              padding: 6px;
              background: #6c757d;
              color: white;
              border: none;
              border-radius: 4px;
              cursor: pointer;
            ">Close</button>
          </div>
        </div>
      `;
      document.body.appendChild(this.container);

      const btn = this.container.querySelector('#error-actions-btn');
      const panel = this.container.querySelector('#error-actions-panel');
      const closeBtn = this.container.querySelector('#error-actions-close');
      const clearBtn = this.container.querySelector('#error-actions-clear');

      btn.addEventListener('mouseenter', () => panel.style.display = 'block');
      btn.addEventListener('mouseleave', () => panel.style.display = 'none');
      panel.addEventListener('mouseenter', () => btn.style.opacity = '1');
      panel.addEventListener('mouseleave', () => btn.style.opacity = '0');
      
      closeBtn.addEventListener('click', () => this.hide());
      clearBtn.addEventListener('click', () => this.clear());
    }
  }

  async update() {
    const history = new ErrorHistory();
    await history.load();

    const list = this.container.querySelector('#error-actions-list');
    if (!list) return;

    if (history.errors.length === 0) {
      this.hide();
      return;
    }

    this.show();
    
    list.innerHTML = `
      <div style="font-size: 11px; color: #666; margin-bottom: 8px;">
        ${history.errors.length} errors recorded
      </div>
      ${history.errors.slice(0, 10).map(e => `
        <div style="
          background: #f8f9fa;
          padding: 8px;
          border-radius: 4px;
          margin-bottom: 4px;
          font-size: 11px;
          cursor: pointer;
        ">
          <strong>${e.error.code}</strong>: ${this.escapeHtml(e.error.message.slice(0, 60))}…
        </div>
      `).join('')}
    `;

    // Add click handlers to each error item
    list.querySelectorAll('div').forEach(item => {
      item.addEventListener('click', async () => {
        const index = parseInt(item.textContent.match(/\d+/)?.[0]) - 1;
        if (index >= 0 && index < history.errors.length) {
          const error = history.errors[index].error;
          await chrome.tabs.create({
            url: `chrome-error://inspect/#message?url=about:blank&message=${encodeURIComponent(JSON.stringify(error))}`
          });
        }
      });
    });

    this.callbacks.onShow?.(history);
  }

  show() {
    this.container.querySelector('#error-actions-btn').style.display = 'flex';
  }

  hide() {
    this.container.querySelector('#error-actions-panel').style.display = 'none';
    this.container.querySelector('#error-actions-btn').style.opacity = '0';
  }

  clear() {
    const history = new ErrorHistory();
    history.clear();
    this.hide();
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// === Global Error UI Manager ===
class ErrorUIManager {
  constructor(options = {}) {
    this.errorDisplay = new ErrorDisplay(options.errorDisplayOptions);
    this.offlineIndicator = new OfflineIndicator(options.offlineIndicatorOptions);
    this.errorSummary = new ErrorSummary(options.errorSummaryOptions);
    this.errorActions = new ErrorActionsButton(options.errorActionsOptions);
    this.history = new ErrorHistory(options.historyOptions);

    this.callbacks = {
      onMount: options.onMount ?? (() => {}),
      onError: options.onError ?? (() => {})
    };
  }

  async mount() {
    await Promise.all([
      this.errorDisplay.mount(),
      this.offlineIndicator.mount(),
      this.errorSummary.mount(),
      this.errorActions.mount()
    ]);

    // Load error history
    await this.history.load();

    this.callbacks.onMount?.();
  }

  async showError(error, context = {}) {
    // Record in history
    this.history.record(error, context);

    // Show in display
    this.errorDisplay.add(error, context);

    // Update all UI components
    await Promise.all([
      this.errorSummary.update(),
      this.errorActions.update()
    ]);

    this.callbacks.onError?.(error, context);
  }

  notifyOffline() {
    this.offlineIndicator.showOffline();
  }

  notifyOnline() {
    this.offlineIndicator.hideOnline();
  }

  clearAll() {
    this.errorDisplay.clear();
    this.history.clear();
    this.errorSummary.hide();
    this.errorActions.hide();
  }

  getCircuitState() {
    return this.history.getStats();
  }
}

// === Singleton Export ===
let errorUIInstance = null;

function getErrorUI(options = {}) {
  if (!errorUIInstance) {
    errorUIInstance = new ErrorUIManager(options);
  }
  return errorUIInstance;
}

// === Module Exports ===
export {
  ErrorDisplay,
  ErrorHistory,
  OfflineIndicator,
  ErrorSummary,
  ErrorActionsButton,
  ErrorUIManager,
  getErrorUI
};
