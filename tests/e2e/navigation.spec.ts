import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

const fixture = readFileSync('tests/e2e/fixtures/feed.html', 'utf8');

test('page-world history, traversal and restoration activate exactly one feed session', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    await session.context.route('https://www.linkedin.com/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: fixture })
    );
    const page = await session.context.newPage();
    await page.goto('https://www.linkedin.com/jobs/');
    const html = page.locator('html');
    const ad = page.locator('#post-ad');
    const panel = page.locator('#cleanedin-floating-options');
    const badges = page.locator('.cleanedin-badge');

    async function offFeed() {
      await expect(html).toHaveAttribute('data-cleanedin-observed-posts', '0');
      await expect(panel).toHaveCount(0);
      await expect(badges).toHaveCount(0);
      await expect(page.locator('[data-cleanedin-post-id]')).toHaveCount(0);
      await expect(ad).toBeVisible();
    }

    async function onFeed(posts: number, ads: number) {
      await expect(ad).toBeHidden();
      await expect(panel).toHaveCount(1);
      await expect(badges).toHaveCount(ads);
      await expect(html).toHaveAttribute('data-cleanedin-observed-posts', String(posts));
    }

    await offFeed();
    // Playwright executes these calls in LinkedIn's main world. No DOM
    // mutation, synthetic popstate, custom event or extension API signals them.
    await page.evaluate(() => history.pushState({}, '', '/feed?sort=recent'));
    await onFeed(3, 1);
    await badges.getByRole('button', { name: 'Show once' }).press('Enter');
    await expect(ad).toBeVisible();
    await page.evaluate(() => history.replaceState({}, '', '/feedback'));
    await offFeed();
    await page.evaluate(() => {
      document
        .querySelector('#feed-root')!
        .insertAdjacentHTML(
          'beforeend',
          '<article id="extra" data-sponsored-update="true" data-urn="urn:li:activity:2801">Extra ad</article>'
        );
    });
    // Do not signal navigation while adding the off-feed card. A leaked
    // observer would hide it after its 80 ms debounce.
    await page.waitForTimeout(200);
    await expect(page.locator('#extra')).toBeVisible();
    await offFeed();
    await page.evaluate(() => history.replaceState({}, '', '/feed/'));
    await onFeed(4, 2);
    await page.evaluate(() => history.back());
    await expect(page).toHaveURL('https://www.linkedin.com/jobs/');
    await offFeed();
    await page.evaluate(() => history.forward());
    await expect(page).toHaveURL('https://www.linkedin.com/feed/');
    await onFeed(4, 2);

    await page.evaluate(() => {
      history.pushState({}, '', '/jobs/');
      history.replaceState({}, '', '/feed/?sort=old');
      history.replaceState({}, '', '/messaging/');
    });
    await offFeed();
    await page.evaluate(() => history.replaceState({}, '', '/feed/'));
    await onFeed(4, 2);

    // Exercise the persisted event path deterministically, even on CI hosts
    // where Chromium chooses not to cache documents under automation.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await offFeed();
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await onFeed(4, 2);
    await page.evaluate(() => {
      document
        .querySelector('#feed-root')!
        .insertAdjacentHTML(
          'beforeend',
          '<article data-sponsored-update="true" data-urn="urn:li:activity:2802">Another ad</article>'
        );
    });
    await onFeed(5, 3);

    // A real document round trip must work whether restored or reloaded.
    await page.goto('https://www.linkedin.com/jobs/');
    await offFeed();
    await page.goBack();
    await expect(page).toHaveURL('https://www.linkedin.com/feed/');
    const count = await page.locator('#feed-root > article').count();
    expect([3, 5]).toContain(count);
    await onFeed(count, count - 2);
  } finally {
    await session.close();
  }
});
