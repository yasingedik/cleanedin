import { classifyPost } from './classifier';
import { interpretMetadata } from './metadata';
import type { Interpretation, PostObservations } from './observations';
import type { PostFacts } from './types';

export function interpretPost(source: PostObservations, nowMs: number): Interpretation {
  const facts: PostFacts = {
    ...interpretMetadata(source, nowMs),
    structure: source.markers.recognizedContainer ? 'recognized' : 'unknown',
    textContent: source.textContent,
    leadText: source.textContent.slice(0, 360).toLowerCase(),
    labels: []
  };
  const classification = classifyPost(source, facts);
  if (facts.structure === 'recognized') {
    facts.labels = [...classification.labels];
  } else {
    // Keep raw evidence for inspection, but never promote a guess because
    // another label looked reliable. Only positive, independent signals pass.
    facts.labels = [...classification.labels].filter((label) => {
      if (label === 'ad') return source.markers.explicitAd;
      if (label === 'video' || label === 'poll' || label === 'carousel') return true;
      return classification.evidence[label]?.includes('activity-attribute');
    });
    facts.actorNames = [];
    facts.connectionLevel = null;
    facts.profileType = null;
  }
  return { facts, classification };
}
