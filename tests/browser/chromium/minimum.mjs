import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { desktopBrowsers, desktopReport, filename, verify } from '../../../scripts/candidate.mjs';
import { dir, expected } from '../../../scripts/prepare-input.mjs';

const target = process.argv[2];
assert.ok(Object.hasOwn(desktopBrowsers, target));
const output = join('.output', desktopReport(target));
rmSync(output, { force: true });
const record = verify(dir, expected);
const archive = filename(target.split('-')[0], record.version);
const browser = execFileSync(process.env.CLEANEDIN_BROWSER_BINARY, ['--version'], {
  encoding: 'utf8'
}).trim().replace(/ unknown$/, '');
assert.equal(browser, desktopBrowsers[target]);
console.log(browser, archive, record.sha256[archive]);

const unpacked = mkdtempSync(join(tmpdir(), 'cleanedin-candidate-'));
try {
  execFileSync('unzip', ['-q', join(dir, archive), '-d', unpacked]);
  const upgrades = target.includes('-') ? 2 : 0;
  const run = (...specs) => execFileSync(process.execPath, [
    resolve('node_modules/@playwright/test/cli.js'), 'test',
    ...specs
  ], {
    env: { ...process.env, CLEANEDIN_BROWSER_INPUT: unpacked, CLEANEDIN_CDP: upgrades ? '1' : '0' },
    stdio: 'inherit'
  });
  run('tests/e2e/startup.spec.ts', 'tests/e2e/navigation.spec.ts');
  if (upgrades) run('tests/e2e/upgrade.spec.ts', '--repeat-each=' + upgrades);
  const report = {
    unpackedUpgrades: upgrades,
    target, browser, revision: record.revision, sha256: record.sha256[archive],
    fixture: 'synthetic', startupAndNavigation: 'passed'
  };
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'report=' + output + '\n');
} finally {
  rmSync(unpacked, { recursive: true, force: true });
}
