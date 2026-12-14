import { afterEach, expect, it, vi } from 'vitest';
import { FeedDiagnostics } from '../../src/application/diagnostics';
import { startContent } from '../../src/content';
import { settings } from '../fixtures/baseline/helpers';

afterEach(() => {
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
  document.body.replaceChildren();
});

it('keeps a fixed-size report and publishes only status transitions over a long feed', () => {
  const changed = vi.fn();
  const health = new FeedDiagnostics(changed);
  health.extract('unknown');
  for (let i = 0; i < 100000; i++) {
    health.discover(1);
    health.extract('unknown', 'unknown');
    health.evaluate();
    health.queueDrained(10.25 + (i % 20));
  }
  expect(changed).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(health.report(0)).length).toBeLessThan(300);
  expect(health.report(0)).toMatchObject({
    tracked: 1,
    uncertain: 1,
    unknownStructures: 100001,
    evaluations: 100000,
    queueRuns: 100000,
    maxQueueMs: 29
  });
  health.extract('recognized', 'unknown');
  expect(health.status).toBe('reading');
  health.finishStartup();
  health.release('recognized');
  expect(health.report(0)).toMatchObject({ status: 'no-posts', tracked: 0, uncertain: 0 });
});

it('logs fixed messages even when a settings or panel error contains private content', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const cause = new Error('Private Canary urn:li:activity:30944 keywordcanary');
  history.replaceState(null, '', '/feed/');
  const stop = startContent({
    settings: {
      watchSettings(apply, fail) {
        fail(cause);
        const refresh = async () => apply(settings({ debug: true, hiddenNames: ['Private Canary'] }));
        return { ready: refresh(), refresh, dispose: vi.fn() };
      }
    },
    panel: async () => {
      throw cause;
    }
  });
  try {
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(error.mock.calls).toEqual([['[cleanedin] Could not read settings.']]);
    expect(warn.mock.calls).toEqual([['[cleanedin] Could not mount options panel.']]);
  } finally {
    stop();
  }
});
