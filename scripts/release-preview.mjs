import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { digest, json, verify } from './candidate.mjs';
import { dir, expected } from './prepare-input.mjs';

export function releaseNotes(changelog, version, tag) {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  if (tag) assert.equal(tag, 'v' + version, 'Tag does not match the package');
  const sections = changelog.replaceAll('\r\n', '\n').split(/^## /m).slice(1);
  const matches = sections.filter(section =>
    ['[Unreleased] ' + version + ' candidate', '[' + version + ']'].includes(section.split('\n')[0].trim())
  );
  assert.equal(matches.length, 1, 'Expected exactly one matching changelog section');
  const body = matches[0].split('\n').slice(1).join('\n').trim();
  assert.ok(body, 'Empty release notes');
  return '# CleanedIn v' + version + ' (preview)\n\n' + body + '\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const record = verify(dir, expected, process.argv.includes('--complete'));
  const { version, revision, sha256 } = record;
  const lock = json('package-lock.json');
  for (const value of [lock.version, lock.packages[''].version, json('manifest.json').version])
    assert.equal(value, version, 'Version mismatch');
  assert.equal(record.lockSha256, digest(readFileSync('package-lock.json')));
  const tag = process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined;
  const notes = releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), version, tag);
  const output = '.output/review';
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'release-notes.md'), notes);
  const hashes = Object.entries(sha256).map(([name, hash]) => hash + '  ' + name);
  const candidate = digest(readFileSync(join(dir, 'candidate.json')));
  writeFileSync(join(output, 'SHA256SUMS'), [...hashes, candidate + '  candidate.json'].join('\n') + '\n');
  console.log('Verified candidate', version, revision, candidate);
}
