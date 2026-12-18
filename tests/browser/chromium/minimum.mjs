import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { desktopFloors, filename, verify } from '../../../scripts/candidate.mjs';
import { dir, expected } from '../../../scripts/prepare-input.mjs';

const target = process.argv[2];
assert.ok(Object.hasOwn(desktopFloors, target));
const output = `.output/${target}-minimum.json`;
rmSync(output, { force: true });
const record = verify(dir, expected);
const archive = filename(target, record.version);
const browser = execFileSync(process.env.CLEANEDIN_BROWSER_BINARY, ['--version'], {
  encoding: 'utf8'
}).trim().replace(/ unknown$/, '');
assert.equal(browser, desktopFloors[target]);
console.log(browser, archive, record.sha256[archive]);

const unpacked = mkdtempSync(join(tmpdir(), 'cleanedin-candidate-'));
try {
  execFileSync('unzip', ['-q', join(dir, archive), '-d', unpacked]);
  execFileSync(process.execPath, [
    resolve('node_modules/@playwright/test/cli.js'), 'test',
    'tests/e2e/startup.spec.ts', 'tests/e2e/navigation.spec.ts'
  ], {
    env: { ...process.env, CLEANEDIN_BROWSER_INPUT: unpacked },
    stdio: 'inherit'
  });
  const report = {
    target, browser, revision: record.revision, sha256: record.sha256[archive],
    fixture: 'synthetic', startupAndNavigation: 'passed'
  };
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
} finally {
  rmSync(unpacked, { recursive: true, force: true });
}
