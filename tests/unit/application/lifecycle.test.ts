import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startContentController } from '../../../src/application/content-controller';
import { monitorRoutes } from '../../../src/application/route-monitor';
import { isFeedRoute } from '../../../src/sites/linkedin/routes';
import type { FilterSettings } from '../../../src/features/linkedin/types';
import { settings } from '../../fixtures/baseline/helpers';

let dispose: (() => void) | undefined;

function navigate(path: string) {
  history.replaceState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/jobs/');
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('route monitor', () => {
  it.each(['/', '/feed', '/feed/?sort=recent', '/feed#top'])('recognizes the home feed at %s', (path) => {
    expect(isFeedRoute(new URL(path, location.href))).toBe(true);
  });

  it.each(['/feedback', '/feeds/', '/jobs/', '/feed/update/urn:li:activity:12/', '/in/feed'])(
    'rejects non-feed path %s',
    (path) => {
      expect(isFeedRoute(new URL(path, location.href))).toBe(false);
    }
  );

  it('polls only while visible, catches up on resume, and never wraps history', () => {
    vi.stubGlobal('navigation', undefined);
    const push = history.pushState;
    const replace = history.replaceState;
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const change = vi.fn();
    const resume = vi.fn();
    dispose = monitorRoutes({ change, resume });
    expect(history.pushState).toBe(push);
    expect(history.replaceState).toBe(replace);
    history.pushState({}, '', '/feed/');
    vi.advanceTimersByTime(1500);
    expect(change).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(vi.getTimerCount()).toBe(0);
    history.replaceState({}, '', '/feedback');
    vi.advanceTimersByTime(5000);
    expect(change).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(change.mock.lastCall?.[0].pathname).toBe('/feedback');
    expect(resume).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('resume'));
    expect(resume).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    dispose();
    navigate('/feed/');
    expect(change).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('coalesces native entry changes, traversal, fragments and repeated restore notifications', () => {
    const navigation = new EventTarget();
    vi.stubGlobal('navigation', navigation);
    const change = vi.fn();
    dispose = monitorRoutes({ change, resume: vi.fn() });
    history.pushState({}, '', '/feed/');
    navigation.dispatchEvent(new Event('currententrychange'));
    expect(change).toHaveBeenCalledTimes(2);
    navigate('/feed/#one');
    window.dispatchEvent(new PageTransitionEvent('pageshow'));
    expect(change).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    expect(change).toHaveBeenLastCalledWith(null);
    expect(vi.getTimerCount()).toBe(0);
    navigate('/feed/?sort=new');
    expect(change).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 2; ++i) window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    expect(change).toHaveBeenCalledTimes(4);
    expect(change.mock.lastCall?.[0].search).toBe('?sort=new');
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    navigate('/feed/');
    expect(change).toHaveBeenCalledTimes(5);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('does not queue behind stale reads or allow old snapshots into a later visit to the same URL', async () => {
  const reads: Array<{ apply: (value: FilterSettings) => void; reject: () => void; close: () => void }> = [];
  const startFeed = vi.fn(() => ({ dispose: vi.fn(), update: vi.fn() }));
  dispose = startContentController({
    supports: isFeedRoute,
    resetDiagnostics: vi.fn(),
    startFeed,
    settings: {
      watchSettings(apply) {
        const close = vi.fn();
        const ready = new Promise<void>((_, reject) => reads.push({ apply, reject, close }));
        return { ready, dispose: close, refresh: vi.fn() };
      }
    }
  });
  expect(reads).toHaveLength(0);
  navigate('/feed/');
  history.replaceState({}, '', '/jobs/');
  reads[0].apply(settings());
  expect(startFeed).not.toHaveBeenCalled();
  window.dispatchEvent(new PopStateEvent('popstate'));
  expect(reads[0].close).toHaveBeenCalledOnce();
  navigate('/feed/');
  reads[0].reject();
  await Promise.resolve();
  expect(startFeed).not.toHaveBeenCalled();
  reads[1].apply(settings({ enabled: false }));
  expect(startFeed).toHaveBeenCalledOnce();
  const session = startFeed.mock.results[0].value;
  reads[0].apply(settings());
  expect(session.update).not.toHaveBeenCalled();
  reads[1].apply(settings());
  expect(session.update).toHaveBeenCalledOnce();
  navigate('/messaging/');
  expect(session.dispose).toHaveBeenCalledOnce();
  expect(reads[1].close).toHaveBeenCalledOnce();
});
