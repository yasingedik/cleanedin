import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

const fixture = readFileSync('tests/e2e/fixtures/feed.html', 'utf8');

test('production manifest boots off-feed and filters only on the feed, including after reload', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    // Intercept both documents locally. Keep the actual LinkedIn origin so the
    // browser enforces the shipped match patterns and iframe access rules.
    await session.context.route('https://www.linkedin.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: fixture })
    );
    const jobs = await session.context.newPage();
    await jobs.goto('https://www.linkedin.com/jobs/');
    await expect(jobs.locator('html')).toHaveAttribute('data-cleanedin-observed-posts', '0');
    await expect(jobs.locator('#post-ad')).toBeVisible();
    await expect(jobs.locator('#cleanedin-floating-options')).toHaveCount(0);

    const feed = await session.context.newPage();
    await feed.goto('https://www.linkedin.com/feed/');
    const ad = feed.locator('#post-ad');
    const frame = feed.frameLocator('#cleanedin-floating-options iframe');
    for (const reload of [false, true]) {
      if (reload) await feed.reload();
      await expect(ad).toHaveClass(/cleanedin-hidden/);
      await expect(ad).toBeHidden();
      await expect(feed.locator('#post-unknown')).toBeVisible();
      await expect(frame.locator('html')).toHaveAttribute('data-cleanedin-popup-mode', 'embedded');
      await expect(frame.locator('button[data-category="ad"]')).toHaveText('Hide');
    }

    // Use a real settings notification while the non-feed tab contains the
    // same filterable DOM. Only the feed should process these posts.
    await frame.locator('button[data-category="ad"]').click();
    await expect(ad).toBeVisible();
    await expect(jobs.locator('[data-cleanedin-post-id]')).toHaveCount(0);

    // The returning tab must read the settings saved while it was off-feed.
    // navigation.spec.ts also exercises standalone page-world push and replace.
    await jobs.evaluate(() => {
      history.replaceState(null, '', '/feed/');
      history.pushState(null, '', '/jobs/');
      history.back();
    });
    await expect(jobs.locator('#post-ad')).toHaveAttribute('data-cleanedin-post-id', /.+/);
    await expect(jobs.locator('#post-ad')).toBeVisible();
  } finally {
    await session.close();
  }
});
