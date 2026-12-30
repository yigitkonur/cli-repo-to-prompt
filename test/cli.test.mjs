import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));

function fixture(t, files) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'repo-to-prompt-test-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, 'project');
  mkdirSync(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  const user = join(home, 'user');
  mkdirSync(user);
  const env = {
    PATH: process.env.PATH, HOME: user, USERPROFILE: user, TMPDIR: home, TEMP: home, TMP: home,
    GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0',
  };
  function run(command, args, expected = 0) {
    const { error, status, stdout, stderr } = spawnSync(command, args, {
      cwd: root, env, encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 ** 2,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (error) throw error;
    assert.equal(status, expected, stderr);
    return { stdout, stderr };
  }
  const invoke = (...args) => run(process.execPath, [cli, '--stdout', ...args]).stdout;
  const fail = (...args) => run(process.execPath, [cli, '--stdout', ...args], 1);
  const json = (...args) => JSON.parse(invoke('--format', 'json', ...args));
  const paths = (...args) => json('--sort-alpha', ...args).files.map(file => file.path);
  const git = (...args) => run('git', args);
  return { home, root, env, run, invoke, fail, json, paths, git };
}

test('package exposes its actual version', t => {
  assert.equal(fixture(t, {}).invoke('--version').trim(), pkg.version);
});

test('stdout drains a large payload and matches a file byte for byte', t => {
  const source = 'abcdefghij'.repeat(130000);
  const { home, invoke } = fixture(t, { 'big.ts': source });
  const dest = join(home, 'context.md');
  invoke('-o', dest);
  const output = invoke();
  assert.equal(output.length, readFileSync(dest, 'utf8').length);
  assert.equal(output, readFileSync(dest, 'utf8'));
  assert.ok(output.includes(source));
});

test('Markdown protects nested fences and unusual paths', t => {
  const source = '# Example\n```ts\nexample\n```\n`````\n';
  const { invoke } = fixture(t, { 'read`me.md': source });
  const output = invoke();
  assert.ok(output.includes('``````markdown\n' + source + '\n``````'));
  assert.ok(output.includes('``read`me.md``'));
});

test('basename patterns apply recursively, even in include-only mode', t => {
  const { paths } = fixture(t, { 'a.py': '', 'lib/b.py': '', 'lib/c.ts': '' });
  assert.deepEqual(paths('--include', '*.py', '--include-only'), ['a.py', 'lib/b.py']);
  assert.deepEqual(paths('--include-extension', 'py', '--include-only', '--exclude', 'b.*'), ['a.py']);
  assert.deepEqual(paths('--exclude-extension', '.py'), ['lib/c.ts']);
});

test('explicit includes recover default skips but respect excludes and ignores', t => {
  const { paths } = fixture(t, {
    'tests/a.ts': '', 'tests/b.ts': '', 'tests/c.ts': '', 'package.json': '{}',
    '.gitignore': 'tests/b.ts\n', 'src/main.ts': '',
  });
  assert.deepEqual(paths('--include', 'package.json', 'tests/**', '--exclude', 'tests/c.ts'),
    ['package.json', 'src/main.ts', 'tests/a.ts']);
  assert.deepEqual(paths('--include', 'tests/**', '--include-only', '--no-gitignore'),
    ['tests/a.ts', 'tests/b.ts', 'tests/c.ts']);
});

test('Markdown is included by default and named skips require explicit includes', t => {
  const { paths, invoke } = fixture(t, {
    'guide.md': '', 'notes.markdown': '', 'page.rst': '', '.prettierrc.md': '',
    'LICENSE.md': '', 'CHANGELOG.md': '', 'docs/topic.md': '',
  });
  const ordinary = ['guide.md', 'notes.markdown', 'page.rst'];
  assert.deepEqual(paths(), ordinary);
  assert.deepEqual(paths('--include-markdown'), ['.prettierrc.md', ...ordinary]);
  assert.deepEqual(paths('--include', 'LICENSE.md', 'CHANGELOG.md', 'docs/**/*.md'),
    ['CHANGELOG.md', 'docs/topic.md', 'guide.md', 'LICENSE.md', 'notes.markdown', 'page.rst']);
  assert.match(invoke('--help').replace(/\s+/g, ' '), /--include-markdown .*included by default/i);
});

test('ignore rules are scoped and nested overrides work', t => {
  const { paths } = fixture(t, {
    '.gitignore': '*.generated\n', 'sub/.gitignore': '!keep.generated\n/local.ts\n',
    'sub/keep.generated': '', 'other/keep.generated': '', 'sub/local.ts': '', 'local.ts': '',
  });
  assert.deepEqual(paths(), ['local.ts', 'sub/keep.generated']);
});

test('credentials require a literal path even with broad globs and no gitignore', t => {
  const { paths } = fixture(t, {
    '.env.example': '', '.env.staging': '', 'id_rsa': '', 'sub/id_rsa': '', '.npmrc': '',
    'cert.pem': '', 'file.ts': '', 'node_modules/dep/index.ts': '',
  });
  assert.deepEqual(paths('--no-gitignore', '--include', '**/*'), ['.env.example', 'file.ts']);
  assert.deepEqual(paths('--include', 'id_rsa', 'sub/id_rsa', '--include-only'), ['id_rsa', 'sub/id_rsa']);
});

test('tracked-only uses raw Git paths and stays strict with --no-gitignore', t => {
  const { git, paths } = fixture(t, {
    'src/東京.ts': '', ' spaced .ts': '', 'README.md': '', 'untracked.ts': '',
  });
  git('init', '-q');
  git('add', 'src', ' spaced .ts');
  assert.deepEqual(paths('--use-git'), [' spaced .ts', 'src/東京.ts']);
  for (const extra of [[], ['--no-gitignore']]) {
    assert.deepEqual(paths('--use-git', ...extra, '--include', '*.ts'), [' spaced .ts', 'src/東京.ts']);
  }
});

test('tracked-only fails outside Git without printing source', t => {
  const { fail } = fixture(t, { 'src.ts': 'private' });
  const { stdout, stderr } = fail('--use-git');
  assert.equal(stdout, '');
  assert.match(stderr, /git ls-files/i);
});

test('GitHub shorthand clones a local bare repo, keeps Git for selection and cleans up', t => {
  const { git, home, env, json, fail } = fixture(t, { 'main.ts': 'fixture' });
  git('init', '-q', '-b', 'feature');
  git('add', 'main.ts');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture');
  git('clone', '-q', '--bare', '.', join(home, 'demo.git'));
  env.GIT_CONFIG_COUNT = '1';
  env.GIT_CONFIG_KEY_0 = 'url.file://' + home + '/.insteadOf';
  env.GIT_CONFIG_VALUE_0 = 'https://github.com/fixture/';
  const result = json('fixture/demo@feature', '--use-git');
  assert.equal(result.project.github.branch, 'feature');
  assert.deepEqual(result.files.map(file => file.content), ['fixture']);
  assert.match(fail('fixture/demo@missing').stderr, /Failed to clone/);
  assert.ok(!readdirSync(home).some(name => name.startsWith('cli-repo-to-prompt-')));
});

for (const args of [['--max-size', 'abc'], ['--max-size', '2Mi'], ['--format', 'xml'],
  ['--max-depth', '-1'], ['--max-file-chars', '8x'], ['--include-only']]) {
  test('rejects ' + args.join(' '), t => {
    const { fail } = fixture(t, { 'a.ts': 'x' });
    assert.match(fail(...args).stderr, new RegExp(args[0]));
  });
}

test('JSON preview omits source and empty selections still produce parseable JSON', t => {
  const { json } = fixture(t, { 'a.ts': 'private' });
  assert.ok(!('content' in json('--preview').files[0]));
  assert.deepEqual(json('--exclude', '*.ts').files, []);
});

test('repeat export never consumes its own destination or changes counts', t => {
  const { root, invoke } = fixture(t, { 'main.ts': 'x' });
  for (const name of ['context.md', 'context.json']) {
    const args = ['--format', name.endsWith('json') ? 'json' : 'markdown', '-o', name, '--include-json'];
    invoke(...args);
    const content = readFileSync(join(root, name), 'utf8');
    invoke(...args);
    assert.equal(readFileSync(join(root, name), 'utf8'), content);
  }
});

test('only regular files below the root may be selected', t => {
  const { home, root, paths } = fixture(t, { 'ok.ts': 'x' });
  writeFileSync(join(home, 'outside.ts'), 'outside');
  symlinkSync(join(home, 'outside.ts'), join(root, 'link.ts'));
  assert.deepEqual(paths('--include-only', '--include', '../outside.ts', 'link.ts', 'ok.ts'), ['ok.ts']);
});

test('library and CLI share rendering and expose skip diagnostics without I/O side effects', async t => {
  const { root, invoke } = fixture(t, { 'a.ts': 'x', 'b.ts': 'xy', 'c.ts': 'a\0b', 'a.json': '{}' });
  const { scanProject, renderContext } = await import('../dist/index.js');
  const result = await scanProject(root, { skipLargeFiles: true, maxFileChars: 1 });
  assert.deepEqual(result.files.map(file => file.relativePath), ['a.ts']);
  assert.deepEqual(result.skipped.map(({path, reason}) => [path, reason]),
    [['a.json', 'default-pattern'], ['b.ts', 'char-limit'], ['c.ts', 'binary']]);
  const { content } = renderContext(result);
  assert.equal(content, invoke('--skip-large-files', '--max-file-chars', '1'));
  assert.equal(renderContext(result, { format: 'json' }).content,
    invoke('--format', 'json', '--skip-large-files', '--max-file-chars', '1'));
  await assert.rejects(scanProject(root, { maxDepth: -1 }), /max-depth/);
});

test('line numbers, file limits and depth apply consistently after inclusion', t => {
  const { json, invoke, paths } = fixture(t, {
    'main.ts': 'a🌞b', 'lib/a.ts': 'A\nB', 'lib/sub/test.ts': 'deep', 'late.ts': 'a'.repeat(9000) + '\0',
  });
  assert.deepEqual(paths('--max-depth', '1'), ['main.ts']);
  assert.deepEqual(paths('--max-depth', '2', '--max-size', '5', '--include', '*.ts'), ['lib/a.ts']);
  assert.deepEqual(paths('--include-binary', '--include', 'late.ts', '--include-only'), ['late.ts']);
  const truncated = json('--max-depth', '1', '--max-file-chars', '2', '--truncate-large-files');
  assert.equal(truncated.files[0].content, 'a\n\n... [TRUNCATED: 4 → 1 chars]');
  assert.ok(invoke('-n', '--include-only', '--include', 'lib/a.ts').includes('1\tA\n2\tB'));
});

test('tree supports Object property names and stable ordering of tied files', t => {
  const { json, invoke } = fixture(t, {
    'constructor/main.ts': '1', 'toString/main.ts': '2', 'README.md': '3', 'sub/README.md': '4',
  });
  assert.deepEqual(json().files.map(file => file.path),
    ['README.md', 'sub/README.md', 'constructor/main.ts', 'toString/main.ts']);
  assert.ok(invoke().includes('📁 constructor'));
});

test('output errors preserve existing data and dry runs never write', t => {
  const { root, invoke, fail } = fixture(t, { 'a.ts': 'keep' });
  const target = join(root, 'a.ts');
  symlinkSync(target, join(root, 'out.md'));
  assert.match(fail('-o', 'out.md').stderr, /regular output file/);
  assert.ok(invoke('--dry-run', '-o', 'a.ts').includes('Dry Run Complete'));
  assert.equal(readFileSync(target, 'utf8'), 'keep');
});

test('piped JSON is clean with TTY input and skip explanations stay on stderr', t => {
  const { run, fail } = fixture(t, { 'src/a.ts': 'x', '.env.qa': 'do not print' });
  const { stdout, stderr } = run(process.execPath, [
    '--import', 'data:text/javascript,process.stdin.isTTY=true', cli,
    '--stdout', '--format', 'json', '--explain', '--show-stats',
  ]);
  assert.equal(JSON.parse(stdout).files.length, 1);
  assert.match(stderr, /credential "\.env.qa"/);
  assert.ok(!stderr.includes('do not print'));
  assert.match(fail('--interactive').stderr, /requires terminal/);
});
