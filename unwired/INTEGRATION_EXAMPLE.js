/**
 * Integration Example - WHITE RABBIT MINI
 * Shows how to wire all error handling components together
 */

// === Module Imports ===
import {
  LayerError,
  ERROR_CODES,
  SafeExecute,
  RetryWithBackoff,
  CircuitBreaker,
  GracefulDegradation,
  OfflineDetector,
  getErrorHandler,
  getErrorUI
} from './mini/error-handling.js';

import {
  ErrorDisplay,
  ErrorHistory,
  ErrorToast,
  getErrorUI as getUIManager
} from './mini/error-ui.js';

// === Global Configuration ===
const CONFIG = {
  // Protocol layer
  protocol: {
    safeExecuteOptions: {
      logLevel: 'warn',
      onError: error => console.error('[Protocol]', error),
      onFallback: (type, fallback) => {
        console.log(`[Protocol] ${type} fallback triggered`);
      }
    }
  },

  // Network calls
  network: {
    maxRetries: 3,
    baseDelay: 100,
    maxDelay: 5000
  },

  // Auto-actions
  autoActions: {
    failureThreshold: 3,
    resetTimeout: 10000
  },

  // Model handling
  model: {
    fallbackModel: 'gpt-4-turbo',
    simplePrompt: 'Try again with a simpler request'
  },

  // Offline detection
  offline: {
    checkInterval: 30000
  }
};

// === Initialize Error Handler ===
const errorHandler = getErrorHandler({
  onError: (error, context) => {
    console.error('[GlobalErrorHandler]', error, context);
    // Log to external service if needed
  },
  ...CONFIG.protocol,
  retryOptions: CONFIG.network,
  circuitBreakerOptions: CONFIG.autoActions
});

// === Initialize Error UI ===
const errorUI = getUIManager({
  onError: (error, context) => {
    console.error('[ErrorUI]', error, context);
  }
});

// === Mount UI Components ===
async function mountErrorUI() {
  await errorUI.mount();
  
  // Initialize individual components if needed
  const history = new ErrorHistory();
  await history.load();
  
  console.log('[Integration] Error UI mounted');
}

// === Protocol Layer Wrapper ===
async function safeExecute(action, fallback = null) {
  const safeExec = new SafeExecute(CONFIG.protocol.safeExecuteOptions);
  return await safeExec.execute(action, fallback);
}

// === Network Call with Retry ===
async function callLLM(model, prompt, options = {}) {
  const retry = new RetryWithBackoff(CONFIG.network);
  
  const action = async () => {
    // Your existing LLM call logic
    return await fetchLLM(model, prompt, options);
  };

  try {
    return await retry.execute(action, {
      action: 'LLM API call',
      model: model
    });
  } catch (error) {
    // Show error to user
    if (error instanceof LayerError) {
      errorUI.showError(error, {
        action: 'LLM call',
        model: model
      });
    }
    throw error;
  }
}

// === Auto-Action with Circuit Breaker ===
async function performAutoAction(action) {
  const circuit = new CircuitBreaker(CONFIG.autoActions);
  
  if (!circuit.isAvailable()) {
    throw new LayerError(
      'CIRCUIT_OPEN',
      'Auto-actions temporarily disabled. Please try again later.',
      { delivered: false }
    );
  }

  try {
    return await circuit.execute(action);
  } catch (error) {
    // Log circuit state for debugging
    console.error('[AutoAction] Circuit state:', circuit.getStateInfo());
    throw error;
  }
}

// === Model Call with Graceful Degradation ===
async function executeModelCall(model, prompt) {
  const graceful = new GracefulDegradation({
    simplePrompt: CONFIG.model.simplePrompt,
    fallbackModel: CONFIG.model.fallbackModel
  });

  const errorHandlerInstance = getErrorHandler();

  try {
    return await errorHandlerInstance.retry.execute(async () => {
      return await callModel(model, prompt);
    });
  } catch (error) {
    const suggestion = await errorHandlerInstance.handleModelFailure(error, prompt);
    
    if (suggestion) {
      errorUI.showError(new LayerError('MODEL_ERROR', suggestion), {
        context: 'model failure'
      });

      if (graceful.shouldUseFallback(error)) {
        console.log('[Model] Using fallback model:', graceful.getFallbackModel());
        return await callModel(graceful.getFallbackModel(), prompt);
      }
    }

    throw error;
  }
}

// === Offline Detection ===
async function setupOfflineDetection() {
  const offlineDetector = new OfflineDetector(CONFIG.offline);

  offlineDetector.callbacks.onStatusChange = isOnline => {
    if (!isOnline) {
      errorUI.notifyOffline();
      errorUI.showError(new LayerError('OFFLINE', 'You are offline. Actions will queue.'));
    } else {
      errorUI.notifyOnline();
    }
  };

  offlineDetector.callbacks.onOffline = () => {
    console.log('[Offline] Notification sent to user');
  };

  offlineDetector.callbacks.onOnline = () => {
    console.log('[Online] Connection restored');
  };

  offlineDetector.start();
  return offlineDetector;
}

// === Main Initialization ===
async function initializeErrorHandling() {
  console.log('[Integration] Initializing error handling...');

  // Mount UI
  await mountErrorUI();

  // Setup offline detection
  const offlineDetector = await setupOfflineDetection();

  console.log('[Integration] Error handling ready');
  console.log('[Integration] Circuit breaker state:', errorHandler.getCircuitState());
}

// === Export ===
export {
  safeExecute,
  callLLM,
  performAutoAction,
  executeModelCall,
  initializeErrorHandling
};

// === Auto-run in browser ===
if (typeof window !== 'undefined') {
  window.initializeErrorHandling = initializeErrorHandling;
  window.safeExecute = safeExecute;
  window.errorHandler = errorHandler;
  window.errorUI = errorUI;
}
