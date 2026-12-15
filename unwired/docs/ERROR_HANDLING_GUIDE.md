> **REFERENCE ONLY — NEVER INTEGRATED.** This document describes a subsystem that was written in November 2026 but never wired into the shipped extension. Statements below about integration, readiness, file locations under `mini/`, and measured results are historical or aspirational, not descriptions of the shipping product. See `unwired/README.md` for what is actually true.

# Error Handling Implementation Guide

This guide shows how to integrate the new error handling system into WHITE RABBIT MINI.

## Quick Start

### 1. Initialize the Error Handler

Add this to your `background.js` or main entry point:

```javascript
import { getErrorHandler } from './mini/error-handling.js';
import { getErrorUI } from './mini/error-ui.js';

// Initialize error handling
const errorHandler = getErrorHandler({
  onError: (error, context) => {
    console.error('[ErrorHandler]', error);
    // Custom error logging
  },
  safeExecuteOptions: {
    logLevel: 'warn',
    onFallback: (type, fallback) => {
      console.log(`[SafeExecute] Using ${type} fallback`);
    }
  },
  retryOptions: {
    maxRetries: 3,
    baseDelay: 100
  },
  circuitBreakerOptions: {
    failureThreshold: 3,
    resetTimeout: 10000
  }
});

// Initialize error UI
const errorUI = getErrorUI({
  onError: (error, context) => {
    console.error('[ErrorUI]', error);
  }
});

// Mount UI components
await errorUI.mount();
```

### 2. Protocol Layer Error Handling

Replace direct protocol calls with `safeExecute`:

```javascript
// Before:
async function executeProtocolAction(action) {
  return await action();
}

// After:
async function executeProtocolAction(action, fallback = null) {
  const errorHandler = getErrorHandler();
  return await errorHandler.safeExecute.execute(action, fallback);
}

// Example usage:
const safeExecute = new SafeExecute({
  onError: error => console.error('[Protocol]', error),
  onFallback: (type, fallback) => logAndContinue(type, fallback)
});

async function safeExecute(action, fallback = null) {
  try {
    return await action();
  } catch (e) {
    const code = safeExecute.extractErrorCode(e);
    
    if (code === ERROR_CODES.NODE_DETACHED || code === ERROR_CODES.TARGET_CHANGED) {
      logAndContinue('Target gone', fallback);
    } else if (code === ERROR_CODES.TIMEOUT) {
      showUserNotice('Action timed out', fallback);
    } else {
      console.warn('[Agent]', e.message);
      fallback?.();
    }
  }
}
```

### 3. Network/API Calls with Retry

Wrap network calls with `RetryWithBackoff`:

```javascript
import { RetryWithBackoff } from './mini/error-handling.js';

const retry = new RetryWithBackoff({
  maxRetries: 3,
  baseDelay: 100,
  maxDelay: 5000
});

async function callLLMAPI(model, prompt, options = {}) {
  const action = async () => {
    // Your existing API call logic
    return await fetchLLM(model, prompt, options);
  };

  try {
    return await retry.execute(action, {
      action: 'LLM API call',
      model: model
    });
  } catch (error) {
    // Handle non-retryable errors
    if (!retry.isRetryable(error)) {
      throw error;
    }
    throw new LayerError(ERROR_CODES.TIMEOUT, `LLM API failed: ${error.message}`);
  }
}
```

### 4. Circuit Breaker for Auto-Actions

Protect auto-actions with circuit breaker:

```javascript
import { CircuitBreaker } from './mini/error-handling.js';

const circuitBreaker = new CircuitBreaker({
  failureThreshold: 3,
  resetTimeout: 10000,
  halfOpenMaxRequests: 1
});

async function performAutoAction(action) {
  const state = circuitBreaker.getState();
  
  if (state === 'OPEN') {
    // Show user-friendly message
    throw new LayerError(
      'CIRCUIT_OPEN',
      'Auto-actions temporarily disabled due to repeated failures. Please try again later.',
      { delivered: false }
    );
  }

  try {
    return await circuitBreaker.execute(action);
  } catch (error) {
    // Log circuit state for debugging
    console.error('[AutoAction] Failed. Circuit state:', circuitBreaker.getStateInfo());
    throw error;
  }
}
```

### 5. Graceful Degradation for Model Failures

Handle model-specific failures gracefully:

```javascript
import { GracefulDegradation } from './mini/error-handling.js';

const gracefulDegradation = new GracefulDegradation({
  simplePrompt: 'Try again with a simpler request',
  fallbackModel: 'gpt-4-turbo' // Your fallback model
});

async function executeWithDegradation(model, prompt) {
  const errorHandler = getErrorHandler();
  
  try {
    return await errorHandler.retry.execute(async () => {
      return await callModel(model, prompt);
    });
  } catch (error) {
    const suggestion = await errorHandler.handleModelFailure(error, prompt);
    
    if (suggestion) {
      // Show user suggestion
      showUserNotice(suggestion);
      
      // Optionally retry with fallback
      if (gracefulDegradation.shouldUseFallback(error)) {
        return await callModel(gracefulDegradation.getFallbackModel(), prompt);
      }
    }
    
    throw error;
  }
}
```

