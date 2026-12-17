import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

test('capture store previews with the installed controls and a synthetic feed', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    const page = await session.context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    const url = 'https://www.linkedin.com/feed/';
    await page.route(/^https?:/, route => route.request().url() === url
      ? route.fulfill({ contentType: 'text/html', path: 'tests/e2e/fixtures/store.html' })
      : route.abort());
    await page.goto(url);
    const panel = page.locator('#cleanedin-floating-options');
    const controls = panel.frameLocator('iframe');
    const suggested = controls.getByRole('button', { name: 'Hide Suggested', exact: true });
    await expect(suggested).toHaveText('Show');
    await expect(panel).toBeInViewport({ ratio: 1 });
    const badges = page.locator('.cleanedin-badge');
    await expect(badges).toHaveCount(1);
    await expect(badges).toContainText('ads/promoted');
    async function capture(name: string) {
      await expect(page.locator('article:visible').last()).toBeInViewport({ ratio: 1 });
      const png = await page.screenshot({
        path: '.output/store-preview/' + name + '.png', animations: 'disabled', scale: 'css'
      });
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 800]);
    }
    await capture('01-filter-ads');
    await suggested.click();
    await expect(controls.locator('#status')).toHaveText('Saved');
    await expect(badges).toHaveCount(2);
    await badges.first().getByRole('button', { name: 'Show once' }).click();
    await expect(badges).toHaveCount(1);
    await expect(badges).toContainText('suggested');
    await expect(page.locator('[data-sponsored-update]')).toBeVisible();
    await page.mouse.move(0, 0);
    await capture('02-show-once');
  } finally {
    await session.close();
  }
});
