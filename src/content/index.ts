import { decidePostVisibility } from '../features/linkedin/decision';
import { extractPostObservations } from '../sites/linkedin/extractor';
import { extractPostFeatures } from './extractor';
import {
  type PostTarget,
  findNearestPostTarget,
  findActionClusterSeedRoots,
  selectTopTargets,
  collectVisiblePostRoots,
  isExactLinkedInFeedUrl,
  getPostRootSelectorCounts,
  isSupportedFeedPath,
  resolveFeedRoot,
  watchFeedRootAvailability,
  watchRouteChanges
} from '../sites/linkedin/feed-root';
import { FeedObserver } from './observer';
import { PostEffects } from '../ui/post-effects';
import { ensureFloatingOptionsPanel, type PanelOptions, removeFloatingOptionsPanel } from './panel';
import { DEFAULT_LOCAL_SETTINGS, DEFAULT_SYNC_SETTINGS } from '../settings/schema';
import type { SettingsRepository, SettingsWatch } from '../settings/repository';
import type { FilterSettings } from '../shared/types';

interface ContentOptions {
  settings: Pick<SettingsRepository, 'watchSettings'>;
  panel(): Promise<PanelOptions>;
}

function createPostEffects() {
  return new PostEffects((root) => {
    const target = resolvePostTargetForRoot(root);
    return extractPostObservations(target.renderRoot, target.featureRoot);
  });
}

let effects = createPostEffects();
let observedPostsCount = 0;
let useBodyRootFallback = false;

let observer: FeedObserver | null = null;
let stopRouteWatcher: (() => void) | null = null;
let settingsWatch: SettingsWatch | null = null;
let stopRootAvailabilityWatcher: (() => void) | null = null;
let noPostsFallbackTimer: number | null = null;
let bodyFallbackSeedTimer: number | null = null;
let startupSettingsSyncTimer: number | null = null;
let activationSequence: Promise<void> = Promise.resolve();

let activeSettings: FilterSettings = {
  ...DEFAULT_SYNC_SETTINGS,
  ...DEFAULT_LOCAL_SETTINGS
};

function debugLog(...args: unknown[]): void {
  if (activeSettings.debug) {
    console.debug('[cleanedin]', ...args);
  }
}

function syncFloatingOptionsPanelVisibility(options: ContentOptions): void {
  if (isExactLinkedInFeedUrl() && activeSettings.showInFeedOptionsPanel) {
    void options
      .panel()
      .then((panel) => {
        if (isExactLinkedInFeedUrl() && activeSettings.showInFeedOptionsPanel) {
          ensureFloatingOptionsPanel(panel);
        }
      })
      .catch((error) => console.warn('[cleanedin] Could not mount options panel', error));
    return;
  }

  removeFloatingOptionsPanel();
}

function resolvePostTargetForRoot(root: HTMLElement): PostTarget {
  const nearest = findNearestPostTarget(root);
  if (nearest) {
    return nearest;
  }

  return {
    renderRoot: root,
    featureRoot: root,
    source: 'fallback'
  };
}

function evaluatePostTarget(target: PostTarget): void {
  const root = target.renderRoot;
  if (!root.isConnected) {
    effects.release(root);
    return;
  }

  const nowMs = Date.now();
  const post = extractPostFeatures(target.renderRoot, target.featureRoot, nowMs);
  const { facts, identity, classification } = post;

  const decision = decidePostVisibility(facts, activeSettings, nowMs);
  const diagnostics = activeSettings.debug
    ? {
        'data-cleanedin-labels': facts.labels.join(','),
        'data-cleanedin-confidence': classification.confidence,
        'data-cleanedin-decision': decision.hide ? 'hide' : 'show',
        'data-cleanedin-reasons': decision.reasons.map((reason) => reason.kind).join(','),
        'data-cleanedin-connection-level': facts.connectionLevel ?? '',
        'data-cleanedin-profile-type': facts.profileType ?? '',
        'data-cleanedin-post-id-source': identity.source,
        'data-cleanedin-feature-root': post.featureView,
        ...(facts.publishedAtMs === null
          ? {}
          : {
              'data-cleanedin-age-days': ((nowMs - facts.publishedAtMs) / 86_400_000).toFixed(2)
            })
      }
    : undefined;
  effects.render(post, decision, activeSettings, diagnostics);
}

