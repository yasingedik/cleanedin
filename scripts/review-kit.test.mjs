import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { filename, json, targets } from './candidate.mjs';
import { draft } from './store-drafts.mjs';
import { checkSource } from './reviewer-source.mjs';

test('rejects secrets, symlinks and unrelated files from reviewer source', () => {
  const check = (path, data = '', mode = '100644') => checkSource(mode, path, Buffer.from(data));
  check('entrypoints/popup/main.ts');
  for (const path of ['.env', 'src/.env', 'src/../secret.ts', 'tests/sample.ts', 'public/profile.json'])
    assert.throws(() => check(path));
  assert.throws(() => check('src/settings.ts', '', '120000'));
  assert.throws(() => check('src/settings.ts', '-----BEGIN PRIVATE KEY-----'));
});

test('isolates the four drafts and rejects stale versions or missing store copy', () => {
  const text = readFileSync('distribution/store-listings.md', 'utf8');
  const { version } = json('package.json');
  const sha256 = Object.fromEntries(targets.map(t => [filename(t, version), 'a'.repeat(64)]));
  const record = { version, sha256 };
  const drafts = targets.map(t => draft(text, record, t));
  assert.equal(new Set(drafts.map(d => d.identity)).size, 4);
  for (const [i, listing] of drafts.entries()) {
    assert.equal(listing.input.archive, filename(targets[i], version));
    assert.equal(listing.description.includes('on that device'), targets[i] === 'safari');
    assert.ok(listing.description.includes('Show once'));
    assert.ok(listing.changes.length);
  }
  assert.throws(() => draft(text, { ...record, version: '0.0.0' }, 'edge'));
  assert.throws(() => draft(text.replace('Firefox Add-ons', 'missing'), record, 'firefox'));
});
