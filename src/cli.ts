#!/usr/bin/env node
import { Command } from 'commander';
import { basename } from 'node:path';
import chalk from 'chalk';
import { parseGitHubUrl } from './github/parser.js';
import { withRepository } from './github/fetcher.js';
import { parseCliOptions, scanOptionsFromCli } from './config/builder.js';
import { scanProject, renderContext } from './index.js';
import { writeOutput } from './output/writer.js';
import { Defaults } from './constants/defaults.js';
import { checkForUpdates, getVersion } from './version.js';

const program = new Command();

program
  .name('cli-repo-to-prompt')
  .description('Gather project context for LLMs - intelligently scan repositories and format for AI consumption')
  .version(getVersion())
  .argument('[root_dir]', 'Root project directory or GitHub repo (owner/repo, URL)', '.')

  // Output options
  .option('-o, --output <file>', 'Write to file')
  .option('--stdout', 'Print to stdout')
  .option('--no-clipboard', "Don't copy to clipboard")
  .option('--format <format>', 'Output format (markdown, json)', 'markdown')

  // Filtering
  .option('--exclude <pattern...>', 'Glob pattern to exclude')
  .option('--include <pattern...>', 'Glob pattern to include')
  .option('--include-only', 'Include ONLY matching --include patterns')
  .option('--exclude-extension <ext...>', 'Extension to exclude')
  .option('--include-extension <ext...>', 'Extension to include')
  .option('--max-size <size>', 'Max file size (default: 2M)', Defaults.MAX_SIZE)
  .option('--max-depth <n>', 'Max directory depth')
  .option('--include-binary', 'Include binary files')

  // Git options
  .option('--no-gitignore', 'Ignore .gitignore completely')
  .option('--gitignore-only', 'Use .gitignore only (default)')
  .option('--use-git', 'Use full git integration (tracked files only)')

  // File types
  .option('--include-json', 'Include JSON files')
  .option('--include-yaml', 'Include YAML files')
  .option('--include-xml', 'Include XML files')
  .option('--include-html', 'Include HTML files')
  .option('--include-css', 'Include CSS files')
  .option('--include-sql', 'Include SQL files')
  .option('--include-csv', 'Include CSV files')
  .option('--include-markdown', 'Allow Markdown matching config patterns. Ordinary Markdown is included by default. Use --include for LICENSE.md, CHANGELOG.md or "docs/**/*.md"')

  // Large files
  .option('--max-file-chars <n>', 'Max chars per file', String(Defaults.MAX_FILE_CHARS))
  .option('--skip-large-files', 'Skip files exceeding char limit')
  .option('--truncate-large-files', 'Truncate large files')

  // Features
  .option('--preview', 'Preview files without content')
  .option('--dry-run', 'Simulate without output')
  .option('--interactive', 'Interactive configuration')
  .option('--show-stats', 'Show stats alongside output')
  .option('--explain', 'Report skipped paths and reasons on stderr')
  .option('--sort-alpha', 'Sort files alphabetically')
  .option('-n, --line-numbers', 'Add line numbers to code output (like cat -n)')

  // Meta
  .option('--check-updates', 'Check for updates')

  .action(run);

async function run(root: string, opts: Record<string, unknown>): Promise<void> {
  let options = parseCliOptions(opts);
  // Check for updates
  if (options.checkUpdates) {
    console.log('🔍 Checking for updates...');
    const update = await checkForUpdates();
    if (update) {
      console.log(`🚀 Update available: v${update.current} → v${update.latest}`);
      console.log(`   Run: ${update.command}`);
    } else {
      console.log(chalk.green('✅ You\'re running the latest version!'));
    }
    return;
  }

  const terminal = process.stdin.isTTY && process.stdout.isTTY;
  if (terminal) {
    const { ensureFirstRunSetup } = await import('./interactive/firstRun.js');
    const name = basename(process.argv[1] ?? '');
    await ensureFirstRunSetup(name === 'cli.js' ? 'cli-repo-to-prompt' : name);
  }
  if (options.interactive) {
    if (!terminal) throw new Error('--interactive requires terminal input and output');
    const { runInteractiveConfig } = await import('./interactive/wizard.js');
    ({ options, rootDir: root } = await runInteractiveConfig(options, root));
  }

  const scanOptions = scanOptionsFromCli(options);
  const repo = parseGitHubUrl(root);
  const scan = (path: string) => scanProject(path, scanOptions);
  const result = repo ? await withRepository(repo, scan) : await scan(root);
  if (repo) result.githubRepo = repo;
  if (options.explain) {
    for (const { path, reason } of result.skipped) console.error(reason, JSON.stringify(path));
  }
  if (!result.files.length) {
    console.error(chalk.yellow('No files matched the filters'));
    // Leave the clipboard untouched when nothing was selected.
    if (!options.dryRun && !options.output && !options.stdout && !options.noClipboard) return;
  }

  const { format, preview, lineNumbers } = options;
  const { content, summary } = renderContext(result, { format, preview, lineNumbers });
  if (options.dryRun) {
    console.log(chalk.cyan('\n🔍 Dry Run Complete'));
    console.log(`   Files: ${result.files.length.toLocaleString()}`);
    console.log(`   Output size: ${content.length.toLocaleString()} chars`);
    return;
  }
  await writeOutput(content, summary, options);
}

function reportError(error: unknown) {
  console.error(chalk.red(`❌ Error: ${error instanceof Error ? error.message : String(error)}`));
  process.exitCode = 1;
}

process.stdout.on('error', reportError);
await program.parseAsync().catch(reportError);
