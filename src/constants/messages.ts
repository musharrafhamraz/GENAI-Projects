export const UI_MESSAGES = {
    WELCOME: "Hello! I'm your autonomous coding assistant. I have full access to your codebase. How can I help you today?",
    NO_WORKSPACE: 'No workspace folder open',
    API_KEY_NOT_SET: 'Groq API Key is not set. Please set it in settings or run "Set Groq API Key".',
    API_KEY_SAVED: 'Groq API Key saved successfully.',
    CONVERSATION_DELETED: 'Conversation deleted',
    CONVERSATION_CLEARED: 'Conversation cleared',
    CONVERSATION_RENAMED: 'Conversation renamed',
    NEW_CONVERSATION: 'New conversation started',
    ERROR_GENERIC: 'Sorry, I encountered an error.',
    ERROR_COMMUNICATION: 'Error communicating with AI.',
} as const;

export const PROMPTS = {
    ENTER_API_KEY: 'Enter your Groq API Key',
    ASK_QUESTION: 'Ask a question about the code',
    CONFIRM_DELETE: 'Are you sure you want to delete this conversation?',
    CONFIRM_CLEAR: 'Clear all messages in this conversation?',
    APPLY_CHANGES: 'Apply suggested changes to the current file?',
} as const;
