import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { CodeChange, BatchOperation, FileOperation } from '../types';
import { Logger } from '../utils/logger';
import { Formatters } from '../utils/formatters';

/**
 * Code Operation Service
 * Manages code changes, undo/redo, and batch operations
 */
export class CodeOperationService {
    private changeHistory: CodeChange[] = [];
    private maxHistorySize = 50;

    /**
     * Record a code change for undo capability
     */
    public recordChange(filePath: string, originalContent: string, newContent: string): CodeChange {
        const change: CodeChange = {
            id: Formatters.generateId(),
            filePath,
            originalContent,
            newContent,
            timestamp: Date.now(),
            applied: true
        };

        this.changeHistory.unshift(change);
        
        // Keep history size manageable
        if (this.changeHistory.length > this.maxHistorySize) {
            this.changeHistory = this.changeHistory.slice(0, this.maxHistorySize);
        }

        Logger.info(`Change recorded for ${filePath}`, 'CodeOperationService');
        return change;
    }

    /**
     * Undo the last change
     */
    public async undoLastChange(): Promise<boolean> {
        const lastChange = this.changeHistory.find(c => c.applied);
        
        if (!lastChange) {
            vscode.window.showWarningMessage('No changes to undo');
            return false;
        }

        try {
            const uri = vscode.Uri.file(lastChange.filePath);
            const document = await vscode.workspace.openTextDocument(uri);
            
            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(document.getText().length)
            );

            edit.replace(uri, fullRange, lastChange.originalContent);
            const success = await vscode.workspace.applyEdit(edit);

            if (success) {
                await document.save();
                lastChange.applied = false;
                vscode.window.showInformationMessage(`Undone changes to ${path.basename(lastChange.filePath)}`);
                Logger.info(`Undone change for ${lastChange.filePath}`, 'CodeOperationService');
                return true;
            }

            return false;
        } catch (error) {
            Logger.error('Error undoing change', error as Error, 'CodeOperationService');
            vscode.window.showErrorMessage(`Failed to undo changes: ${error}`);
            return false;
        }
    }

    /**
     * Get change history
     */
    public getChangeHistory(): CodeChange[] {
        return [...this.changeHistory];
    }

    /**
     * Clear change history
     */
    public clearHistory(): void {
        this.changeHistory = [];
        Logger.info('Change history cleared', 'CodeOperationService');
    }

    /**
     * Apply code to a specific file
     */
    public async applyToFile(filePath: string, content: string): Promise<boolean> {
        try {
            const uri = vscode.Uri.file(filePath);
            let document: vscode.TextDocument;
            
            try {
                document = await vscode.workspace.openTextDocument(uri);
            } catch {
                // File doesn't exist, create it
                return await this.createFile(filePath, content);
            }

            // Record original content for undo
            const originalContent = document.getText();
            this.recordChange(filePath, originalContent, content);

            const edit = new vscode.WorkspaceEdit();
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(document.getText().length)
            );

            edit.replace(uri, fullRange, content);
            const success = await vscode.workspace.applyEdit(edit);

            if (success) {
                await document.save();
                vscode.window.showInformationMessage(`Changes applied to ${path.basename(filePath)}`);
                Logger.info(`Applied changes to ${filePath}`, 'CodeOperationService');
                return true;
            }

            return false;
        } catch (error) {
            Logger.error('Error applying to file', error as Error, 'CodeOperationService');
            vscode.window.showErrorMessage(`Failed to apply changes: ${error}`);
            return false;
        }
    }

    /**
     * Create a new file
     */
    public async createFile(filePath: string, content: string): Promise<boolean> {
        try {
            const workspaceFolders = vscode.workspace.workspaceFolders;
            if (!workspaceFolders || workspaceFolders.length === 0) {
                vscode.window.showErrorMessage('No workspace folder open');
                return false;
            }

            const fullPath = path.isAbsolute(filePath) 
                ? filePath 
                : path.join(workspaceFolders[0].uri.fsPath, filePath);

            // Create directory if it doesn't exist
            const dir = path.dirname(fullPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }

            // Write file
            fs.writeFileSync(fullPath, content, 'utf-8');

            // Open the file
            const document = await vscode.workspace.openTextDocument(fullPath);
            await vscode.window.showTextDocument(document);

            vscode.window.showInformationMessage(`File created: ${path.basename(filePath)}`);
            Logger.info(`File created: ${fullPath}`, 'CodeOperationService');
            return true;
        } catch (error) {
            Logger.error('Error creating file', error as Error, 'CodeOperationService');
            vscode.window.showErrorMessage(`Failed to create file: ${error}`);
            return false;
        }
    }

    /**
     * Execute batch operations
     */
    public async executeBatchOperations(operations: FileOperation[]): Promise<BatchOperation> {
        const batch: BatchOperation = {
            id: Formatters.generateId(),
            operations,
            status: 'pending',
            createdAt: Date.now()
        };

        Logger.info(`Executing batch operation with ${operations.length} operations`, 'CodeOperationService');

        for (const operation of operations) {
            try {
                switch (operation.type) {
                    case 'create':
                        if (operation.content) {
                            await this.createFile(operation.filePath, operation.content);
                            operation.status = 'completed';
                        }
                        break;
                    case 'update':
                        if (operation.content) {
                            await this.applyToFile(operation.filePath, operation.content);
                            operation.status = 'completed';
                        }
                        break;
                    case 'delete':
                        await this.deleteFile(operation.filePath);
                        operation.status = 'completed';
                        break;
                }
            } catch (error) {
                operation.status = 'failed';
                operation.error = (error as Error).message;
                Logger.error(`Batch operation failed for ${operation.filePath}`, error as Error, 'CodeOperationService');
            }
        }

        const failedCount = operations.filter(op => op.status === 'failed').length;
        batch.status = failedCount === 0 ? 'completed' : 'failed';

        const successCount = operations.length - failedCount;
        vscode.window.showInformationMessage(
            `Batch operation completed: ${successCount}/${operations.length} successful`
        );

        return batch;
    }

    /**
     * Delete a file
     */
    private async deleteFile(filePath: string): Promise<boolean> {
        try {
            const uri = vscode.Uri.file(filePath);
            await vscode.workspace.fs.delete(uri);
            Logger.info(`File deleted: ${filePath}`, 'CodeOperationService');
            return true;
        } catch (error) {
            Logger.error('Error deleting file', error as Error, 'CodeOperationService');
            return false;
        }
    }
}
