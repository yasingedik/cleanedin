import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createZip } from '@aklinker1/zero-zip';
import { JSDOM } from 'jsdom';

// Make the archive a closed set, not everything that happened to land in dist.
export async function archive(root) {
  const entries = readdirSync(root, { recursive: true, withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    assert.ok(entry.isFile(), 'No symlinks or special files in browser inputs');
    files.push(
      relative(root, join(entry.parentPath, entry.name)).split(sep).join('/')
    );
  }
  const read = (name) => readFileSync(join(root, name));
  const { document } = new JSDOM(read('popup.html')).window;
  const script = document.querySelector('script[src]')?.getAttribute('src');
  const style = document
    .querySelector('link[rel="stylesheet"]')
    ?.getAttribute('href');
  assert.match(script, /^\/chunks\/popup-[\w-]+\.js$/);
  assert.match(style, /^\/assets\/popup-[\w-]+\.css$/);
  assert.deepEqual(
    files.sort(),
    [
      'manifest.json',
      'popup.html',
      script.slice(1),
      style.slice(1),
      JSON.parse(read('manifest.json')).background.service_worker ? 'settings-worker.js' : 'background.js',
      'content-scripts/content.js',
      'content-scripts/content.css',
      ...[16, 32, 48, 128].map((size) => 'icons/icon' + size + '.png')
    ].sort(),
    'Unexpected browser file set'
  );

  const zip = createZip({ level: 9 });
  for (const name of files) {
    const bytes = read(name);
    if (!name.endsWith('.png')) {
      const marker =
        /-----BEGIN [\w ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_)[a-zA-Z0-9_]{30,}|(?:CWS_CLIENT_SECRET|CWS_REFRESH_TOKEN|EDGE_API_KEY)\s*[:=]/;
      assert.ok(!marker.test(bytes.toString()), 'Credential marker in ' + name);
    }
    zip.addFile(name, bytes);
  }
  return zip.toBuffer();
}
