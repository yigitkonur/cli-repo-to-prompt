import { posix } from 'node:path';
import { Minimatch } from 'minimatch';
import type { ScanConfig, SkippedPath } from '../types/index.js';
import {
  AlwaysSkip, AlwaysInclude, ExcludedDirs, ExcludedPatterns, DataPatterns, ConfigSkip,
} from '../constants/defaults.js';
import type { IgnoreMatcher } from './git.js';

function compile(pattern: string) {
  return new Minimatch(pattern.replace(/^\.\//, ''), {
    matchBase: true, dot: true, nonegate: true, nocomment: true,
  });
}

const defaults = [...ExcludedPatterns, ...DataPatterns, ...ConfigSkip].map(compile);
const dependencies = new Set(['node_modules', 'vendor', 'bower_components']);
const metadata = new Set(['.git', '.hg', '.svn', '.bzr']);
const credentials = new Set([
  '.npmrc', '.pypirc', '.netrc', '.git-credentials', 'credentials', 'credentials.json',
  'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519',
]);

function isCredential(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower === '.env.example' || lower === '.env.sample') return false;
  return credentials.has(lower) || /^\.env(?:\.|$)/.test(lower) || /\.(pem|key|p12|pfx)$/.test(lower);
}

export function createFilter(config: ScanConfig, tracked?: Set<string>) {
  const includes = config.include.map(compile);
  const excludes = config.exclude.map(compile);
  const literals = new Set(config.include.map(pattern => pattern.replace(/^\.\//, '')));

  // Decisions are made on root-relative POSIX names. No user glob is ever
  // passed to filesystem traversal, including absolute paths and "../".
  return function skipReason(
    path: string, directory: boolean, ignored: IgnoreMatcher, inDefaultDir: boolean
  ): SkippedPath['reason'] | undefined {
    const name = posix.basename(path);
    if (metadata.has(name.toLowerCase())) return 'default-directory';
    if (excludes.some(pattern => pattern.match(path))) return 'excluded';
    if (ignored(directory ? path + '/' : path)) return 'gitignore';

    if (directory) {
      // Broad recursive patterns must not pull installed dependencies into a prompt.
      if (dependencies.has(name) && !includes.some(p => p.pattern.split('/').includes(name))) {
        return 'default-directory';
      }
      if (ExcludedDirs.has(name) && !includes.some(pattern =>
        pattern.pattern.includes('/') && pattern.match(path, true))) {
        return 'default-directory';
      }
      return;
    }
    if (tracked && !tracked.has(path)) return 'untracked';
    if (isCredential(name) && !literals.has(path)) return 'credential';
    if (includes.some(pattern => pattern.match(path))) return;
    if (config.includeOnly) return 'include-only';
    if (inDefaultDir) return 'default-directory';
    if (AlwaysSkip.has(name)) return 'default-pattern';
    if (AlwaysInclude.has(name) || config.types.has(posix.extname(name).toLowerCase())) return;
    if (defaults.some(pattern => pattern.match(name))) return 'default-pattern';
    return undefined;
  };
}
