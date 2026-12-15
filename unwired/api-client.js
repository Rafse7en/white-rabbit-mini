/**
 * API Client with Retry Logic
 * Handles fetch requests with timeout, backoff, and error handling
 */

const DEFAULT_TIMEOUT = 10000; // 10s
const MAX_RETRIES = 3;

export class ApiError extends Error {
  constructor(message, statusCode = null, originalError = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.originalError = originalError;
  }
}

export class TimeoutError extends Error {
  constructor(message = 'Request timeout') {
    super(message);
    this.name = 'TimeoutError';
  }
}

/**
 * Makes an API request with automatic retry and timeout
 * @param {string} url - Request URL
 * @param {Object} options - Fetch options
 * @param {number} retries - Remaining retry attempts
 * @returns {Promise<Object>} Parsed JSON response
 */
export async function apiRequest(url, options = {}, retries = MAX_RETRIES) {
  // AbortController for timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);

  try {
    // Merge headers to ensure we always send Accept
    const headers = {
      'Accept': 'application/json',
      ...(options.headers || {})
    };

    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal
    });

    // Handle non-OK responses
    if (!response.ok) {
      let errorMessage = `HTTP ${response.status}`;
      try {
        const errorData = await response.json();
        if (errorData.message) {
          errorMessage = errorData.message;
        } else {
          errorMessage = JSON.stringify(errorData);
        }
      } catch {
        // If JSON parsing fails, use status text
        errorMessage = response.statusText;
      }

      throw new ApiError(errorMessage, response.status);
    }

    // Parse response JSON
    return await response.json();
  } catch (error) {
    // Handle timeout
    if (error.name === 'AbortError') {
      throw new TimeoutError();
    }

    // Don't retry on non-retryable errors
    if (error instanceof ApiError && (error.statusCode === 400 || error.statusCode === 404 || error.statusCode === 422)) {
      throw error;
    }

    // If out of retries, re-throw
    if (retries <= 0) {
      throw error;
    }

    // Exponential backoff: 1s, 2s, 4s (capped at 8s)
    const delay = Math.min(1000 * Math.pow(2, retries - 1), 8000);

    // Log retry attempt
    console.debug(`[API] Retrying (${retries}/${MAX_RETRIES}) in ${delay/1000}s...`);

    // Wait before retrying
    await new Promise(resolve => setTimeout(resolve, delay));

    // Recursively retry
    return apiRequest(url, options, retries - 1);
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Wrapper for POST requests (common for chat/API calls)
 */
export async function apiPost(url, body = {}, options = {}) {
  return apiRequest(url, {
    method: 'POST',
    body: JSON.stringify(body),
    ...options
  });
}

/**
 * Wrapper for GET requests
 */
export async function apiGet(url, options = {}) {
  return apiRequest(url, {
    method: 'GET',
    ...options
  });
}

/**
 * Abort a pending request
 */
export function abortRequest(controller) {
  controller.abort();
}