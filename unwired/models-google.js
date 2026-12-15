/**
 * Google Gemini Model Catalog - Loaded on-demand
 */

const googleModels = [
    { id: "gemini-3-pro", contextWindow: 1048576, maxOutput: 65536, vision: true, reasoning: "always" },
    { id: "gemini-3-flash", contextWindow: 1048576, maxOutput: 65536, vision: true, reasoning: "always" },
    { id: "gemini-3.5-flash", contextWindow: 1048576, maxOutput: 65536, vision: true, reasoning: "always" },
    { id: "gemini-3.5-flash-lite", contextWindow: 1048576, maxOutput: 65536, vision: true, reasoning: "optional" },
];

export const googleModelCatalog = googleModels;
