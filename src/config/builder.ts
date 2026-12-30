import { resolve } from 'node:path';
import { z } from 'zod';
import { Defaults } from '../constants/defaults.js';

const flag = z.boolean().default(false);
const patterns = z.array(z.string().min(1)).default([]);
const limit = z.int().nonnegative();
const sizePattern = /^(\d+)([kmg]?)$/i;

function bytes(size: string): number {
  const match = sizePattern.exec(size.trim().toLowerCase());
  if (!match) return NaN;
  const [, count, unit] = match;
  const units: Record<string, number> = { k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
  return Number(count) * (unit ? units[unit]! : 1);
}

const scanSchema = z.strictObject({
  include: patterns,
  exclude: patterns,
  includeExtension: patterns,
  excludeExtension: patterns,
  includeOnly: flag,
  maxSize: z.string().refine(value => Number.isSafeInteger(bytes(value)),
    'Expected a whole byte count optionally followed by K, M or G').default(Defaults.MAX_SIZE),
  maxDepth: limit.optional(),
  includeBinary: flag,
  noGitignore: flag,
  useGit: flag,
  includeJson: flag,
  includeYaml: flag,
  includeXml: flag,
  includeHtml: flag,
  includeCss: flag,
  includeSql: flag,
  includeCsv: flag,
  includeMarkdown: flag,
  maxFileChars: limit.default(Defaults.MAX_FILE_CHARS),
  skipLargeFiles: flag,
  truncateLargeFiles: flag,
  sortAlpha: flag,
  output: z.string().min(1).optional(),
});

const renderSchema = z.strictObject({
  format: z.enum(['markdown', 'json']).default(Defaults.OUTPUT_FORMAT),
  preview: flag,
  lineNumbers: flag,
});

const cliSchema = z.strictObject({
  ...scanSchema.shape,
  ...renderSchema.shape,
  stdout: flag,
  noClipboard: flag,
  gitignoreOnly: flag,
  dryRun: flag,
  interactive: flag,
  showStats: flag,
  explain: flag,
  checkUpdates: flag,
});

export type CLIOptions = z.output<typeof cliSchema>;
export type ScanOptions = z.input<typeof scanSchema>;
export type RenderOptions = z.input<typeof renderSchema>;

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0]!;
  const flag = String(issue.path[0] ?? 'options').replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  throw new Error(`Invalid --${flag}: ${issue.message}`);
}

export function parseCliOptions(opts: Record<string, unknown>): CLIOptions {
  const { clipboard, gitignore, maxDepth, maxFileChars, ...rest } = opts;
  return parse(cliSchema, {
    ...rest, noClipboard: clipboard === false, noGitignore: gitignore === false,
    maxDepth: parseInteger(maxDepth), maxFileChars: parseInteger(maxFileChars),
  });
}

export function parseInteger(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  return /^\d+$/.test(String(value)) ? Number(value) : NaN;
}

export function parseRenderOptions(options: RenderOptions) {
  return parse(renderSchema, options);
}

function validateSelection(opts: z.output<typeof scanSchema>) {
  if (opts.includeOnly && !opts.include.length && !opts.includeExtension.length) {
    throw new Error('--include-only requires --include or --include-extension');
  }
  if (opts.truncateLargeFiles && opts.skipLargeFiles) {
    throw new Error('Choose either --skip-large-files or --truncate-large-files');
  }
  return opts;
}

// Commander, the wizard and library callers all go through the same validation.
export function buildConfig(root: string, options: ScanOptions) {
  const opts = validateSelection(parse(scanSchema, options));
  const extensions = (list: string[]) => list.map(ext => '*.' + ext.replace(/^\./, ''));
  const include = [...opts.include, ...extensions(opts.includeExtension)];

  const types = new Set<string>();
  if (opts.includeJson) types.add('.json').add('.jsonc');
  if (opts.includeYaml) types.add('.yaml').add('.yml');
  if (opts.includeXml) types.add('.xml');
  if (opts.includeHtml) types.add('.html').add('.htm');
  if (opts.includeCss) types.add('.css');
  if (opts.includeSql) types.add('.sql');
  if (opts.includeCsv) types.add('.csv').add('.tsv');
  if (opts.includeMarkdown) types.add('.md').add('.markdown').add('.rst');

  return {
    ...opts,
    rootDir: resolve(root),
    maxSizeBytes: bytes(opts.maxSize),
    include,
    exclude: [...opts.exclude, ...extensions(opts.excludeExtension)],
    types,
  };
}

export type ScanConfig = ReturnType<typeof buildConfig>;

export function scanOptionsFromCli(options: CLIOptions): ScanOptions {
  return validateSelection(parse(scanSchema.strip(), options));
}
