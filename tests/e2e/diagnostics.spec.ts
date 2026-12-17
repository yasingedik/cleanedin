import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

test('the in-feed report contains only status, counts and timing before and after Show once', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    const popup = await session.context.newPage();
    await popup.goto(session.popupUrl);
    await expect(popup.locator('#enabled')).toBeChecked();
    await popup.evaluate(() =>
      chrome.storage.local.set({
        hiddenNames: ['Private Canary'],
        excludeKeywords: ['keywordcanary'],
        excludeKeywordsAction: 'hide',
        debug: true
      })
    );
    const page = await session.context.newPage();
    await session.context.route('https://www.linkedin.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body:
          '<main><article data-urn="urn:li:activity:30012345" data-sponsored-update="true">FeedCanary KeywordCanary <a href="#sample">Open post</a></article>' +
          '<div data-update-id="TrackingCanary"><header>Promoted</header> Unfamiliar</div></main>'
      })
    );
    await page.goto('https://www.linkedin.com/feed/?tracking=RouteCanary');
    const panel = page.locator('#cleanedin-floating-options');
    await expect(panel.getByRole('status')).toContainText('limited');
    await expect(page.locator('main article')).toHaveClass(/cleanedin-hidden/);
    await expect(page.locator('main [data-update-id]')).toBeVisible();

    async function downloadReport() {
      const ready = page.waitForEvent('download');
      await panel.getByRole('button', { name: 'Download report' }).click();
      const file = await ready;
      expect(file.suggestedFilename()).toBe('cleanedin-diagnostics.json');
      const stream = await file.createReadStream();
      let json = '';
      for await (const chunk of stream) json += chunk.toString();
      expect(json).not.toMatch(/canary|30012345|urn:li:|linkedin|promoted|private|keyword/i);
      return JSON.parse(json);
    }

    const report = await downloadReport();
    expect(report).toEqual({
      version: 1,
      status: 'limited',
      discovered: 2,
      extracted: 2,
      evaluations: 2,
      unknownStructures: 1,
      fallbacks: 0,
      queueRuns: 1,
      maxQueueMs: expect.any(Number),
      tracked: 2,
      uncertain: 1,
      hidden: 1
    });
    const badge = page.locator('.cleanedin-badge');
    const reveal = badge.getByRole('button', { name: 'Show once' });
    await expect(reveal).toHaveAccessibleDescription('Post hidden: ads/promoted');
    await badge.locator('summary').press('Enter');
    await expect(badge.locator('li')).toHaveText(['Category: ads/promoted', 'Excluded keyword found']);
    await expect(badge).not.toContainText(/canary/i);
    await popup.evaluate(() => chrome.storage.local.set({ debug: false }));
    await expect(badge.locator('details')).toHaveCount(0);
    await expect(reveal).toBeFocused();
    const afterDebug = await downloadReport();
    expect(afterDebug).toMatchObject({ tracked: 2, hidden: 1, extracted: 2, evaluations: 4 });
    await reveal.press('Enter');
    await expect(page.getByRole('link', { name: 'Open post' })).toBeFocused();
    await expect(page.locator('main article')).toBeVisible();
    expect(await downloadReport()).toEqual({ ...afterDebug, hidden: 0 });
    await page.locator('main [data-update-id]').evaluate((node) => node.remove());
    await expect(panel.getByRole('status')).toHaveText('Feed detected');
  } finally {
    await session.close();
  }
});
