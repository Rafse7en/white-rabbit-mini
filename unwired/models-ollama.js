/**
 * Ollama Model Catalog - Loaded on-demand
 */

const ollamaModels = [
    { id: "qwen3-vl", contextWindow: 262144, maxOutput: 32768, vision: true, reasoning: "optional" },
    { id: "qwen3.5", contextWindow: 262144, maxOutput: 32768, vision: false, reasoning: "optional" },
    { id: "gpt-oss", contextWindow: 131072, maxOutput: 131072, vision: false, reasoning: "optional" },
];

export const ollamaModelCatalog = ollamaModels;
