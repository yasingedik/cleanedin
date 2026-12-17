import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

function sim(...args) {
  return execFileSync('xcrun', ['simctl', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    // Cold launches on hosted iOS 26.2 runners exceeded six minutes.
    // Keep other commands separately bounded by the original three minutes.
    timeout: args[0] === 'launch' ? 600000 : 180000
  }).trim();
}

function launch(id, bundle) {
  console.log('Launching', bundle);
  const start = Date.now();
  const output = sim('launch', id, bundle);
  assert.match(output, /: [0-9]+$/);
  console.log('Launched', bundle, 'in', Date.now() - start, 'ms');
}

function field(app, key) {
  return execFileSync('plutil', ['-extract', key, 'raw', '-o', '-', join(app, 'Info.plist')], {
    encoding: 'utf8'
  }).trim();
}

// Select matching pairs from the installed runtime inventory, then create
// disposable devices. Never boot, install into or erase a developer's devices.
export function testSimulators({ app, bundle, extensionId }) {
  const { runtimes, devices } = JSON.parse(sim('list', '--json'));
  const candidates = runtimes
    .filter((r) => r.isAvailable && r.identifier.includes('.iOS-') && Number.parseInt(r.version, 10) >= 18)
    .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));
  const result = [];
  for (const family of ['iPhone', 'iPad']) {
    const options = candidates.flatMap((runtime) =>
      (devices[runtime.identifier] ?? [])
        .filter((d) => d.isAvailable && d.deviceTypeIdentifier?.includes('.' + family))
        .map((device) => ({ runtime, device }))
    );
    assert.ok(options.length, 'Install an iOS 18+ Simulator runtime with a ' + family + ' device');
    const { runtime, device } = options[0];
    const id = sim('create', 'CleanedIn test ' + family, device.deviceTypeIdentifier, runtime.identifier);
    console.log('Testing', device.name, runtime.version);
    try {
      sim('bootstatus', id, '-b');
      sim('install', id, app);
      const installed = sim('get_app_container', id, bundle, 'app');
      const plugins = join(installed, 'PlugIns');
      const extensions = readdirSync(plugins).filter((name) => name.endsWith('.appex'));
      assert.equal(extensions.length, 1);
      const plugin = join(plugins, extensions[0]);
      assert.equal(field(plugin, 'CFBundleIdentifier'), extensionId);
      launch(id, bundle);
      const safari = 'com.apple.mobilesafari';
      const safariVersion = field(sim('get_app_container', id, safari, 'app'), 'CFBundleShortVersionString');
      launch(id, safari);
      const entry = {
        family,
        model: device.deviceTypeIdentifier,
        os: runtime.version,
        safariVersion,
        embeddedExtension: extensionId,
        hostLaunched: true,
        safariLaunched: true,
        enabledInSafari: 'not verified'
      };
      console.log(entry);
      result.push(entry);
    } finally {
      try {
        sim('shutdown', id);
      } finally {
        sim('delete', id);
      }
    }
  }
  return result;
}
