/**
 * Terminal Service
 * Handles terminal integration - execute commands and capture output
 */
import * as vscode from 'vscode';
import { TerminalCommand } from '../types/context.types';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export class TerminalService {
    private static commandHistory: TerminalCommand[] = [];

    /**
     * Execute a command and return the output
     */
    static async executeCommand(command: string, cwd?: string): Promise<TerminalCommand> {
        const timestamp = Date.now();
        
        try {
            const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
            const workingDir = cwd || workspaceFolder?.uri.fsPath || process.cwd();

            const { stdout, stderr } = await execAsync(command, {
                cwd: workingDir,
                timeout: 30000, // 30 second timeout
                maxBuffer: 1024 * 1024 * 10 // 10MB buffer
            });

            const result: TerminalCommand = {
                command,
                output: stdout || stderr,
                exitCode: 0,
                timestamp
            };

            this.commandHistory.push(result);
            return result;
        } catch (error: any) {
            const result: TerminalCommand = {
                command,
                output: error.stdout || error.stderr || error.message,
                exitCode: error.code || 1,
                timestamp
            };

            this.commandHistory.push(result);
            return result;
        }
    }

    /**
     * Execute command in VS Code terminal (visible to user)
     */
    static async executeInTerminal(command: string, terminalName: string = 'AI Assistant'): Promise<void> {
        let terminal = vscode.window.terminals.find(t => t.name === terminalName);
        
        if (!terminal) {
            terminal = vscode.window.createTerminal(terminalName);
        }

        terminal.show();
        terminal.sendText(command);
    }

    /**
     * Get command history
     */
    static getCommandHistory(count: number = 10): TerminalCommand[] {
        return this.commandHistory.slice(-count);
    }

    /**
     * Clear command history
     */
    static clearHistory(): void {
        this.commandHistory = [];
    }

    /**
     * Format terminal command for display
     */
    static formatTerminalCommand(cmd: TerminalCommand): string {
        const date = new Date(cmd.timestamp).toLocaleTimeString();
        const status = cmd.exitCode === 0 ? '✅' : '❌';
        
        let formatted = `💻 **Terminal Command** ${status}\n\n`;
        formatted += `**Command:** \`${cmd.command}\`\n`;
        formatted += `**Time:** ${date}\n`;
        formatted += `**Exit Code:** ${cmd.exitCode}\n\n`;
        formatted += `**Output:**\n\`\`\`\n${cmd.output}\n\`\`\``;

        return formatted;
    }

    /**
     * Format command history for display
     */
    static formatCommandHistory(commands: TerminalCommand[]): string {
        if (commands.length === 0) {
            return '💻 **Command History:** No commands executed';
        }

        let formatted = `💻 **Command History** (${commands.length})\n\n`;
        
        for (const cmd of commands) {
            const date = new Date(cmd.timestamp).toLocaleTimeString();
            const status = cmd.exitCode === 0 ? '✅' : '❌';
            formatted += `${status} \`${cmd.command}\` - ${date}\n`;
        }

        return formatted;
    }
}
