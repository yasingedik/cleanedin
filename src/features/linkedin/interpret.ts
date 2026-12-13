import { classifyPost } from './classifier';
import { interpretMetadata } from './metadata';
import type { Interpretation, PostObservations } from './observations';
import type { PostFacts } from './types';

export function interpretPost(source: PostObservations, nowMs: number): Interpretation {
  const facts: PostFacts = {
    ...interpretMetadata(source, nowMs),
    textContent: source.textContent,
    leadText: source.textContent.slice(0, 360).toLowerCase(),
    labels: []
  };
  const classification = classifyPost(source, facts);
  facts.labels = [...classification.labels];
  return { facts, classification };
}
