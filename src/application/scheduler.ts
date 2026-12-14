export const BATCH_SIZE = 12;
export const QUEUE_LIMIT = 128;

// One entry per dirty card, not per mutation. On overflow, replace the
// backlog with a lazy reconciliation pass rather than dropping updates.
export class BatchScheduler<T> {
  private readonly pending = new Set<T>();
  private scan?: Iterator<T>;
  private timer?: number;
  private rescan = false;
  private started?: number;

  constructor(
    private readonly consume: (batch: T[]) => void,
    private readonly all: () => Iterable<T>,
    private readonly delay = 0,
    private readonly onDrained?: (ms: number) => void
  ) {}

  get awaitingScan() {
    return this.rescan;
  }

  get size() {
    return this.pending.size;
  }

  enqueue(item: T) {
    if (this.rescan || this.pending.has(item)) return;
    if (this.pending.size === QUEUE_LIMIT) {
      this.pending.clear();
      this.rescan = true;
    } else {
      this.pending.add(item);
    }
    this.schedule(this.delay);
  }

  refresh() {
    this.rescan = true;
    this.schedule(this.delay);
  }

  cancel() {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.pending.clear();
    this.started = undefined;
    this.scan = undefined;
    this.rescan = false;
  }

  private schedule(delay: number) {
    if (this.timer !== undefined) return;
    if (this.onDrained) this.started ??= performance.now();
    this.timer = window.setTimeout(() => this.flush(), delay);
  }

  private flush() {
    this.timer = undefined;
    if (!this.scan && this.rescan) {
      this.rescan = false;
      this.scan = this.all()[Symbol.iterator]();
    }
    const batch = new Set<T>();
    for (let i = 0; this.scan && i < BATCH_SIZE; i++) {
      const next = this.scan.next();
      if (next.done) this.scan = undefined;
      else {
        batch.add(next.value);
        this.pending.delete(next.value);
      }
    }
    for (const item of this.pending) {
      if (batch.size >= BATCH_SIZE) break;
      this.pending.delete(item);
      batch.add(item);
    }
    if (batch.size) this.consume([...batch]);
    if (this.scan || this.rescan || this.pending.size) this.schedule(0);
    else if (this.started !== undefined) {
      const elapsed = performance.now() - this.started;
      this.started = undefined;
      this.onDrained?.(elapsed);
    }
  }
}
