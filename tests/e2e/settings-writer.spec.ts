import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

test('popup and panel keep separate edits and the feed keeps filtering across worker restart', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    const { context, popupUrl } = session;
    const fixture = readFileSync('tests/e2e/fixtures/feed.html', 'utf8');
    await context.route('https://www.linkedin.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: fixture })
    );
    const feed = await context.newPage();
    await feed.goto('https://www.linkedin.com/feed/');
    const panel = feed.frameLocator('#cleanedin-floating-options iframe');
    const popup = await context.newPage();
    await popup.goto(popupUrl);
    const ad = 'button[data-category="ad"]';
    const video = 'button[data-category="video"]';
    await expect(panel.locator(video)).toHaveText('Show');
    await expect(popup.locator(ad)).toHaveText('Hide');
    // The popup edit reveals an ad and can move the embedded panel mid-click.
    // Use keyboard activation there so concurrent edits do not depend on pointer
    // coordinates. Both views still have to acknowledge their own write.
    await Promise.all([
      expect(popup.locator('#status')).toHaveText('Saved'),
      expect(panel.locator('#status')).toHaveText('Saved'),
      popup.locator(ad).click(),
      panel.locator(video).press('Enter')
    ]);
    await expect(panel.locator(ad)).toHaveText('Show');
    await expect(popup.locator(video)).toHaveText('Hide');
    await expect(feed.locator('#post-ad')).toBeVisible();
    await expect(feed.locator('#post-video')).toHaveClass(/cleanedin-hidden/);

    // Simulate an external sync update while the user has unfinished text.
    await popup.locator('details[data-section-key="keywords"] summary').click();
    await popup.locator('#includeKeywords').fill('Unfinished');
    await popup.evaluate(async () => {
      const { categoryActions } = await chrome.storage.sync.get('categoryActions');
      if (!categoryActions || typeof categoryActions !== 'object') throw new Error('Missing category actions');
      await chrome.storage.sync.set({ categoryActions: { ...categoryActions, ad: 'hide' } });
    });
    await expect(popup.locator(ad)).toHaveText('Hide');
    await expect(panel.locator(ad)).toHaveText('Hide');
    await expect(popup.locator('#includeKeywords')).toHaveValue('Unfinished');
    await popup.locator('#includeKeywords').press('Tab');
    await expect(panel.locator('#includeKeywords')).toHaveValue('unfinished');
    await expect(feed.locator('#post-ad')).toHaveClass(/cleanedin-hidden/);

    // Stop the installed worker, confirming its state independently of the UI.
    const cdp = await context.newCDPSession(popup);
    let versionId = '';
    let state = '';
    cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      for (const version of versions) {
        if (version.scriptURL.startsWith('chrome-extension://' + session.extensionId + '/')) {
          versionId = version.versionId;
          state = version.runningStatus;
        }
      }
    });
    await cdp.send('ServiceWorker.enable');
    await expect.poll(() => state).toBe('running');
    await cdp.send('ServiceWorker.stopWorker', { versionId });
    await expect.poll(() => state).toBe('stopped');

    await feed.evaluate(() => {
      const post = document.createElement('article');
      post.id = 'new-ad';
      post.setAttribute('data-urn', 'urn:li:activity:7777');
      post.setAttribute('data-sponsored-update', 'true');
      post.textContent = 'Sponsored post placeholder';
      document.querySelector('#feed-root')!.append(post);
    });
    await expect(feed.locator('#new-ad')).toHaveClass(/cleanedin-hidden/);
    expect(state).toBe('stopped');

    await panel.locator(ad).click();
    await expect.poll(() => state).toBe('running');
    await expect(feed.locator('#new-ad')).toBeVisible();
    await expect(popup.locator(ad)).toHaveText('Show');
    await expect(feed.locator('#post-video')).toHaveClass(/cleanedin-hidden/);
    expect(await popup.evaluate(() => chrome.storage.sync.get('categoryActions'))).toMatchObject({
      categoryActions: { ad: 'show', video: 'hide' }
    });
    await cdp.detach();
  } finally {
    await session.close();
  }
});
