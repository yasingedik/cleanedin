import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const listings = {
  chrome: 'bkehbcmkfalhkfofndlcnpnjdefdgjjp',
  edge: 'ghahgjdkejpbbdomfmbbikcdejlpnomf'
};
export const desktopFloors = {
  chrome: 'Google Chrome for Testing 128.0.6613.137',
  edge: 'Microsoft Edge 128.0.2739.42'
};

export function verifyDesktopFloor(report, target, record) {
  assert.ok(Object.hasOwn(desktopFloors, target));
  assert.equal(report.target, target);
  assert.equal(report.browser, desktopFloors[target]);
  assert.equal(report.revision, record.revision);
  assert.equal(report.sha256, record.sha256[filename(target, record.version)]);
  assert.equal(report.fixture, 'synthetic');
  assert.equal(report.startupAndNavigation, 'passed');
}

export const targets = ['chrome', 'edge', 'firefox', 'safari'];
export const digest = (bytes) =>
  createHash('sha256').update(bytes).digest('hex');
export const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
export const filename = (target, version) =>
  'cleanedin-' + target + '-v' + version + '.zip';

export function checksums(dir, names) {
  return Object.fromEntries(
    names.map((name) => {
      const path = join(dir, name);
      assert.ok(lstatSync(path).isFile(), name);
      return [name, digest(readFileSync(path))];
    })
  );
}

export function verify(
  dir,
  { revision, version, runId, attempt },
  complete = false
) {
  const record = json(join(dir, 'candidate.json'));
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.equal(record.revision, revision, 'Wrong candidate revision');
  assert.equal(record.version, version, 'Wrong version');
  assert.equal(record.runId, runId, 'Wrong run');
  assert.equal(record.attempt, attempt, 'Wrong attempt');
  assert.equal(record.dirty, false, 'Uncommitted source');
  assert.deepEqual(record.listings, listings);
  const packages = targets.map((target) => filename(target, version));
  if (complete)
    packages.push(
      filename('safari-macos-development', version),
      filename('safari-ios-simulator', version),
      'safari-evidence.json',
      'safari-mobile-evidence.json',
      'firefox-evidence.json',
      ...Object.keys(desktopFloors).map((target) => target + '-minimum.json'),
      'full.json',
      'performance.json'
    );
  assert.deepEqual(
    readdirSync(dir).sort(),
    [...packages, 'candidate.json'].sort()
  );
  assert.deepEqual(
    record.sha256,
    checksums(dir, packages),
    'Candidate checksum mismatch'
  );
  assert.equal(
    record.sha256[packages[0]],
    record.sha256[packages[1]],
    'Chromium inputs differ'
  );
  return record;
}

export function verifyRun(run, repo, revision, version) {
  assert.equal(run.head_repository.full_name, repo);
  assert.equal(run.path, '.github/workflows/store-packages.yml');
  assert.equal(run.conclusion, 'success');
  assert.equal(run.event, 'push');
  assert.equal(run.head_branch, 'v' + version);
  assert.equal(run.head_sha, revision);
}
