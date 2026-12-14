import { DEFAULT_LOCAL_SETTINGS, DEFAULT_SYNC_SETTINGS } from '../settings/schema';
import type { SettingsRepository, SettingsWatch } from '../settings/repository';
import type { FilterSettings } from '../features/linkedin/types';
import { monitorRoutes, routeKey } from './route-monitor';

export interface FeedSession {
  update(settings: FilterSettings): void;
  dispose(): void;
}

interface ContentDependencies {
  settings: Pick<SettingsRepository, 'watchSettings'>;
  supports(url: URL): boolean;
  startFeed(settings: FilterSettings, current: () => boolean): FeedSession;
  resetDiagnostics(): void;
}

export function startContentController(deps: ContentDependencies): () => void {
  let generation = 0;
  let watch: SettingsWatch | undefined;
  let session: FeedSession | undefined;
  let retryTimer: number | undefined;
  let lastSnapshot: FilterSettings = { ...DEFAULT_SYNC_SETTINGS, ...DEFAULT_LOCAL_SETTINGS };

  function leave() {
    ++generation;
    window.clearTimeout(retryTimer);
    retryTimer = undefined;
    watch?.dispose();
    watch = undefined;
    session?.dispose();
    session = undefined;
    deps.resetDiagnostics();
  }

  function refresh() {
    // The watch reports errors and invalidates reads superseded by a change.
    void watch?.refresh().catch(() => undefined);
  }

  function change(url: URL | null) {
    leave();
    if (!url || !deps.supports(url)) return;

    const owner = generation;
    const key = routeKey(url);
    // Check the live location too: the URL can change between fallback ticks.
    const current = () => generation === owner && key === routeKey(window.location);
    const apply = (snapshot: FilterSettings) => {
      if (!current()) return;
      window.clearTimeout(retryTimer);
      lastSnapshot = snapshot;
      if (session) session.update(snapshot);
      else session = deps.startFeed(snapshot, current);
    };

    // Subscribe before reading. Never queue a new route behind a stale read.
    watch = deps.settings.watchSettings(apply, (error) => {
      if (current()) console.error('[cleanedin] Could not read settings', error);
    });
    void watch.ready.catch(() => {
      // Failed reads do not write defaults. Start with the last usable snapshot.
      if (!current() || session) return;
      apply(lastSnapshot);
      retryTimer = window.setTimeout(() => {
        if (current()) refresh();
      }, 1200);
    });
  }

  const stop = monitorRoutes({ change, resume: refresh });
  return () => {
    stop();
    leave();
  };
}
