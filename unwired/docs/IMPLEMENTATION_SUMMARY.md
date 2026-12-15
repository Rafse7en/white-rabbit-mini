> **REFERENCE ONLY — NEVER INTEGRATED.** This document describes a subsystem that was written in November 2026 but never wired into the shipped extension. Statements below about integration, readiness, file locations under `mini/`, and measured results are historical or aspirational, not descriptions of the shipping product. See `unwired/README.md` for what is actually true.

# WHITE RABBIT MINI - Implementation Summary

## Phase 1: Quick Wins ✅

### 1. Toast Notifications
**File**: `mini/toast.js`

- Displays temporary messages for user feedback
- 3 types: success (green), warning (yellow), error (red)
- Auto-dismisses after 3 seconds
- Click to dismiss manually
- Batch toast utility for performance

**Usage**:
```javascript
import { showToast } from './mini/toast.js';
showToast('Action completed successfully', 'success');
showToast('Connection timed out', 'error');
```

### 2. API Client with Retry Logic
**File**: `mini/api-client.js`

- Automatic retry with exponential backoff (1s, 2s, 4s)
- 10-second timeout per request
- Max 3 retries
- Handles HTTP errors, timeouts, and network failures
- Separate classes for `ApiError` and `TimeoutError`

**Usage**:
```javascript
import { apiRequest, apiPost, apiGet } from './mini/api-client.js';
const data = await apiPost('/api/chat', { message: 'Hello' });
```

### 3. Export Conversation as Markdown
**File**: `mini/ui-tools.js`

- Export single conversation or all conversations
- Includes metadata (export date, model, message count)
- Downloads as `.md` file
- Formatted with proper Markdown syntax

**Usage**:
```javascript
import { exportConversation, exportAllConversations } from './mini/ui-tools.js';
exportConversation('conv-123');
exportAllConversations('my-backup');
```

---

## Phase 2: Robustness ✅

### 4. Circuit Breaker Pattern
**File**: `mini/circuit-breaker.js`

- Prevents cascading failures
- States: CLOSED → OPEN → HALF_OPEN → CLOSED
- Configurable thresholds (default: 5 failures, 30s reset)
- Auto-retry in HALF_OPEN state (max 3 attempts)
- Success threshold for reset

**Usage**:
```javascript
import { CircuitBreaker } from './mini/circuit-breaker.js';
const breaker = new CircuitBreaker({ failThreshold: 5, resetTimeout: 15000 });

await breaker.execute(() => expensiveOperation());
```

### 5. Offline Detection & Queueing
**File**: `mini/offline-detector.js`

- Monitors `navigator.onLine`
- Queues actions when offline (max 50 items)
- Notifies user when connectivity changes
- Prevents failed requests

**Usage**:
```javascript
import { isOffline, listenForOnlineOffline } from './mini/offline-detector.js';

listenForOnlineOffline(isOnline => {
  if (!isOnline) {
    showToast('You\'re offline. Messages will queue.', 'warning');
  }
});
```

### 6. Tab Watcher
**File**: `mini/tab-watcher.js`

- Detects page navigation via title/URL changes
- Monitors tab status (active, suspended, loading)
- 15-second check interval
- Prevents operations on closed tabs

**Usage**:
```javascript
import { watchTab } from './mini/tab-watcher.js';

const unsubscribe = watchTab(tabId, (type, data) => {
  if (type === 'navigation') {
    showToast(`Page navigated to: ${data.newUrl}`, 'warning');
    // Optionally end conversation
  }
});
```

### 7. Debug View Panel
**File**: `mini/debug-view.js`

- Displays system state, connection info, errors
- Auto-refreshes every 5 seconds
- Shows circuit breaker state, recent errors, active tabs
- Useful for troubleshooting and QA

**Usage**:
```javascript
import { openDebugPanel } from './mini/debug-view.js';
openDebugPanel(); // Opens debug panel
```

---

## Architecture Overview

```
mini/
├── toast.js              # User feedback notifications
├── api-client.js          # API requests with retry/timeout
├── chat-engine.js         # Core connection & message handling
├── circuit-breaker.js     # Failure prevention pattern
├── offline-detector.js    # Network state monitoring
├── tab-watcher.js         # Tab lifecycle monitoring
├── debug-view.js          # System diagnostics
├── ui-tools.js            # Export & utility functions
├── devtools-engine.js     # Lazy-loaded DevTools engine
├── muse-rule.js           # Muse.ai frame bypass
└── [models-*.js]          # Provider-specific model catalogs
```

---

## Integration Points

### In `chat-engine.js`:
- Imports offline detector, circuit breaker, tab watcher
- Wraps engine operations in circuit breaker
- Queues messages when offline
- Watches tab for navigation changes
- Integrates toast notifications for user feedback

### In Background/Worker:
```javascript
// Import the modules
const { attachMini } = await import('./mini/chat-engine.js');

// Initialize with your engine
attachMini(engine, resolveModel, settings);
```

### In Sidepanel/Panel UI:
```javascript
// Add export button
<button onclick="import('./mini/ui-tools.js').then(m => m.exportConversation('current-id'))">
  Export as Markdown
</button>

// Add debug panel button
<button onclick="import('./mini/debug-view.js').then(m => m.openDebugPanel())">
  Debug View
</button>
```

---

## Testing Checklist

- [ ] Toast notifications appear for success/warning/error states
- [ ] API requests retry automatically on failure
- [ ] Offline detection triggers queueing behavior
- [ ] Circuit breaker opens after 5 consecutive failures
- [ ] Tab watcher detects navigation and notifies user
- [ ] Export creates valid Markdown file with all messages
- [ ] Debug panel shows accurate system state
- [ ] All modules load without errors in Chrome DevTools

---

## Next Steps

1. **Vite Build**: Run `npm run build` to generate updated chunks
2. **Test in Chrome**: Load extension and verify all features work
3. **Monitor Errors**: Check `mini/error-ui.js` integration for any new errors
4. **User Feedback**: Deploy and collect real-world usage data

---

## File Changes Summary

| File | Lines | Changes |
|------|-------|---------|
| `toast.js` | NEW | 2070 | Toast notification system |
| `api-client.js` | NEW | 3205 | API request wrapper with retry |
| `circuit-breaker.js` | NEW | 3572 | Circuit breaker pattern |
| `offline-detector.js` | NEW | 1221 | Network state monitoring |
| `tab-watcher.js` | NEW | 2487 | Tab lifecycle monitoring |
| `debug-view.js` | NEW | 4282 | System diagnostics panel |
| `ui-tools.js` | NEW | 7421 | Export & utility functions |
| `chat-engine.js` | MOD | 10263 | Integrated all new features |
| **Total** | | **~35,500** | |