### 6. Offline Detection

Detect and handle offline state:

```javascript
import { OfflineDetector } from './mini/error-handling.js';

const offlineDetector = new OfflineDetector({
  checkInterval: 30000,
  onStatusChange: isOnline => {
    if (!isOnline) {
      errorUI.notifyOffline();
      showUserNotice('You are offline. Actions will queue.');
    } else {
      errorUI.notifyOnline();
    }
  },
  onOffline: () => console.log('[Offline] Notification sent'),
  onOnline: () => console.log('[Online] Connection restored')
});

// Start monitoring
offlineDetector.start();
```

### 7. Error UI Integration

Display errors to users:

```javascript
import { ErrorToast } from './mini/error-handling.js';
import { ErrorDisplay, ErrorHistory } from './mini/error-ui.js';

// Simple toast
const toast = new ErrorToast({
  container: document.body,
  duration: 5000,
  position: 'top-right'
});

toast.show('Action failed', 'error', 'Retry');

// Full error display with history
const errorDisplay = new ErrorDisplay({
  container: document.getElementById('error-display'),
  maxErrors: 10,
  autoClear: true,
  onError: (error, context) => {
    console.error('[ErrorDisplay]', error);
  }
});

errorDisplay.add(new LayerError('TIMEOUT', 'Operation timed out', {
  delivered: true,
  details: { action: 'click', target: 'button#submit' }
});
```

## Error Codes Reference

| Code | Description | Retryable | Fallback |
|------|-------------|-----------|----------|
| `NODE_DETACHED` | Element no longer in page | No | Yes |
| `TARGET_CHANGED` | Element changed unexpectedly | No | Yes |
| `TIMEOUT` | Operation exceeded time limit | Yes | Yes |
| `AMBIGUOUS_TARGET` | Multiple elements match | No | No |
| `CAPTURE_FAILED` | Failed to observe page | Yes | No |
| `NAVIGATION_FAILED` | Page load failed | Yes | No |
| `INTERNAL` | Internal error | Yes | No |
| `CIRCUIT_OPEN` | Circuit breaker open | N/A | Yes |

## Configuration Examples

### Strict Error Handling
```javascript
const strictErrorHandler = getErrorHandler({
  onError: (error, context) => {
    // Log to external service
    sendToErrorTracking(error, context);
  },
  safeExecuteOptions: {
    logLevel: 'debug',
    onFallback: (type, fallback) => {
      console.error(`[Strict] ${type} fallback triggered`);
    }
  }
});
```

### Minimal Error Handling
```javascript
const minimalErrorHandler = getErrorHandler({
  onError: () => {} // Silent
});
```

## Best Practices

1. **Always use `safeExecute`** for protocol layer actions
2. **Wrap network calls** with `RetryWithBackoff`
3. **Use circuit breaker** for auto-actions that can fail repeatedly
4. **Implement graceful degradation** for model-specific errors
5. **Monitor offline state** to queue actions appropriately
6. **Display errors to users** with `ErrorDisplay` or `ErrorToast`
7. **Log errors** using `ErrorHistory` for debugging

## Migration Checklist

- [ ] Initialize `getErrorHandler()` in background.js
- [ ] Initialize `getErrorUI()` and mount it
- [ ] Wrap all protocol actions with `safeExecute`
- [ ] Add retry logic to network/API calls
- [ ] Implement circuit breaker for auto-actions
- [ ] Add graceful degradation for model failures
- [ ] Integrate offline detection
- [ ] Test error scenarios (timeout, network loss, etc.)

## Testing

Test your implementation with these scenarios:

```javascript
// Test timeout handling
await retry.execute(async () => {
  await new Promise(resolve => setTimeout(resolve, 10000)); // Too slow
}, { action: 'timeout test' });

// Test circuit breaker
const circuit = new CircuitBreaker({ failureThreshold: 2 });
await circuit.execute(async () => { throw new Error('fail'); });
await circuit.execute(async () => { throw new Error('fail'); });
// Circuit should now be OPEN
await circuit.execute(async () => { throw new Error('fail'); }); // Should fail immediately

// Test offline detection
offlineDetector.start();
navigator.onLine = false; // Simulate offline
```

## Support

For issues or questions about error handling:
- Check `ErrorHistory.getStats()` for patterns
- Review circuit breaker state with `circuitBreaker.getStateInfo()`
- Use `errorUI.getCircuitState()` for UI debugging
