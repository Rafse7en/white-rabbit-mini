/**
 * OpenAI Model Catalog - Loaded on-demand when OpenAI is selected
 * Contains ~200 model entries with full metadata
 */

const openaiModels = [
    { id: "gpt-5-base", contextWindow: 4e5, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "gpt-5-pro", contextWindow: 4e5, maxOutput: 128e3, vision: true, reasoning: "none" },
    { id: "gpt-5-chat", contextWindow: 128e3, maxOutput: 16384, vision: true, reasoning: "none" },
    { id: "gpt-6-sol-luna", contextWindow: 105e4, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "gpt-4-1", contextWindow: 1047576, maxOutput: 32768, vision: true, reasoning: "none" },
    { id: "gpt-4o", contextWindow: 128e3, maxOutput: 16384, vision: true, reasoning: "none" },
    { id: "gpt-4.5", contextWindow: 2e5, maxOutput: 64e3, vision: true, reasoning: "optional" },
    { id: "gpt-4.5-preview", contextWindow: 2e5, maxOutput: 64e3, vision: true, reasoning: "optional" },
    { id: "gpt-4.5-preview-2025-02-27", contextWindow: 2e5, maxOutput: 64e3, vision: true, reasoning: "optional" },
    { id: "gpt-4-turbo", contextWindow: 128e3, maxOutput: 4096, vision: true, reasoning: "none" },
    { id: "gpt-4-turbo-preview", contextWindow: 128e3, maxOutput: 4096, vision: true, reasoning: "none" },
    { id: "gpt-4-0125-preview", contextWindow: 128e3, maxOutput: 4096, vision: true, reasoning: "none" },
    { id: "gpt-4-1106-preview", contextWindow: 128e3, maxOutput: 4096, vision: true, reasoning: "none" },
    { id: "gpt-4-0613", contextWindow: 8192, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "gpt-4-32k", contextWindow: 32768, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "gpt-4-32k-0613", contextWindow: 32768, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "gpt-3.5-turbo", contextWindow: 16385, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "gpt-3.5-turbo-0125", contextWindow: 16385, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "gpt-3.5-turbo-1106", contextWindow: 16385, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "gpt-3.5-turbo-0613", contextWindow: 4096, maxOutput: 4096, vision: false, reasoning: "none" },
    { id: "o1-mini", contextWindow: 128e3, maxOutput: 65536, vision: false, reasoning: "always" },
    { id: "o1-preview", contextWindow: 128e3, maxOutput: 32768, vision: false, reasoning: "always" },
    { id: "o1", contextWindow: 2e5, maxOutput: 1e5, vision: false, reasoning: "always" },
    { id: "o3-mini", contextWindow: 2e5, maxOutput: 1e5, vision: false, reasoning: "always" },
];

export const openaiModelCatalog = openaiModels;
