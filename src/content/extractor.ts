import { publicationSignal } from '../features/linkedin/metadata';
import { interpretPost } from '../features/linkedin/interpret';
import { extractPostObservations } from '../sites/linkedin/extractor';
import type { ExtractedPost } from '../sites/linkedin/post';

export function extractPostFeatures(
  root: HTMLElement,
  contentRoot: HTMLElement = root,
  nowMs = Date.now(),
  previous?: ExtractedPost,
  fallback = false
): ExtractedPost {
  const { observations, ...metadata } = extractPostObservations(root, contentRoot, nowMs, fallback);
  const samePost =
    previous &&
    previous.handle.root === root &&
    previous.handle.contentRoot === contentRoot &&
    previous.identity.postId === metadata.identity.postId &&
    previous.identity.strength === metadata.identity.strength;
  if (
    samePost &&
    previous.contentRevision === metadata.contentRevision &&
    previous.identity.source === metadata.identity.source &&
    previous.featureView === metadata.featureView
  ) {
    return previous;
  }
  const signal = publicationSignal(observations);
  const interpreted = interpretPost(observations, nowMs);
  // Editing a caption must not reset the inferred publication time of "2d".
  if (samePost && previous.publicationSignal === signal && previous.facts.publishedAtMs !== null) {
    interpreted.facts.publishedAtMs = previous.facts.publishedAtMs;
  }
  return { ...metadata, publicationSignal: signal, ...interpreted };
}
