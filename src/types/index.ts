export type { CLIOptions, ScanConfig } from '../config/builder.js';

export interface GitHubRepo {
  owner: string;
  name: string;
  branch?: string | undefined;
}

export interface FileInfo {
  relativePath: string;
  absolutePath: string;
  content: string;
  sizeBytes: number;
  lineCount: number;
  charCount: number;
  language: string;
  percentage: number;
  wasTruncated: boolean;
}

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  included: boolean;
  children: TreeNode[];
  lines: number;
  chars: number;
  percentage: number;
}

export interface ScanResult {
  rootDir: string;
  githubRepo?: GitHubRepo;
  skipped: SkippedPath[];
  files: FileInfo[];
  tree: TreeNode[];
  totalScanned: number;
  techStack: Set<string>;
  keyDirs: string[];
  duration: number;
}

export interface SkippedPath {
  path: string;
  reason: 'symlink' | 'non-file' | 'default-directory' | 'excluded' | 'gitignore'
    | 'untracked' | 'credential' | 'include-only' | 'default-pattern' | 'output'
    | 'depth-limit' | 'byte-limit' | 'binary' | 'char-limit';
}
