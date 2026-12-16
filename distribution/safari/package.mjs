import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { testSimulators } from './simulators.mjs';

if (process.platform !== 'darwin') throw new Error('Safari packaging requires a Mac with full Xcode.');
const register = process.argv.includes('--register');
const mobile = process.argv.includes('--ios');
const candidate = process.argv.includes('--candidate');
const simulate = process.argv.includes('--simulate');
if (mobile && register) throw new Error('--register requires macOS');
if (simulate && !mobile) throw new Error('--simulate requires --ios');
const name = 'CleanedIn';
const bundle = 'io.github.yasingedik.CleanedIn';
const output = resolve('.output');
const resources = join(output, 'safari-mv3');
const archive = join(output, name + (mobile ? '-iOS-Simulator.zip' : '-macOS.zip'));
const evidence = join(output, mobile ? 'safari-mobile-evidence.json' : 'safari-evidence.json');
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const plist = (file, key) => run('plutil', '-extract', key, 'raw', '-o', '-', file);
const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
function one(dir, suffix, recursive = false) {
  const matches = readdirSync(dir, { recursive }).filter((file) => file.endsWith(suffix));
  assert.equal(matches.length, 1, 'Expected one ' + suffix + ' in ' + dir + ': ' + matches.join(', '));
  return join(dir, matches[0]);
}

for (const file of [archive, evidence]) rmSync(file, { force: true });
if (candidate) {
  const { prepare } = await import('../../scripts/prepare-input.mjs');
  prepare('safari');
}
for (const script of candidate ? ['test:build:safari'] : ['build:safari', 'test:build:safari']) {
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', script], { stdio: 'inherit' });
}
const work = mkdtempSync(join(output, 'safari-xcode-'));
const version = JSON.parse(readFileSync(join(resources, 'manifest.json'))).version;
const info = {
  revision: run('git', 'rev-parse', 'HEAD'),
  macOS: run('sw_vers', '-productVersion'),
  ...(mobile
    ? { target: 'iOS Simulator' }
    : { safari: plist('/Applications/Safari.app/Contents/Info.plist', 'CFBundleShortVersionString') }),
  xcode: run('xcodebuild', '-version'),
  version,
  bundle
};
console.log(info);
// Apple renamed the converter in newer Xcode releases. Resolve the
// installed tool before generating anything; never retry a failed build.
let packager = 'safari-web-extension-packager';
try {
  execFileSync('xcrun', ['--find', packager], { stdio: 'ignore' });
} catch {
  packager = 'safari-web-extension-converter';
}
console.log('Xcode tool:', packager);
console.log(
  run(
    'xcrun',
    packager,
    resources,
    '--project-location',
    work,
    '--app-name',
    name,
    '--bundle-identifier',
    bundle,
    '--swift',
    mobile ? '--ios-only' : '--macos-only',
    '--copy-resources',
    '--no-open',
    '--no-prompt'
  )
);
const project = one(work, '.xcodeproj', true);
console.log('Generated project:', project);
const {
  project: { schemes }
} = JSON.parse(run('xcodebuild', '-list', '-json', '-project', project));
const scheme = schemes.find((s) => s === name || s === name + (mobile ? ' (iOS)' : ' (macOS)'));
assert.ok(scheme, 'Missing containing app scheme: ' + schemes.join(', '));
const products = join(work, 'products');
execFileSync(
  'xcodebuild',
  [
    '-quiet',
    '-project',
    project,
    '-scheme',
    scheme,
    '-configuration',
    'Release',
    '-destination',
    mobile ? 'generic/platform=iOS Simulator' : 'generic/platform=macOS',
    '-derivedDataPath',
    join(work, 'derived'),
    'CONFIGURATION_BUILD_DIR=' + products,
    ...(mobile ? ['IPHONEOS_DEPLOYMENT_TARGET=18.0', 'TARGETED_DEVICE_FAMILY=1,2'] : ['MACOSX_DEPLOYMENT_TARGET=15.0']),
    'MARKETING_VERSION=' + version,
    'CODE_SIGN_STYLE=Manual',
    'CODE_SIGN_IDENTITY=-',
    'DEVELOPMENT_TEAM=',
    'build'
  ],
  { stdio: 'inherit' }
);

const app = one(products, '.app');
const contents = mobile ? '' : 'Contents';
const plugin = one(join(app, contents, 'PlugIns'), '.appex');
const appInfo = join(app, contents, 'Info.plist');
const extInfo = join(plugin, contents, 'Info.plist');
assert.equal(plist(appInfo, 'CFBundleIdentifier'), bundle);
const extensionId = plist(extInfo, 'CFBundleIdentifier');
assert.ok(extensionId.startsWith(bundle + '.'), extensionId);
assert.equal(plist(extInfo, 'NSExtension.NSExtensionPointIdentifier'), 'com.apple.Safari.web-extension');
for (const file of [appInfo, extInfo]) {
  if (mobile) {
    assert.equal(plist(file, 'MinimumOSVersion'), '18.0');
    assert.equal(plist(file, 'DTPlatformName'), 'iphonesimulator');
    const families = run('plutil', '-extract', 'UIDeviceFamily', 'json', '-o', '-', file);
    assert.deepEqual(JSON.parse(families), [1, 2]);
  } else {
    assert.equal(plist(file, 'LSMinimumSystemVersion'), '15.0');
  }
  assert.equal(plist(file, 'CFBundleShortVersionString'), version);
}
run('codesign', '--verify', '--deep', '--strict', app);
const embedded = mobile ? plugin : join(plugin, 'Contents/Resources');
const files = readdirSync(resources, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
for (const file of files) {
  const relative = join(file.parentPath, file.name).slice(resources.length + 1);
  const packaged = join(embedded, relative);
  assert.ok(existsSync(packaged), 'Missing packaged asset: ' + relative);
  assert.equal(digest(packaged), digest(join(resources, relative)), relative);
}
console.log('Verified embedded Safari extension:', extensionId, files.length, 'resources');
if (register) {
  run('pluginkit', '-a', plugin);
  const listing = run('pluginkit', '-m', '-A', '-D', '-v', '-i', extensionId);
  assert.ok(listing.includes(plugin), 'Missing PluginKit registration: ' + listing);
  console.log('Registered with macOS PluginKit. Safari enablement and live testing remain manual.');
}
const devices = simulate ? testSimulators({ app, bundle, extensionId }) : undefined;
run('ditto', '-c', '-k', '--keepParent', app, archive);
const record = {
  ...info,
  ...(candidate ? { inputSha256: digest(join(output, 'candidate', 'cleanedin-safari-v' + version + '.zip')) } : {}),
  extensionId,
  resources: files.length,
  ...(mobile ? { devices } : { registered: register }),
  signing: 'ad hoc',
  sha256: digest(archive),
  safariRuntime: 'not tested',
  liveFeed: 'not tested'
};
writeFileSync(evidence, JSON.stringify(record, null, 2) + '\n');
console.log(record);
console.log('Development app:', app);
