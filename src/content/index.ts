import { decidePostVisibility } from '../features/linkedin/decision';
import { extractPostObservations } from '../sites/linkedin/extractor';
import { PostTracker } from '../application/post-tracker';
import type { ExtractedPost } from '../sites/linkedin/post';
import { extractPostFeatures } from './extractor';
import {
  type PostTarget,
  findNearestPostTarget,
  findActionClusterSeedRoots,
  resolveObservedTarget,
  getPostRootSelectorCounts,
  resolveFeedRoot
} from '../sites/linkedin/feed-root';
import { FeedObserver } from './observer';
import { PostEffects } from '../ui/post-effects';
import { ensureFloatingOptionsPanel, type PanelOptions, removeFloatingOptionsPanel } from './panel';
import { startContentController, type FeedSession } from '../application/content-controller';
import { isFeedRoute } from '../sites/linkedin/routes';
import type { SettingsRepository } from '../settings/repository';
import type { FilterSettings } from '../shared/types';

interface ContentOptions {
  settings: Pick<SettingsRepository, 'watchSettings'>;
  panel?(): Promise<PanelOptions>;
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

function createPostEffects() {
  return new PostEffects((root) => {
    const target = resolvePostTargetForRoot(root);
    return extractPostObservations(target.renderRoot, target.featureRoot);
  });
}

function startFeed(options: ContentOptions, initial: FilterSettings, current: () => boolean): FeedSession {
  let activeSettings = initial;
  let observedPostsCount = 0;
  let useBodyRootFallback = false;
  let failedRoot: HTMLElement | null = null;
  let panelRequest = 0;
  let seedTimer: number | undefined;
  const effects = createPostEffects();

  function syncPanel() {
    const request = ++panelRequest;
    if (!options.panel || !activeSettings.showInFeedOptionsPanel) {
      removeFloatingOptionsPanel();
      return;
    }
    void options
      .panel()
      .then((panel) => {
        if (current() && request === panelRequest) ensureFloatingOptionsPanel(panel);
      })
      .catch((error) => {
        if (current() && request === panelRequest) console.warn('[cleanedin] Could not mount options panel', error);
      });
  }

  function render(post: ExtractedPost, nowMs: number) {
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

  const tracker = new PostTracker<ExtractedPost>({
    current,
    read(root, previous, now) {
      const target = resolveObservedTarget(root);
      return target ? extractPostFeatures(root, target.featureRoot, now, previous) : null;
    },
    render,
    release: (root) => effects.release(root)
  });

  function processObservedRoots(roots: HTMLElement[]) {
    if (!current()) return;
    tracker.observe(roots);
    observedPostsCount += roots.length;
    window.__cleanedin_observed_posts = observedPostsCount;
    document.documentElement.setAttribute('data-cleanedin-observed-posts', String(observedPostsCount));
  }

  function resolveObserverRoot(): HTMLElement | null {
    const feed = resolveFeedRoot(document);
    if (useBodyRootFallback) {
      if (!failedRoot?.isConnected) failedRoot = null;
      if (!feed || feed === failedRoot) return document.body;
      useBodyRootFallback = false;
      failedRoot = null;
      setRootModeDiagnostics();
    }
    return feed;
  }

  function setRootModeDiagnostics(): void {
    const mode = useBodyRootFallback ? 'body-fallback' : 'feed-root';
    window.__cleanedin_root_mode = mode;
    document.documentElement?.setAttribute('data-cleanedin-root-mode', mode);
  }

  // FeedObserver already handles a missing or replaced feed root.
  const observer = new FeedObserver({
    getRoot: () => (current() ? resolveObserverRoot() : null),
    onPosts: processObservedRoots,
    tracked: () => tracker.tracked(),
    onRemoval: (subtree) => tracker.remove(subtree),
    onRootChange: () => tracker.reset()
  });
  syncPanel();
  setRootModeDiagnostics();
  observer.start();

  // A late rail can appear after the first panel mount. Keep the previous
  // one-shot layout retry independent of the settings subscription.
  const layoutTimer = window.setTimeout(() => {
    if (current() && activeSettings.showInFeedOptionsPanel) syncPanel();
  }, 1200);
  const fallbackTimer = window.setTimeout(() => {
    if (!current() || observedPostsCount > 0) return;
    failedRoot = resolveFeedRoot(document);
    const selectorCounts = getPostRootSelectorCounts(failedRoot ?? document);
    console.warn('[cleanedin] no post roots observed after startup', selectorCounts);
    useBodyRootFallback = true;
    setRootModeDiagnostics();
    observer.restart();
    seedTimer = window.setTimeout(() => {
      if (current() && observedPostsCount === 0) observer.enqueue(findActionClusterSeedRoots());
    }, 1500);
  }, 5000);

  // Reuse absolute publication times. A visibility resume also refreshes
  // the current snapshot through the controller's settings watch.
  const ageTimer = window.setInterval(() => {
    if (
      !document.hidden &&
      current() &&
      activeSettings.enabled &&
      activeSettings.ageFilter.action === 'hide' &&
      activeSettings.ageFilter.maxAgeDays !== null
    )
      tracker.reevaluate();
  }, 60_000);

  return {
    update(snapshot) {
      activeSettings = snapshot;
      syncPanel();
      tracker.reevaluate();
    },
    dispose() {
      window.clearTimeout(layoutTimer);
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(seedTimer);
      window.clearInterval(ageTimer);
      observer.stop();
      tracker.reset();
      effects.dispose();
      removeFloatingOptionsPanel();
    }
  };
}

export function startContent(options: ContentOptions): () => void {
  document.documentElement.setAttribute('data-cleanedin-content-boot', '1');
  window.__cleanedin_content_boot = true;
  return startContentController({
    settings: options.settings,
    supports: isFeedRoute,
    startFeed: (snapshot, current) => startFeed(options, snapshot, current),
    resetDiagnostics() {
      window.__cleanedin_observed_posts = 0;
      document.documentElement.setAttribute('data-cleanedin-observed-posts', '0');
      delete window.__cleanedin_root_mode;
      document.documentElement.removeAttribute('data-cleanedin-root-mode');
    }
  });
}
