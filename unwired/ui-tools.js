/**
 * UI Tools - WHITE RABBIT MINI
 * Provides conversation export, debug panel, and UI utilities
 */

// === Conversation Export ===

/**
 * Export a conversation as Markdown file
 * @param {string} conversationId - ID of the conversation to export
 * @param {string} filename - Optional custom filename
 * @returns {Promise<boolean>} Success status
 */
export async function exportConversation(conversationId, filename = null) {
  try {
    // Get conversation data from storage
    const conversation = await chrome.storage.local.get([`conversation:${conversationId}`]);
    const data = conversation[`conversation:${conversationId}`];

    if (!data) {
      console.error('[UITools] Conversation not found:', conversationId);
      return false;
    }

    // Build Markdown content
    const lines = [
      `# ${data.title || 'Conversation'}`,
      '',
      '---',
      '',
      `**Exported:** ${new Date().toLocaleString()}`,
      `**Model:** ${data.model || 'Unknown'}`,
      `**Messages:** ${data.entries?.length || 0}`,
      ''
    ];

    // Add entries
    const entries = Array.isArray(data.entries) ? data.entries : [];
    entries.forEach(entry => {
      const role = entry.role === 'user' ? '> **You:**' : `> **Assistant:**`;
      lines.push(`${role}\n${entry.text || ''}\n\n`);
    });

    // Create and download file
    const blob = new Blob([lines.join('')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    
    const baseName = filename || `conversation-${conversationId}`;
    a.download = `${baseName}-${Date.now()}.md`;
    
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    console.log('[UITools] Exported conversation:', conversationId);
    return true;
  } catch (error) {
    console.error('[UITools] Failed to export conversation:', error);
    return false;
  }
}

/**
 * Export all conversations as a single Markdown file
 * @param {string} filename - Output filename
 * @returns {Promise<boolean>} Success status
 */
export async function exportAllConversations(filename = 'all-conversations') {
  try {
    const conversations = await getAllConversations();
    if (!conversations || conversations.length === 0) {
      console.warn('[UITools] No conversations found to export');
      return false;
    }

    const lines = [
      `# WHITE RABBIT MINI - Conversation Export`,
      ``,
      `**Generated:** ${new Date().toLocaleString()}`,
      `**Total Conversations:** ${conversations.length}`,
      '',
      '---',
      ''
    ];

    conversations.forEach((conv, index) => {
      lines.push(`\n## ${index + 1}. ${conv.title || `Conversation ${index + 1}`}`);
      lines.push('');
      lines.push('---');
      lines.push('');
      
      const entries = Array.isArray(conv.entries) ? conv.entries : [];
      entries.forEach(entry => {
        const role = entry.role === 'user' ? '> **You:**' : `> **Assistant:**`;
        lines.push(`${role}\n${entry.text || ''}\n\n`);
      });
    });

    const blob = new Blob([lines.join('')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    console.log('[UITools] Exported all conversations:', conversations.length);
    return true;
  } catch (error) {
    console.error('[UITools] Failed to export all conversations:', error);
    return false;
  }
}

// === Conversation Management ===

/**
 * Get all conversation IDs from storage
 * @returns {Promise<string[]>} Array of conversation IDs
 */
export async function getAllConversationIds() {
  try {
    const result = await chrome.storage.local.get(Object.keys(chrome.storage.local));
    const ids = [];
    
    for (const [key, value] of Object.entries(result)) {
      if (typeof key === 'string' && key.startsWith('conversation:')) {
        const id = key.replace('conversation:', '');
        if (!ids.includes(id)) {
          ids.push(id);
        }
      }
    }
    
    return ids.sort();
  } catch (error) {
    console.error('[UITools] Failed to get conversation IDs:', error);
    return [];
  }
}

/**
 * Get all conversations from storage
 * @returns {Promise<Object[]>} Array of conversation objects
 */
export async function getAllConversations() {
  const ids = await getAllConversationIds();
  const conversations = [];
  
  for (const id of ids) {
    const conv = await chrome.storage.local.get([`conversation:${id}`]);
    if (conv[`conversation:${id}`]) {
      conversations.push(conv[`conversation:${id}`]);
    }
  }
  
  return conversations;
}

/**
 * Delete a conversation from storage
 * @param {string} conversationId - ID of conversation to delete
 * @returns {Promise<boolean>} Success status
 */
export async function deleteConversation(conversationId) {
  try {
    await chrome.storage.local.remove([`conversation:${conversationId}`]);
    console.log('[UITools] Deleted conversation:', conversationId);
    return true;
  } catch (error) {
    console.error('[UITools] Failed to delete conversation:', error);
    return false;
  }
}

/**
 * Bulk delete conversations
 * @param {string[]} conversationIds - Array of conversation IDs to delete
 * @returns {Promise<number>} Number of successfully deleted conversations
 */
export async function deleteConversations(conversationIds) {
  if (!Array.isArray(conversationIds) || conversationIds.length === 0) {
    return 0;
  }

  const deleted = [];
  for (const id of conversationIds) {
    const success = await deleteConversation(id);
    if (success) deleted.push(id);
  }

  console.log('[UITools] Deleted', deleted.length, 'conversations');
  return deleted.length;
}

// === Debug & Utilities ===

/**
 * Open the debug panel
 */
export function openDebugPanel() {
  if (typeof openDebugView === 'function') {
    openDebugView();
  } else {
    console.log('[UITools] Debug panel not available');
  }
}

/**
 * Check if offline
 */
export function isOffline() {
  return navigator.onLine === false;
}

/**
 * Listen for online/offline events
 * @param {Function} callback - Callback function(isOnline)
 */
export function listenForOnlineOffline(callback) {
  const state = isOffline();
  callback(state);

  window.addEventListener('online', () => callback(false));
  window.addEventListener('offline', () => callback(true));
}

/**
 * Get storage stats
 * @returns {Promise<Object>} Storage information
 */
export async function getStorageStats() {
  try {
    const result = await chrome.storage.local.get(Object.keys(chrome.storage.local));
    const size = Object.keys(result).length;
    const conversations = result.filter(value => typeof value === 'object' && value !== null).length;
    
    return {
      items: size,
      conversations,
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    console.error('[UITools] Failed to get storage stats:', error);
    return null;
  }
}

// === Module Exports ===
export {
  exportConversation,
  exportAllConversations,
  getAllConversationIds,
  getAllConversations,
  deleteConversation,
  deleteConversations,
  openDebugPanel,
  isOffline,
  listenForOnlineOffline,
  getStorageStats
};