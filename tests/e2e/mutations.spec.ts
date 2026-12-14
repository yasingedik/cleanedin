import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

test('a recycled feed node gets a fresh decision and reveal state', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    const card = '<article data-urn="urn:li:activity:2901" data-sponsored-update="true">Fixture</article>';
    await session.context.route('https://www.linkedin.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<main><div data-testid="mainFeed">' + card + '</div></main>'
      })
    );
    const page = await session.context.newPage();
    await page.goto('https://www.linkedin.com/feed/');
    const post = page.locator('main article');
    const reveal = page.getByRole('button', { name: 'Show once' });
    await expect(post).toHaveAttribute('data-cleanedin-post-id', 'urn:li:activity:2901');
    await expect(post).toBeHidden();
    await reveal.click();
    await expect(post).toBeVisible();
    await post.evaluate((node) => node.setAttribute('data-urn', 'urn:li:activity:2902'));
    await expect(post).toHaveAttribute('data-cleanedin-post-id', 'urn:li:activity:2902');
    await expect(post).toBeHidden();
    await expect(reveal).toHaveCount(1);
    await post.evaluate((node) => node.removeAttribute('data-sponsored-update'));
    await expect(post).toBeVisible();
    await expect(reveal).toHaveCount(0);
    await page.locator('main').evaluate(
      (main, html) => {
        main.innerHTML = '<div data-testid="mainFeed">' + html + '</div>';
      },
      card.replace('2901', '2903')
    );
    await expect(post).toHaveAttribute('data-cleanedin-post-id', 'urn:li:activity:2903');
    await expect(post).toBeHidden();
    await expect(reveal).toHaveCount(1);
  } finally {
    await session.close();
  }
});
