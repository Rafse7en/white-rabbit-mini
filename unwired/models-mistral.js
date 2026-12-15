/**
 * Mistral Model Catalog - Loaded on-demand
 */

const mistralModels = [
    { id: "mistral-large", contextWindow: 128e3, maxOutput: 8192, vision: true, reasoning: "none" },
    { id: "mistral-medium", contextWindow: 32000, maxOutput: 8192, vision: true, reasoning: "none" },
];

export const mistralModelCatalog = mistralModels;
