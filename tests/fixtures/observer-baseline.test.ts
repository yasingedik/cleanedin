import { afterEach, expect, it, vi } from 'vitest';
import { FeedObserver } from '../../src/content/observer';
import { PostEffects } from '../../src/ui/post-effects';
import { element, evaluate as evaluatePost, features, settings } from './baseline/helpers';

const effects = new PostEffects(features);

afterEach(() => {
  document.body.innerHTML = '';
  effects.dispose();
  vi.useRealTimers();
});

it('updates an existing card for independent text, attribute and child changes (#29)', async () => {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<main><article data-urn="urn:li:activity:7001"><p>Plain fixture</p></article></main>';
  const config = settings({
    excludeKeywordsAction: 'hide',
    excludeKeywords: ['blocked']
  });
  let evaluations = 0;
  const observer = new FeedObserver({
    getRoot: () => element('main'),
    onPosts: (roots) => {
      for (const root of roots) {
        evaluations += 1;
        const post = features(root);
        effects.render(post, evaluatePost(post, config), config);
      }
    }
  });
  try {
    observer.start();
    await vi.advanceTimersByTimeAsync(160);
    const initial = evaluations;
    expect(initial).toBeGreaterThan(0);
    const root = element('article');
    element('p').firstChild!.textContent = 'Blocked fixture';
    await vi.advanceTimersByTimeAsync(160);
    expect(evaluations).toBe(initial + 1);
    expect(root.classList.contains('cleanedin-hidden')).toBe(true);
    element('p').textContent = 'Plain again';
    await vi.advanceTimersByTimeAsync(160);
    expect(root.classList.contains('cleanedin-hidden')).toBe(false);
    root.setAttribute('data-sponsored-update', 'true');
    await vi.advanceTimersByTimeAsync(160);
    expect(root.classList.contains('cleanedin-hidden')).toBe(true);
    root.removeAttribute('data-sponsored-update');
    await vi.advanceTimersByTimeAsync(160);
    expect(root.classList.contains('cleanedin-hidden')).toBe(false);
    config.categoryActions.video = 'hide';
    root.append(document.createElement('video'));
    await vi.advanceTimersByTimeAsync(160);
    expect(root.classList.contains('cleanedin-hidden')).toBe(true);
    element('video').remove();
    await vi.advanceTimersByTimeAsync(160);
    expect(root.classList.contains('cleanedin-hidden')).toBe(false);
    expect(evaluations).toBe(initial + 6);
  } finally {
    observer.stop();
  }
});

it('settles after mixed UI and feed mutations and releases removed cards without another render', async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<main><article data-urn="urn:li:activity:7010" data-sponsored-update="true"></article></main>';
  const config = settings();
  const batches: HTMLElement[][] = [];
  const observer = new FeedObserver({
    getRoot: () => document.querySelector('main'),
    onRemoval: (node) => effects.releaseSubtree(node),
    onPosts: (roots) => {
      batches.push(roots);
      for (const root of roots) {
        const post = features(root);
        effects.render(post, evaluatePost(post, config), config);
      }
    }
  });
  try {
    observer.start();
    await vi.advanceTimersByTimeAsync(320);
    const first = element('article');
    expect(batches).toEqual([[first]]);
    const badge = element('.cleanedin-badge');
    const second = document.createElement('article');
    second.dataset.urn = 'urn:li:activity:7011';
    second.dataset.sponsoredUpdate = 'true';
    // Even a post-like node inside owned UI should not enter the queue.
    badge.append(second.cloneNode(true));
    element('main').append(second);
    await vi.advanceTimersByTimeAsync(400);
    expect(batches).toEqual([[first], [second]]);
    expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(2);

    first.remove();
    await vi.advanceTimersByTimeAsync(160);
    expect(badge.isConnected).toBe(false);
    expect(first.hasAttribute('data-cleanedin-post-id')).toBe(false);
    expect(first.classList.contains('cleanedin-hidden')).toBe(false);
    expect([...effects.roots()]).toEqual([second]);

    const feed = element('main');
    feed.remove();
    await vi.advanceTimersByTimeAsync(160);
    expect(feed.querySelector('.cleanedin-badge')).toBeNull();
    expect(second.classList.contains('cleanedin-hidden')).toBe(false);
    expect([...effects.roots()]).toEqual([]);
    expect(batches).toHaveLength(2);
  } finally {
    observer.stop();
  }
});
