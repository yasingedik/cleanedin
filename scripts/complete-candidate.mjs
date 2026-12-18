import assert from 'node:assert/strict';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checksums, desktopBrowsers, desktopReport, filename, json, verify, verifyDesktop } from './candidate.mjs';
import { dir, expected } from './prepare-input.mjs';
import { firefoxTargets, verifyFirefox } from './firefox-matrix.mjs';
import { checkPlan } from './ai-harness.mjs';

const record = verify(dir, expected);
const { version, revision } = record;
const evidence = (name) => json(join('evidence', name));
const report = evidence('full.json');
assert.equal(report.profile, 'full');
assert.equal(report.status, 'passed');
assert.equal(report.sourceChanged, false);
assert.equal(report.sourceBefore.head, revision);
assert.equal(report.sourceBefore.dirty, false);
assert.equal(report.sourceBefore.worktreeSha256, record.worktreeSha256);
assert.deepEqual(
  report.checks.map((c) => c.name),
  checkPlan('full', 'npm').map((c) => c.name)
);
assert.ok(report.checks.every((c) => c.status === 'passed'));
assert.equal(evidence('performance.json').source.head, revision);
const firefox = Object.fromEntries(
  firefoxTargets.map((target) => [target, evidence(`firefox-${target}-evidence.json`)])
);
verifyFirefox(firefox, record.sha256[filename('firefox', version)]);
writeFileSync(join('evidence', 'firefox-evidence.json'), JSON.stringify(firefox, null, 2) + '\n');

const files = ['full.json', 'performance.json', 'firefox-evidence.json'];
for (const target of Object.keys(desktopBrowsers)) {
  const name = desktopReport(target);
  verifyDesktop(evidence(name), target, record);
  files.push(name);
}
for (const mobile of [false, true]) {
  const name = mobile ? 'safari-mobile-evidence.json' : 'safari-evidence.json';
  const apple = evidence(name);
  assert.equal(apple.revision, revision);
  assert.equal(apple.version, version);
  assert.equal(apple.inputSha256, record.sha256[filename('safari', version)]);
  assert.equal(apple.bundle, 'io.github.yasingedik.CleanedIn');
  if (mobile) {
    assert.deepEqual(apple.devices.map((d) => d.family).sort(), [
      'iPad',
      'iPhone'
    ]);
    assert.ok(
      apple.devices.every(
        (d) =>
          d.hostLaunched &&
          d.safariLaunched &&
          d.embeddedExtension === apple.extensionId &&
          d.os &&
          d.safariVersion
      )
    );
  } else assert.equal(apple.registered, true);
  const archive = filename(
    mobile ? 'safari-ios-simulator' : 'safari-macos-development',
    version
  );
  const original = mobile
    ? 'CleanedIn-iOS-Simulator.zip'
    : 'CleanedIn-macOS.zip';
  copyFileSync(join('evidence', original), join(dir, archive));
  assert.equal(checksums(dir, [archive])[archive], apple.sha256);
  record.sha256[archive] = apple.sha256;
  files.push(name);
}
for (const name of files) copyFileSync(join('evidence', name), join(dir, name));
Object.assign(record.sha256, checksums(dir, files));
writeFileSync(
  join(dir, 'candidate.json'),
  JSON.stringify(record, null, 2) + '\n'
);
verify(dir, expected, true);
console.log(record);
