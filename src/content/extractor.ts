import { interpretPost } from '../features/linkedin/interpret';
import { extractPostObservations } from '../sites/linkedin/extractor';
import type { ExtractedPost } from '../sites/linkedin/post';

export function extractPostFeatures(
  root: HTMLElement,
  contentRoot: HTMLElement = root,
  nowMs = Date.now()
): ExtractedPost {
  const { observations, ...metadata } = extractPostObservations(root, contentRoot, nowMs);
  return { ...metadata, ...interpretPost(observations, nowMs) };
}
