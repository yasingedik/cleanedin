import { observePost } from './observations';
import { identifyPost, fnv1aHash } from './post-id';
import { postScope } from './scope';

export function extractPostObservations(
  root: HTMLElement,
  contentRoot: HTMLElement = root,
  nowMs = Date.now(),
  fallback = false
) {
  const scope = postScope(contentRoot);
  const observations = observePost(scope, fallback);
  return {
    handle: { root, contentRoot },
    observedAtMs: nowMs,
    identity: identifyPost(root, scope),
    featureView: contentRoot.getAttribute('data-view-name') ?? '',
    // Include structural signals, but never the clock-derived age or live nodes.
    contentRevision: fnv1aHash(JSON.stringify(observations)),
    observations
  };
}
