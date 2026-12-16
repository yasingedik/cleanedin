import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { snapshot } from './ai-harness.mjs';
import { archive } from './web-archive.mjs';
import { checksums, digest, filename, json, listings } from './candidate.mjs';

const dir = '.output/candidate';
rmSync(dir, { recursive: true, force: true });
const { head, dirty, worktreeSha256 } = snapshot(process.cwd());
const { version } = json('package.json');
assert.match(version, /^\d+\.\d+\.\d+$/);
const landing = readFileSync('docs/cleanedin/index.html', 'utf8');
for (const id of Object.values(listings))
  assert.ok(landing.includes(id), 'Missing existing listing ' + id);
const chrome = await archive('dist');
const firefox = await archive('.output/firefox-mv3');
const safari = await archive('.output/safari-mv3');
assert.ok(
  firefox.equals(readFileSync('.output/cleanedin-firefox.zip')),
  'Firefox zip differs from checked files'
);
mkdirSync(dir);
const names = [];
for (const [target, bytes] of Object.entries({
  chrome,
  edge: chrome,
  firefox,
  safari
})) {
  const name = filename(target, version);
  writeFileSync(join(dir, name), bytes);
  names.push(name);
}
const record = {
  version,
  revision: head,
  dirty,
  worktreeSha256,
  runId: process.env.GITHUB_RUN_ID,
  attempt: process.env.GITHUB_RUN_ATTEMPT,
  node: process.version,
  zlib: process.versions.zlib,
  wxt: json('node_modules/wxt/package.json').version,
  lockSha256: digest(readFileSync('package-lock.json')),
  listings,
  sha256: checksums(dir, names)
};
writeFileSync(
  join(dir, 'candidate.json'),
  JSON.stringify(record, null, 2) + '\n'
);
console.log(record);
