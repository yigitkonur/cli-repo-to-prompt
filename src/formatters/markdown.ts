import type { ScanResult, FileInfo, TreeNode } from '../types/index.js';
import { getDisplayName, getFullName } from '../github/parser.js';
import { GLYPH_CHILD, GLYPH_LAST, GLYPH_PIPE, GLYPH_SPACE } from '../constants/defaults.js';
import { homedir } from 'node:os';
import { sep } from 'node:path';

const LINE_NUMBERS_NOTE = '> Note: Line numbers are for reference only—not part of the source code.';

export function formatPreview(result: ScanResult): string {
  const lines: string[] = ['# 📁 Preview - Files to be Included', ''];

  const totalLines = result.files.reduce((sum, f) => sum + f.lineCount, 0);
  const totalChars = result.files.reduce((sum, f) => sum + f.charCount, 0);

  lines.push(`**Files:** ${result.files.length.toLocaleString('en-US')}`);
  lines.push(`**Lines:** ${totalLines.toLocaleString('en-US')}`);
  lines.push(`**Characters:** ${totalChars.toLocaleString('en-US')}`);
  lines.push('');
  lines.push('## File List');
  lines.push('```');

  for (const f of result.files) {
    lines.push(`  ${displayPath(f.relativePath)} (${f.lineCount.toLocaleString('en-US')}L, ${f.charCount.toLocaleString('en-US')}C)`);
  }

  lines.push('```');
  return lines.join('\n');
}

export function formatSummary(result: ScanResult): string {
  const sourceLine = result.githubRepo
    ? `*GitHub: ${getDisplayName(result.githubRepo)}*`
    : `*Directory: ${displayPath(formatPath(result.rootDir))}*`;

  const lines: string[] = ['# 📁 Project Structure', sourceLine, ''];

  const tech = result.techStack.size > 0 ? [...result.techStack].join(', ') : 'Unknown';
  lines.push(`**Stack:** ${tech}`);
  lines.push(`**Files:** ${result.files.length.toLocaleString('en-US')} of ${result.totalScanned.toLocaleString('en-US')} scanned`);
  lines.push('');

  lines.push('## Project Tree');
  lines.push('```');
  lines.push('.');
  formatTree(result.tree, lines, '');
  lines.push('```');

  return lines.join('\n');
}

export function formatFull(result: ScanResult, lineNumbers: boolean): string {
  const sourceLine = result.githubRepo
    ? `*GitHub: [${inlineCode(getDisplayName(result.githubRepo))}](https://github.com/${getFullName(result.githubRepo)})*`
    : `*Directory: ${inlineCode(formatPath(result.rootDir))}*`;

  const lines: string[] = ['# 📁 Project Context', sourceLine, ''];

  const totalLines = result.files.reduce((sum, f) => sum + f.lineCount, 0);
  const totalChars = result.files.reduce((sum, f) => sum + f.charCount, 0);
  const tech = result.techStack.size > 0 ? [...result.techStack].join(', ') : 'Unknown';

  lines.push('## Overview');
  lines.push(`- **Stack:** ${tech}`);
  lines.push(`- **Files:** ${result.files.length.toLocaleString('en-US')}`);
  lines.push(`- **Lines:** ${totalLines.toLocaleString('en-US')}`);
  lines.push(`- **Size:** ~${(totalChars / 1024).toFixed(1)} KB`);
  lines.push('');
  lines.push('## Structure');
  lines.push('```');
  lines.push('.');
  formatTree(result.tree, lines, '');
  lines.push('```');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## Source Files');
  lines.push('');

  for (const f of result.files) {
    const header = getFileHeader(f);
    lines.push(header);
    lines.push(`*${f.lineCount.toLocaleString('en-US')} lines • ${f.charCount.toLocaleString('en-US')} chars*`);
    lines.push('');
    if (lineNumbers) {
      lines.push(LINE_NUMBERS_NOTE);
      lines.push('');
    }
    const content = lineNumbers ? addLineNumbers(f.content) : f.content;
    const fence = delimiter(content, 3);
    lines.push(fence + f.language, content, fence);
    lines.push('');
  }

  return lines.join('\n').trim();
}

function formatPath(path: string): string {
  const home = homedir();
  if (path === home || path.startsWith(home + sep)) {
    return `~${path.slice(home.length)}`;
  }
  return path;
}

function formatTree(nodes: TreeNode[], lines: string[], prefix: string): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    const isLast = i === nodes.length - 1;
    const connector = isLast ? GLYPH_LAST : GLYPH_CHILD;

    if (!node.included && node.children.length === 0) {
      continue;
    }

    const icon = node.isDir ? '📁' : '📄';
    let line = `${prefix}${connector} ${icon} ${displayPath(node.name)}`;

    if (!node.isDir && node.included) {
      line += ` (${node.lines.toLocaleString('en-US')}L)`;
    }

    lines.push(line);

    if (node.children.length > 0) {
      const childPrefix = prefix + (isLast ? GLYPH_SPACE : GLYPH_PIPE);
      formatTree(node.children, lines, childPrefix);
    }
  }
}

function addLineNumbers(content: string): string {
  const lines = content.split('\n');
  const width = String(lines.length).length;
  return lines
    .map((line, i) => `${String(i + 1).padStart(width)}\t${line}`)
    .join('\n');
}

function getFileHeader(f: FileInfo): string {
  const name = f.relativePath.split('/').pop()?.toLowerCase() ?? '';
  const ext = name.includes('.') ? `.${name.split('.').pop()}` : '';

  const icons: Record<string, string> = {
    readme: '📖',
    '.py': '🐍',
    '.go': '🐹',
    '.rs': '🦀',
    '.ts': '📘',
    '.tsx': '📘',
    '.js': '📒',
    '.jsx': '📒',
    '.json': '⚙️',
    '.md': '📝',
  };

  let icon = '📄';
  for (const [key, emoji] of Object.entries(icons)) {
    if (name.includes(key) || ext === key) {
      icon = emoji;
      break;
    }
  }

  return `### ${icon} ${inlineCode(f.relativePath)}`;
}

function displayPath(path: string): string {
  return path.replace(/[\x00-\x1f\x7f]/g, c => c === '\x7f' ? '\\x7f' : JSON.stringify(c).slice(1, -1));
}

function delimiter(text: string, minimum: number): string {
  let length = minimum;
  for (const match of text.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
  return '`'.repeat(length);
}

function inlineCode(path: string): string {
  const text = displayPath(path);
  const marker = delimiter(text, 1);
  const padding = /^[` ]|[` ]$/.test(text) ? ' ' : '';
  return marker + padding + text + padding + marker;
}
