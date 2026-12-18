import { verifyFirefox } from './firefox-matrix.mjs';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { releaseNotes } from './release-preview.mjs';
import { archive } from './web-archive.mjs';
import {
  checksums,
  desktopBrowsers,
  verifyDesktop,
  filename,
  listings,
  targets,
  verify,
  verifyRun
} from './candidate.mjs';

const version = '1.2.3';
const revision = 'a'.repeat(40);
const expected = { version, revision, runId: '123', attempt: '1' };
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'candidate-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('archive is deterministic and rejects unexpected files and embedded key markers', async (t) => {
  const dir = temporary(t);
  cpSync('dist', dir, { recursive: true });
  assert.ok((await archive(dir)).equals(await archive('dist')));
  writeFileSync(join(dir, '.env'), 'synthetic');
  await assert.rejects(archive(dir), /Unexpected browser file set/);
  rmSync(join(dir, '.env'));
  writeFileSync(join(dir, 'settings-worker.js'), '-----BEGIN PRIVATE KEY-----');
  await assert.rejects(archive(dir), /Credential marker/);
});

test('a partial, modified or stale candidate cannot be promoted', (t) => {
  const dir = temporary(t);
  const files = targets.map((target) => filename(target, version));
  for (const file of files) writeFileSync(join(dir, file), 'original');
  const record = {
    ...expected,
    listings,
    dirty: false,
    sha256: checksums(dir, files)
  };
  const save = () =>
    writeFileSync(join(dir, 'candidate.json'), JSON.stringify(record));
  save();
  verify(dir, expected);
  assert.throws(() => verify(dir, expected, true));
  assert.throws(() => verify(dir, { ...expected, revision: 'b'.repeat(40) }));
  assert.throws(() => verify(dir, { ...expected, attempt: '2' }));
  record.dirty = true;
  save();
  assert.throws(() => verify(dir, expected));
  record.dirty = false;
  save();
  writeFileSync(join(dir, files[1]), 'different');
  assert.throws(() => verify(dir, expected), /checksum mismatch/);
});

test('publication only accepts the successful release run for this tag and revision', () => {
  const repo = 'example/repo';
  const run = {
    head_repository: { full_name: repo },
    path: '.github/workflows/store-packages.yml',
    conclusion: 'success',
    event: 'push',
    head_branch: 'v' + version,
    head_sha: revision
  };
  verifyRun(run, repo, revision, version);
  for (const invalid of [
    { head_repository: { full_name: 'fork/repo' } },
    { path: 'ci.yml' },
    { conclusion: 'failure' },
    { event: 'pull_request' },
    { head_branch: 'main' },
    { head_sha: 'b'.repeat(40) }
  ]) {
    assert.throws(() =>
      verifyRun({ ...run, ...invalid }, repo, revision, version)
    );
  }
});

test('preview isolates one version and refuses missing, duplicate or mismatched notes', () => {
  const section = '## [Unreleased] 1.2.3 candidate\n\n### Fixed\n\n- This version\n';
  const source = '# Changelog\n' + section + '\n## Earlier\n- Old changes';
  assert.equal(releaseNotes(source, version, 'v1.2.3'), '# CleanedIn v1.2.3 (preview)\n\n### Fixed\n\n- This version\n');
  assert.throws(() => releaseNotes(source, version, 'v1.2.4'), /Tag/);
  assert.throws(() => releaseNotes(source, '1.2.4'), /exactly one/);
  assert.throws(() => releaseNotes(section + section, version), /exactly one/);
});

test('Firefox evidence must cover the floor, ESR and stable with one tested ZIP', () => {
  const report = (target, release) => ({
    target, release, browserVersion: release.replace(/esr$/, ''),
    id: 'cleanedin@yasingedik.github.io', installedSmoke: 'passed',
    toolbarEdit: 'passed', permissionRecovery: 'passed',
    backupRestore: 'passed', invalidImportPreserved: 'passed',
    sha256: 'a'.repeat(64), fixture: 'synthetic'
  });
  const reports = {
    minimum: report('minimum', '128.0'),
    esr: report('esr', '140.3.0esr'),
    stable: report('stable', '143.0.1')
  };
  const check = (changes) => verifyFirefox({ ...reports, ...changes }, reports.minimum.sha256);
  check({});
  assert.throws(() => check({ esr: undefined }));
  assert.throws(() => check({ minimum: report('minimum', '129.0') }));
  assert.throws(() => check({ esr: reports.stable }));
  assert.throws(() => check({ esr: report('esr', '140.3.0') }));
  for (const invalid of [
    { toolbarEdit: undefined }, { permissionRecovery: 'failed' },
    { backupRestore: 'failed' }, { invalidImportPreserved: undefined },
    { browserVersion: '142.0' }, { installedSmoke: 'failed' }, { sha256: 'b'.repeat(64) }
  ]) assert.throws(() => check({ stable: { ...reports.stable, ...invalid } }));
});

test('desktop minimum reports must match the browser, source and tested ZIP', () => {
  const hash = 'a'.repeat(64);
  const record = { version, revision, sha256: { [filename('edge', version)]: hash } };
  const report = {
    target: 'edge', browser: desktopBrowsers.edge, revision, sha256: hash,
    fixture: 'synthetic', startupAndNavigation: 'passed'
  };
  verifyDesktop(report, 'edge', record);
  const target = 'edge-159';
  const newer = { ...report, target, browser: desktopBrowsers[target], unpackedUpgrades: 2 };
  verifyDesktop(newer, target, record);
  for (const change of [{ unpackedUpgrades: 1 }, { browser: report.browser }, { sha256: undefined }])
    assert.throws(() => verifyDesktop({ ...newer, ...change }, target, record));
  for (const change of [
    { target: 'chrome' }, { browser: desktopBrowsers.chrome }, { revision: 'b'.repeat(40) },
    { sha256: 'b'.repeat(64) }, { startupAndNavigation: 'failed' }
  ]) assert.throws(() => verifyDesktop({ ...report, ...change }, 'edge', record));
});