function updateObservedPostsDiagnostics(newRootsCount: number): void {
  observedPostsCount += newRootsCount;
  window.__cleanedin_observed_posts = observedPostsCount;
  document.documentElement?.setAttribute('data-cleanedin-observed-posts', String(observedPostsCount));
}

function processObservedRoots(roots: HTMLElement[]): void {
  const targets = roots.map((root) => resolvePostTargetForRoot(root));
  const topTargets = selectTopTargets(targets);
  updateObservedPostsDiagnostics(topTargets.length);
  for (const target of topTargets) {
    evaluatePostTarget(target);
  }
}

function reevaluateAllTrackedPosts(): void {
  const roots = new Set([...effects.roots(), ...collectVisiblePostRoots(resolveObserverRoot())]);
  const targets = selectTopTargets([...roots].filter((root) => root.isConnected).map(resolvePostTargetForRoot));
  const retained = new Set(targets.map((target) => target.renderRoot));
  for (const root of effects.roots()) {
    if (!retained.has(root)) effects.release(root);
  }
  for (const target of targets) evaluatePostTarget(target);
}

function resolveObserverRoot(): HTMLElement | null {
  if (useBodyRootFallback) {
    return document.body;
  }

  return resolveFeedRoot(document);
}

function setRootModeDiagnostics(): void {
  const mode = useBodyRootFallback ? 'body-fallback' : 'feed-root';
  window.__cleanedin_root_mode = mode;
  document.documentElement?.setAttribute('data-cleanedin-root-mode', mode);
}

function ensureObserver(): FeedObserver {
  if (observer) {
    return observer;
  }

  observer = new FeedObserver({
    getRoot: () => resolveObserverRoot(),
    onPosts: processObservedRoots,
    onRemoval: (subtree) => effects.releaseSubtree(subtree)
  });

  return observer;
}

function stopWaitingForFeedRoot(): void {
  stopRootAvailabilityWatcher?.();
  stopRootAvailabilityWatcher = null;
}

function clearNoPostsFallbackTimer(): void {
  if (noPostsFallbackTimer !== null) {
    window.clearTimeout(noPostsFallbackTimer);
    noPostsFallbackTimer = null;
  }
}

function clearBodyFallbackSeedTimer(): void {
  if (bodyFallbackSeedTimer !== null) {
    window.clearTimeout(bodyFallbackSeedTimer);
    bodyFallbackSeedTimer = null;
  }
}

function clearStartupSettingsSyncTimer(): void {
  if (startupSettingsSyncTimer !== null) {
    window.clearTimeout(startupSettingsSyncTimer);
    startupSettingsSyncTimer = null;
  }
}

function scheduleBodyFallbackSeeding(): void {
  clearBodyFallbackSeedTimer();

  bodyFallbackSeedTimer = window.setTimeout(() => {
    if (observedPostsCount > 0 || !isSupportedFeedPath()) {
      return;
    }

    const seededRoots = findActionClusterSeedRoots();
    if (seededRoots.length === 0) {
      console.warn('[cleanedin] body-fallback seeding found no candidate roots');
      return;
    }

    console.warn(`[cleanedin] body-fallback seeded ${seededRoots.length} candidate roots`);
    processObservedRoots(seededRoots);
  }, 1500);
}

function enableBodyRootFallback(): void {
  if (useBodyRootFallback) {
    return;
  }

  useBodyRootFallback = true;
  setRootModeDiagnostics();
  stopWaitingForFeedRoot();
  console.warn('[cleanedin] switching observer root to document.body fallback');

  if (observer) {
    observer.restart();
  } else {
    ensureObserver().start();
  }

  scheduleBodyFallbackSeeding();
}

function scheduleNoPostsFallbackCheck(): void {
  clearNoPostsFallbackTimer();

  noPostsFallbackTimer = window.setTimeout(() => {
    if (observedPostsCount > 0 || !isSupportedFeedPath()) {
      return;
    }

    const feedRootFound = Boolean(resolveFeedRoot(document));
    const selectorCounts = getPostRootSelectorCounts(resolveFeedRoot(document) ?? document);
    console.warn(
      `[cleanedin] no post roots observed after startup ${JSON.stringify({
        feedRootFound,
        selectorCounts
      })}`
    );

    enableBodyRootFallback();
  }, 5000);
}

