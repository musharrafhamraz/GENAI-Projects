import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { FileContext, CodebaseSummary } from '../../types';
import { Logger } from '../../utils/logger';
import { DEFAULT_CONFIG } from '../../constants';

/**
 * Get the current file context (open file, selection, etc.)
 */
export function getCurrentFileContext(): FileContext | null {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        return null;
    }

    const document = editor.document;
    const selection = editor.selection;
    const selectedText = document.getText(selection);

    return {
        filePath: document.uri.fsPath,
        fileName: path.basename(document.uri.fsPath),
        content: document.getText(),
        selection: selectedText || undefined,
        language: document.languageId
    };
}

/**
 * Read a file from the workspace
 */
export async function readWorkspaceFile(relativePath: string): Promise<string | null> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        vscode.window.showErrorMessage('No workspace folder open');
        return null;
    }

    const filePath = path.join(workspaceFolders[0].uri.fsPath, relativePath);

    try {
        if (fs.existsSync(filePath)) {
            return fs.readFileSync(filePath, 'utf-8');
        } else {
            vscode.window.showErrorMessage(`File not found: ${relativePath}`);
            return null;
        }
    } catch (error) {
        vscode.window.showErrorMessage(`Error reading file: ${error}`);
        return null;
    }
}

/**
 * Write content to a file in the workspace
 */
export async function writeWorkspaceFile(relativePath: string, content: string): Promise<boolean> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        vscode.window.showErrorMessage('No workspace folder open');
        return false;
    }

    const filePath = path.join(workspaceFolders[0].uri.fsPath, relativePath);

    try {
        // Create directory if it doesn't exist
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        fs.writeFileSync(filePath, content, 'utf-8');
        vscode.window.showInformationMessage(`File saved: ${relativePath}`);
        return true;
    } catch (error) {
        vscode.window.showErrorMessage(`Error writing file: ${error}`);
        return false;
    }
}

/**
 * Get all files in the workspace (excluding node_modules, .git, etc.)
 */
export async function getWorkspaceFiles(maxFiles: number = 100): Promise<string[]> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return [];
    }

    const files = await vscode.workspace.findFiles(
        '**/*',
        '{**/node_modules/**,**/.git/**,**/out/**,**/dist/**,**/.env}',
        maxFiles
    );

    return files.map(file => vscode.workspace.asRelativePath(file));
}

/**
 * Apply a text edit to the current file
 */
export async function applyEdit(filePath: string, newContent: string): Promise<boolean> {
    try {
        const uri = vscode.Uri.file(filePath);
        const document = await vscode.workspace.openTextDocument(uri);

        const edit = new vscode.WorkspaceEdit();
        const fullRange = new vscode.Range(
            document.positionAt(0),
            document.positionAt(document.getText().length)
        );

        edit.replace(uri, fullRange, newContent);
        const success = await vscode.workspace.applyEdit(edit);

        if (success) {
            await document.save();
            vscode.window.showInformationMessage(`Changes applied to ${path.basename(filePath)}`);
        }

        return success;
    } catch (error) {
        vscode.window.showErrorMessage(`Error applying edit: ${error}`);
        return false;
    }
}

/**
 * Get complete directory tree structure
 */
export async function getDirectoryTree(maxDepth: number = -1): Promise<string> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return 'No workspace folder open';
    }

    const rootPath = workspaceFolders[0].uri.fsPath;
    const tree: string[] = [];

    async function buildTree(dirPath: string, prefix: string = '', currentDepth: number = 0) {
        if (maxDepth !== -1 && currentDepth > maxDepth) {
            return;
        }

        try {
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });

            for (let i = 0; i < entries.length; i++) {
                const entry = entries[i];
                const isLast = i === entries.length - 1;

                // Skip common ignore patterns
                if (entry.name.match(/^(node_modules|\.git|out|dist|\.env|\.vscode-test)$/)) {
                    continue;
                }

                const connector = isLast ? '└── ' : '├── ';
                const fullPath = path.join(dirPath, entry.name);

                if (entry.isDirectory()) {
                    tree.push(`${prefix}${connector}📁 ${entry.name}/`);
                    const newPrefix = prefix + (isLast ? '    ' : '│   ');
                    await buildTree(fullPath, newPrefix, currentDepth + 1);
                } else {
                    tree.push(`${prefix}${connector}📄 ${entry.name}`);
                }
            }
        } catch (error) {
            // Skip directories we can't read
        }
    }

    tree.push(`📁 ${path.basename(rootPath)}/`);
    await buildTree(rootPath, '');

    return tree.join('\n');
}

/**
 * Get all file contents in the workspace (with size limit)
 */
export async function getAllFileContents(maxFiles: number = 50, maxFileSize: number = 50000): Promise<Map<string, string>> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (!workspaceFolders || workspaceFolders.length === 0) {
        return new Map();
    }

    const files = await vscode.workspace.findFiles(
        '**/*.{ts,js,tsx,jsx,py,java,cpp,c,h,cs,go,rs,dart,swift,kt}',
        '{**/node_modules/**,**/.git/**,**/out/**,**/dist/**,**/.env}',
        maxFiles
    );

    const fileContents = new Map<string, string>();

    for (const file of files) {
        try {
            const stat = fs.statSync(file.fsPath);
            if (stat.size <= maxFileSize) {
                const content = fs.readFileSync(file.fsPath, 'utf-8');
                const relativePath = vscode.workspace.asRelativePath(file);
                fileContents.set(relativePath, content);
            }
        } catch (error) {
            // Skip files we can't read
        }
    }

    return fileContents;
}

/**
 * Get codebase summary with file list and structure
 */
export async function getCodebaseSummary(simplified: boolean = false): Promise<string> {
    // If simplified, limit tree depth to 2 levels and limit files
    const maxDepth = simplified ? 2 : -1;
    const maxFiles = simplified ? 50 : 200;

    const tree = await getDirectoryTree(maxDepth);
    const files = await getWorkspaceFiles(maxFiles);

    return `# Codebase Structure\n\n${tree}\n\n# Files (Top ${files.length})\n${files.map(f => `- ${f}`).join('\n')}`;
}
