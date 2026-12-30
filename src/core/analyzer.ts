import type { FileInfo, ScanResult, ScanConfig, TreeNode, SkippedPath } from '../types/index.js';
import { TECH_STACK_MAPPING } from '../constants/languages.js';
import { AlwaysInclude } from '../constants/defaults.js';
import { extname, dirname } from 'node:path';

export function analyzeProject(
  files: FileInfo[],
  config: ScanConfig,
  totalScanned: number,
  skipped: SkippedPath[],
  started: number
): ScanResult {
  // Calculate percentages
  const totalChars = files.reduce((sum, f) => sum + f.charCount, 0);
  for (const f of files) {
    f.percentage = totalChars > 0 ? (f.charCount / totalChars) * 100 : 0;
  }

  // Sort files
  const sortedFiles = sortFiles(files, config);

  // Detect tech stack
  const techStack = detectTechStack(sortedFiles);

  // Find key directories
  const keyDirs = findKeyDirectories(sortedFiles);

  // Build tree
  const tree = buildTree(sortedFiles);

  return {
    rootDir: config.rootDir,
    skipped,
    files: sortedFiles,
    tree,
    totalScanned,
    techStack,
    keyDirs,
    duration: (performance.now() - started) / 1000,
  };
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortFiles(files: FileInfo[], config: ScanConfig): FileInfo[] {
  const entries = files.map(file => {
    const path = file.relativePath;
    const parts = path.split('/');
    const name = parts.pop()!;
    const number = /^(\d+)_/.exec(name);
    return {
      file, path, lower: path.toLowerCase(), name: name.toLowerCase(), depth: parts.length,
      order: number ? Number(number[1]) : Infinity,
      priority: /^readme/i.test(name) ? 0 : AlwaysInclude.has(name) ? 1 : 2,
    };
  });
  const numbered = entries.filter(e => e.order !== Infinity).length > files.length / 2;
  entries.sort((a, b) => {
    const byPath = compare(a.lower, b.lower) || compare(a.path, b.path);
    if (config.sortAlpha) return byPath;
    if (numbered) return a.order - b.order || compare(a.name, b.name) || byPath;
    return a.priority - b.priority || a.depth - b.depth || compare(a.name, b.name) || byPath;
  });
  return entries.map(e => e.file);
}

function detectTechStack(files: FileInfo[]): Set<string> {
  const tech = new Set<string>();

  for (const file of files) {
    const ext = extname(file.relativePath).toLowerCase();
    for (const [techName, extensions] of Object.entries(TECH_STACK_MAPPING)) {
      if (extensions.includes(ext)) {
        tech.add(techName);
        break;
      }
    }
  }

  return tech;
}

function findKeyDirectories(files: FileInfo[]): string[] {
  const counts = new Map<string, number>();

  for (const file of files) {
    const dir = dirname(file.relativePath);
    if (dir !== '.') {
      counts.set(dir, (counts.get(dir) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([dir]) => dir);
}

function buildTree(files: FileInfo[]): TreeNode[] {
  const roots: TreeNode[] = [];
  const nodes = new Map<string, TreeNode>();
  for (const file of files) {
    let children = roots;
    let path = '';
    for (const name of file.relativePath.split('/')) {
      path = path ? path + '/' + name : name;
      let node = nodes.get(path);
      if (!node) {
        const isDir = path !== file.relativePath;
        node = {
          name, path, isDir, included: true, children: [],
          lines: isDir ? 0 : file.lineCount,
          chars: isDir ? 0 : file.charCount,
          percentage: isDir ? 0 : file.percentage,
        };
        nodes.set(path, node);
        children.push(node);
      }
      children = node.children;
    }
  }
  const byName = (a: TreeNode, b: TreeNode) => compare(a.name, b.name);
  for (const node of nodes.values()) node.children.sort(byName);
  return roots.sort(byName);
}
