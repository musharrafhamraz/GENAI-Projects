import * as vscode from 'vscode';
import { registerCommands } from './commands';
import { ChatViewProvider } from './ChatViewProvider';

export function activate(context: vscode.ExtensionContext) {
    console.log('Congratulations, your extension "autonomous-coding-assistant" is now active!');

    // Register Chat View Provider
    const provider = new ChatViewProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, provider)
    );

    // Register all commands
    registerCommands(context);
}

export function deactivate() { }
