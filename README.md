# cli-repo-to-prompt

> Gather project context for LLMs — intelligently scan repositories and format for AI consumption.

[![npm version](https://img.shields.io/npm/v/%40yigitkonur%2Fcli-repo-to-prompt.svg)](https://www.npmjs.com/package/@yigitkonur/cli-repo-to-prompt)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Why?

When working with AI coding assistants, you often need to share your project's context. Manually copying files is tedious and error-prone. **cli-repo-to-prompt** intelligently scans your codebase, respects `.gitignore`, filters out noise, and formats everything into clean Markdown ready for LLMs.

## Features

- 📁 **Smart Scanning** — Respects `.gitignore`, skips binaries, build artifacts, and node_modules
- 🐙 **GitHub Support** — Clone and scan any public repository directly
- 📋 **Clipboard Ready** — Copies to clipboard by default, ready to paste
- 🌲 **Tree Visualization** — Beautiful project structure display
- 🔍 **Tech Detection** — Automatically detects your stack
- 📦 **ESM library** — Scan once and render Markdown, JSON or a content-free preview

## Installation

```bash
# Run instantly with npx (no install)
npx @yigitkonur/cli-repo-to-prompt

# Or install globally
pnpm add -g @yigitkonur/cli-repo-to-prompt
```

After global install, use any of these aliases:
```bash
cli-repo-to-prompt .
repo-to-prompt .
context .
llmcontext .
repocp .
repo2prompt .
repo2cp .
```

## Quick Start

```bash
# Scan current directory → clipboard
npx @yigitkonur/cli-repo-to-prompt

# Scan specific folder
npx @yigitkonur/cli-repo-to-prompt ./src

# Scan GitHub repo
npx @yigitkonur/cli-repo-to-prompt owner/repo

# Write to file
npx @yigitkonur/cli-repo-to-prompt -o context.md

# Preview what will be included
npx @yigitkonur/cli-repo-to-prompt --preview
```

## Usage Examples

### Basic

```bash
# Current directory to clipboard
cli-repo-to-prompt

# Specific directory
cli-repo-to-prompt ./backend

# Output to file
cli-repo-to-prompt -o output.md

# Print to stdout
cli-repo-to-prompt --stdout
```

### GitHub Repositories

```bash
# Clone and scan
cli-repo-to-prompt facebook/react

# Specific branch
cli-repo-to-prompt vercel/next.js@canary

# Full URL
cli-repo-to-prompt https://github.com/microsoft/typescript
```

### Filtering

```bash
# Include only Python files
cli-repo-to-prompt --include "*.py" --include-only

# Exclude test files
cli-repo-to-prompt --exclude "*.test.ts" --exclude "*.spec.ts"

# Add JSON and YAML. Ordinary Markdown is included by default.
cli-repo-to-prompt --include-json --include-yaml

# Restore specific Markdown files and a skipped directory
cli-repo-to-prompt . --include LICENSE.md CHANGELOG.md "docs/**/*.md"

# Limit depth
cli-repo-to-prompt --max-depth 3
```

### Output Control

```bash
# Preview files (no content)
cli-repo-to-prompt --preview

# Dry run (stats only)
cli-repo-to-prompt --dry-run

# JSON format
cli-repo-to-prompt --format json --stdout

# Show stats with output
cli-repo-to-prompt --show-stats
```

## Which files are selected?

Quote globs so the shell passes them through. Put the project directory before variadic options like `--include`. Patterns without a slash match basenames at any visited depth. Slash patterns use paths relative to the scan root, with `/` separators. Patterns match dotfiles. Use `--explain` to see skipped files and pruned directories on stderr.

```bash
# Include a normally skipped manifest and test sources, except snapshots
repo2prompt . --include package.json "tests/**" --exclude "**/*.snap" --explain --stdout

# Export only tracked TypeScript, with counts on stderr
repo2prompt . --use-git --include-extension ts tsx --include-only --show-stats -o context.md
```

1. The walker stays under the root, skips symlinks and VCS metadata, enforces depth and omits the current `-o` destination. Repeating an export to that file won't include its previous contents.
2. Explicit exclusions and applicable `.gitignore` rules win over inclusions. Nested ignore files can override parent patterns inside reachable directories. Use `--no-gitignore` to disable those rules. `--use-git` independently requires a tracked path, even with `--no-gitignore`. Git errors stop the scan.
3. Common credential names require a literal root-relative include. This covers `.env` and `.env.*` except `.env.example` and `.env.sample`, common SSH keys, `.npmrc`, `.netrc`, `credentials.json` and key containers such as `*.pem`. A glob or type flag alone cannot opt them in. This is a filename heuristic. Review content before sharing it.
4. Includes override ordinary defaults. To open a skipped directory, use a matching path pattern such as `tests/**` or `docs/**/*.md`. Dependency directories like `node_modules` must be named in the pattern. Only matching files in skipped directories are added. `--include-only` requires an include pattern or extension. Type flags operate on defaults, so use `--include package.json` to override the manifest skip.
5. Byte, binary and optional character limits apply even to explicitly included files. Binary detection checks for NUL bytes. With `--include-binary`, bytes are decoded as UTF-8 and may lose information. Explicitly include files with normally skipped extensions as well.

The default ordering prioritizes READMEs and common project files, then shallower paths. A majority of numbered filenames like `01_intro.ts` switches to numeric ordering. Ties use deterministic paths. JSON `project.scanned` counts regular files encountered before per-file filters, excluding the output file and descendants of pruned directories.

## Library

```js
import { scanProject, renderContext } from '@yigitkonur/cli-repo-to-prompt';

const result = await scanProject('./project', {
  include: ['*.ts', 'package.json'],
  includeOnly: true,
  maxSize: '2M',
  output: 'context.md',
});

const { content, summary } = renderContext(result, { lineNumbers: true });
const preview = renderContext(result, { format: 'json', preview: true });
console.log(result.skipped, summary, preview.content);
```

`scanProject(root, options)` reads a local directory and returns a promise for a `ScanResult`. Scan options mirror the CLI filters in camelCase, with arrays for globs and extensions. `output` only excludes a destination resolved from the working directory. The library never writes it, prompts, clones or touches the clipboard. `renderContext` returns two strings, `content` and a source-free `summary`, from the in-memory result. A preview still reads files for accurate counts. The package exports TypeScript types including `ScanOptions`, `RenderOptions` and `ScanResult`.

## Options

### Output
| Option | Description |
|--------|-------------|
| `-o, --output <file>` | Write to file |
| `--stdout` | Print to stdout |
| `--no-clipboard` | Don't copy to clipboard |
| `--format <type>` | `markdown` (default) or `json` |

### Filtering
| Option | Description |
|--------|-------------|
| `--include <pattern>` | Include glob pattern |
| `--exclude <pattern>` | Exclude glob pattern |
| `--include-extension <ext...>` | Include extensions with or without a leading dot |
| `--exclude-extension <ext...>` | Exclude extensions at any depth |
| `--include-only` | Only include matching patterns |
| `--max-size <size>` | Whole bytes or K/M/G in powers of 1024, default `2M`, zero disables |
| `--max-depth <n>` | Max depth, `0` and `1` both scan only the root |
| `--max-file-chars <n>` | Character limit in UTF-16 units, default 50000, zero disables |
| `--skip-large-files` | Skip files over the character limit |
| `--truncate-large-files` | Truncate instead of skipping, with a marker |
| `--include-binary` | Include binary files |

### File Types
| Option | Description |
|--------|-------------|
| `--include-json` | Include JSON files |
| `--include-yaml` | Include YAML/YML files |
| `--include-markdown` | Ordinary `.md`, `.markdown` and `.rst` files are included by default. This flag also admits files matching configuration patterns such as `.prettierrc.md`. Use `--include` for skipped names like `LICENSE.md` and `CHANGELOG.md` or paths under `docs/`. |
| `--include-html` | Include HTML files |
| `--include-css` | Include CSS files |
| `--include-sql` | Include SQL files |
| `--include-csv` | Include CSV files |
| `--include-xml` | Include XML files |

### Git
| Option | Description |
|--------|-------------|
| `--gitignore-only` | Apply .gitignore without requiring Git tracking (default) |
| `--no-gitignore` | Ignore .gitignore |
| `--use-git` | Only include git-tracked files |

### Features
| Option | Description |
|--------|-------------|
| `--preview` | Preview files without content |
| `--dry-run` | Show stats only |
| `--interactive` | Interactive configuration |
| `--explain` | Print skipped paths and reasons to stderr |
| `--show-stats` | Include summary on stderr with stdout |
| `-n, --line-numbers` | Number source lines in Markdown |
| `--sort-alpha` | Sort alphabetically |
| `--check-updates` | Check for updates |

Use one character-limit action at a time. Both are off by default. Choose `--stdout` or `--no-clipboard` for pipelines. The payload matches file output byte for byte, without an extra newline. File output takes priority and uses a temporary sibling followed by rename. Existing symlinks and non-regular destinations are rejected. Empty selections yield an empty JSON file list or a Markdown message and leave the clipboard unchanged. First-run setup and interactive configuration require terminal input and output.

## Output Example

````markdown
# 📁 Project Context
*Directory: `~/my-project`*

## Overview
- **Stack:** TypeScript, React
- **Files:** 24
- **Lines:** 2,456

## Structure
.
├── 📁 src
│   ├── 📄 index.ts (50L)
│   └── 📁 components
│       └── 📄 App.tsx (120L)
└── 📄 package.json (30L)

---

## Source Files

### 📘 `src/index.ts`
*50 lines • 1,234 chars*

```typescript
// Your code here...
```
````

## Requirements

- **Node.js** `^20.17.0 || ^22.13.0 || >=23.5.0`
- **git** (for GitHub cloning and `--use-git`)

## License

MIT © [Yigit Konur](https://github.com/yigitkonur)
