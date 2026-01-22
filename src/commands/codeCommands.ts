import * as vscode from 'vscode';
import { GroqClient } from '../core/ai';
import { ConfigManager } from '../utils/config';
import { UI_MESSAGES, PROMPTS } from '../constants/messages';


let groqClient: GroqClient;

export function registerCommands(context: vscode.ExtensionContext) {
    groqClient = new GroqClient(context.extensionPath);
    context.subscriptions.push(
        vscode.commands.registerCommand('autonomous-coding-assistant.reviewFile', reviewFile),
        vscode.commands.registerCommand('autonomous-coding-assistant.refactorCode', refactorCode),
        vscode.commands.registerCommand('autonomous-coding-assistant.explainCode', explainCode),
        vscode.commands.registerCommand('autonomous-coding-assistant.askAI', askAI),
        vscode.commands.registerCommand('autonomous-coding-assistant.setApiKey', promptForApiKey)
    );
}

async function promptForApiKey(): Promise<void> {
    const apiKey = await vscode.window.showInputBox({
        prompt: PROMPTS.ENTER_API_KEY,
        ignoreFocusOut: true,
        password: true
    });

    if (apiKey) {
        await ConfigManager.setApiKey(apiKey);
        vscode.window.showInformationMessage(UI_MESSAGES.API_KEY_SAVED);
    }
}

async function askAI() {
    const editorData = await getEditorContent();
    if (!editorData) return;

    const { text, document, selection } = editorData;
    const selectedText = document.getText(selection);
    const contextCode = selectedText || text;

    const userQuestion = await vscode.window.showInputBox({
        prompt: PROMPTS.ASK_QUESTION,
        placeHolder: "e.g., How can I improve the performance of this loop?"
    });

    if (!userQuestion) return;

    vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Thinking...",
        cancellable: false
    }, async (progress: vscode.Progress<{ message?: string; increment?: number }>) => {
        const systemPrompt = `You are a helpful coding assistant. Answer the user's question based on the provided code.`;
        const userPrompt = `Code:\n\`\`\`${document.languageId}\n${contextCode}\n\`\`\`\n\nQuestion: ${userQuestion}`;

        const response = await groqClient.chatCompletion([{ role: 'user', content: userPrompt }], systemPrompt);

        if (response) {
            showOutput(response, `Question: ${userQuestion}`);
        }
    });
}

async function getEditorContent(): Promise<{ text: string, document: vscode.TextDocument, selection: vscode.Selection } | null> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        vscode.window.showErrorMessage('No active editor found.');
        return null;
    }
    return {
        text: editor.document.getText(),
        document: editor.document,
        selection: editor.selection
    };
}

async function reviewFile() {
    const editorData = await getEditorContent();
    if (!editorData) return;

    const { text, document } = editorData;

    vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Reviewing file...",
        cancellable: false
    }, async (progress: vscode.Progress<{ message?: string; increment?: number }>) => {
        const systemPrompt = `You are a senior software engineer and code quality auditor. Review the following code for readability, maintainability, performance, and security. Provide specific, actionable feedback. Format your response in Markdown.`;
        const userPrompt = `Review this file: ${document.fileName}\n\n\`\`\`${document.languageId}\n${text}\n\`\`\``;

        const response = await groqClient.chatCompletion([{ role: 'user', content: userPrompt }], systemPrompt);

        if (response) {
            showOutput(response, "Code Review");
        }
    });
}

async function refactorCode() {
    const editorData = await getEditorContent();
    if (!editorData) return;

    const { text, document, selection } = editorData;
    const selectedText = document.getText(selection);
    const codeToRefactor = selectedText || text; // Refactor selection or whole file

    vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Refactoring code...",
        cancellable: false
    }, async (progress: vscode.Progress<{ message?: string; increment?: number }>) => {
        const systemPrompt = `You are a refactoring strategist. Analyze the code and propose a refactoring plan. If the user agrees, you will provide the refactored code. For now, simply provide the plan and the refactored code in a code block. Apply principles like DRY, KISS, SOLID.`;
        const userPrompt = `Refactor this code:\n\n\`\`\`${document.languageId}\n${codeToRefactor}\n\`\`\``;

        const response = await groqClient.chatCompletion([{ role: 'user', content: userPrompt }], systemPrompt);

        if (response) {
            showOutput(response, "Refactoring Suggestion");
        }
    });
}

async function explainCode() {
    const editorData = await getEditorContent();
    if (!editorData) return;

    const { text, document, selection } = editorData;
    const selectedText = document.getText(selection);
    const codeToExplain = selectedText || text;

    vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Explaining code...",
        cancellable: false
    }, async (progress: vscode.Progress<{ message?: string; increment?: number }>) => {
        const systemPrompt = `You are an expert developer. Explain the following code clearly and concisely. Adapt your explanation for an intermediate engineer.`;
        const userPrompt = `Explain this code:\n\n\`\`\`${document.languageId}\n${codeToExplain}\n\`\`\``;

        const response = await groqClient.chatCompletion([{ role: 'user', content: userPrompt }], systemPrompt);

        if (response) {
            showOutput(response, "Code Explanation");
        }
    });
}

let outputChannel: vscode.OutputChannel;

function showOutput(content: string, title: string) {
    if (!outputChannel) {
        outputChannel = vscode.window.createOutputChannel("Autonomous Coding Assistant");
    }
    outputChannel.clear();
    outputChannel.appendLine(`--- ${title} ---`);
    outputChannel.appendLine(content);
    outputChannel.show(true);
}
