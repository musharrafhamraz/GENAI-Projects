/**
 * Context Service
 * Handles file attachments, folder context, and other contextual information
 */
import * as vscode from 'vscode';
import * as path from 'path';
import { FileAttachment, FolderContext } from '../types/context.types';

export class ContextService {
    /**
     * Attach a file to the conversation
     */
    static async attachFile(filePath: string): Promise<FileAttachment | null> {
        try {
            const uri = vscode.Uri.file(filePath);
            const content = await vscode.workspace.fs.readFile(uri);
            const text = Buffer.from(content).toString('utf8');
            const language = this.getLanguageFromPath(filePath);
            const size = content.byteLength;

            return {
                path: filePath,
                content: text,
                language,
                size
            };
        } catch (error) {
            console.error('Failed to attach file:', error);
            return null;
        }
    }

    /**
     * Get folder context with all files
     */
    static async getFolderContext(folderPath: string, maxFiles: number = 50): Promise<FolderContext | null> {
        try {
            const files: FileAttachment[] = [];
            const structure = await this.buildFolderStructure(folderPath);
            
            const uri = vscode.Uri.file(folderPath);
            const entries = await vscode.workspace.fs.readDirectory(uri);

            for (const [name, type] of entries) {
                if (files.length >= maxFiles) break;
                
                if (type === vscode.FileType.File) {
                    const filePath = path.join(folderPath, name);
                    const attachment = await this.attachFile(filePath);
                    if (attachment) {
                        files.push(attachment);
                    }
                } else if (type === vscode.FileType.Directory) {
                    // Recursively get files from subdirectories
                    const subFolderPath = path.join(folderPath, name);
                    const subContext = await this.getFolderContext(subFolderPath, maxFiles - files.length);
                    if (subContext) {
                        files.push(...subContext.files);
                    }
                }
            }

            return {
                path: folderPath,
                files,
                structure
            };
        } catch (error) {
            console.error('Failed to get folder context:', error);
            return null;
        }
    }

    /**
     * Build folder structure tree
     */
    private static async buildFolderStructure(folderPath: string, indent: string = ''): Promise<string> {
        let structure = '';
        
        try {
            const uri = vscode.Uri.file(folderPath);
            const entries = await vscode.workspace.fs.readDirectory(uri);

            for (const [name, type] of entries) {
                const icon = type === vscode.FileType.Directory ? '📁' : '📄';
                structure += `${indent}${icon} ${name}\n`;

                if (type === vscode.FileType.Directory) {
                    const subPath = path.join(folderPath, name);
                    structure += await this.buildFolderStructure(subPath, indent + '  ');
                }
            }
        } catch (error) {
            console.error('Failed to build folder structure:', error);
        }

        return structure;
    }

    /**
     * Get language from file path
     */
    private static getLanguageFromPath(filePath: string): string {
        const ext = path.extname(filePath).toLowerCase();
        const languageMap: Record<string, string> = {
            '.js': 'javascript',
            '.ts': 'typescript',
            '.jsx': 'javascriptreact',
            '.tsx': 'typescriptreact',
            '.py': 'python',
            '.java': 'java',
            '.cpp': 'cpp',
            '.c': 'c',
            '.cs': 'csharp',
            '.go': 'go',
            '.rs': 'rust',
            '.php': 'php',
            '.rb': 'ruby',
            '.swift': 'swift',
            '.kt': 'kotlin',
            '.html': 'html',
            '.css': 'css',
            '.scss': 'scss',
            '.json': 'json',
            '.xml': 'xml',
            '.yaml': 'yaml',
            '.yml': 'yaml',
            '.md': 'markdown',
            '.sql': 'sql',
            '.sh': 'bash',
            '.bat': 'batch',
            '.ps1': 'powershell'
        };

        return languageMap[ext] || 'plaintext';
    }

    /**
     * Format file attachment for display
     */
    static formatFileAttachment(attachment: FileAttachment): string {
        const sizeKB = (attachment.size / 1024).toFixed(2);
        return `📎 **Attached File:** \`${attachment.path}\` (${sizeKB} KB)\n\`\`\`${attachment.language}\n${attachment.content}\n\`\`\``;
    }

    /**
     * Format folder context for display
     */
    static formatFolderContext(context: FolderContext): string {
        let formatted = `📁 **Folder Context:** \`${context.path}\`\n\n`;
        formatted += `**Structure:**\n\`\`\`\n${context.structure}\`\`\`\n\n`;
        formatted += `**Files (${context.files.length}):**\n`;
        
        for (const file of context.files) {
            formatted += `\n---\n${this.formatFileAttachment(file)}\n`;
        }

        return formatted;
    }
}
