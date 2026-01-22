import { DiffView, DiffLine } from '../types';

/**
 * Diff Service
 * Generates diff views for code changes
 */
export class DiffService {
    /**
     * Generate a diff view between original and new content
     */
    static generateDiff(filePath: string, originalContent: string, newContent: string): DiffView {
        const originalLines = originalContent.split('\n');
        const newLines = newContent.split('\n');
        const changes: DiffLine[] = [];

        // Simple line-by-line diff
        const maxLines = Math.max(originalLines.length, newLines.length);
        
        for (let i = 0; i < maxLines; i++) {
            const originalLine = originalLines[i];
            const newLine = newLines[i];

            if (originalLine === undefined && newLine !== undefined) {
                // Line added
                changes.push({
                    type: 'added',
                    lineNumber: i + 1,
                    content: newLine
                });
            } else if (originalLine !== undefined && newLine === undefined) {
                // Line removed
                changes.push({
                    type: 'removed',
                    lineNumber: i + 1,
                    content: originalLine
                });
            } else if (originalLine !== newLine) {
                // Line changed (show as remove + add)
                changes.push({
                    type: 'removed',
                    lineNumber: i + 1,
                    content: originalLine
                });
                changes.push({
                    type: 'added',
                    lineNumber: i + 1,
                    content: newLine
                });
            } else {
                // Line unchanged
                changes.push({
                    type: 'unchanged',
                    lineNumber: i + 1,
                    content: originalLine
                });
            }
        }

        return {
            filePath,
            originalContent,
            newContent,
            changes
        };
    }

    /**
     * Render diff as HTML
     */
    static renderDiffHtml(diff: DiffView): string {
        const lines = diff.changes.map(line => {
            const className = `diff-line diff-${line.type}`;
            const prefix = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';
            const escapedContent = this.escapeHtml(line.content);
            
            return `<div class="${className}">
                <span class="diff-line-number">${line.lineNumber}</span>
                <span class="diff-prefix">${prefix}</span>
                <span class="diff-content">${escapedContent}</span>
            </div>`;
        }).join('');

        return `
            <div class="diff-viewer">
                <div class="diff-header">
                    <span class="diff-file-path">${diff.filePath}</span>
                </div>
                <div class="diff-content">
                    ${lines}
                </div>
            </div>
        `;
    }

    /**
     * Get diff statistics
     */
    static getDiffStats(diff: DiffView): { added: number; removed: number; unchanged: number } {
        const stats = {
            added: 0,
            removed: 0,
            unchanged: 0
        };

        diff.changes.forEach(line => {
            stats[line.type]++;
        });

        return stats;
    }

    private static escapeHtml(text: string): string {
        const map: Record<string, string> = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };
        return text.replace(/[&<>"']/g, m => map[m]);
    }
}
