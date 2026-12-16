import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { filename, json, verify } from './candidate.mjs';

export const expected = {
  version: json('package.json').version,
  revision: execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim(),
  runId: process.env.GITHUB_RUN_ID,
  attempt: process.env.GITHUB_RUN_ATTEMPT
};
export const dir = '.output/candidate';

export function prepare(target) {
  verify(dir, expected);
  const file = join(dir, filename(target, expected.version));
  if (target === 'firefox') {
    copyFileSync(file, '.output/cleanedin-firefox.zip');
    return;
  }
  assert.equal(target, 'safari');
  rmSync('.output/safari-mv3', { recursive: true, force: true });
  execFileSync('unzip', ['-q', file, '-d', '.output/safari-mv3']);
}
