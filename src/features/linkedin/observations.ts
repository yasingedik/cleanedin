import type { PostCategory, PostFacts } from './types';

// Site vocabulary ends here. No selectors, markup, links with tracking
// parameters or live node references are needed to interpret a post.
export interface PostObservations {
  textContent: string;
  headerText: string;
  activityHeaders: string[];
  headerLabels: string[];
  timestampText: string | null;
  actorTexts: string[];
  actorLinks: string[];
  profilePath: string | null;
  controlTexts: string[];
  linkHosts: string[];
  activityTypes: string[];
  images: { width: number; height: number }[];
  markers: {
    explicitAd: boolean;
    sponsored: boolean;
    promoted: boolean;
    suggested: boolean;
    recommendationModule: boolean;
    reshare: boolean;
    video: boolean;
    poll: boolean;
    carousel: boolean;
    commentary: boolean;
    recognizedContainer: boolean;
  };
}

export type EvidenceSource =
  | 'structural'
  | 'activity-attribute'
  | 'header'
  | 'lead'
  | 'relationship'
  | 'image-size'
  | 'external-host'
  | 'module-text';

export interface Classification {
  labels: Set<PostCategory>;
  evidence: Partial<Record<PostCategory, EvidenceSource[]>>;
  confidence: 'high' | 'medium' | 'low';
  structure: PostFacts['structure'];
  missing: ('actor' | 'connection' | 'profile' | 'timestamp' | 'text')[];
}

export interface Interpretation {
  facts: PostFacts;
  classification: Classification;
}
