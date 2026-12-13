import type { PostCategory, PostFacts } from '../features/linkedin/types';
import type { PostIdentity } from './post-id';

export interface DomPostHandle {
  root: HTMLElement;
  contentRoot: HTMLElement;
}

export interface ExtractedPost {
  handle: DomPostHandle;
  identity: PostIdentity;
  contentRevision: string;
  observedAtMs: number;
  facts: PostFacts;
  links: string[];
}

export interface RuleResult {
  labels: Set<PostCategory>;
  confidence: 'high' | 'medium' | 'low';
}
