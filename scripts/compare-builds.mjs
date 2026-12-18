import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { verify } from './candidate.mjs';
import { dir, expected } from './prepare-input.mjs';

const reference = '.ai/reference';
const original = verify(reference, expected);
const rebuilt = verify(dir, expected);
assert.deepEqual(rebuilt, original, 'Build inputs, tools or hashes changed');
for (const file of Object.keys(original.sha256)) {
  assert.ok(readFileSync(join(dir, file)).equals(readFileSync(join(reference, file))), file);
  console.log('Identical', file, original.sha256[file]);
}
