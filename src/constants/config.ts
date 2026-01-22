export const DEFAULT_CONFIG = {
    MODEL: 'llama-3.3-70b-versatile',
    TEMPERATURE: 0.5,
    MAX_TOKENS: 4096,
    MAX_FILES: 50,
    MAX_FILE_SIZE: 50000,
    MAX_TREE_DEPTH: 2,
} as const;

export const CONFIG_KEYS = {
    API_KEY: 'autonomousCodingAssistant.groqApiKey',
    MODEL: 'autonomousCodingAssistant.model',
} as const;
