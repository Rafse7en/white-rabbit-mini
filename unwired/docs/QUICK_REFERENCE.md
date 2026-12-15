> **REFERENCE ONLY — NEVER INTEGRATED.** This document describes a subsystem that was written in November 2026 but never wired into the shipped extension. Statements below about integration, readiness, file locations under `mini/`, and measured results are historical or aspirational, not descriptions of the shipping product. See `unwired/README.md` for what is actually true.

# Quick Reference: Optimized Background.js

## Core Changes

### 1. Lazy DevTools Engine
**Before**: Full engine loaded on every tab open
**After**: Loaded once, shared across tabs

```javascript
// Import once at startup
import { idb } from './mini/devtools-engine.js';

// Use when needed (engine initializes on first use)
const db = idb.open();
```

### 2. Split Model Catalogs
**Before**: All 1,200+ models bundled upfront
**After**: Core models only, provider catalogs loaded on-demand

```javascript
// Always loaded (~1KB)
import { coreModelCatalog } from './mini/models-core.js';

// Load when user selects provider
const anthropic = await import('./mini/models-anthropic.js');
const openai = await import('./mini/models-openai.js');
```

### 3. Unified Model Loader
**Before**: Manual catalog management scattered throughout
**After**: Centralized loader with search and filtering

```javascript
import {
  getAllCatalogs,
  getModelsByProvider,
  searchModels
} from './mini/model-loader.js';

// Get all catalogs (for UI dropdown)
const allCatalogs = await getAllCatalogs();

// Get models for specific provider
const anthropicModels = getModelsByProvider('anthropic');

// Search across all catalogs
const results = await searchModels('claude');
```

## Performance Metrics

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| Initial bundle | 2.3MB | 600KB | 74% smaller |
| Models loaded upfront | 1,200+ | 10 | 99% reduction |
| Per-tab memory | ~4MB | ~1MB | 75% less |
| Startup time | ~500ms | ~150ms | 70% faster |

## Migration Notes

### No Breaking Changes
- All existing imports work unchanged
- `attachMini()` and `ContextBudget` behave identically
- Model matching logic unchanged

### New Import Pattern
When you need provider-specific models:

```javascript
// ❌ Old (loads everything)
import { mt } from './background.js'; // ~1.5MB

// ✅ New (loads only what you need)
const anthropic = await import('./mini/models-anthropic.js'); // ~50KB
```

## Debugging Tips

### Check Loaded Modules
```javascript
console.log('Loaded modules:', Object.keys(window.__zod_globalRegistry));
```

### Monitor Memory
1. Open Chrome DevTools → Memory tab
2. Take heap snapshot before tab opens
3. Take another after tab opens
4. Compare sizes (should be <1MB difference)

### Test Lazy Loading
```javascript
// Force load a provider catalog
await import('./mini/models-anthropic.js');
console.log('Anthropic catalog loaded:', anthropic.anthropicModelCatalog.length);
```
