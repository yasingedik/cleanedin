import { decidePostVisibility } from '../features/linkedin/decision';
import { extractPostObservations } from '../sites/linkedin/extractor';
import { extractPostFeatures } from './extractor';
import {
  type PostTarget,
  findNearestPostTarget,
  findActionClusterSeedRoots,
  selectTopTargets,
  collectVisiblePostRoots,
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
    if (!current()) return;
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

  // FeedObserver already handles a missing or replaced feed root.
  const observer = new FeedObserver({
    getRoot: () => (current() ? resolveObserverRoot() : null),
    onPosts: processObservedRoots,
    onRemoval: (subtree) => effects.releaseSubtree(subtree)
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
    const selectorCounts = getPostRootSelectorCounts(resolveFeedRoot(document) ?? document);
    console.warn('[cleanedin] no post roots observed after startup', selectorCounts);
    useBodyRootFallback = true;
    setRootModeDiagnostics();
    observer.restart();
    seedTimer = window.setTimeout(() => {
      if (current() && observedPostsCount === 0) processObservedRoots(findActionClusterSeedRoots());
    }, 1500);
  }, 5000);

  return {
    update(snapshot) {
      activeSettings = snapshot;
      syncPanel();
      reevaluateAllTrackedPosts();
    },
    dispose() {
      window.clearTimeout(layoutTimer);
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(seedTimer);
      observer.stop();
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
