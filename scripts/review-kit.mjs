import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, filename, json, targets, verify } from './candidate.mjs';
import { dir, expected } from './prepare-input.mjs';
import { reviewerSource } from './reviewer-source.mjs';
import { draft } from './store-drafts.mjs';

const complete = process.argv.includes('--complete');
const record = verify(dir, expected, complete);
const { version, revision, sha256 } = record;
assert.equal(record.lockSha256, digest(readFileSync('package-lock.json')));
const output = '.output/review/kit';
mkdirSync(output, { recursive: true });
const content = readFileSync('distribution/store-listings.md', 'utf8');
const source = 'cleanedin-firefox-source-v' + version + '.zip';
const sourceHash = reviewerSource(revision, join(output, source), sha256[filename('firefox', version)]);
const lines = [
  '# CleanedIn ' + version + ' review only', '',
  'Revision ' + revision,
  'Candidate SHA-256 ' + digest(readFileSync(join(dir, 'candidate.json'))),
  'Node ' + record.node + ', zlib ' + record.zlib + ', WXT ' + record.wxt,
  'Lockfile SHA-256 ' + record.lockSha256, '',
  '## Web inputs and reviewer source', '',
  'Rebuilt Firefox from ' + source + ' and matched the unsigned ZIP. Source SHA-256 ' + sourceHash, ''
];
for (const target of targets) {
  const listing = draft(content, record, target);
  writeFileSync(join(output, target + '.json'), JSON.stringify(listing, null, 2) + '\n');
  lines.push('- ' + listing.store + ' (' + listing.identity + ') ' + listing.input.archive + ' ' + listing.input.sha256);
}
lines.push('', '## Automated evidence', '');
if (complete) {
  const read = name => json(join(dir, name));
  const full = read('full.json');
  assert.equal(full.status, 'passed');
  assert.equal(full.sourceBefore.head, revision);
  lines.push('Run ' + record.runId + ', attempt ' + record.attempt + '. Full validation passed including security.', '');
  for (const file of Object.keys(sha256).sort().filter(name => /^(chrome|edge)-.+\.json$/.test(name))) {
    const report = read(file);
    assert.equal(report.startupAndNavigation, 'passed');
    lines.push('- ' + report.browser + ' passed synthetic startup and navigation.' +
      (report.unpackedUpgrades ? ' Unpacked upgrades passed ' + report.unpackedUpgrades + ' times.' : ''));
  }
  for (const report of Object.values(read('firefox-evidence.json'))) {
    assert.equal(report.installedSmoke, 'passed');
    lines.push('- Firefox ' + report.release + ' passed temporary install and synthetic feed checks.' +
      (report.toolbarEdit === 'passed' && report.permissionRecovery === 'passed' ?
        ' Toolbar edit and site access recovery passed.' : ''));
  }
  const mac = read('safari-evidence.json');
  assert.equal(mac.registered, true);
  lines.push('- Safari ' + mac.safari + ' on macOS ' + mac.macOS + ' registered the extension.');
  for (const device of read('safari-mobile-evidence.json').devices) {
    assert.ok(device.hostLaunched && device.safariLaunched);
    lines.push('- ' + device.family + ' simulator ' + device.os + ' launched the host and Safari ' + device.safariVersion + '.');
  }
} else lines.push('Local package preview only. No installed browser or device results attached.');
lines.push('', '## Pending before release', '',
  '- #32 through #34 require live LinkedIn, browser permission prompts, enabled Safari and real device checks.',
  '- #35 requires signed Chrome and Edge updates that retain store identity and preferences.',
  '- #36 requires an approved final version and revision, signing, store reviews and verified availability.',
  '- Keep #18 open. Record the shipped revision, final hashes and store links there after release.', '');
writeFileSync(join(output, 'readiness.md'), lines.join('\n'));
console.log('Verified Firefox reviewer source', source, sourceHash);
