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
    ...(process.env.CLEANEDIN_BROWSER_INPUT && {
      executablePath: process.env.CLEANEDIN_BROWSER_BINARY,
      ignoreDefaultArgs: ['--disable-extensions'],
      proxy: { server: 'http://127.0.0.1:1' }
    }),
    // Only the temporary test profile, over Playwright's private pipe.
    args: ['--enable-unsafe-extension-debugging', '--disable-extensions-except=' + extension]
  });
  async function install(browser: BrowserContext, path: string) {
    const cdp = await browser.browser()!.newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: extension });
    await cdp.detach();
    console.log('Loaded unpacked extension', path);
    return open(browser, path, id);
  }
  async function open(browser: BrowserContext, path: string, id: string) {
    const script = path === 'popup.html' ? '/settings-worker.js' : '/background.js';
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
    const old = await install(context, 'src/popup/index.html');
    expect(old.info.version).toBe('0.1.12');
    const popup = old.page;
    const video = 'button[data-category="video"]';
    // Worker activation precedes 0.1.12's asynchronous onInstalled writes.
    // Wait for both stores before editing, then load the persisted defaults.
    await expect.poll(() => snapshot(popup)).toMatchObject({
      sync: { categoryActions: { video: 'show' } },
      local: { schemaVersion: 6, excludeKeywords: [], excludeKeywordsAction: 'off' }
    });
    await popup.reload();
    await expect(popup.locator(video)).toHaveText('Show');
    await popup.locator(video).click();
    await expect.poll(() => snapshot(popup)).toMatchObject({ sync: { categoryActions: { video: 'hide' } } });
    await popup.locator('details[data-section-key="keywords"] summary').click();
    await popup.locator('#excludeKeywords').fill('plain');
    await popup.locator('#excludeKeywords').press('Tab');
    await expect.poll(() => snapshot(popup)).toMatchObject({ local: { excludeKeywords: ['plain'] } });
    await popup.locator('#excludeKeywordsAction').click();
    // The old popup saves the entire form for every edit. A video value seen
    // before the keyword edits alone does not establish an upgrade baseline.
    const seeded = {
      sync: { categoryActions: { video: 'hide' } },
      local: { excludeKeywordsAction: 'hide', excludeKeywords: ['plain'], schemaVersion: 6 }
    };
    await expect.poll(() => snapshot(popup)).toMatchObject(seeded);
    await popup.reload();
    await expect(popup.locator(video)).toHaveText('Hide');
    await expect(popup.locator('#excludeKeywords')).toHaveValue('plain');
    await expect(popup.locator('#excludeKeywordsAction')).toHaveAttribute('data-action', 'hide');
    const before = await snapshot(popup);
    expect(before).toMatchObject(seeded);
    expect(before.sync).not.toHaveProperty('excludeKeywords');
    // Install at the original path without uninstalling or clearing data.
    await popup.close();
    rmSync(extension, { recursive: true });
    cpSync(process.env.CLEANEDIN_BROWSER_INPUT || 'dist', extension, { recursive: true });
    console.log('Reloading the unpacked extension in place');
    const current = await install(context, 'popup.html');
    const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
    expect(current.info).toEqual({ id: old.info.id, version });
    expect(version).not.toBe(old.info.version);
    expect(await snapshot(current.page), 'stored values immediately after upgrade').toEqual(before);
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
    const restarted = await install(context, 'popup.html');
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
