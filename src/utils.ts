import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export function getApiKey(extensionPath?: string): string | undefined {
    console.log('[getApiKey] Starting API key lookup...');

    // Try to load from .env in the extension's root directory
    if (extensionPath) {
        const envPath = path.join(extensionPath, '.env');
        console.log('[getApiKey] Extension path:', extensionPath);
        console.log('[getApiKey] Looking for .env at:', envPath);

        try {
            if (fs.existsSync(envPath)) {
                console.log('[getApiKey] .env file exists in extension directory, reading...');
                const envContent = fs.readFileSync(envPath, 'utf-8');
                console.log('[getApiKey] .env file content length:', envContent.length);
                const lines = envContent.split('\n');

                for (const line of lines) {
                    const trimmedLine = line.trim();
                    if (trimmedLine.startsWith('GROQ_API_KEY=')) {
                        const key = trimmedLine.substring('GROQ_API_KEY='.length).trim();
                        if (key && key !== 'your_actual_api_key_here') {
                            console.log('[getApiKey] ✓ API Key loaded from extension .env file (length:', key.length, ')');
                            return key;
                        } else {
                            console.warn('[getApiKey] ⚠ .env file found but API key is placeholder or empty');
                        }
                    }
                }
                console.warn('[getApiKey] ⚠ .env file exists but no valid GROQ_API_KEY found');
            } else {
                console.log('[getApiKey] .env file does not exist in extension directory at:', envPath);
            }
        } catch (error) {
            console.error('[getApiKey] Error reading .env file:', error);
        }
    }

    // Fallback to configuration
    console.log('[getApiKey] Checking VS Code settings...');
    const configKey = vscode.workspace.getConfiguration('autonomousCodingAssistant').get<string>('groqApiKey');
    if (configKey) {
        console.log('[getApiKey] ✓ API Key loaded from VS Code settings (length:', configKey.length, ')');
    } else {
        console.error('[getApiKey] ✗ No API key found in extension .env or settings');
    }
    return configKey;
}

export function getModel(): string {
    return vscode.workspace.getConfiguration('autonomousCodingAssistant').get('model') || 'llama-3.3-70b-versatile';
}

export async function promptForApiKey(): Promise<void> {
    const apiKey = await vscode.window.showInputBox({
        prompt: 'Enter your Groq API Key',
        ignoreFocusOut: true,
        password: true
    });

    if (apiKey) {
        await vscode.workspace.getConfiguration('autonomousCodingAssistant').update('groqApiKey', apiKey, vscode.ConfigurationTarget.Global);
        vscode.window.showInformationMessage('Groq API Key saved successfully.');
    }
}
