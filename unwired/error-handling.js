/**
 * Error Handling Module - WHITE RABBIT MINI
 * Implements protocol layer error handling, retry logic, circuit breaker, and graceful degradation
 */

// === Constants ===
const ERROR_CODES = {
  NODE_DETACHED: 'NODE_DETACHED',
  TARGET_CHANGED: 'TARGET_CHANGED',
  AMBIGUOUS_TARGET: 'AMBIGUOUS_TARGET',
  TIMEOUT: 'TIMEOUT',
  CAPTURE_FAILED: 'CAPTURE_FAILED',
  NAVIGATION_FAILED: 'NAVIGATION_FAILED',
  INTERNAL: 'INTERNAL'
};

const RETRY_CONFIG = {
  maxRetries: 3,
  baseDelay: 100, // ms
  maxDelay: 5000, // ms
  randomize: true
};

const CIRCUIT_CONFIG = {
  failureThreshold: 3,
  resetTimeout: 10000, // ms
  halfOpenMaxRequests: 1
};

const OFFLINE_CHECK_INTERVAL = 30000; // ms

// === Error Class ===
class LayerError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'LayerError';
    this.code = code;
    this.delivered = options.delivered ?? false;
    this.hint = options.hint ?? getErrorHint(code, this.delivered);
    this.details = options.details;
    this.partial = options.partial;
    
    // Stack trace for debugging
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, LayerError);
    }
  }

  toProtocol() {
    return {
      code: this.code,
      message: this.message,
      delivered: this.delivered,
      hint: this.hint,
      ...(this.details !== undefined ? { details: this.details } : {})
    };
  }
}

function getErrorHint(code, delivered) {
  const hints = {
    [ERROR_CODES.NODE_DETACHED]: 'Element no longer in page. Take a new snapshot and choose again.',
    [ERROR_CODES.TARGET_CHANGED]: 'Element is no longer as shown. Take a new snapshot and choose again.',
    [ERROR_CODES.AMBIGUOUS_TARGET]: 'Multiple elements match. Use a ref, or add name, nth or within.',
    [ERROR_CODES.TIMEOUT]: 'Operation timed out. Try again with a simpler action.',
    [ERROR_CODES.CAPTURE_FAILED]: 'Page could not be observed. Try again after it has loaded.',
    [ERROR_CODES.NAVIGATION_FAILED]: 'Page could not be loaded. Check the address or take a snapshot.',
    [ERROR_CODES.INTERNAL]: 'An internal error occurred.'
  };
  return hints[code] ?? (delivered === false 
    ? 'Nothing dispatched; safe to retry.' 
    : 'Input was delivered; do not retry blindly.');
}

// === Safe Execute Wrapper ===
class SafeExecute {
  constructor({
    onError = null,
    onFallback = null,
    logLevel = 'warn'
  } = {}) {
    this.onError = onError;
    this.onFallback = onFallback;
    this.logLevel = logLevel;
    this.logger = console;
  }

  async execute(action, fallback = null) {
    try {
      return await action();
    } catch (e) {
      return this.handleError(e, fallback);
    }
  }

  handleError(error, fallback) {
    const code = this.extractErrorCode(error);
    
    // Log based on level
    if (this.logLevel === 'debug') this.logger.debug('[SafeExecute]', error);
    else if (this.logLevel === 'warn' || this.logLevel === 'info') {
      this.logger.warn('[SafeExecute]', error.message ?? error);
    }

    // Handle specific error codes
    if (code === ERROR_CODES.NODE_DETACHED || code === ERROR_CODES.TARGET_CHANGED) {
      this.logger.info('[SafeExecute] Target gone - using fallback', fallback);
      if (this.onFallback) this.onFallback('target-gone', fallback);
      return fallback?.();
    }

    if (code === ERROR_CODES.TIMEOUT) {
      this.logger.warn('[SafeExecute] Action timed out', fallback);
      if (this.onFallback) this.onFallback('timeout', fallback);
      return fallback?.();
    }

    if (this.onError) {
      this.onError(error);
    }

    // Default: warn and use fallback if provided
    if (fallback && this.onFallback) {
      this.onFallback('error', fallback);
      return fallback?.();
    }

    return null;
  }

