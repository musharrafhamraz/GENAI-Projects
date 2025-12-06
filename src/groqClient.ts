import Groq from 'groq-sdk';
import * as vscode from 'vscode';
import { getApiKey, getModel } from './utils';

export class GroqClient {
    private groq: Groq | undefined;
    private extensionPath?: string;

    constructor(extensionPath?: string) {
        this.extensionPath = extensionPath;
        this.initialize();
    }

    private initialize() {
        const apiKey = getApiKey(this.extensionPath);
        if (apiKey) {
            this.groq = new Groq({ apiKey });
        }
    }

    public async chatCompletion(messages: Groq.Chat.Completions.CompletionCreateParams.Message[], systemPrompt?: string): Promise<string | null> {
        if (!this.groq) {
            this.initialize();
            if (!this.groq) {
                vscode.window.showErrorMessage('Groq API Key is not set. Please set it in settings or run "Set Groq API Key".');
                return null;
            }
        }

        const model = getModel();

        const allMessages: Groq.Chat.Completions.CompletionCreateParams.Message[] = [];
        if (systemPrompt) {
            allMessages.push({ role: 'system', content: systemPrompt });
        }
        allMessages.push(...messages);

        try {
            const completion = await this.groq.chat.completions.create({
                messages: allMessages,
                model: model,
                temperature: 0.5,
                max_tokens: 4096,
            });

            return completion.choices[0]?.message?.content || '';
        } catch (error: any) {
            vscode.window.showErrorMessage(`Groq API Error: ${error.message}`);
            console.error('Groq API Error:', error);
            return null;
        }
    }
}
