/**
 * Offline Mode Detection
 * Monitors network connectivity and handles offline states gracefully
 */

export function isOffline() {
  return navigator.onLine === false;
}

export function listenForOnlineOffline(onChange) {
  const state = isOffline();
  onChange(state);

  window.addEventListener('online', () => {
    console.log('[OfflineDetector] Online');
    onChange(false);
  });

  window.addEventListener('offline', () => {
    console.log('[OfflineDetector] Offline');
    onChange(true);
  });
}

/**
 * Queue actions for when online again
 */
export function createOfflineQueue({ maxSize = 100, onQueueFull = null }) {
  const queue = [];
  let isProcessing = false;

  return {
    enqueue(action) {
      if (queue.length >= maxSize) {
        if (onQueueFull) onQueueFull();
        return false;
      }
      queue.push(action);
      return true;
    },

    async process() {
      if (isProcessing) return;
      isProcessing = true;

      while (queue.length > 0) {
        const action = queue.shift();
        try {
          await action();
        } catch (error) {
          console.error('[OfflineQueue] Action failed:', error);
        }
      }

      isProcessing = false;
    }
  };
}