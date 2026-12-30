import { open } from 'node:fs/promises';
import { constants } from 'node:fs';
import { posix } from 'node:path';
import type { FileInfo, ScanConfig, SkippedPath } from '../types/index.js';
import { getLanguage } from '../constants/languages.js';

// Check limits on the same file descriptor we read. The default byte limit
// applies before decoding, and character limits apply to decoded source.
export async function readSource(
  absolutePath: string, relativePath: string, config: ScanConfig
): Promise<FileInfo | SkippedPath> {
  const handle = await open(absolutePath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return { path: relativePath, reason: 'non-file' };
    if (config.maxSizeBytes && stat.size > config.maxSizeBytes) {
      return { path: relativePath, reason: 'byte-limit' };
    }

    const buffer = await handle.readFile();
    if (!config.includeBinary && buffer.includes(0)) return { path: relativePath, reason: 'binary' };

    let content = buffer.toString('utf8');
    const limit = config.maxFileChars;
    let wasTruncated = false;
    if (limit && content.length > limit) {
      if (config.skipLargeFiles) return { path: relativePath, reason: 'char-limit' };
      if (config.truncateLargeFiles) {
        const end = /[\uD800-\uDBFF]/.test(content[limit - 1]!) ? limit - 1 : limit;
        const marker = `... [TRUNCATED: ${content.length.toLocaleString('en-US')} → ${end.toLocaleString('en-US')} chars]`;
        content = content.slice(0, end) + '\n\n' + marker;
        wasTruncated = true;
      }
    }
    return {
      relativePath, absolutePath, content, sizeBytes: buffer.length,
      lineCount: content ? content.split('\n').length : 0,
      charCount: content.length,
      language: getLanguage(posix.basename(relativePath), posix.extname(relativePath)),
      percentage: 0, wasTruncated,
    };
  } finally {
    await handle.close();
  }
}
