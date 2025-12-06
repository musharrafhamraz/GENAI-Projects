import * as vscode from 'vscode';
import { GroqClient } from './groqClient';
import { getCurrentFileContext, readWorkspaceFile, writeWorkspaceFile, applyEdit, getWorkspaceFiles, getDirectoryTree, getAllFileContents, getCodebaseSummary } from './workspaceUtils';

export class ChatViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'autonomousCodingAssistant.chatView';
    private _view?: vscode.WebviewView;
    private groqClient: GroqClient;

    constructor(private readonly _extensionUri: vscode.Uri) {
        this.groqClient = new GroqClient(_extensionUri.fsPath);
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (data) => {
            switch (data.type) {
                case 'sendMessage':
                    await this.handleUserMessage(data.value);
                    break;
            }
        });
    }

    private async handleUserMessage(message: string) {
        if (!this._view) { return; }

        // Send user message back to webview to display
        this._view.webview.postMessage({ type: 'addMessage', role: 'user', value: message });

        // Show thinking indicator
        this._view.webview.postMessage({ type: 'setLoading', value: true });

        try {
            // Check for special commands
            if (message.startsWith('/read ')) {
                await this.handleReadFile(message.substring(6).trim());
                return;
            } else if (message.startsWith('/files')) {
                await this.handleListFiles();
                return;
            } else if (message.startsWith('/tree')) {
                await this.handleShowTree();
                return;
            } else if (message.startsWith('/codebase')) {
                await this.handleCodebaseSummary();
                return;
            }

            // Get current file context
            const fileContext = getCurrentFileContext();
            let contextMessage = message;

            // Add current file context if available
            if (fileContext) {
                let contextInfo = `\n\n[Current Active File: ${fileContext.fileName}]`;
                if (fileContext.selection) {
                    contextInfo += `\n[Selected Code]\n\`\`\`${fileContext.language}\n${fileContext.selection}\n\`\`\``;
                } else {
                    contextInfo += `\n[File Content]\n\`\`\`${fileContext.language}\n${fileContext.content}\n\`\`\``;
                }
                contextMessage = message + contextInfo;
            }

            // Always include codebase structure context
            // Try with full context first, but if it fails, fallback to simplified
            let codebaseSummary = await getCodebaseSummary(true); // Default to simplified to save tokens

            // If user explicitly asks for full context, try to provide it
            if (message.toLowerCase().includes('full codebase') || message.toLowerCase().includes('all files')) {
                codebaseSummary = await getCodebaseSummary(false);
            }

            const systemPrompt = `You are an autonomous coding assistant with FULL access to the user's codebase.
You are currently working in the following project structure:

${codebaseSummary}

Instructions:
1. Answer ALL questions based on this codebase structure.
2. If you need to read a specific file's full content to answer, ask the user or use your knowledge of the file structure to infer.
3. When suggesting code changes, provide complete, working code.
4. If the user asks to modify a file, respond with the complete new file content wrapped in a code block.
5. Be concise and helpful.`;

            let response: string | null = null;

            try {
                response = await this.groqClient.chatCompletion(
                    [{ role: 'user', content: contextMessage }],
                    systemPrompt
                );
            } catch (error: any) {
                // Check for rate limit or token limit errors
                if (error?.message?.includes('too large') || error?.message?.includes('rate_limit') || error?.toString().includes('413')) {
                    // Retry with minimal context
                    this._view.webview.postMessage({ type: 'addMessage', role: 'assistant', value: '⚠️ Context too large. Retrying with reduced context...' });

                    const minimalPrompt = `You are an autonomous coding assistant. 
                    The user's request was too large for the context window. 
                    Answer based on the provided file context only.`;

                    response = await this.groqClient.chatCompletion(
                        [{ role: 'user', content: contextMessage }],
                        minimalPrompt
                    );
                } else {
                    throw error;
                }
            }

            if (response) {
                this._view.webview.postMessage({ type: 'addMessage', role: 'assistant', value: response });
                this._view.webview.postMessage({ type: 'setLoading', value: false });

                // Check if response contains code that should be applied
                await this.checkForCodeApplication(response, fileContext);
            } else {
                this._view.webview.postMessage({ type: 'addMessage', role: 'assistant', value: 'Sorry, I encountered an error.' });
            }
        } catch (error) {
            this._view.webview.postMessage({ type: 'addMessage', role: 'assistant', value: 'Error communicating with AI.' });
        } finally {
            this._view.webview.postMessage({ type: 'setLoading', value: false });
        }
    }

    private async handleReadFile(filePath: string) {
        const content = await readWorkspaceFile(filePath);
        if (content) {
            const message = `File: ${filePath}\n\`\`\`\n${content}\n\`\`\``;
            this._view?.webview.postMessage({ type: 'addMessage', role: 'assistant', value: message });
        } else {
            this._view?.webview.postMessage({ type: 'addMessage', role: 'assistant', value: `Could not read file: ${filePath}` });
        }
        this._view?.webview.postMessage({ type: 'setLoading', value: false });
    }

    private async handleListFiles() {
        const files = await getWorkspaceFiles(50);
        const message = `Workspace files:\n${files.map(f => `- ${f}`).join('\n')}`;
        this._view?.webview.postMessage({ type: 'addMessage', role: 'assistant', value: message });
        this._view?.webview.postMessage({ type: 'setLoading', value: false });
    }

    private async handleShowTree() {
        const tree = await getDirectoryTree();
        this._view?.webview.postMessage({ type: 'addMessage', role: 'assistant', value: `Project Structure:\n${tree}` });
        this._view?.webview.postMessage({ type: 'setLoading', value: false });
    }

    private async handleCodebaseSummary() {
        const summary = await getCodebaseSummary();
        this._view?.webview.postMessage({ type: 'addMessage', role: 'assistant', value: summary });
        this._view?.webview.postMessage({ type: 'setLoading', value: false });
    }

    private async checkForCodeApplication(response: string, fileContext: any) {
        // Check if the response contains a code block and user wants to apply it
        const codeBlockMatch = response.match(/```[\w]*\n([\s\S]*?)```/);
        if (codeBlockMatch && fileContext?.filePath) {
            const newCode = codeBlockMatch[1];

            // Ask user if they want to apply the changes
            const apply = await vscode.window.showInformationMessage(
                'Apply suggested changes to the current file?',
                'Apply', 'Cancel'
            );

            if (apply === 'Apply') {
                await applyEdit(fileContext.filePath, newCode);
            }
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview) {
        return `<!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Autonomous Assistant</title>
            <style>
                :root {
                    --container-paddding: 20px;
                    --input-padding: 10px;
                    --button-size: 32px;
                }

                body {
                    font-family: var(--vscode-font-family, "Segoe UI", "Helvetica Neue", sans-serif);
                    padding: 0;
                    margin: 0;
                    color: var(--vscode-foreground);
                    background-color: var(--vscode-editor-background);
                    height: 100vh;
                    display: flex;
                    flex-direction: column;
                }

                #chat-container {
                    flex: 1;
                    overflow-y: auto;
                    padding: var(--container-paddding);
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                }

                .message {
                    display: flex;
                    gap: 12px;
                    max-width: 100%;
                    animation: fadeIn 0.3s ease-in-out;
                }

                .message.user {
                    flex-direction: row-reverse;
                }

                .avatar {
                    width: 28px;
                    height: 28px;
                    border-radius: 50%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-shrink: 0;
                }

                .user .avatar {
                    background-color: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                }

                .assistant .avatar {
                    background-color: var(--vscode-editor-inactiveSelectionBackground);
                    color: var(--vscode-editor-foreground);
                }

                .content {
                    background-color: var(--vscode-editor-inactiveSelectionBackground);
                    padding: 10px 14px;
                    border-radius: 12px;
                    border-top-left-radius: 2px;
                    max-width: 85%;
                    line-height: 1.5;
                    font-size: 13px;
                    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
                }

                .user .content {
                    background-color: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                    border-radius: 12px;
                    border-top-right-radius: 2px;
                }

                .code-block-wrapper {
                    margin: 12px 0;
                    border: 1px solid var(--vscode-widget-border);
                    border-radius: 8px;
                    overflow: hidden;
                    background-color: var(--vscode-editor-background);
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                }

                .code-header {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    padding: 8px 12px;
                    background-color: var(--vscode-editor-inactiveSelectionBackground);
                    border-bottom: 1px solid var(--vscode-widget-border);
                    font-size: 12px;
                    color: var(--vscode-descriptionForeground);
                }

                .language-badge {
                    font-weight: 600;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    font-size: 11px;
                }

                .toggle-code-btn {
                    background-color: var(--vscode-button-secondaryBackground);
                    color: var(--vscode-button-secondaryForeground);
                    border: none;
                    border-radius: 4px;
                    cursor: pointer;
                    font-family: inherit;
                    font-size: 11px;
                    padding: 4px 10px;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    transition: all 0.2s;
                    font-weight: 500;
                }

                .toggle-code-btn:hover {
                    background-color: var(--vscode-button-secondaryHoverBackground);
                    transform: translateY(-1px);
                }

                .code-content {
                    display: none; /* Hidden by default */
                    background-color: var(--vscode-editor-background);
                    border-top: 1px solid var(--vscode-widget-border);
                }

                .code-content.visible {
                    display: block;
                    animation: slideDown 0.2s ease-out;
                }

                @keyframes slideDown {
                    from { opacity: 0; transform: translateY(-5px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                .content pre {
                    margin: 0;
                    padding: 16px;
                    overflow-x: auto;
                    font-family: var(--vscode-editor-font-family);
                    font-size: 12px;
                    line-height: 1.5;
                }

                .content code {
                    font-family: var(--vscode-editor-font-family);
                }
                
                /* Inline code styling */
                .content > code {
                    background-color: var(--vscode-textBlockQuote-background);
                    padding: 2px 6px;
                    border-radius: 4px;
                    border: 1px solid var(--vscode-widget-border);
                    font-size: 0.9em;
                }

                #input-area {
                    padding: 16px;
                    background-color: var(--vscode-editor-background);
                    border-top: 1px solid var(--vscode-widget-border);
                    display: flex;
                    gap: 10px;
                    align-items: flex-end;
                }

                #message-input {
                    flex: 1;
                    padding: 12px;
                    background-color: var(--vscode-input-background);
                    color: var(--vscode-input-foreground);
                    border: 1px solid var(--vscode-input-border);
                    border-radius: 8px;
                    font-family: inherit;
                    resize: none;
                    min-height: 44px;
                    max-height: 150px;
                    outline: none;
                    transition: border-color 0.2s;
                }

                #message-input:focus {
                    border-color: var(--vscode-focusBorder);
                }

                #send-button {
                    width: 44px;
                    height: 44px;
                    background-color: var(--vscode-button-background);
                    color: var(--vscode-button-foreground);
                    border: none;
                    border-radius: 8px;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    transition: background-color 0.2s;
                }

                #send-button:hover {
                    background-color: var(--vscode-button-hoverBackground);
                }

                #loading-indicator {
                    display: none;
                    justify-content: center;
                    padding: 10px;
                    color: var(--vscode-descriptionForeground);
                    font-size: 12px;
                    font-style: italic;
                    align-items: center;
                    gap: 8px;
                }

                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(5px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                /* Scrollbar styling */
                ::-webkit-scrollbar {
                    width: 10px;
                    height: 10px;
                }
                ::-webkit-scrollbar-track {
                    background: transparent;
                }
                ::-webkit-scrollbar-thumb {
                    background: var(--vscode-scrollbarSlider-background);
                    border-radius: 5px;
                    border: 2px solid var(--vscode-editor-background);
                }
                ::-webkit-scrollbar-thumb:hover {
                    background: var(--vscode-scrollbarSlider-hoverBackground);
                }
            </style>
        </head>
        <body>
            <div id="chat-container">
                <div class="message assistant">
                    <div class="avatar">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 1 0 10 10H12V2z"/><path d="M12 2a10 10 0 0 1 10 10h-10V2z"/><path d="M12 12l9.3-5.3"/><path d="M12 12l-9.3-5.3"/></svg>
                    </div>
                    <div class="content">
                        Hello! I'm your autonomous coding assistant. I have full access to your codebase. How can I help you today?
                    </div>
                </div>
            </div>
            
            <div id="loading-indicator">
                <svg class="spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="animation: spin 1s linear infinite;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                <span>Thinking...</span>
            </div>

            <div id="input-area">
                <textarea id="message-input" placeholder="Ask anything about your code..." rows="1"></textarea>
                <button id="send-button">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                </button>
            </div>

            <style>
                @keyframes spin { 100% { transform: rotate(360deg); } }
            </style>

            <script>
                const vscode = acquireVsCodeApi();
                const chatContainer = document.getElementById('chat-container');
                const input = document.getElementById('message-input');
                const sendButton = document.getElementById('send-button');
                const loadingIndicator = document.getElementById('loading-indicator');

                // Auto-resize textarea
                input.addEventListener('input', function() {
                    this.style.height = 'auto';
                    this.style.height = (this.scrollHeight) + 'px';
                });

                function addMessage(role, text) {
                    const messageDiv = document.createElement('div');
                    messageDiv.className = \`message \${role}\`;
                    
                    const avatarDiv = document.createElement('div');
                    avatarDiv.className = 'avatar';
                    
                    if (role === 'user') {
                        avatarDiv.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
                    } else {
                        avatarDiv.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 1 0 10 10H12V2z"/><path d="M12 2a10 10 0 0 1 10 10h-10V2z"/><path d="M12 12l9.3-5.3"/><path d="M12 12l-9.3-5.3"/></svg>';
                    }

                    const contentDiv = document.createElement('div');
                    contentDiv.className = 'content';
                    
                    // Parse code blocks with collapsible wrapper
                    let formattedText = text.replace(/\\\`\\\`\\\`([\\w]*)\\n([\\s\\S]*?)\\\`\\\`\\\`/g, (match, lang, code) => {
                        const language = lang || 'text';
                        return \`
                        <div class="code-block-wrapper">
                            <div class="code-header">
                                <span class="language-badge">\${language}</span>
                                <button class="toggle-code-btn" onclick="toggleCode(this)">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                                    Show Code
                                </button>
                            </div>
                            <div class="code-content">
                                <pre><code class="language-\${language}">\${code}</code></pre>
                            </div>
                        </div>\`;
                    });
                    
                    // Inline code
                    formattedText = formattedText.replace(/\\\`([^\\\`]+)\\\`/g, '<code>$1</code>');
                    
                    // Newlines to breaks (but not inside HTML tags we just created)
                    const parts = formattedText.split(/(<[^>]+>)/g);
                    formattedText = parts.map(part => {
                        if (part.startsWith('<')) return part;
                        return part.replace(/\\n/g, '<br>');
                    }).join('');
                    
                    contentDiv.innerHTML = formattedText;

                    messageDiv.appendChild(avatarDiv);
                    messageDiv.appendChild(contentDiv);
                    
                    chatContainer.appendChild(messageDiv);
                    chatContainer.scrollTop = chatContainer.scrollHeight;
                }

                // Global function for toggle button
                window.toggleCode = function(btn) {
                    const wrapper = btn.closest('.code-block-wrapper');
                    const content = wrapper.querySelector('.code-content');
                    const isVisible = content.classList.contains('visible');
                    
                    if (isVisible) {
                        content.classList.remove('visible');
                        btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> Show Code';
                        btn.style.backgroundColor = 'var(--vscode-button-secondaryBackground)';
                    } else {
                        content.classList.add('visible');
                        btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg> Hide Code';
                        btn.style.backgroundColor = 'var(--vscode-button-background)';
                        btn.style.color = 'var(--vscode-button-foreground)';
                    }
                };

                function sendMessage() {
                    const text = input.value.trim();
                    if (text) {
                        vscode.postMessage({ type: 'sendMessage', value: text });
                        input.value = '';
                        input.style.height = 'auto';
                    }
                }

                sendButton.addEventListener('click', sendMessage);

                input.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendMessage();
                    }
                });

                window.addEventListener('message', event => {
                    const message = event.data;
                    switch (message.type) {
                        case 'addMessage':
                            addMessage(message.role, message.value);
                            break;
                        case 'setLoading':
                            loadingIndicator.style.display = message.value ? 'flex' : 'none';
                            if (message.value) {
                                chatContainer.scrollTop = chatContainer.scrollHeight;
                            }
                            break;
                    }
                });
            </script>
        </body>
        </html>`;
    }
}
