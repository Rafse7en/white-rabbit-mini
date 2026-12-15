/**
 * Debug View
 * Displays system state, connection info, and recent errors
 */

export function openDebugView() {
  const debugPanel = document.createElement('div');
  debugPanel.id = 'rabbit-debug-panel';
  debugPanel.style.cssText = `
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 520px;
    max-height: 75vh;
    background: #1e1e1e;
    color: #e5e5e5;
    border-radius: 10px;
    padding: 20px;
    box-shadow: 0 8px 32px rgba(0,0,0,0.4);
    z-index: 10000;
    font-family: 'Monaco', 'Consolas', monospace;
    font-size: 12px;
    line-height: 1.5;
    overflow: hidden;
  `;

  debugPanel.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
      <h3 style="margin:0;font-size:16px;color:#38bdf8;">🐇 Debug View</h3>
      <button onclick="document.getElementById('rabbit-debug-panel').remove()" 
              style="background:#ef4444;color:white;border:none;border-radius:4px;padding:4px 10px;cursor:pointer;font-size:11px;">
        ✕ Close
      </button>
    </div>
    <div id="debug-content" style="overflow-y:auto;max-height:calc(75vh - 60px);"></div>
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid #333;">
      <button onclick="window.rabbitDebug?.refresh()" 
              style="background:#38bdf8;color:#000;border:none;border-radius:4px;padding:6px 12px;cursor:pointer;font-size:11px;width:100%;">
        🔄 Refresh
      </button>
    </div>
  `;

  const content = document.getElementById('debug-content');

  // System info
  const systemInfo = `
    <strong>System:</strong><br>
    • Chrome Manifest: ${chrome.runtime.getManifest().manifest_version}<br>
    • Extension Version: ${chrome.runtime.getManifest().version}<br>
    • Build Time: ${new Date().toISOString()}<br><br>
  `;

  // Connection state
  const connections = [];
  try {
    const connCount = engine.connections.size;
    connections.push(`• Active connections: ${connCount}`);
    Array.from(engine.connections).forEach((conn, i) => {
      connections.push(`  [${i+1}] Tab ${conn.tabId} | State: ${conn.state || 'active'}`);
    });
  } catch (e) {
    connections.push('• Connection state: unavailable');
  }

  // Circuit breaker state
  const cbState = circuitBreaker ? `
    <strong>Circuit Breaker:</strong><br>
    • State: ${circuitBreaker.state}<br>
    • Failures: ${circuitBreaker.failureCount}<br>
    • Half-open attempts: ${circuitBreaker.halfOpenAttempts}<br><br>
  ` : '';

  // Offline status
  const offlineStatus = isOffline() ? '<strong>Network:</strong> Offline<br><br>' : '<strong>Network:</strong> Online<br><br>';

  // Recent errors
  let errorsHtml = '<strong>Recent Errors:</strong><br>';
  try {
    const storage = chrome.storage.local.get('errorHistory');
    const errorHistory = storage.errorHistory || [];
    if (errorHistory.length > 0) {
      errorHistory.slice(-10).forEach(err => {
        errorsHtml += `• ${err.message || 'Unknown error'}<br>`;
      });
    } else {
      errorsHtml += '• No recent errors<br>';
    }
  } catch (e) {
    errorsHtml += '• Unable to read error history<br>';
  }

  // Tab watcher status
  let tabsHtml = '<strong>Active Tabs:</strong><br>';
  try {
    const tabs = await chrome.tabs.query({active: true, currentWindow: true});
    tabs.forEach((tab, i) => {
      tabsHtml += `  [${i+1}] ${tab.title || 'Untitled'} (${tab.url.substring(0, 50)}...)<br>`;
    });
  } catch (e) {
    tabsHtml = '• Unable to query tabs<br>';
  }

  content.innerHTML = `
    ${systemInfo}
    ${offlineStatus}
    ${connections.join('<br>')}
    ${cbState}
    ${tabsHtml}
    ${errorsHtml}

    <hr style="border:none;border-top:1px solid #333;margin:12px 0;">
    <small style="color:#666;">Click "Refresh" to update this view.</small>
  `;

  // Store global reference for refresh
  window.rabbitDebug = {
    refresh: () => openDebugView()
  };

  // Auto-refresh every 5 seconds
  setInterval(() => {
    const contentEl = document.getElementById('debug-content');
    if (contentEl && contentEl.parentElement.id === 'rabbit-debug-panel') {
      openDebugView();
    }
  }, 5000);
}

// Export for use in other modules
export { openDebugView };