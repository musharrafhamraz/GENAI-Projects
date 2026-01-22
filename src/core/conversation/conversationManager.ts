import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { Message, Conversation, ExportFormat } from '../../types';
import { Formatters } from '../../utils/formatters';
import { Logger } from '../../utils/logger';

export class ConversationManager {
    private conversations: Map<string, Conversation> = new Map();
    private activeConversationId: string | null = null;
    private storageUri: vscode.Uri;

    constructor(private context: vscode.ExtensionContext) {
        this.storageUri = vscode.Uri.joinPath(context.globalStorageUri, 'conversations');
        this.ensureStorageExists();
        this.loadConversations();
    }

    private ensureStorageExists() {
        try {
            if (!fs.existsSync(this.storageUri.fsPath)) {
                fs.mkdirSync(this.storageUri.fsPath, { recursive: true });
                Logger.info('Storage directory created', 'ConversationManager');
            }
        } catch (error) {
            Logger.error('Error creating storage directory', error as Error, 'ConversationManager');
        }
    }

    private loadConversations() {
        try {
            const files = fs.readdirSync(this.storageUri.fsPath);
            for (const file of files) {
                if (file.endsWith('.json')) {
                    const filePath = path.join(this.storageUri.fsPath, file);
                    const content = fs.readFileSync(filePath, 'utf-8');
                    const conversation: Conversation = JSON.parse(content);
                    this.conversations.set(conversation.id, conversation);
                }
            }
            
            // Set the most recent conversation as active
            if (this.conversations.size > 0) {
                const sorted = Array.from(this.conversations.values())
                    .sort((a, b) => b.updatedAt - a.updatedAt);
                this.activeConversationId = sorted[0].id;
            }
            
            Logger.info(`Loaded ${this.conversations.size} conversations`, 'ConversationManager');
        } catch (error) {
            Logger.error('Error loading conversations', error as Error, 'ConversationManager');
        }
    }

    private saveConversation(conversation: Conversation) {
        try {
            const filePath = path.join(this.storageUri.fsPath, `${conversation.id}.json`);
            fs.writeFileSync(filePath, JSON.stringify(conversation, null, 2), 'utf-8');
        } catch (error) {
            Logger.error('Error saving conversation', error as Error, 'ConversationManager');
        }
    }

    public createConversation(title?: string): Conversation {
        const id = this.generateId();
        const conversation: Conversation = {
            id,
            title: title || `Conversation ${new Date().toLocaleString()}`,
            messages: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        this.conversations.set(id, conversation);
        this.activeConversationId = id;
        this.saveConversation(conversation);
        return conversation;
    }

    public getActiveConversation(): Conversation | null {
        if (!this.activeConversationId) {
            return null;
        }
        return this.conversations.get(this.activeConversationId) || null;
    }

    public setActiveConversation(id: string): boolean {
        if (this.conversations.has(id)) {
            this.activeConversationId = id;
            return true;
        }
        return false;
    }

    public addMessage(role: 'user' | 'assistant', content: string): Message | null {
        let conversation = this.getActiveConversation();
        if (!conversation) {
            conversation = this.createConversation();
        }

        const message: Message = {
            id: this.generateId(),
            role,
            content,
            timestamp: Date.now()
        };

        conversation.messages.push(message);
        conversation.updatedAt = Date.now();

        // Auto-generate title from first user message
        if (conversation.messages.length === 1 && role === 'user') {
            conversation.title = this.generateTitle(content);
        }

        this.saveConversation(conversation);
        return message;
    }

    public getAllConversations(): Conversation[] {
        return Array.from(this.conversations.values())
            .sort((a, b) => b.updatedAt - a.updatedAt);
    }

    public deleteConversation(id: string): boolean {
        try {
            const filePath = path.join(this.storageUri.fsPath, `${id}.json`);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
            this.conversations.delete(id);
            if (this.activeConversationId === id) {
                this.activeConversationId = null;
            }
            return true;
        } catch (error) {
            console.error('Error deleting conversation:', error);
            return false;
        }
    }

    public clearConversation(id: string): boolean {
        const conversation = this.conversations.get(id);
        if (conversation) {
            conversation.messages = [];
            conversation.updatedAt = Date.now();
            this.saveConversation(conversation);
            return true;
        }
        return false;
    }

    public deleteMessage(conversationId: string, messageId: string): boolean {
        const conversation = this.conversations.get(conversationId);
        if (conversation) {
            const index = conversation.messages.findIndex(m => m.id === messageId);
            if (index !== -1) {
                conversation.messages.splice(index, 1);
                conversation.updatedAt = Date.now();
                this.saveConversation(conversation);
                return true;
            }
        }
        return false;
    }

    public searchConversations(query: string): Conversation[] {
        const lowerQuery = query.toLowerCase();
        return this.getAllConversations().filter(conv => {
            // Search in title
            if (conv.title.toLowerCase().includes(lowerQuery)) {
                return true;
            }
            // Search in messages
            return conv.messages.some(msg => 
                msg.content.toLowerCase().includes(lowerQuery)
            );
        });
    }

    public exportConversation(id: string, format: ExportFormat): string | null {
        const conversation = this.conversations.get(id);
        if (!conversation) {
            return null;
        }

        if (format === 'json') {
            return JSON.stringify(conversation, null, 2);
        } else {
            return this.convertToMarkdown(conversation);
        }
    }

    public renameConversation(id: string, newTitle: string): boolean {
        const conversation = this.conversations.get(id);
        if (conversation) {
            conversation.title = newTitle;
            conversation.updatedAt = Date.now();
            this.saveConversation(conversation);
            return true;
        }
        return false;
    }

    private convertToMarkdown(conversation: Conversation): string {
        let markdown = `# ${conversation.title}\n\n`;
        markdown += `**Created:** ${new Date(conversation.createdAt).toLocaleString()}\n`;
        markdown += `**Updated:** ${new Date(conversation.updatedAt).toLocaleString()}\n\n`;
        markdown += `---\n\n`;

        for (const message of conversation.messages) {
            const timestamp = new Date(message.timestamp).toLocaleTimeString();
            const role = message.role === 'user' ? '👤 User' : '🤖 Assistant';
            markdown += `## ${role} (${timestamp})\n\n`;
            markdown += `${message.content}\n\n`;
            markdown += `---\n\n`;
        }

        return markdown;
    }

    private generateTitle(firstMessage: string): string {
        return Formatters.truncateText(firstMessage.trim().split('\n')[0], 50) || `Conversation ${new Date().toLocaleString()}`;
    }

    private generateId(): string {
        return Formatters.generateId();
    }

    public getActiveConversationId(): string | null {
        return this.activeConversationId;
    }
}