function scheduleStartupSettingsSync(): void {
  clearStartupSettingsSyncTimer();

  startupSettingsSyncTimer = window.setTimeout(() => {
    if (!isSupportedFeedPath()) {
      return;
    }

    void refreshSettingsAndReevaluate();
  }, 1200);
}

function bindObserverWhenFeedRootReady(options: ContentOptions): void {
  stopWaitingForFeedRoot();

  syncFloatingOptionsPanelVisibility(options);

  if (!isSupportedFeedPath()) {
    return;
  }

  if (useBodyRootFallback) {
    ensureObserver().start();
    return;
  }

  if (resolveObserverRoot()) {
    ensureObserver().start();
    return;
  }

  stopRootAvailabilityWatcher = watchFeedRootAvailability(() => {
    if (!isSupportedFeedPath()) {
      return;
    }

    ensureObserver().start();
    stopWaitingForFeedRoot();
  });
}

function applySettingsAndReevaluate(options: ContentOptions, snapshot: FilterSettings): void {
  try {
    activeSettings = snapshot;
    if (!isSupportedFeedPath()) {
      return;
    }
    debugLog('settings-updated');

    syncFloatingOptionsPanelVisibility(options);

    reevaluateAllTrackedPosts();
  } catch (error) {
    console.error('[cleanedin] failed to refresh settings', error);
  }
}

async function refreshSettingsAndReevaluate(): Promise<void> {
  // Route/resume reads share the same revision-aware watch as change events.
  await settingsWatch?.refresh().catch(() => undefined);
}

function resetRouteState(): void {
  observer?.stop();
  effects.dispose();
  effects = createPostEffects();
  observedPostsCount = 0;
  updateObservedPostsDiagnostics(0);
  clearNoPostsFallbackTimer();
  clearBodyFallbackSeedTimer();
  clearStartupSettingsSyncTimer();
  removeFloatingOptionsPanel();
  stopWaitingForFeedRoot();
}

async function activateForCurrentRoute(options: ContentOptions, refreshSettings = false): Promise<void> {
  resetRouteState();
  useBodyRootFallback = false;
  setRootModeDiagnostics();

  if (!isSupportedFeedPath()) {
    return;
  }

  if (refreshSettings) {
    await refreshSettingsAndReevaluate();
  }

  bindObserverWhenFeedRootReady(options);
  scheduleNoPostsFallbackCheck();
  scheduleStartupSettingsSync();
}

function queueActivation(options: ContentOptions, refreshSettings = false): Promise<void> {
  activationSequence = activationSequence
    .catch(() => undefined)
    .then(async () => {
      await activateForCurrentRoute(options, refreshSettings);
    })
    .catch((error) => {
      console.error('[cleanedin] failed to activate for current route', error);
    });

  return activationSequence;
}

async function boot(options: ContentOptions): Promise<void> {
  setRootModeDiagnostics();

  stopRouteWatcher = watchRouteChanges(() => {
    void queueActivation(options, true);
  });

  let activated = false;
  settingsWatch = options.settings.watchSettings(
    (snapshot) => {
      if (activated) applySettingsAndReevaluate(options, snapshot);
      else activeSettings = snapshot;
    },
    (error) => console.error('[cleanedin] failed to load or refresh settings', error)
  );
  try {
    await settingsWatch.ready;
  } catch {
    // Retain the previous snapshot, or defaults on first boot. Never persist
    // those defaults in response to a failed read; a later refresh can recover.
  }
  activated = true;
  await queueActivation(options, false);
}

export function startContent(options: ContentOptions): void {
  try {
    document.documentElement?.setAttribute('data-cleanedin-content-boot', '1');
    window.__cleanedin_content_boot = true;
  } catch {
    // Ignore marker failures and continue.
  }

  console.log('[cleanedin] content boot', window.location.pathname);

  void boot(options).catch((error) => {
    console.error('[cleanedin] Could not start feed filtering:', error);
  });

  window.addEventListener('pageshow', () => {
    if (!isSupportedFeedPath()) {
      return;
    }

    if (observedPostsCount > 0 && document.getElementById('cleanedin-floating-options')) {
      return;
    }

    void queueActivation(options, true);
  });

  window.addEventListener('beforeunload', () => {
    observer?.stop();
    effects.dispose();
    stopRouteWatcher?.();
    settingsWatch?.dispose();
    stopWaitingForFeedRoot();
    clearNoPostsFallbackTimer();
    clearBodyFallbackSeedTimer();
    clearStartupSettingsSyncTimer();
  });
}
