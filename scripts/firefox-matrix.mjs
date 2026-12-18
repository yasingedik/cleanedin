import assert from 'node:assert/strict';

export const firefoxTargets = ['minimum', 'esr', 'stable'];

export function verifyFirefox(reports, sha256) {
  for (const target of firefoxTargets) {
    const report = reports[target];
    assert.equal(report?.target, target, 'Missing or mislabeled Firefox ' + target);
    assert.equal(report.id, 'cleanedin@yasingedik.github.io');
    assert.equal(report.installedSmoke, 'passed');
    assert.equal(report.backupRestore, 'passed');
    assert.equal(report.invalidImportPreserved, 'passed');
    assert.equal(report.toolbarEdit, 'passed');
    assert.equal(report.permissionRecovery, 'passed');
    assert.equal(report.fixture, 'synthetic');
    assert.equal(report.sha256, sha256);
    assert.match(report.browserVersion, /^\d+\.\d+(\.\d+)?$/);
    assert.equal(report.release, report.browserVersion + (target === 'esr' ? 'esr' : ''));
    if (target === 'minimum') assert.equal(report.release, '128.0');
    else assert.ok(parseInt(report.browserVersion, 10) > 128);
  }
}
