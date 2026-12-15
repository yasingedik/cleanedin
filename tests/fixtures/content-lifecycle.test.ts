import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startContent } from '../../src/content';
import type { PanelOptions } from '../../src/content/panel';
import { element, settings } from './baseline/helpers';

let stop: () => void;
const panel: PanelOptions = {
  popupUrl: 'about:blank',
  preferences: { getItem: () => null, setItem: vi.fn() }
};

function visit(path: string) {
  history.replaceState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function boot(loadPanel: () => Promise<PanelOptions>, showInFeedOptionsPanel = true) {
  const watchSettings = vi.fn((apply: (snapshot: ReturnType<typeof settings>) => void) => {
    const refresh = async () => apply(settings({ showInFeedOptionsPanel }));
    return { ready: refresh(), refresh, dispose: vi.fn() };
  });
  stop = startContent({ settings: { watchSettings }, panel: loadPanel });
  return watchSettings;
}

beforeEach(() => {
  vi.useFakeTimers();
  history.replaceState(null, '', '/jobs/');
  document.body.innerHTML =
    '<main><article data-urn="urn:li:activity:28" data-sponsored-update="true">Ad</article></main>';
});

afterEach(() => {
  stop?.();
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it('ignores a delayed panel after reentry and aborts a drag and queued observer work on exit', async () => {
  let resolveOld!: (value: PanelOptions) => void;
  const pending = new Promise<PanelOptions>((resolve) => {
    resolveOld = resolve;
  });
  const loadPanel = vi.fn().mockReturnValueOnce(pending).mockResolvedValue(panel);
  const watches = boot(loadPanel);
  visit('/feed/');
  visit('/feedback');
  visit('/feed/');
  await vi.advanceTimersByTimeAsync(200);
  expect(watches).toHaveBeenCalledTimes(2);
  expect(window.__cleanedin_observed_posts).toBe(1);
  expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(1);
  const staleRead = vi.fn();
  resolveOld({ ...panel, preferences: { ...panel.preferences, getItem: staleRead } });
  await vi.advanceTimersByTimeAsync(0);
  expect(staleRead).not.toHaveBeenCalled();

  const header = element('.cleanedin-floating-options__header');
  header.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
  expect(panel.preferences.setItem).toHaveBeenCalledOnce();
  element('main').insertAdjacentHTML(
    'beforeend',
    '<article data-urn="urn:li:activity:29" data-sponsored-update="true">Second</article>'
  );
  await vi.advanceTimersByTimeAsync(1);
  visit('/jobs/');
  window.dispatchEvent(new MouseEvent('pointerup'));
  await vi.advanceTimersByTimeAsync(7000);
  expect(panel.preferences.setItem).toHaveBeenCalledOnce();
  expect(document.querySelector('.cleanedin-badge, .cleanedin-hidden, #cleanedin-floating-options')).toBeNull();
  expect(window.__cleanedin_observed_posts).toBe(0);
  expect(window.__cleanedin_root_mode).toBeUndefined();
  stop();
  expect(vi.getTimerCount()).toBe(0);
});

it('keeps the same session on resume and recreates it once on persisted restore', async () => {
  const watches = boot(async () => panel);
  visit('/feed');
  await vi.advanceTimersByTimeAsync(150);
  element('.cleanedin-badge button').click();
  const originalPanel = element('#cleanedin-floating-options');
  document.dispatchEvent(new Event('resume'));
  visit('/feed#top');
  await vi.advanceTimersByTimeAsync(600);
  expect(watches).toHaveBeenCalledOnce();
  expect(element('#cleanedin-floating-options')).toBe(originalPanel);
  expect(element('article').classList.contains('cleanedin-hidden')).toBe(false);

  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  expect(originalPanel.isConnected).toBe(false);
  expect(watches.mock.results[0].value.dispose).toHaveBeenCalledOnce();
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await vi.advanceTimersByTimeAsync(600);
  expect(watches).toHaveBeenCalledTimes(2);
  expect(document.querySelectorAll('#cleanedin-floating-options')).toHaveLength(1);
  expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(1);
  expect(element('article').classList.contains('cleanedin-hidden')).toBe(true);
  expect(window.__cleanedin_observed_posts).toBe(1);
});

it.each(['disabled', 'throws', 'rejects'])('filters new posts when panel %s', async (mode) => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const load = vi.fn((): Promise<PanelOptions> => {
      if (mode === 'throws') throw new Error('Access denied');
      return Promise.reject(new Error('Storage unavailable'));
    });
    boot(load, mode !== 'disabled');
    visit('/feed/');
    await vi.advanceTimersByTimeAsync(200);
    expect(load).toHaveBeenCalledTimes(mode === 'disabled' ? 0 : 1);
    expect(document.querySelector('#cleanedin-floating-options')).toBeNull();
    expect(document.querySelectorAll('.cleanedin-hidden')).toHaveLength(1);
    element('main').insertAdjacentHTML(
      'beforeend',
      '<article data-urn="urn:li:activity:29" data-sponsored-update="true">Second</article>'
    );
    await vi.advanceTimersByTimeAsync(300);
    expect(document.querySelectorAll('.cleanedin-badge')).toHaveLength(2);
  } finally {
    warn.mockRestore();
  }
});
