import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launchExtensionSession } from './helpers/extension';

test('a virtual feed releases removed posts, reclassifies recycled cards and cleans up on navigation', async () => {
  const session = await launchExtensionSession({ allowLocalhost: false });
  try {
    const page = await session.context.newPage();
    await page.route('https://www.linkedin.com/**', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><style>article{height:64px}</style><main data-testid="mainFeed"></main>'
    }));
    await page.goto('https://www.linkedin.com/feed/');
    const cdp = await session.context.newCDPSession(page);
    const samples: { posts: number; usedSize: number; nodes: number; jsEventListeners: number }[] = [];
    async function sample(posts: number) {
      await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
      samples.push({ posts, usedSize, nodes, jsEventListeners });
    }
    const width = 100;
    const rounds = 24;
    const started = Date.now();
    for (let round = 0; round < rounds; round++) {
      await page.evaluate(({ round, width }) => {
        const feed = document.querySelector('main')!;
        const previous = [...feed.querySelectorAll('article')];
        for (let i = 0; i < width; i++) {
          const old = previous[i];
          const card = old && i % 2 ? old : document.createElement('article');
          const id = 100000 + round * width + i;
          card.dataset.urn = 'urn:li:activity:' + id;
          card.dataset.sponsoredUpdate = String((i + round) % 4 === 0);
          card.textContent = 'Synthetic update ' + id;
          if (!old) feed.append(card);
          else if (old !== card) old.replaceWith(card);
        }
        scrollTo(0, round % 2 ? document.body.scrollHeight : 0);
      }, { round, width });
      await page.waitForFunction((count) => {
        const cards = [...document.querySelectorAll<HTMLElement>('main article')];
        return cards.length === count && cards.every(({ dataset, classList }) =>
          dataset.cleanedinPostId === dataset.urn &&
          classList.contains('cleanedin-hidden') === (dataset.sponsoredUpdate === 'true')
        );
      }, width, { timeout: 5000 });
      await expect(page.locator('.cleanedin-badge')).toHaveCount(width / 4);
      if (round === 0 || (round + 1) % 6 === 0) await sample((round + 1) * width);
    }
    const elapsedMs = Date.now() - started;
    const ready = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download report' }).click();
    const stream = await (await ready).createReadStream();
    let json = '';
    for await (const data of stream) json += data.toString();
    const report = JSON.parse(json);
    expect(report).toMatchObject({ tracked: width, hidden: width / 4, uncertain: 0 });
    expect(report.extracted).toBeGreaterThanOrEqual(rounds * width);
    await page.evaluate(() => history.pushState({}, '', '/jobs/'));
    await expect(page.locator('.cleanedin-badge, .cleanedin-hidden, [data-cleanedin-post-id], #cleanedin-floating-options')).toHaveCount(0);
    await sample(0);
    await cdp.detach();
    mkdirSync('.ai/reports', { recursive: true });
    const results = { browser: session.context.browser()?.version(), rounds, width, elapsedMs, samples, report };
    writeFileSync('.ai/reports/long-scroll.json', JSON.stringify(results, null, 2) + '\n');
    console.log('Synthetic scroll', JSON.stringify(results));
    // Compare equally populated windows after warm-up. Heap samples are
    // observational; retain a generous hard ceiling for stale DOM/listeners.
    const warm = samples[1];
    const last = samples[samples.length - 2];
    expect(last.nodes).toBeLessThan(warm.nodes + width * 3);
    expect(last.jsEventListeners).toBeLessThan(warm.jsEventListeners + width);
  } finally {
    await session.close();
  }
});
