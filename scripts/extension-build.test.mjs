import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';

const target = process.argv[2] ?? 'chrome';
assert.ok(['chrome', 'firefox', 'safari'].includes(target), target);
const root = resolve(target === 'chrome' ? 'dist' : '.output/' + target + '-mv3');
const matches = ['https://www.linkedin.com/*'];

function asset(name) {
  const path = resolve(root, name.replace(/^\//, ''));
  assert.ok(path.startsWith(root + sep), name);
  const content = readFileSync(path);
  assert.ok(content.length, name);
  return content;
}

const manifest = JSON.parse(asset('manifest.json'));

test('MV3 preserves the store metadata, icons and storage access', () => {
  const pkg = JSON.parse(readFileSync('package.json'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(Object.keys(manifest).sort(), [
    'action', 'background', 'content_scripts', 'description', 'icons', 'manifest_version',
    'name', 'permissions', 'version', 'web_accessible_resources',
    ...(target === 'firefox' ? ['browser_specific_settings'] : [])
  ].sort(), 'unexpected manifest capability or identity override');
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.equal(JSON.parse(readFileSync('manifest.json')).version, pkg.version);
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.name, 'CleanedIn Feed Filter');
  assert.equal(manifest.action.default_title, 'CleanedIn');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.deepEqual(manifest.host_permissions ?? [], []);
  for (const icons of [manifest.icons, manifest.action.default_icon]) {
    for (const name of Object.values(icons)) {
      assert.deepEqual(asset(name), readFileSync(resolve('public', name)));
    }
  }
});

test('background and distribution metadata match the target', () => {
  if (target === 'safari') {
    assert.deepEqual(manifest.background, { scripts: ['background.js'] });
    assert.equal(manifest.browser_specific_settings, undefined);
  } else if (target === 'firefox') {
    // MV3 scripts are nonpersistent by default. No service worker fallback.
    assert.deepEqual(manifest.background, { scripts: ['background.js'] });
    assert.deepEqual(manifest.browser_specific_settings, {
      gecko: {
        id: 'cleanedin@yasingedik.github.io',
        strict_min_version: '128.0',
        data_collection_permissions: { required: ['none'] }
      }
    });
  } else {
    assert.deepEqual(manifest.background, { service_worker: 'settings-worker.js' });
    assert.equal(manifest.browser_specific_settings, undefined);
  }
});

test('manifest injects classic, standalone JS and scoped CSS at document idle', () => {
  assert.equal(manifest.content_scripts.length, 1);
  const [entry] = manifest.content_scripts;
  assert.deepEqual(entry.matches, matches);
  assert.equal(entry.run_at, 'document_idle');
  assert.equal(entry.world ?? 'ISOLATED', 'ISOLATED');
  assert.deepEqual(entry.js, ['content-scripts/content.js']);
  assert.deepEqual(entry.css, ['content-scripts/content.css']);
  assert.equal(entry.all_frames ?? false, false);
  assert.match(asset(entry.css[0]).toString(), /\.cleanedin-hidden\s*\{/);
  for (const name of [entry.js[0], manifest.background.scripts?.[0] ?? manifest.background.service_worker]) {
    const source = asset(name).toString();
    // Parsing as a classic script rejects static imports, exports and import.meta.
    new Script(source, { filename: name });
    assert.doesNotMatch(source, /getContentBundle|\bimport(?:Scripts)?\s*\(|\bnew\s+Blob\b|createObjectURL/);
  }
});

test('only the popup document is public; its private scripts and styles resolve', () => {
  const popup = manifest.action.default_popup;
  assert.deepEqual(manifest.web_accessible_resources, [{ matches, resources: [popup] }]);
  const { document } = new JSDOM(asset(popup)).window;
  const scripts = document.querySelectorAll('script[src]');
  const styles = document.querySelectorAll('link[rel="stylesheet"]');
  assert.ok(scripts.length && styles.length);
  for (const script of scripts) asset(script.getAttribute('src'));
  for (const style of styles) asset(style.getAttribute('href'));
});
