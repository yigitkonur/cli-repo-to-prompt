import { buildConfig, parseRenderOptions, type ScanOptions, type RenderOptions } from './config/builder.js';
import { scanDirectory } from './core/scanner.js';
import { analyzeProject } from './core/analyzer.js';
import { formatJson } from './formatters/json.js';
import { formatFull, formatPreview, formatSummary } from './formatters/markdown.js';
import type { ScanResult } from './types/index.js';

export type { ScanOptions, RenderOptions };
export type { FileInfo, TreeNode, ScanResult, SkippedPath, GitHubRepo } from './types/index.js';

/** Scan a local directory. No setup prompts, cloning, writes or clipboard access. */
export async function scanProject(root = '.', options: ScanOptions = {}): Promise<ScanResult> {
  const started = performance.now();
  const config = buildConfig(root, options);
  const { files, skipped, totalScanned } = await scanDirectory(config);
  return analyzeProject(files, config, totalScanned, skipped, started);
}

/** Render the same snapshot repeatedly without reading the filesystem again. */
export function renderContext(result: ScanResult, options: RenderOptions = {}) {
  const { format, preview, lineNumbers } = parseRenderOptions(options);
  if (format === 'json') {
    const summary = formatJson(result);
    return { content: preview ? summary : formatJson(result, true), summary };
  }
  if (!result.files.length) {
    const content = '# No files included';
    return { content, summary: content };
  }
  if (preview) {
    const content = formatPreview(result);
    return { content, summary: content };
  }
  return { content: formatFull(result, lineNumbers), summary: formatSummary(result) };
}
