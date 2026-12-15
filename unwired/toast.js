/**
 * Toast Notification System
 * Displays temporary messages for user feedback
 */

const TOAST_DURATION = 3000;

export function showToast(message, type = 'error', duration = TOAST_DURATION) {
  // Remove any existing toasts
  document.querySelectorAll('.rabbit-toast').forEach(el => el.remove());

  const toast = document.createElement('div');
  const icon = type === 'success' ? '✓' : type === 'warning' ? '⚠' : '✖';
  
  toast.className = `rabbit-toast rabbit-toast--${type}`;
  toast.innerHTML = `
    <span style="margin-right:8px">${icon}</span>
    ${message}
  `;
  
  toast.style.cssText = `
    position: fixed;
    top: 16px;
    right: 16px;
    max-width: 320px;
    padding: 12px 16px;
    border-radius: 6px;
    background: ${
      type === 'success' ? '#22c55e' :
      type === 'warning' ? '#f59e0b' : '#ef4444'
    };
    color: white;
    font-size: 14px;
    font-weight: 500;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    z-index: 9999;
    opacity: 0;
    transform: translateY(-12px);
    transition: opacity 0.2s ease, transform 0.2s ease;
    pointer-events: none;
  `;
  
  document.body.appendChild(toast);
  
  // Animate in
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';
  });
  
  // Auto-remove after duration
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-12px)';
    setTimeout(() => toast.remove(), 200);
  }, duration);
  
  // Allow manual dismissal
  toast.addEventListener('click', () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-12px)';
    setTimeout(() => toast.remove(), 200);
  });
}

// Batch toast for performance (max 3 visible at once)
let batchTimer = null;
export function batchToast(messages, type = 'error') {
  if (!batchTimer) {
    batchTimer = setTimeout(() => {
      messages.forEach(msg => showToast(msg, type));
      batchTimer = null;
    }, 500);
  } else {
    setTimeout(() => {
      showToast(messages[messages.length - 1], type);
    }, 500);
  }
}