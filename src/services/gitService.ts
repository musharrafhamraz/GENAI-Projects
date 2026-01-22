/**
 * Git Service
 * Handles git integration - diffs, commits, PR reviews
 */
import * as vscode from 'vscode';
import { GitDiff, GitCommit } from '../types/context.types';

export class GitService {
    private static gitExtension: any;
    private static initializationPromise: Promise<void> | null = null;

    /**
     * Initialize git extension
     */
    static async initialize(): Promise<void> {
        if (this.initializationPromise) {
            return this.initializationPromise;
        }

        this.initializationPromise = (async () => {
            try {
                const gitExtension = vscode.extensions.getExtension('vscode.git');
                if (!gitExtension) {
                    console.warn('Git extension not found');
                    return;
                }

                if (!gitExtension.isActive) {
                    await gitExtension.activate();
                }

                this.gitExtension = gitExtension.exports;
            } catch (error) {
                console.error('Failed to initialize git extension:', error);
            }
        })();

        return this.initializationPromise;
    }

    /**
     * Get current git diff
     */
    static async getCurrentDiff(): Promise<GitDiff[]> {
        try {
            await this.initialize();
            const git = this.getGitAPI();
            if (!git) return [];

            const repository = git.repositories[0];
            if (!repository) return [];

            const diffs: GitDiff[] = [];
            const changes = repository.state.workingTreeChanges;

            for (const change of changes) {
                const diff = await this.getFileDiff(repository, change.uri.fsPath);
                if (diff) {
                    diffs.push(diff);
                }
            }

            return diffs;
        } catch (error) {
            console.error('Failed to get git diff:', error);
            return [];
        }
    }

    /**
     * Get diff for a specific file
     */
    private static async getFileDiff(repository: any, filePath: string): Promise<GitDiff | null> {
        try {
            const uri = vscode.Uri.file(filePath);
            const diff = await repository.diffWithHEAD(uri.fsPath);
            
            if (!diff) return null;

            const additions = (diff.match(/^\+/gm) || []).length;
            const deletions = (diff.match(/^-/gm) || []).length;

            return {
                file: filePath,
                additions,
                deletions,
                diff
            };
        } catch (error) {
            console.error('Failed to get file diff:', error);
            return null;
        }
    }

    /**
     * Get recent commits
     */
    static async getRecentCommits(count: number = 10): Promise<GitCommit[]> {
        try {
            await this.initialize();
            const git = this.getGitAPI();
            if (!git) return [];

            const repository = git.repositories[0];
            if (!repository) return [];

            const commits = await repository.log({ maxEntries: count });
            
            return commits.map((commit: any) => ({
                hash: commit.hash.substring(0, 7),
                message: commit.message,
                author: commit.authorName || 'Unknown',
                date: new Date(commit.authorDate).toLocaleString(),
                files: commit.files || []
            }));
        } catch (error) {
            console.error('Failed to get commits:', error);
            return [];
        }
    }

    /**
     * Get staged changes
     */
    static async getStagedChanges(): Promise<GitDiff[]> {
        try {
            await this.initialize();
            const git = this.getGitAPI();
            if (!git) return [];

            const repository = git.repositories[0];
            if (!repository) return [];

            const diffs: GitDiff[] = [];
            const changes = repository.state.indexChanges;

            for (const change of changes) {
                const diff = await this.getFileDiff(repository, change.uri.fsPath);
                if (diff) {
                    diffs.push(diff);
                }
            }

            return diffs;
        } catch (error) {
            console.error('Failed to get staged changes:', error);
            return [];
        }
    }

    /**
     * Get git API
     */
    private static getGitAPI(): any {
        try {
            return this.gitExtension?.getAPI(1);
        } catch (error) {
            console.error('Failed to get git API:', error);
            return null;
        }
    }

    /**
     * Check if git is available
     */
    static async isAvailable(): Promise<boolean> {
        try {
            await this.initialize();
            const git = this.getGitAPI();
            return !!git && git.repositories.length > 0;
        } catch (error) {
            return false;
        }
    }

    /**
     * Format git diff for display
     */
    static formatGitDiff(diffs: GitDiff[]): string {
        if (diffs.length === 0) {
            return '📊 **Git Diff:** No changes detected';
        }

        let formatted = `📊 **Git Diff** (${diffs.length} files changed)\n\n`;
        
        for (const diff of diffs) {
            formatted += `**${diff.file}**\n`;
            formatted += `<span style="color: #4ec9b0;">+${diff.additions}</span> / `;
            formatted += `<span style="color: #f48771;">-${diff.deletions}</span>\n`;
            formatted += `\`\`\`diff\n${diff.diff}\n\`\`\`\n\n`;
        }

        return formatted;
    }

    /**
     * Format commits for display
     */
    static formatCommits(commits: GitCommit[]): string {
        if (commits.length === 0) {
            return '📝 **Recent Commits:** No commits found';
        }

        let formatted = `📝 **Recent Commits** (${commits.length})\n\n`;
        
        for (const commit of commits) {
            formatted += `**${commit.hash}** - ${commit.message}\n`;
            formatted += `👤 ${commit.author} • 📅 ${commit.date}\n`;
            if (commit.files.length > 0) {
                formatted += `📁 ${commit.files.length} file(s) changed\n`;
            }
            formatted += `\n`;
        }

        return formatted;
    }
}
