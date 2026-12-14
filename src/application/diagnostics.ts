import type { PostFacts } from '../features/linkedin/types';

type Structure = PostFacts['structure'];
export type FeedStatus = 'checking' | 'no-posts' | 'limited' | 'reading';

// Route-local aggregates only. No history, DOM references, identifiers, settings,
// selector strings or exception messages enter this object.
export class FeedDiagnostics {
  private discovered = 0;
  private extracted = 0;
  private evaluations = 0;
  private unknownStructures = 0;
  private fallbacks = 0;
  private queueRuns = 0;
  private maxQueueMs = 0;
  private tracked = 0;
  private uncertain = 0;
  private startupComplete = false;
  private lastStatus: FeedStatus = 'checking';

  constructor(private readonly changed?: (status: FeedStatus) => void) {}

  get status(): FeedStatus {
    if (!this.tracked) return this.startupComplete ? 'no-posts' : 'checking';
    return this.uncertain ? 'limited' : 'reading';
  }

  private publish() {
    const next = this.status;
    if (this.lastStatus === next) return;
    this.lastStatus = next;
    this.changed?.(next);
  }

  finishStartup() {
    this.startupComplete = true;
    this.publish();
  }

  discover(count: number) {
    this.discovered += count;
    return this.discovered;
  }

  extract(structure: Structure, previous?: Structure) {
    this.extracted++;
    if (!previous) this.tracked++;
    if (previous === 'unknown') this.uncertain--;
    if (structure === 'unknown') {
      this.unknownStructures++;
      this.uncertain++;
    }
    this.publish();
  }

  release(structure: Structure) {
    this.tracked--;
    if (structure === 'unknown') this.uncertain--;
    this.publish();
  }

  evaluate() {
    this.evaluations++;
  }

  fallback() {
    this.fallbacks++;
  }

  queueDrained = (ms: number) => {
    this.queueRuns++;
    this.maxQueueMs = Math.max(this.maxQueueMs, Math.round(ms));
  };

  report(hidden: number) {
    return {
      version: 1,
      status: this.status,
      discovered: this.discovered,
      extracted: this.extracted,
      evaluations: this.evaluations,
      unknownStructures: this.unknownStructures,
      fallbacks: this.fallbacks,
      queueRuns: this.queueRuns,
      maxQueueMs: this.maxQueueMs,
      tracked: this.tracked,
      uncertain: this.uncertain,
      hidden
    };
  }
}
