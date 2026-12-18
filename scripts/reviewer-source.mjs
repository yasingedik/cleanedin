import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digest } from './candidate.mjs';

const required = ['BUILD-FIREFOX.md', 'LICENSE', 'manifest.json', 'package.json',
  'package-lock.json', 'tsconfig.json', 'wxt.config.ts'];

export function checkSource(mode, path, bytes) {
  assert.equal(mode, '100644', 'Unexpected source mode for ' + path);
  assert.ok(required.includes(path) ||
    /^(src|entrypoints)\/([\w-]+\/)*[\w-]+(?:\.d)?\.(ts|css|html|svg)$/.test(path) ||
    /^public\/icons\/icon(16|32|48|128)\.png$/.test(path), 'Unexpected source file ' + path);
  assert.doesNotMatch(bytes.toString(), /-----BEGIN [\w ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{30,}|(?:_authToken|CWS_CLIENT_SECRET|CWS_REFRESH_TOKEN|EDGE_API_KEY)\s*[:=]/);
}

export function reviewerSource(revision, output, firefoxHash) {
  const roots = [...required, 'src', 'entrypoints', 'public'];
  const tree = execFileSync('git', ['ls-tree', '-rz', revision, '--', ...roots], { encoding: 'utf8' });
  const files = tree.split('\0').filter(Boolean).map((row) => {
    const [, mode, blob, path] = row.match(/^(\d+) blob ([a-f0-9]+)\t(.+)$/);
    checkSource(mode, path, execFileSync('git', ['cat-file', 'blob', blob]));
    return path;
  });
  for (const name of required) assert.ok(files.includes(name), 'Missing ' + name);
  execFileSync('git', ['archive', '--format=zip', '-o', output, revision, '--', ...files]);
  const entries = execFileSync('unzip', ['-Z1', output], { encoding: 'utf8' })
    .split('\n').filter((path) => path && !path.endsWith('/'));
  assert.deepEqual(entries.sort(), files.sort());
  const cwd = mkdtempSync(join(tmpdir(), 'cleanedin-review-'));
  try {
    execFileSync('unzip', ['-q', output, '-d', cwd]);
    for (const args of [['ci'], ['run', 'build:firefox']])
      execFileSync('npm', args, { cwd, stdio: 'inherit' });
    assert.equal(digest(readFileSync(join(cwd, '.output/cleanedin-firefox.zip'))),
      firefoxHash, 'Reviewer source did not reproduce the candidate Firefox ZIP');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
  return digest(readFileSync(output));
}
