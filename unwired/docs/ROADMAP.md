> **REFERENCE ONLY — NEVER INTEGRATED.** This document describes a subsystem that was written in November 2026 but never wired into the shipped extension. Statements below about integration, readiness, file locations under `mini/`, and measured results are historical or aspirational, not descriptions of the shipping product. See `unwired/README.md` for what is actually true.

# WHITE RABBIT MINI - Next Steps Roadmap

## 🎯 Priority 1: Polish & Polish (Low Effort, High Impact)

### 1.1 Keyboard Shortcuts
- `Ctrl+Shift+R` - Recall last message (like `Alt+Up`)
- `Ctrl+Shift+L` - List recent conversations
- `Ctrl+Shift+E` - Export current conversation

### 1.2 Context Menu Integration
- Right-click on page → "Chat with WHITE RABBIT MINI"
- "Summarize this page"
- "Extract code from this page"

### 1.3 Settings Panel Enhancements
- Conversation export button
- Keyboard shortcut configuration
- Theme toggle (light/dark)
- Auto-close sidepanel after X minutes

## 🎯 Priority 2: AI Features (Medium Effort)

### 2.1 Page Context Awareness
```javascript
// When user asks "What does this page do?"
- Inject lightweight DOM analyzer
- Summarize page structure in background
- Send to AI with context
```

### 2.2 Smart Follow-ups
```javascript
// Auto-suggest follow-up questions based on:
- Conversation history
- Page content (if relevant)
- User's typical queries
```

### 2.3 Multi-Step Task Queue
```javascript
// Instead of blocking on "running":
- Break complex tasks into steps
- Show progress: "Step 1/3: Researching..."
- Allow user to review before continuing
```

## 🎯 Priority 3: Performance & Reliability (Medium Effort)

### 3.1 Connection Pooling
```javascript
// Reuse existing port connections:
- Don't disconnect on idle
- Maintain connection pool (max 5)
- Auto-reconnect on disconnect
```

### 3.2 Background Worker Optimization
```javascript
// Split heavy operations:
- Separate worker for model resolution
- Separate worker for API calls
- Keep main worker lightweight
```

### 3.3 IndexedDB Cleanup
```javascript
// Prevent database bloat:
- Auto-delete old conversation data (older than 90 days)
- Compress large blobs
- Periodic vacuum on idle
```

## 🎯 Priority 4: Developer Experience (Low Effort)

### 4.1 DevTools Panel
```javascript
// Chrome DevTools → "WHITE RABBIT MINI" tab:
- View active connections
- See conversation history
- Inspect circuit breaker state
- Clear error history
```

### 4.2 Testing Harness
```javascript
// Simple test runner:
- Mock API responses
- Test offline behavior
- Test circuit breaker thresholds
- Verify tab watcher events
```

### 4.3 TypeScript Migration (Future)
```javascript
// Gradual migration path:
- Add types to new modules first
- Type the API client
- Type the chat engine
```

## 🎯 Priority 5: Advanced Features (High Effort)

### 5.1 Collaborative Chat
```javascript
// Multiple users on same tab:
- Shared conversation state
- User presence indicators
- Real-time sync via background worker
```

### 5.2 Voice Commands
```javascript
// Hands-free operation:
- "Hey Rabbit, summarize this page"
- "Hey Rabbit, what did we discuss?"
- Requires SpeechRecognition API
```

### 5.3 Plugin System
```javascript
// Extensible architecture:
- Define plugin interface
- Allow users to add custom models
- Support custom API endpoints
```

## 📊 Recommended Implementation Order

### Week 1-2: Quick Wins
- [ ] Keyboard shortcuts
- [ ] Context menu integration
- [ ] Settings panel enhancements
- [ ] DevTools panel

### Week 3-4: AI Features
- [ ] Page context awareness
- [ ] Smart follow-ups
- [ ] Multi-step task queue

### Week 5-6: Performance
- [ ] Connection pooling
- [ ] IndexedDB cleanup
- [ ] Background worker optimization

## 🔧 Quick Implementation Examples

### Keyboard Shortcuts (5 minutes)
```javascript
// In mini-worker.js
chrome.commands.registerCommand('open-panel', () => {
  chrome.sidePanel.open({tabId: chrome.tabs.activeId});
});

// In manifest.json
"commands": {
  "open-panel": {
    "suggested_key": {"default": "Ctrl+Shift+R"}
  }
}
```

### Context Menu (10 minutes)
```javascript
// In mini-worker.js
chrome.contextMenus.create({
  id: 'chat-with-rabbit',
  title: 'Chat with WHITE RABBIT MINI',
  contexts: ['page']
});

chrome.contextMenus.onClicked.addListener((info) => {
  chrome.runtime.sendMessage({type: 'rabbit.openChat'});
});
```

### DevTools Panel (15 minutes)
```javascript
// In mini-worker.js
chrome.devtools.panels.create(
  'WHITE RABBIT MINI',
  'icons/icon-32.png',
  'debug.html' // Simple HTML page showing state
);
```

## 💬 What Would You Like to Build Next?

**Choose your focus:**
1. Polish & UX improvements (quick wins)
2. AI/LLM features (make it smarter)
3. Performance & reliability (make it faster)
4. Developer tools (make it easier to work with)
5. Advanced features (stretch goals)

Or tell me a specific feature you want to implement! 🚀