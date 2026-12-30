import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { GitHubRepo } from '../types/index.js';
import { getCloneUrl, getDisplayName } from './parser.js';

const git = promisify(execFile);

export async function withRepository<T>(repo: GitHubRepo, scan: (path: string) => Promise<T>): Promise<T> {
  const temp = await mkdtemp(join(tmpdir(), 'cli-repo-to-prompt-'));
  const root = join(temp, 'source');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    const args = ['clone', '--depth', '1', '--single-branch'];
    if (repo.branch) args.push('--branch', repo.branch);
    args.push('--', getCloneUrl(repo), root);
    try {
      await git('git', args, {
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        signal: controller.signal,
      });
    } catch (error) {
      throw new Error(`Failed to clone ${getDisplayName(repo)}: ${error instanceof Error ? error.message : error}`);
    }
    const result = await scan(root);
    controller.signal.throwIfAborted();
    return result;
  } finally {
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
    await rm(temp, { recursive: true, force: true });
  }
}
