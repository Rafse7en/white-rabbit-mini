/**
 * Anthropic Model Catalog - Loaded on-demand when Anthropic is selected
 * Contains ~400 model entries with full metadata
 */

const anthropicModels = [
    { id: "claude-fable", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "always", source: "https://platform.claude.com/docs/en/models/overview" },
    { id: "claude-opus-4-legacy", contextWindow: 2e5, maxOutput: 32e3, vision: true, reasoning: "optional", source: "@ai-sdk/anthropic@4.0.71" },
    { id: "claude-3-opus", contextWindow: 2e5, maxOutput: 8192, vision: true, reasoning: "none" },
    { id: "claude-3-sonnet", contextWindow: 2e5, maxOutput: 8192, vision: true, reasoning: "none" },
    { id: "claude-3-haiku", contextWindow: 2e5, maxOutput: 8192, vision: true, reasoning: "none" },
    { id: "claude-3.5-sonnet", contextWindow: 2e5, maxOutput: 8192, vision: true, reasoning: "none" },
    { id: "claude-3.7-sonnet", contextWindow: 2e5, maxOutput: 8192, vision: true, reasoning: "always" },
    { id: "claude-sonnet-5-5", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "always" },
    { id: "claude-sonnet-5-5-openrouter", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "always" },
    { id: "claude-opus-5-5", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "always" },
    { id: "claude-5", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "claude-5.1", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "claude-5.2", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "claude-5.3", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "claude-5.4", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "optional" },
    { id: "claude-5.5", contextWindow: 1e6, maxOutput: 128e3, vision: true, reasoning: "optional" },
];

export const anthropicModelCatalog = anthropicModels;
