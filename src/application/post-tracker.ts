import { BatchScheduler } from './scheduler';

interface TrackerPorts<T extends object> {
  read(root: HTMLElement, previous: T | undefined, now: number): T | null;
  render(post: T, now: number): void;
  release(root: HTMLElement, post: T): void;
  onDrained?(ms: number): void;
  current(): boolean;
}

// The iterable index holds only live roots. The cache is per element, never
// per ID: simultaneous copies and virtualized nodes can differ.
export class PostTracker<T extends object> {
  private readonly roots = new Set<HTMLElement>();
  private readonly cache = new WeakMap<HTMLElement, T>();
  private readonly refresh = new BatchScheduler<HTMLElement>(
    (batch) => {
      if (!this.ports.current()) return;
      const now = Date.now();
      for (const root of batch) {
        const post = this.cache.get(root);
        if (!post) continue;
        if (!root.isConnected) this.release(root);
        else this.ports.render(post, now);
      }
    },
    () => this.roots,
    0,
    (ms) => this.ports.onDrained?.(ms)
  );

  constructor(private readonly ports: TrackerPorts<T>) {}

  tracked() {
    return this.roots.keys();
  }

  observe(roots: HTMLElement[]) {
    if (!this.ports.current()) return;
    const now = Date.now();
    for (const root of roots) {
      const post = root.isConnected ? this.ports.read(root, this.cache.get(root), now) : null;
      if (!post) {
        this.release(root);
        continue;
      }
      this.roots.add(root);
      this.cache.set(root, post);
      this.ports.render(post, now);
    }
  }

  reevaluate() {
    if (this.roots.size) this.refresh.refresh();
  }

  private release(root: HTMLElement) {
    const post = this.cache.get(root);
    if (!post) return;
    this.roots.delete(root);
    this.cache.delete(root);
    this.ports.release(root, post);
  }

  remove(subtree: HTMLElement) {
    this.release(subtree);
    if (!this.roots.size || !subtree.firstElementChild) return;
    // Snapshot descendants before removing adjacent badges.
    for (const node of subtree.querySelectorAll<HTMLElement>('*')) {
      if (this.roots.has(node)) this.release(node);
    }
  }

  reset() {
    this.refresh.cancel();
    for (const root of this.roots) this.release(root);
  }
}
