import Groq from 'groq-sdk';
import * as vscode from 'vscode';
import { AIProvider, AIMessage, AICompletionOptions } from '../../types';
import { ConfigManager } from '../../utils/config';
import { Logger } from '../../utils/logger';
import { DEFAULT_CONFIG } from '../../constants';
import { UI_MESSAGES } from '../../constants/messages';

export class GroqClient implements AIProvider {
    private groq: Groq | undefined;
    private extensionPath?: string;

    constructor(extensionPath?: string) {
        this.extensionPath = extensionPath;
        this.initialize();
    }

    private initialize() {
        const apiKey = ConfigManager.getApiKey(this.extensionPath);
        if (apiKey) {
            this.groq = new Groq({ apiKey });
            Logger.info('Groq client initialized', 'GroqClient');
        } else {
            Logger.warn('No API key found', 'GroqClient');
        }
    }

    public async chatCompletion(
        messages: AIMessage[],
        systemPrompt?: string,
        options?: AICompletionOptions
    ): Promise<string | null> {
        if (!this.groq) {
            this.initialize();
            if (!this.groq) {
                vscode.window.showErrorMessage(UI_MESSAGES.API_KEY_NOT_SET);
                Logger.error('API key not set', undefined, 'GroqClient');
                return null;
            }
        }

        const model = options?.model || ConfigManager.getModel();
        const temperature = options?.temperature ?? DEFAULT_CONFIG.TEMPERATURE;
        const maxTokens = options?.maxTokens ?? DEFAULT_CONFIG.MAX_TOKENS;

        const allMessages: Groq.Chat.Completions.CompletionCreateParams.Message[] = [];
        if (systemPrompt) {
            allMessages.push({ role: 'system', content: systemPrompt });
        }
        allMessages.push(...messages as any);

        try {
            Logger.debug(`Sending request to Groq (model: ${model})`, 'GroqClient');
            
            const completion = await this.groq.chat.completions.create({
                messages: allMessages,
                model: model,
                temperature: temperature,
                max_tokens: maxTokens,
            });

            const response = completion.choices[0]?.message?.content || '';
            Logger.info(`Received response (${response.length} chars)`, 'GroqClient');
            
            return response;
        } catch (error: any) {
            const errorMessage = `Groq API Error: ${error.message}`;
            vscode.window.showErrorMessage(errorMessage);
            Logger.error('API request failed', error, 'GroqClient');
            return null;
        }
    }
}
