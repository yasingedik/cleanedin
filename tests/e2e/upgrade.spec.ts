import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';

// Pin source, not a moving tag. Use the project's locked Vite, not old dependencies.
const previous = 'af5ff0dfef6f630477251ca8000f8d1c5083924e';

async function snapshot(page: Page) {
  return page.evaluate(async () => ({
    local: await chrome.storage.local.get(null),
    sync: await chrome.storage.sync.get(null)
  }));
}

test('unpacked 0.1.12 preferences and identity survive a same-path Chromium upgrade', async () => {
  mkdirSync('.output', { recursive: true });
  const source = mkdtempSync(resolve('.output/previous-'));
  const work = mkdtempSync(join(tmpdir(), 'cleanedin-upgrade-'));
  const extension = join(work, 'extension');
  let context: BrowserContext | undefined;
  const launch = () => chromium.launchPersistentContext(join(work, 'profile'), {
    headless: false,
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
  });
  async function open(browser: BrowserContext, path: string, installedId?: string) {
    // Chromium can first restore the old module worker from the saved profile.
    // Do not send edits until this version's own worker has activated.
    const script = path === 'popup.html' ? '/settings-worker.js' : '/background.js';
    // On a normal restart the service worker may stay asleep. Open the
    // known extension origin and validate its registration, not its process.
    let id = installedId;
    if (!id) {
      const worker = browser.serviceWorkers().find(w => new URL(w.url()).pathname === script)
        ?? await browser.waitForEvent('serviceworker', {
          predicate: w => new URL(w.url()).pathname === script, timeout: 15000
        });
      id = new URL(worker.url()).host;
    }
    const page = await browser.newPage();
    await page.goto('chrome-extension://' + id + '/' + path);
    await page.waitForFunction(async (script) => {
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.active?.state === 'activated' &&
        new URL(registration.active.scriptURL).pathname === script;
    }, script, { timeout: 15000 });
    const info = await page.evaluate(() => ({ id: chrome.runtime.id, version: chrome.runtime.getManifest().version }));
    return { page, info };
  }

  try {
    const archive = execFileSync('git', ['archive', previous, 'src', 'public', 'manifest.json', 'package.json',
      'tsconfig.json', 'vite.config.ts']);
    execFileSync('tar', ['-xf', '-', '-C', source], { input: archive });
    execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build'], { cwd: source });
    cpSync(join(source, 'dist'), extension, { recursive: true });

    context = await launch();
    const old = await open(context, 'src/popup/index.html');
    expect(old.info.version).toBe('0.1.12');
    const popup = old.page;
    const video = 'button[data-category="video"]';
    await expect(popup.locator(video)).toHaveText('Show');
    await popup.locator(video).click();
    await expect.poll(() => snapshot(popup)).toMatchObject({ sync: { categoryActions: { video: 'hide' } } });
    await popup.locator('details[data-section-key="keywords"] summary').click();
    await popup.locator('#excludeKeywords').fill('plain');
    await popup.locator('#excludeKeywords').press('Tab');
    await expect.poll(() => snapshot(popup)).toMatchObject({ local: { excludeKeywords: ['plain'] } });
    await popup.locator('#excludeKeywordsAction').click();
    await expect.poll(() => snapshot(popup)).toMatchObject({
      local: { excludeKeywordsAction: 'hide', excludeKeywords: ['plain'], schemaVersion: 6 }
    });
    const before = await snapshot(popup);
    expect(before.sync).not.toHaveProperty('excludeKeywords');
    // Exercise an actual unpacked extension reload. Replacing files while the
    // browser is closed races Chromium restoring its previous worker registration.
    rmSync(extension, { recursive: true });
    cpSync('dist', extension, { recursive: true });
    console.log('Reloading the unpacked extension in place');
    await popup.evaluate(() => { setTimeout(() => chrome.runtime.reload(), 0); });
    const current = await open(context, 'popup.html');
    const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
    expect(current.info).toEqual({ id: old.info.id, version });
    expect(version).not.toBe(old.info.version);
    await expect(current.page.locator(video)).toHaveText('Hide');
    await expect(current.page.locator('#excludeKeywords')).toBeVisible();
    await expect(current.page.locator('#excludeKeywords')).toHaveValue('plain');
    expect(await snapshot(current.page)).toEqual(before);

    console.log('Upgraded popup retained storage and section state');
    const feed = await context.newPage();
    await feed.route('https://www.linkedin.com/**', route =>
      route.fulfill({ contentType: 'text/html', path: 'tests/e2e/fixtures/feed.html' }));
    await feed.goto('https://www.linkedin.com/feed/');
    await expect(feed.locator('#post-video')).toHaveClass(/cleanedin-hidden/);
    await expect(feed.locator('#post-unknown')).toHaveClass(/cleanedin-hidden/);
    await current.page.bringToFront();
    await current.page.locator(video).click();
    await expect(current.page.locator(video)).toHaveText('Show');
    await expect.poll(() => snapshot(current.page)).toMatchObject({ sync: { categoryActions: { video: 'show' } } });
    await expect(current.page.getByRole('status')).toHaveText('Saved');
    await expect(feed.locator('#post-video')).toBeVisible();
    await expect(feed.locator('#post-unknown')).toBeHidden();
    console.log('Post-upgrade edit persisted and reached feed; restarting Chromium');
    const after = await snapshot(current.page);
    await context.close();
    context = undefined;
    context = await launch();
    const restarted = await open(context, 'popup.html', current.info.id);
    expect(restarted.info).toEqual(current.info);
    expect(await snapshot(restarted.page)).toEqual(after);
    await expect(restarted.page.locator(video)).toHaveText('Show');
    await restarted.page.locator(video).click();
    await expect(restarted.page.getByRole('status')).toHaveText('Saved');
    expect(await snapshot(restarted.page)).toMatchObject({ sync: { categoryActions: { video: 'hide' } } });
    console.log('Chromium', context.browser()?.version(), 'unpacked upgrade', old.info.version, 'to', version);
  } finally {
    await context?.close();
    rmSync(work, { recursive: true, force: true });
    rmSync(source, { recursive: true, force: true });
  }
});