  extractErrorCode(error) {
    if (!error) return null;
    
    // Check for code property
    if (error.code) return error.code;
    
    // Check for protocol errors with .toProtocol()
    if (error.toProtocol) {
      const proto = error.toProtocol();
      if (proto.code) return proto.code;
    }

    // Check error message for patterns
    const msg = (error.message ?? '').toLowerCase();
    if (/timeout/i.test(msg)) return ERROR_CODES.TIMEOUT;
    if (/detached|gone/i.test(msg)) return ERROR_CODES.NODE_DETACHED;
    if (/changed/i.test(msg)) return ERROR_CODES.TARGET_CHANGED;
    if (/ambiguous/i.test(msg)) return ERROR_CODES.AMBIGUOUS_TARGET;

    return null;
  }
}

// === Retry with Exponential Backoff ===
class RetryWithBackoff {
  constructor(config = {}) {
    this.config = {
      ...RETRY_CONFIG,
      ...config
    };
  }

  async execute(action, context = {}) {
    let lastError = null;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      if (attempt > 0) {
        await this.delay(this.calculateDelay(attempt));
      }

      try {
        return await action();
      } catch (error) {
        lastError = error;

        // Don't retry on non-retryable errors
        if (!this.isRetryable(error)) {
          throw error;
        }

        // Check if we should continue retrying
        if (attempt >= this.config.maxRetries) {
          throw new LayerError(
            ERROR_CODES.TIMEOUT,
            `Action failed after ${attempt + 1} retries: ${error.message}`,
            { delivered: true, details: lastError }
          );
        }
      }
    }

