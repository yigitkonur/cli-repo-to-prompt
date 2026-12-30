import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import chalk from 'chalk';
import type { CLIOptions } from '../types/index.js';

async function writeToFile(output: string, content: string) {
  const dir = dirname(output);
  await mkdir(dir, { recursive: true });
  const existing = await lstat(output).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (existing && !existing.isFile()) throw new Error(`Not a regular output file: ${output}`);

  // Stage beside the destination so a failed export preserves the last complete file.
  const temp = await mkdtemp(join(dir, '.repo-to-prompt-'));
  try {
    const file = join(temp, 'output');
    await writeFile(file, content, { mode: existing ? existing.mode & 0o777 : 0o600 });
    await rename(file, output);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function writeOutput(content: string, summary: string, options: CLIOptions) {
  if (options.output) {
    await writeToFile(options.output, content);
    console.error(summary);
    console.error(chalk.green(`\n✅ Written to ${options.output}`));
    return;
  }

  const copy = !options.stdout && !options.noClipboard;
  if (copy || options.showStats) console.error(summary);
  if (copy) {
    try {
      const { default: clipboard } = await import('clipboardy');
      await clipboard.write(content);
      console.error(chalk.green(`\n✅ ${content.length.toLocaleString()} chars copied to clipboard`));
      return;
    } catch {
      console.error(chalk.yellow('⚠️ Clipboard not available, printing to stdout'));
    }
  }
  process.stdout.write(content);
}
