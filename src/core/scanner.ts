import { readdir, readFile, realpath } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { ExcludedDirs } from '../constants/defaults.js';
import type { FileInfo, ScanConfig, SkippedPath } from '../types/index.js';
import { createFilter } from './filter.js';
import { getTrackedFiles, scopedIgnore, type IgnoreMatcher } from './git.js';
import { readSource } from './reader.js';

async function existingOutput(root: string, output?: string) {
  if (!output) return;
  try {
    return relative(await realpath(root), await realpath(output)).split(sep).join('/');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return;
  }
}

export async function scanDirectory(config: ScanConfig) {
  const output = await existingOutput(config.rootDir, config.output);
  const tracked = config.useGit ? await getTrackedFiles(config.rootDir) : undefined;
  const skipReason = createFilter(config, tracked);
  const files: FileInfo[] = [];
  const skipped: SkippedPath[] = [];
  let totalScanned = 0;

  async function walk(dir: string, prefix: string, depth: number, parent: IgnoreMatcher, inDefaultDir: boolean) {
    const entries = await readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    let ignored = parent;
    if (!config.noGitignore && entries.some(e => e.name === '.gitignore' && e.isFile())) {
      ignored = scopedIgnore(parent, prefix, await readFile(join(dir, '.gitignore'), 'utf8'));
    }

    for (const entry of entries) {
      const path = prefix + entry.name;
      const absolutePath = join(dir, entry.name);
      if (path === output) {
        skipped.push({ path, reason: 'output' });
        continue;
      }
      if (!entry.isFile() && !entry.isDirectory()) {
        skipped.push({ path, reason: entry.isSymbolicLink() ? 'symlink' : 'non-file' });
        continue;
      }
      if (entry.isFile()) totalScanned++;
      const reason = skipReason(path, entry.isDirectory(), ignored, inDefaultDir);
      if (reason) {
        skipped.push({ path, reason });
      } else if (entry.isDirectory()) {
        if (config.maxDepth !== undefined && depth + 1 >= config.maxDepth) {
          skipped.push({ path, reason: 'depth-limit' });
          continue;
        }
        await walk(absolutePath, path + '/', depth + 1, ignored, inDefaultDir || ExcludedDirs.has(entry.name));
      } else {
        const result = await readSource(absolutePath, path, config);
        if ('reason' in result) skipped.push(result);
        else files.push(result);
      }
    }
  }

  await walk(config.rootDir, '', 0, () => false, false);
  return { files, skipped, totalScanned };
}
