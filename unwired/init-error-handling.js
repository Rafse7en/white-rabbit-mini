/**
 * Quick Start - Initialize Error Handling
 * Add this single line to your background.js or main entry point:
 * 
 * import './mini/init-error-handling.js';
 */

// === Configuration ===
const config = {
  // Protocol layer settings
  protocol: {
    logLevel: 'warn',          // 'debug' | 'warn' | 'info'
    maxRetries: 3,
    baseDelay: 100,            // ms
    maxDelay: 5000,            // ms
    failureThreshold: 3,       // circuit breaker failures before open
    resetTimeout: 10000,       // ms - time before circuit tries half-open
    offlineCheckInterval: 30000 // ms
  },

  // Models
  models: {
    fallbackModel: 'gpt-4-turbo', // Your preferred fallback
    simplePrompt: 'Try again with a simpler request'
  },

  // UI
  ui: {
    showToasts: true,
    showErrorPanel: true,
    showOfflineIndicator: true
  }
};

// === Initialize ===
async function initErrorHandling() {
  try {
    // Import modules (will work in browser environment)
    const { getErrorHandler, getErrorUI, LayerError, ERROR_CODES } = await import('./mini/error-handling.js');
    const { getErrorUI: getUIManager } = await import('./mini/error-ui.js');

    // Create global instances
    window.errorHandler = getErrorHandler({
      onError: (error, context) => {
        console.error('[WHITE RABBIT MINI] Error:', error, context);
      },
      safeExecuteOptions: {
        logLevel: config.protocol.logLevel,
        onError: error => console.error('[Protocol]', error),
        onFallback: (type, fallback) => {
          console.log(`[Protocol] ${type} fallback triggered`);
        }
      },
      retryOptions: {
        maxRetries: config.protocol.maxRetries,
        baseDelay: config.protocol.baseDelay,
        maxDelay: config.protocol.maxDelay
      },
      circuitBreakerOptions: {
        failureThreshold: config.protocol.failureThreshold,
        resetTimeout: config.protocol.resetTimeout
      }
    });

    window.errorUI = getUIManager({
      onError: (error, context) => {
        console.error('[ErrorUI]', error, context);
      }
    });

    // Mount UI components
    await window.errorUI.mount();

    // Setup offline detection
    const offlineDetector = new (await import('./mini/error-handling.js')).OfflineDetector({
      checkInterval: config.protocol.offlineCheckInterval,
      onStatusChange: isOnline => {
        if (!isOnline) {
          window.errorUI.notifyOffline();
          if (config.ui.showOfflineIndicator) {
            window.errorUI.showError(new LayerError('OFFLINE', 'You are offline. Actions will queue.'));
          }
        } else {
          window.errorUI.notifyOnline();
        }
      }
    });

    offlineDetector.start();

    // Log initialization
    console.log('[WHITE RABBIT MINI] Error handling initialized');
    console.log('[WHITE RABBIT MINI] Circuit breaker state:', window.errorHandler.getCircuitState());

    return {
      errorHandler: window.errorHandler,
      errorUI: window.errorUI,
      offlineDetector,
      config
    };
  } catch (error) {
    console.error('[WHITE RABBIT MINI] Failed to initialize error handling:', error);
    throw error;
  }
}

// === Auto-run ===
if (typeof window !== 'undefined' && document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initErrorHandling);
} else if (typeof window !== 'undefined') {
  initErrorHandling();
}

// === Exports for other modules ===
export { initErrorHandling, config };
