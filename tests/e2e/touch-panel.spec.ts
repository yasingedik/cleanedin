import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

// Shared touch interaction regression. This is not Safari or captured mobile markup.
test('touch controls stay compact across rotation, resume and tablet sizes', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false, hasTouch: true });
  try {
    const { context } = session;
    context.setDefaultTimeout(10000);
    const body = readFileSync('tests/e2e/fixtures/feed.html', 'utf8');
    await context.route('https://www.linkedin.com/**', (route) => route.fulfill({ contentType: 'text/html', body }));
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('https://www.linkedin.com/feed/');
    const host = page.locator('#cleanedin-floating-options');
    const frame = host.frameLocator('iframe');
    const open = host.getByRole('button', { name: 'Open', exact: true });
    const close = host.getByRole('button', { name: 'Close', exact: true });
    const reveal = page.getByRole('button', { name: 'Show once' });
    const video = frame.locator('button[data-category="video"]');
    await expect(page.locator('#post-ad')).toBeHidden();
    await expect(reveal).toBeVisible();
    expect(await reveal.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    await reveal.tap();
    await expect(page.locator('#post-ad')).toBeVisible();
    await open.tap();
    await expect(host).toHaveAttribute('data-cleanedin-popup-height', /^[1-9]/);
    // Let the cross-origin frame present its resized, scrolled surface
    // before sending a physical tap. Hit testing must still succeed.
    await video.evaluate(async (el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    });
    await expect(video).toBeInViewport({ ratio: 1 });
    page.on('console', message => {
      if (message.text().startsWith('Touch target:')) console.log(message.text());
    });
    await video.evaluate(el => {
      for (const type of ['touchstart', 'click']) {
        document.addEventListener(type, event => {
          const target = event.target as HTMLElement;
          console.log('Touch target:', type, target.tagName, target.dataset.category, el.getBoundingClientRect().top, window.scrollY);
        }, { capture: true, once: true });
      }
    });
    await video.tap();
    await expect(video).toHaveText('Hide');
    await expect(frame.locator('button[data-category="celebrated"]')).toHaveText('Show');
    await expect(page.locator('#post-video')).toBeHidden();
    for (const [width, height] of [
      [844, 390],
      [820, 1180],
      [1180, 820],
      [390, 844]
    ]) {
      await page.setViewportSize({ width, height });
      await expect(host).toHaveAttribute('data-mount', 'compact');
      await expect(host).toBeInViewport({ ratio: 1 });
      await expect(host.locator('.cleanedin-floating-options__resize-handle')).toBeHidden();
      await expect(close).toBeVisible();
      await expect(video).toHaveText('Hide');
    }
    await close.tap();
    await page.evaluate(() => document.dispatchEvent(new Event('resume')));
    await expect(host).toHaveCount(1);
    await expect(page.locator('#post-ad')).toBeVisible();
    await page.reload();
    await expect(page.locator('#post-video')).toBeHidden();
    await open.tap();
    await expect(video).toHaveText('Hide');
    await close.tap();
    // Exercise the standalone extension document for file interactions.
    // Keep the feed open to independently verify both writes.
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 390, height: 844 });
    await popup.goto(session.popupUrl);
    const popupVideo = popup.locator('button[data-category="video"]');
    await expect(popupVideo).toHaveText('Hide');
    await popup.locator('details[data-section-key="data"] summary').tap();
    const [file] = await Promise.all([popup.waitForEvent('download'), popup.locator('#exportBtn').tap()]);
    expect(file.suggestedFilename()).toBe('cleanedin-settings.json');
    const buffer = readFileSync(await file.path());
    expect(JSON.parse(buffer.toString()).categoryActions.video).toBe('hide');
    await popupVideo.tap();
    await expect(page.locator('#post-video')).toBeVisible();
    const [picker] = await Promise.all([popup.waitForEvent('filechooser'), popup.locator('#importBtn').tap()]);
    await picker.setFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer });
    await expect(page.locator('#post-video')).toBeHidden();
    await popup.close();
    await expect(open).toBeVisible();
  } finally {
    await session.close();
  }
});
