import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { checkRecovery } from './recovery.mjs';
import { checkBackup } from './backup.mjs';
import { feedSmoke } from '../feed-smoke.ts';
import { launch, waitFor } from './driver.mjs';
import { fixtureProxy } from './fixture.mjs';

const path = resolve('.output/cleanedin-firefox.zip');
const id = 'cleanedin@yasingedik.github.io';
const sha256 = createHash('sha256').update(readFileSync(path)).digest('hex');
console.log('Archive SHA256', sha256);

async function exercise(driver, downloads) {
  const { request, run, chrome } = driver;
  assert.equal(await request('/moz/addon/install', { path, temporary: true }), id);
  const policy = 'const policy = WebExtensionPolicy.getByID(arguments[0]);';
  const state = () => chrome(policy + 'return policy.extension.backgroundState;', id);
  const popup = await chrome(policy + "return policy.getURL('/popup.html');", id);
  assert.match(popup, /^moz-extension:\/\/[^/]+\/popup\.html$/);
  console.log('Installed', id);
  const open = (url) => request('/url', { url });
  const check = (label, expression) => waitFor(label, () => run('return ' + expression));
  const hidden = (selector) => "getComputedStyle(document.querySelector('" + selector + "')).display === 'none'";
  const ad = hidden('#post-ad');
  const video = hidden('#post-video');
  const panel = "document.querySelector('#cleanedin-floating-options iframe')";
  const button = "document.querySelector('button[data-category=video]')";
  const enter = async () => {
    await run("history.pushState({}, '', '/feed?sort=recent')");
  };
  const filtered = async () => {
    await check(
      'injection, CSS and badge',
      ad + " && document.querySelectorAll('.cleanedin-badge').length === 1 && !!" + panel
    );
    assert.equal(await run('return ' + panel + '.src'), popup);
  };
  await open('https://www.linkedin.com/jobs/');
  await check('non-feed content script', "document.documentElement.dataset.cleanedinObservedPosts === '0'");
  await feedSmoke({
    offFeed: () =>
      check('no feed effects', '!' + panel + " && !document.querySelector('.cleanedin-badge') && !(" + ad + ')'),
    enter,
    filtered,
    async reveal() {
      assert.equal(
        await run("return document.querySelector('.cleanedin-badge button').textContent.trim()"),
        'Show once'
      );
      await run("document.querySelector('.cleanedin-badge button').click()");
      await check('temporary reveal', '!(' + ad + ')');
    },
    async leave() {
      await run("history.replaceState({}, '', '/feedback')");
    }
  });
  console.log('Navigation, filtering, Show once and cleanup passed');
  await enter();
  await filtered();
  const feed = await request('/window');
  const { handle } = await request('/window/new', { type: 'tab' });
  const focus = (handle) => request('/window', { handle });
  await focus(handle);
  await open(popup);
  await check('popup loaded', button + "?.textContent === 'Show'");
  await run(button + '.click()');
  await check('writer acknowledgement', "document.querySelector('#status').textContent === 'Saved'");
  await focus(feed);
  await check('popup change reached feed', video);
  console.log('Popup, messaging and change propagation passed');

  // Stop only the event page. The next edit must wake it and persist.
  if ((await state()) === 'running') {
    await chrome(policy + 'policy.extension.terminateBackground({disableResetIdleForTest:true});', id);
  }
  await waitFor('background stopped', async () => (await state()) === 'stopped');
  console.log('Event page stopped');
  await request('/frame', { id: await run('return ' + panel) });
  await check('embedded controls updated', button + "?.textContent === 'Hide'");
  await run(button + '.click()');
  await request('/frame', { id: null });
  await check('embedded edit reached feed', '!(' + video + ')');
  await waitFor('event page resumed', async () => (await state()) === 'running');
  await focus(handle);
  await check('embedded edit reached popup', button + "?.textContent === 'Show'");
  await run(button + '.click()');
  await check('second save', "document.querySelector('#status').textContent === 'Saved'");
  await request('/refresh', {});
  await check('saved action after reopening', button + "?.textContent === 'Hide'");
  await focus(feed);
  await request('/refresh', {});
  await check('reloaded feed retains both rules', video + ' && ' + ad);
  console.log('Event page wake, embedded edit and persistence passed');
  await checkBackup(driver, { downloads, feed, popup: handle });

  await checkRecovery(driver, { id, popup, feed, handle });

  // End the popup and feed lifecycles before deleting the WebDriver session.
  // Otherwise Firefox can reactivate the feed while tearing down its window.
  await focus(handle);
  await request('/window', undefined, 'DELETE');
  await focus(feed);
  const keyword = hidden('#post-unknown');
  await check('restored filters after popup close', [ad, '!(' + video + ')', keyword].join(' && '));
  await run("history.replaceState({}, '', '/jobs/')");
  await check(
    'feed cleanup after restore',
    '!' + panel + " && !document.querySelector('.cleanedin-badge') && !(" + [ad, video, keyword].join(' || ') + ')'
  );
  console.log('Popup close, feed resume and removal of restored effects passed');
}

const target = process.env.FIREFOX_TARGET;
const release = process.env.FIREFOX_RELEASE;
if (target) assert.ok(['minimum', 'esr', 'stable'].includes(target));
const evidencePath = target ? `.output/firefox-${target}-evidence.json` : '.output/firefox-evidence.json';
rmSync(evidencePath, { force: true });
const proxy = await fixtureProxy();
let downloads;
try {
  downloads = mkdtempSync(resolve(tmpdir(), 'cleanedin-firefox-backup-'));
  const driver = await launch(proxy.port, downloads);
  try {
    if (target) assert.equal(driver.browserVersion, release.replace(/esr$/, ''), 'Unexpected Firefox binary');
    await exercise(driver, downloads);
  } finally {
    await driver.close();
  }
  const { browserVersion, platformName } = driver;
  writeFileSync(evidencePath, JSON.stringify({
    toolbarEdit: 'passed', permissionRecovery: 'passed',
    target, release, id, browserVersion, platformName, sha256, fixture: 'synthetic',
    installedSmoke: 'passed', backupRestore: 'passed', invalidImportPreserved: 'passed'
  }, null, 2) + '\n');
} finally {
  proxy.close();
  if (downloads) rmSync(downloads, { recursive: true, force: true });
}
