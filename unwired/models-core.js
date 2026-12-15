/**
 * Core Model Catalog - Small subset of frequently used models
 * Loaded by default, provider-specific catalogs loaded on-demand
 */

const coreModels = [
    { id: "gpt-4o", contextWindow: 128e3, maxOutput: 16384, vision: true, reasoning: "none" },
    { id: "gpt-4.1", contextWindow: 1047576, maxOutput: 32768, vision: true, reasoning: "none" },
    { id: "gpt-o1", contextWindow: 2e5, maxOutput: 1e5, vision: false, reasoning: "always" },
    { id: "claude-3.5-sonnet", contextWindow: 2e5, maxOutput: 8192, vision: true, reasoning: "none" },
    { id: "claude-opus-4-1", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "always" },
    { id: "gemini-2.5-pro", contextWindow: 1048576, maxOutput: 65536, vision: true, reasoning: "always" },
    { id: "gemini-2.5-flash", contextWindow: 1048576, maxOutput: 65536, vision: true, reasoning: "optional" },
    { id: "ollama", contextWindow: 16384, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "lmstudio", contextWindow: 16384, maxOutput: 4096, vision: false, reasoning: "none" },
];

export const coreModelCatalog = coreModels;