    throw lastError;
  }

  isRetryable(error) {
    const msg = (error.message ?? '').toLowerCase();
    const code = error.code;

    // Always retry timeouts
    if (code === ERROR_CODES.TIMEOUT || /timeout/i.test(msg)) return true;

    // Retry network-related errors
    if (/network|connection|socket/i.test(msg)) return true;

    // Retry internal errors that might be transient
    if (code === ERROR_CODES.INTERNAL || /internal/i.test(msg)) return true;

    return false;
  }

  calculateDelay(attempt) {
    const delay = this.config.baseDelay * Math.pow(2, attempt - 1);
    const jitter = this.config.randomize
      ? delay * (0.5 + Math.random() * 0.5)
      : delay;
    return Math.min(Math.round(jitter), this.config.maxDelay);
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// === Circuit Breaker Pattern ===
class CircuitBreaker {
  constructor(config = {}) {
    this.config = {
      ...CIRCUIT_CONFIG,
      ...config
    };
    
    this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.halfOpenRequests = 0;
    this.callbacks = {
      onStateChange: null,
      onCircuitOpen: null,
      onCircuitClose: null,
      onHalfOpen: null
    };
  }

  async execute(action) {
    const state = this.getState();

    if (state === 'OPEN') {
      return this.handleOpenState(action);
    }

    if (state === 'HALF_OPEN') {
      return this.handleHalfOpenState(action);
    }

    if (state === 'CLOSED') {
      return this.handleClosedState(action);
    }
  }

  getState() {
    // Check if we should reset the circuit
    if (this.state === 'OPEN' && this.lastFailureTime) {
      const elapsed = Date.now() - this.lastFailureTime;
      if (elapsed >= this.config.resetTimeout) {
        this.state = 'HALF_OPEN';
        this.halfOpenRequests = 0;
        this.callbacks.onStateChange?.('HALF_OPEN');
        this.callbacks.onHalfOpen?.();
      }
    }

    return this.state;
  }

  async handleClosedState(action) {
    try {
      const result = await action();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  async handleOpenState(action) {
    // Reject requests while circuit is open
    throw new LayerError(
      'CIRCUIT_OPEN',
      'Auto-actions temporarily disabled. Please try again later.',
      { delivered: false }
    );
  }

  async handleHalfOpenState(action) {
    this.halfOpenRequests++;
    
    try {
      const result = await action();
      this.onSuccess();
      this.reset();
      return result;
    } catch (error) {
      this.onFailure();
      throw error;
    }
  }

  onSuccess() {
    this.failureCount = 0;
    this.successCount++;
    if (this.state === 'HALF_OPEN') {
      this.state = 'CLOSED';
      this.callbacks.onStateChange?.('CLOSED');
      this.callbacks.onCircuitClose?.();
    }
  }

  onFailure() {
    this.failureCount++;
    this.successCount = 0;
    this.lastFailureTime = Date.now();

    if (this.state === 'HALF_OPEN' && this.halfOpenRequests >= this.config.halfOpenMaxRequests) {
      this.state = 'OPEN';
      this.callbacks.onStateChange?.('OPEN');
      this.callbacks.onCircuitOpen?.();
    } else if (this.state === 'CLOSED' && this.failureCount >= this.config.failureThreshold) {
      this.state = 'OPEN';
      this.callbacks.onStateChange?.('OPEN');
      this.callbacks.onCircuitOpen?.();
    }
  }

  reset() {
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    this.halfOpenRequests = 0;
  }

  isAvailable() {
    return this.state !== 'OPEN';
  }

  getStateInfo() {
    return {
      state: this.state,
      failureCount: this.failureCount,
      successCount: this.successCount,
      lastFailureTime: this.lastFailureTime
    };
  }
}

// === Graceful Degradation ===
class GracefulDegradation {
  constructor(options = {}) {
    this.simplePrompt = options.simplePrompt ?? 'Try again with a simpler request';
    this.fallbackModel = options.fallbackModel ?? null;
    this.callbacks = {
      onDegradation: null,
      onRetryPrompt: null
    };
  }

  async handleModelFailure(error, currentPrompt) {
    const msg = (error.message ?? '').toLowerCase();

    // Check for reasoning/model-specific issues
    if (/reasoning|thinking/i.test(msg)) {
      return this.handleReasoningFailure(currentPrompt);
    }

    if (/token|context|length/i.test(msg)) {
      return this.handleContextExceeded(currentPrompt);
    }

    if (/refused|rejected/i.test(msg)) {
      return this.handleRefusal(currentPrompt);
    }

    return null;
  }

  async handleReasoningFailure(prompt) {
    // Suggest simplifying the prompt
    if (this.callbacks.onRetryPrompt) {
      this.callbacks.onRetryPrompt('reasoning', prompt);
    }
    return this.simplePrompt;
  }

  async handleContextExceeded(prompt) {
    // Suggest breaking into smaller chunks
    if (this.callbacks.onRetryPrompt) {
      this.callbacks.onRetryPrompt('context', prompt);
    }
    return 'Try breaking this into smaller parts and asking separately.';
  }

  async handleRefusal(prompt) {
    // Suggest rephrasing
    if (this.callbacks.onRetryPrompt) {
      this.callbacks.onRetryPrompt('refusal', prompt);
    }
    return 'The model refused this. Try rephrasing in simpler terms.';
  }

  shouldUseFallback(error) {
    const msg = (error.message ?? '').toLowerCase();
    // Use fallback for specific model issues
    return /model not found|no such model/i.test(msg);
  }

  getFallbackModel() {
    return this.fallbackModel;
  }
}

// === Offline Detection ===
class OfflineDetector {
  constructor(options = {}) {
    this.onStatusChange = options.onStatusChange ?? (() => {});
    this.checkInterval = options.checkInterval ?? OFFLINE_CHECK_INTERVAL;
    this.isOnline = navigator.onLine;
    this.callbacks = {
      onOffline: null,
      onOnline: null
    };
  }

  start() {
    this.checkIntervalId = setInterval(() => this.check(), this.checkInterval);
    this.check();
  }

  stop() {
    if (this.checkIntervalId) {
      clearInterval(this.checkIntervalId);
      this.checkIntervalId = null;
    }
  }

  check() {
    const isOnline = navigator.onLine;
    
    if (isOnline !== this.isOnline) {
      this.isOnline = isOnline;
      this.notifyStatusChange(isOnline);
    }
  }

  notifyStatusChange(isOnline) {
    if (isOnline) {
      this.callbacks.onOnline?.();
    } else {
      this.callbacks.onOffline?.();
    }
    this.onStatusChange(isOnline);
  }

  isOnline() {
    return this.isOnline;
  }
}

// === Toast/Notification System ===
class ErrorToast {
  constructor(options = {}) {
    this.container = options.container ?? document.body;
    this.duration = options.duration ?? 5000;
    this.position = options.position ?? 'top-right';
    this.callbacks = {
      onClose: null,
      onClick: null
    };
  }

  show(message, type = 'error', action = null) {
    const toast = document.createElement('div');
    toast.className = `error-toast error-toast-${type}`;
    toast.style.cssText = this.getStyles(type, this.position);

    const icon = this.getIcon(type);
    const actionHtml = action ? `<button class="toast-action">${action}</button>` : '';

    toast.innerHTML = `
      <div class="toast-content">
        <span class="toast-icon">${icon}</span>
        <span class="toast-message">${this.escapeHtml(message)}</span>
        ${actionHtml}
      </div>
      <button class="toast-close">&times;</button>
    `;

    // Close button
    const closeBtn = toast.querySelector('.toast-close');
    closeBtn.addEventListener('click', () => this.dismiss(toast));

    // Action button
    const actionBtn = toast.querySelector('.toast-action');
    if (actionBtn) {
      actionBtn.addEventListener('click', () => {
        this.callbacks.onClick?.(message);
        this.dismiss(toast);
      });
    }

    this.container.appendChild(toast);

    // Auto dismiss
    setTimeout(() => this.dismiss(toast), this.duration);

    return toast;
  }

  getStyles(type, position) {
    const colors = {
      error: '#dc3545',
      warning: '#ffc107',
      info: '#17a2b8',
      success: '#28a745'
    };

    return `
      position: fixed;
      top: 10px;
      right: 10px;
      z-index: 2147483647;
      background: white;
      border-left: 4px solid ${colors[type] || colors.error};
      border-radius: 4px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      min-width: 280px;
      max-width: 400px;
      padding: 12px 16px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: 14px;
      color: #333;
      animation: slideIn 0.3s ease;
    `;
  }

  getIcon(type) {
    const icons = {
      error: '⚠️',
      warning: '⚡',
      info: 'ℹ️',
      success: '✅'
    };
    return icons[type] || icons.error;
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  dismiss(toast) {
    if (!toast.parentNode) return;
    
    toast.style.animation = 'slideOut 0.3s ease forwards';
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-10px)';
    
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 300);

    this.callbacks.onClose?.(toast);
  }
}

// === Global Error Handler ===
class GlobalErrorHandler {
  constructor(options = {}) {
    this.errorToast = new ErrorToast(options.toastOptions);
    this.offlineDetector = new OfflineDetector(options.offlineOptions);
    this.circuitBreaker = new CircuitBreaker(options.circuitBreakerOptions);
    this.retry = new RetryWithBackoff(options.retryOptions);
    this.gracefulDegradation = new GracefulDegradation(options.degradationOptions);
    this.safeExecute = new SafeExecute(options.safeExecuteOptions);

    this.callbacks = {
      onError: options.onError ?? (() => {}),
      onOffline: options.onOffline ?? (() => {}),
      onOnline: options.onOnline ?? (() => {})
    };

    this.setupEventListeners();
  }

  setupEventListeners() {
    window.addEventListener('offline', () => {
      this.callbacks.onOffline?.();
    });

    window.addEventListener('online', () => {
      this.callbacks.onOnline?.();
    });
  }

  handleError(error, context = {}) {
    // Log the error
    console.error('[GlobalErrorHandler]', error);

    // Show toast if UI is available
    if (typeof document !== 'undefined') {
      const message = this.formatErrorMessage(error, context);
      this.errorToast.show(message, 'error', context.action);
    }

    // Call custom error handler
    this.callbacks.onError?.(error, context);
  }

  formatErrorMessage(error, context) {
    if (!error) return 'An unexpected error occurred';
    
    const code = error.code ?? 'UNKNOWN';
    const message = error.message ?? 'Error';
    
    return `${code}: ${message}${context.action ? ` - Action: ${context.action}` : ''}`;
  }

  async safeCall(action, fallback = null) {
    return this.safeExecute.execute(action, fallback);
  }

  async retryCall(action, context = {}) {
    return this.retry.execute(action, context);
  }

  async withCircuitBreaker(action) {
    return this.circuitBreaker.execute(action);
  }

  async handleModelFailure(error, prompt) {
    return this.gracefulDegradation.handleModelFailure(error, prompt);
  }

  shouldRetry(error) {
    return this.retry.isRetryable(error);
  }

  getCircuitState() {
    return this.circuitBreaker.getStateInfo();
  }

  isCircuitOpen() {
    return this.circuitBreaker.state === 'OPEN';
  }

  notifyOffline() {
    this.offlineDetector.callbacks.onOffline?.();
  }

  notifyOnline() {
    this.offlineDetector.callbacks.onOnline?.();
  }
}

// === Singleton Export ===
let errorHandlerInstance = null;

function getErrorHandler(options = {}) {
  if (!errorHandlerInstance) {
    errorHandlerInstance = new GlobalErrorHandler(options);
  }
  return errorHandlerInstance;
}

// === Module Exports ===
export {
  LayerError,
  ERROR_CODES,
  SafeExecute,
  RetryWithBackoff,
  CircuitBreaker,
  GracefulDegradation,
  OfflineDetector,
  ErrorToast,
  getErrorHandler,
  getErrorHint
};
