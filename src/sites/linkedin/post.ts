import type { Interpretation } from '../../features/linkedin/observations';
import type { PostIdentity } from './post-id';

export interface DomPostHandle {
  root: HTMLElement;
  contentRoot: HTMLElement;
}

export interface ExtractedPost extends Interpretation {
  handle: DomPostHandle;
  identity: PostIdentity;
  contentRevision: string;
  observedAtMs: number;
  publicationSignal: string | null;
  featureView: string;
}
