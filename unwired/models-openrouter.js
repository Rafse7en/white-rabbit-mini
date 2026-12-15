/**
 * OpenRouter Model Catalog - Loaded on-demand
 */

const openrouterModels = [
    { id: "grok-4.7", contextWindow: 5e5, maxOutput: 5e5, vision: true, reasoning: "always" },
    { id: "deepseek-v4-flash", contextWindow: 1e6, maxOutput: 384e3, vision: true, reasoning: "always" },
    { id: "deepseek-v4-pro", contextWindow: 1024e3, maxOutput: 384e3, vision: true, reasoning: "always" },
    { id: "qwen3.8-max", contextWindow: 1e6, maxOutput: 131072, vision: true, reasoning: "always" },
];

export const openrouterModelCatalog = openrouterModels;
