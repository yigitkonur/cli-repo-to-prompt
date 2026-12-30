import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ignore from 'ignore';

const git = promisify(execFile);

export async function getTrackedFiles(rootDir: string): Promise<Set<string>> {
  try {
    const { stdout } = await git('git', ['ls-files', '-z', '--cached', '--', '.'], {
      cwd: rootDir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    });
    return new Set(stdout.split('\0').filter(Boolean));
  } catch (error) {
    throw new Error(`git ls-files failed in ${rootDir}: ${error instanceof Error ? error.message : error}`);
  }
}

export type IgnoreMatcher = (path: string) => boolean;

// A nearer .gitignore overrides parent rules only if it matches this path.
// Ignored directories are pruned before reading any rules inside them.
export function scopedIgnore(parent: IgnoreMatcher, prefix: string, rules: string): IgnoreMatcher {
  const matcher = ignore().add(rules);
  return path => {
    const { ignored, unignored } = matcher.test(path.slice(prefix.length));
    return ignored || (!unignored && parent(path));
  };
}
