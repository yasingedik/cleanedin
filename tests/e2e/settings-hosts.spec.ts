import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

test('both settings hosts support narrow screens and keyboard edits without leaking fields into the feed', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    const { context, popupUrl } = session;
    await context.route('https://www.linkedin.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><main><article data-urn="urn:li:activity:31">Fixture</article></main>'
      })
    );
    const feed = await context.newPage();
    const viewport = { width: 320, height: 640 };
    await feed.setViewportSize(viewport);
    await feed.goto('https://www.linkedin.com/feed/');
    const host = feed.locator('#cleanedin-floating-options');
    const toggle = host.getByRole('button', { name: 'Open', exact: true });
    await expect(host).toHaveAttribute('data-mount', 'compact');
    await expect(host.locator('iframe')).toBeHidden();
    await toggle.press('Enter');
    const close = host.getByRole('button', { name: 'Close', exact: true });
    await expect(close).toBeFocused();
    await expect(close).toHaveAttribute('aria-expanded', 'true');
    await expect(host).toHaveAttribute('data-cleanedin-popup-height', /^[1-9]/);
    await expect(host).toBeInViewport({ ratio: 1 });
    const frame = host.frameLocator('iframe');
    const popup = await context.newPage();
    await popup.setViewportSize(viewport);
    await popup.goto(popupUrl);
    const video = 'button[data-category="video"]';
    for (const [view, other, value] of [
      [popup, frame, 'First'],
      [frame, popup, 'Second']
    ] as const) {
      const button = view.locator(video);
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      expect(await button.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await view.locator('.popup').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await button.press('Space');
      await expect(other.locator(video)).toHaveAttribute('aria-pressed', 'true');
      expect(await button.evaluate((el) => el === document.activeElement)).toBe(true);
      await button.press('Enter');
      await expect(other.locator(video)).toHaveAttribute('aria-pressed', 'false');
      const section = view.locator('details[data-section-key="keywords"]');
      if (!(await section.evaluate((el) => el.hasAttribute('open')))) await section.locator('summary').press('Enter');
      const keywords = view.locator('#includeKeywords');
      await keywords.fill(value);
      await keywords.press('Tab');
      await expect(other.locator('#includeKeywords')).toHaveValue(value.toLowerCase());
    }
    await frame.locator('#ageAction').press('Space');
    await frame.locator('#maxAgeDays').fill('17');
    await frame.locator('#maxAgeDays').press('Tab');
    await expect(popup.locator('#maxAgeDays')).toHaveValue('17');
    await frame.locator('#importFile').setInputFiles({
      name: 'settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ hiddenNames: ['Fixture Person'] }))
    });
    await expect(popup.locator('#hiddenNames')).toHaveValue('fixture person');
    await expect(feed.locator('textarea, input')).toHaveCount(0);
    await expect(feed.locator('body')).not.toContainText('fixture person');
    await close.press('Space');
    await expect(host.locator('iframe')).toBeHidden();
  } finally {
    await session.close();
  }
});
