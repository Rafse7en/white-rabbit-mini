/**
 * LM Studio Model Catalog - Loaded on-demand
 */

const lmstudioModels = [
    { id: "llama3.3", contextWindow: 32768, maxOutput: 8192, vision: false, reasoning: "none" },
    { id: "mistral-nemo", contextWindow: 128000, maxOutput: 128000, vision: true, reasoning: "optional" },
];

export const lmstudioModelCatalog = lmstudioModels;
