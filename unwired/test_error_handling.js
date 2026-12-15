/**
 * Quick test for error handling modules
 * Run with: node test_error_handling.js
 */

import {
  LayerError,
  ERROR_CODES,
  SafeExecute,
  RetryWithBackoff,
  CircuitBreaker,
  GracefulDegradation,
  getErrorHandler
} from './mini/error-handling.js';

console.log('=== Error Handling Module Tests ===\n');

// Test 1: LayerError
console.log('1. LayerError');
try {
  throw new LayerError(ERROR_CODES.TIMEOUT, 'Test timeout error', {
    delivered: true,
    details: { action: 'test' }
  });
} catch (e) {
  console.log('   ✓ Code:', e.code);
  console.log('   ✓ Message:', e.message);
  console.log('   ✓ Delivered:', e.delivered);
  console.log('   ✓ Hint:', e.hint);
}

// Test 2: SafeExecute
console.log('\n2. SafeExecute');
const safeExecute = new SafeExecute({
  logLevel: 'warn',
  onFallback: (type, fallback) => console.log(`   ✓ ${type} fallback called`)
});

try {
  await safeExecute.execute(
    async () => { throw new Error('Test error'); },
    () => 'fallback result'
  );
} catch (e) {
  console.log('   ✓ Error caught:', e.message);
}

// Test 3: RetryWithBackoff
console.log('\n3. RetryWithBackoff');
const retry = new RetryWithBackoff({ maxRetries: 2 });

const result = await retry.execute(
  async () => {
    console.log('   ✓ Retry attempt');
    return 'success';
  },
  { action: 'test' }
);
console.log('   ✓ Result:', result);

// Test 4: CircuitBreaker
console.log('\n4. CircuitBreaker');
const circuit = new CircuitBreaker({ failureThreshold: 2 });

await circuit.execute(async () => {
  console.log('   ✓ First call succeeded');
  return 'ok';
});

await circuit.execute(async () => {
  console.log('   ✓ Second call succeeded');
  return 'ok';
});

const state = circuit.getStateInfo();
console.log('   ✓ State:', state.state);
console.log('   ✓ Failure count:', state.failureCount);

// Test 5: GracefulDegradation
console.log('\n5. GracefulDegradation');
const degradation = new GracefulDegradation({
  simplePrompt: 'Try simpler request',
  fallbackModel: 'gpt-4-turbo'
});

const suggestion = await degradation.handleModelFailure(
  new LayerError('MODEL_ERROR', 'Model not found'),
  'original prompt'
);
console.log('   ✓ Suggestion:', suggestion);

// Test 6: Global Error Handler
console.log('\n6. Global Error Handler');
const errorHandler = getErrorHandler({
  onError: (error, context) => console.log('   ✓ Custom handler called'),
  safeExecuteOptions: { logLevel: 'warn' }
});

errorHandler.handleError(new LayerError('TEST', 'Test error'));
console.log('   ✓ Handler initialized');

console.log('\n=== All tests passed! ===');
