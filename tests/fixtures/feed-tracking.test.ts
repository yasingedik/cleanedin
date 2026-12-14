import { afterEach, expect, it, vi } from 'vitest';
import { startContent } from '../../src/content';
import * as extractor from '../../src/content/extractor';
import { FeedObserver } from '../../src/content/observer';
import { BATCH_SIZE, QUEUE_LIMIT } from '../../src/application/scheduler';
import { element, settings } from './baseline/helpers';

const ad = '<article data-urn="urn:li:activity:2901" data-sponsored-update="true">Fixture</article>';
const tick = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
let stop: (() => void) | undefined;

function start(html: string, config = settings()) {
  vi.useFakeTimers();
  history.replaceState(null, '', '/feed/');
  document.body.innerHTML = html;
  let update!: () => Promise<void>;
  stop = startContent({
    settings: {
      watchSettings(apply) {
        update = async () => apply({ ...config });
        return { ready: update(), refresh: update, dispose: vi.fn() };
      }
    }
  });
  return update;
}

afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
});

it('recycles a revealed card, releases moved cards and follows a replaced feed', async () => {
  const update = start('<aside></aside><main><div data-testid="mainFeed">' + ad + '</div></main>');
  await tick();
  const root = element('article');
  const original = root.dataset.cleanedinPostId;
  element('.cleanedin-badge button').click();
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
  root.dataset.urn = 'urn:li:activity:2902';
  await tick();
  expect(root.dataset.cleanedinPostId).not.toBe(original);
  expect(root.classList.contains('cleanedin-hidden')).toBe(true);
  root.removeAttribute('data-sponsored-update');
  await tick();
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
  root.dataset.sponsoredUpdate = 'true';
  await tick();
  element('aside').append(root);
  await tick();
  await update();
  await tick();
  expect(root.dataset.cleanedinPostId).toBeUndefined();
  expect(document.querySelector('.cleanedin-badge')).toBeNull();
  element('[data-testid]').append(root);
  await tick();
  expect(root.classList.contains('cleanedin-hidden')).toBe(true);
  element('main').innerHTML = '<div data-testid="mainFeed">' + ad.replace('2901', '2903') + '</div>';
  await tick();
  expect(root.dataset.cleanedinPostId).toBeUndefined();
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
  expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(1);
  expect(element('main article').classList.contains('cleanedin-hidden')).toBe(true);
});

it('leaves body fallback for a late feed and never hides a container spanning cards', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  start('<aside></aside>');
  await tick(7000);
  expect(window.__cleanedin_root_mode).toBe('body-fallback');
  document.body.insertAdjacentHTML(
    'beforeend',
    '<main><div data-testid="mainFeed"><div data-urn="urn:li:activity:2900" data-sponsored-update="true">' +
      ad +
      ad +
      '</div></div></main>'
  );
  await tick();
  expect(window.__cleanedin_root_mode).toBe('feed-root');
  expect(document.querySelectorAll('article.cleanedin-hidden')).toHaveLength(2);
  expect(document.querySelector('div.cleanedin-hidden')).toBeNull();
  const card = element('article');
  card.setAttribute('role', 'feed');
  await tick();
  expect(card.dataset.cleanedinPostId).toBeUndefined();
  expect(card.classList.contains('cleanedin-hidden')).toBe(false);
  element('aside').innerHTML = ad;
  await tick();
  expect(document.querySelector('aside .cleanedin-hidden')).toBeNull();
});

it.each([true, false])('uses cached time on settings and age checks (suspended: %s)', async (suspended) => {
  const reads = vi.spyOn(extractor, 'extractPostFeatures');
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const config = settings({ ageFilter: { maxAgeDays: 1, action: 'hide' } });
  const update = start(
    '<main><article data-urn="urn:li:activity:2904"><header><time>1d</time></header><p>Original</p></article></main>',
    config
  );
  await tick();
  const root = element('article');
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
  if (suspended) {
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
  }
  await tick(120000);
  if (suspended) {
    expect(root.classList.contains('cleanedin-hidden')).toBe(false);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await tick();
  }
  expect(root.classList.contains('cleanedin-hidden')).toBe(true);
  config.enabled = false;
  await update();
  await tick();
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
  config.enabled = true;
  await update();
  await tick();
  expect(root.classList.contains('cleanedin-hidden')).toBe(true);
  expect(reads).toHaveBeenCalledTimes(1);
  element('p').textContent = 'Edited';
  await tick();
  expect(reads).toHaveBeenCalledTimes(2);
  expect(root.classList.contains('cleanedin-hidden')).toBe(true);
  element('time').textContent = '1h';
  await tick();
  expect(root.classList.contains('cleanedin-hidden')).toBe(false);
});

it('coalesces text storms, yields on overflow and cancels outstanding work', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main>' + ad.repeat(QUEUE_LIMIT + 21) + '</main>';
  const cards = Array.from(document.querySelectorAll('article'));
  const getRoot = vi.fn(() => element('main'));
  const batches: HTMLElement[][] = [];
  const observer = new FeedObserver({ getRoot, onPosts: (roots) => batches.push(roots) });
  stop = () => observer.stop();
  observer.start();
  await tick(80);
  expect(batches.flat()).toHaveLength(BATCH_SIZE);
  await tick();
  expect(batches.flat()).toEqual(cards);
  batches.length = 0;
  for (let i = 0; i < 1000; i++) cards[i % 3].firstChild!.textContent = String(i);
  await tick();
  expect(batches).toEqual([cards.slice(0, 3)]);
  batches.length = 0;
  for (const card of cards.slice(0, QUEUE_LIMIT)) card.removeAttribute('data-sponsored-update');
  await tick(1);
  expect(observer.pendingCount).toBe(QUEUE_LIMIT);
  for (const card of cards.slice(QUEUE_LIMIT)) card.removeAttribute('data-sponsored-update');
  await tick(1);
  expect(observer.pendingCount).toBe(0);
  await tick();
  expect(batches.flat()).toEqual(cards);
  expect(Math.max(...batches.map((batch) => batch.length))).toBeLessThanOrEqual(BATCH_SIZE);
  expect(getRoot).toHaveBeenCalledTimes(1);
  batches.length = 0;
  for (const card of cards) card.dataset.sponsoredUpdate = 'true';
  await tick(80);
  observer.stop();
  await tick();
  expect(batches.flat()).toHaveLength(BATCH_SIZE);
});

it('revalidates previously hidden cards that lose all markers during overflow', async () => {
  const card = '<div data-urn="urn:li:activity:2908" data-sponsored-update="true">Fixture</div>';
  start('<main>' + card.repeat(QUEUE_LIMIT + 1) + '</main>');
  await tick(500);
  const hidden = document.querySelectorAll('.cleanedin-hidden');
  expect(hidden).toHaveLength(QUEUE_LIMIT + 1);
  for (const node of hidden) node.removeAttribute('data-urn');
  await tick(500);
  expect(document.querySelectorAll('.cleanedin-hidden, .cleanedin-badge, [data-cleanedin-post-id]')).toHaveLength(0);
});
