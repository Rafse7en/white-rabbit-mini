> **REFERENCE ONLY — NEVER INTEGRATED.** This document describes a subsystem that was written in November 2026 but never wired into the shipped extension. Statements below about integration, readiness, file locations under `mini/`, and measured results are historical or aspirational, not descriptions of the shipping product. See `unwired/README.md` for what is actually true.

# Background.js Optimization Plan

## Current State
- **Size**: 2.3MB minified (~6-8MB uncompressed)
- **Structure**: Monolithic bundle containing:
  1. DevTools engine (IDB wrappers, Chrome API)
  2. Zod model catalog (~1.5MB of schema definitions)
  3. Companion UI (Rabbit UI, settings, i18n)
  4. Core background logic

## Quick Wins (30-40% reduction)

### 1. Lazy-load the DevTools Engine
**Problem**: Full DevTools engine loaded on every tab open.
**Solution**: Split into `devtools-engine.js` loaded on-demand.

### 2. Split Zod Model Catalog
**Problem**: 1,200+ model schemas bundled upfront.
**Solution**: 
- Split by provider: `models-anthropic.js`, `models-openai.js`, etc.
- Load on-demand when user selects provider
- Keep only `core-models.js` with common models

### 3. Code-split Companion UI
**Problem**: Rabbit UI, settings, i18n loaded in every tab.
**Solution**: 
- Move to `chunks/` directory (already exists)
- Load only when sidepanel opens

## Implementation
