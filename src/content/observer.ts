import { BatchScheduler, QUEUE_LIMIT } from '../application/scheduler';
import {
  discoverPostRoots,
  findNearestPostRoot,
  isGlobalContainer,
  mayContainFeed,
  POST_ATTRIBUTES
} from '../sites/linkedin/feed-root';

type ObserverOptions = {
  getRoot: () => HTMLElement | null;
  onPosts: (roots: HTMLElement[]) => void;
  tracked?: () => Iterable<HTMLElement>;
  onRemoval?: (subtree: HTMLElement) => void;
  onRootChange?: (root: HTMLElement | null) => void;
  debounceMs?: number;
  onDrained?: (ms: number) => void;
};

function isUi(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest('[data-cleanedin-ui="1"]'));
}

function hasPageNode(nodes: NodeList): boolean {
  for (const node of nodes) if (!isUi(node)) return true;
  return false;
}

export class FeedObserver {
  private currentRoot: HTMLElement | null = null;
  private readonly lifecycle = new MutationObserver((records) => this.checkRoot(records));
  private readonly mutations = new MutationObserver((records) => this.handleMutations(records));
  private readonly queue: BatchScheduler<HTMLElement>;
  private owners = new WeakSet<HTMLElement>();
  private active = false;

  constructor(private readonly options: ObserverOptions) {
    this.queue = new BatchScheduler(
      (batch) => this.flush(batch),
      () => this.reconcile(),
      options.debounceMs ?? 80,
      options.onDrained
    );
  }

  private *reconcile() {
    const feed = this.currentRoot;
    if (!feed) return;
    // A recycled node can lose every discovery marker during overflow.
    // Revalidate those cards too so stale hidden effects are released.
    const seen = new WeakSet<HTMLElement>();
    for (const root of discoverPostRoots(feed)) {
      seen.add(root);
      yield root;
    }
    for (const root of this.options.tracked?.() ?? []) {
      if (!seen.has(root)) yield root;
    }
  }

  get pendingCount() {
    return this.queue.size;
  }

  start() {
    if (!this.active) {
      this.active = true;
      this.lifecycle.observe(document.documentElement, { childList: true, subtree: true });
    }
    this.attach();
  }

  restart() {
    this.start();
  }

  stop() {
    this.active = false;
    this.lifecycle.disconnect();
    this.detach();
  }

  private detach() {
    this.mutations.disconnect();
    this.queue.cancel();
    this.currentRoot = null;
    this.owners = new WeakSet();
  }

  private checkRoot(records: MutationRecord[]) {
    if (!this.active) return;
    const feed = this.currentRoot;
    let resolve = Boolean(feed && !feed.isConnected);
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (!feed || (feed.isConnected && !feed.contains(record.target))) continue;
        if (!(node instanceof HTMLElement) || isUi(node)) continue;
        if (!node.isConnected || !feed.contains(node)) {
          this.options.onRemoval?.(node);
        }
      }
      if (!resolve) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && !isUi(node) && (!feed || mayContainFeed(node))) {
            resolve = true;
            break;
          }
        }
      }
    }
    if (resolve) this.attach();
  }

  private attach() {
    const next = this.options.getRoot();
    if (next === this.currentRoot) return;
    this.detach();
    this.currentRoot = next;
    this.options.onRootChange?.(next);
    if (!next) return;
    this.mutations.observe(next, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: POST_ATTRIBUTES
    });
    this.queue.refresh();
  }

  private owner(node: HTMLElement) {
    for (let parent: HTMLElement | null = node; parent && parent !== this.currentRoot; parent = parent.parentElement) {
      if (this.owners.has(parent)) return parent;
    }
    return findNearestPostRoot(node);
  }

  private handleMutations(records: MutationRecord[]) {
    const feed = this.currentRoot;
    if (!feed) return;
    const touched = new WeakSet<HTMLElement>();
    for (const record of records) {
      if (this.queue.awaitingScan) break;
      const target = record.target instanceof HTMLElement ? record.target : record.target.parentElement;
      if (!target || !feed.contains(target) || isUi(target)) continue;
      if (record.type === 'childList' && !hasPageNode(record.addedNodes) && !hasPageNode(record.removedNodes)) continue;

      if (target !== feed) {
        if (touched.has(target)) continue;
        const owner = this.owner(target);
        if (owner && owner !== feed && feed.contains(owner)) {
          touched.add(target);
          this.queue.enqueue(owner);
          continue;
        }
      }
      // A bulk replacement should not resolve hundreds of cards synchronously.
      if (record.addedNodes.length > QUEUE_LIMIT) {
        this.queue.refresh();
        break;
      }
      // Inserts outside a known card may be a card or a batch wrapper.
      for (const node of record.addedNodes) {
        if (this.queue.awaitingScan) break;
        if (!(node instanceof HTMLElement) || isUi(node) || !feed.contains(node)) continue;
        const owner = this.owner(node);
        if (owner && owner !== feed && feed.contains(owner)) this.queue.enqueue(owner);
        else if (node.firstElementChild) {
          this.enqueue(discoverPostRoots(node));
        }
      }
    }
  }

  enqueue(roots: Iterable<HTMLElement>) {
    for (const root of roots) {
      if (this.queue.awaitingScan) break;
      this.queue.enqueue(root);
    }
  }

  private flush(batch: HTMLElement[]) {
    const feed = this.currentRoot;
    if (!feed?.isConnected) return;
    const roots: HTMLElement[] = [];
    for (const root of batch) {
      if (root === feed || !feed.contains(root)) continue;
      if (isGlobalContainer(root)) {
        if (this.owners.delete(root)) {
          this.options.onRemoval?.(root);
          this.queue.refresh();
        }
        continue;
      }
      this.owners.add(root);
      roots.push(root);
    }
    if (roots.length) this.options.onPosts(roots);
  }
}
