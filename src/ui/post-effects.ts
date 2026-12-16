import type { PostDecision } from '../features/linkedin/types';
import { createHiddenBadge, type BadgeFacts } from './hidden-badge';

type RenderPost = {
  handle: { root: HTMLElement; contentRoot: HTMLElement };
  identity: { postId: string; strength: 'strong' | 'weak' };
  contentRevision: string;
  facts: BadgeFacts;
};

type RenderIdentity = Omit<RenderPost, 'facts'>;
type Diagnostics = Record<`data-cleanedin-${string}`, string>;
type OwnedAttribute = { previous: string | null; written: string };
type Card = {
  id: string;
  strong: boolean;
  contentRoot: HTMLElement;
  revision: string;
  weakReveal: boolean;
  addedHidden: boolean;
  hidden: boolean;
  attributes: Map<string, OwnedAttribute>;
  badge?: ReturnType<typeof createHiddenBadge>;
};

const HIDDEN = 'cleanedin-hidden';
const MARKER = 'data-cleanedin-hidden';
const POST_ID = 'data-cleanedin-post-id';

// Restore only values we wrote and which the page has not since replaced.
function setAttribute(root: HTMLElement, card: Card, key: string, value: string | null) {
  const owned = card.attributes.get(key);
  const current = root.getAttribute(key);
  if (value === null) {
    if (owned && current === owned.written) {
      if (owned.previous === null) root.removeAttribute(key);
      else root.setAttribute(key, owned.previous);
    }
    card.attributes.delete(key);
  } else if (current !== value) {
    const previous = owned && current === owned.written ? owned.previous : current;
    card.attributes.set(key, { previous, written: value });
    root.setAttribute(key, value);
  }
}

function clearBadge(card: Card) {
  card.badge?.dispose();
  card.badge = undefined;
}

function samePost(card: Card, post: RenderIdentity) {
  return (
    card.id === post.identity.postId &&
    card.strong === (post.identity.strength === 'strong') &&
    (card.strong || (card.contentRoot === post.handle.contentRoot && card.revision === post.contentRevision))
  );
}

/** One instance per active route. No DOM lookup by ID or adjacency for ownership. */
export class PostEffects {
  private hiddenCount = 0;

  get hidden() {
    return this.hiddenCount;
  }

  private readonly cards = new Map<HTMLElement, Card>();
  private readonly copies = new Map<string, Set<HTMLElement>>();
  private readonly revealed = new Set<string>();

  // A click can race a page reusing the node before the next observer flush.
  constructor(private readonly readCurrent: (root: HTMLElement) => RenderIdentity) {}

  private isCurrent(root: HTMLElement, card: Card) {
    if (!root.isConnected || this.cards.get(root) !== card) return false;
    const current = this.readCurrent(root);
    return current.handle.root === root && samePost(card, current);
  }

  roots() {
    return this.cards.keys();
  }

  private show(root: HTMLElement, card: Card) {
    if (card.hidden) this.hiddenCount--;
    card.hidden = false;
    clearBadge(card);
    if (card.addedHidden && root.classList.contains(HIDDEN)) root.classList.remove(HIDDEN);
    card.addedHidden = false;
    setAttribute(root, card, MARKER, null);
  }

  private reveal(root: HTMLElement, card: Card) {
    if (!this.isCurrent(root, card)) return;
    if (!card.strong) {
      card.weakReveal = true;
      this.show(root, card);
      return;
    }

    this.revealed.add(card.id);
    for (const copy of this.copies.get(card.id) ?? []) {
      const other = this.cards.get(copy);
      if (other?.strong && (copy === root || this.isCurrent(copy, other))) this.show(copy, other);
    }
  }

  render(post: RenderPost, decision: PostDecision, options: { showBadgeOnHidden: boolean }, debug?: Diagnostics) {
    const { root, contentRoot } = post.handle;
    const { postId: id, strength } = post.identity;
    if (!root.isConnected) {
      this.release(root);
      return;
    }

    let card = this.cards.get(root);
    if (card && (card.id !== id || card.strong !== (strength === 'strong'))) {
      this.release(root);
      card = undefined;
    }
    if (!card) {
      // A replacement can arrive before removal records have been delivered.
      for (const copy of this.copies.get(id) ?? []) {
        if (!copy.isConnected) this.release(copy);
      }
      const copies = this.copies.get(id) ?? new Set<HTMLElement>();
      copies.add(root);
      this.copies.set(id, copies);
      card = {
        id,
        strong: strength === 'strong',
        revision: post.contentRevision,
        contentRoot,
        weakReveal: false,
        addedHidden: false,
        hidden: false,
        attributes: new Map()
      };
      // A page clone copies our DOM markers, not our route map. Only adopt
      // the complete hidden signature; a page class alone is not ours.
      const copiedId = root.getAttribute(POST_ID);
      if (copiedId && root.getAttribute(MARKER) === 'true' && root.classList.contains(HIDDEN)) {
        card.addedHidden = true;
        card.attributes.set(MARKER, { previous: null, written: 'true' });
        card.attributes.set(POST_ID, { previous: null, written: copiedId });
      }
      this.cards.set(root, card);
    }
    // A changed weak observation invalidates the override, not an otherwise
    // identical badge. Keep the button (and keyboard focus) in place.
    if (!samePost(card, post)) card.weakReveal = false;
    card.contentRoot = contentRoot;
    card.revision = post.contentRevision;
    setAttribute(root, card, POST_ID, id);
    for (const key of card.attributes.keys()) {
      if (key !== POST_ID && key !== MARKER && (!debug || !Object.hasOwn(debug, key)))
        setAttribute(root, card, key, null);
    }
    if (debug) {
      for (const [key, value] of Object.entries(debug)) setAttribute(root, card, key, value);
    }

    const revealed = card.strong ? this.revealed.has(id) : card.weakReveal;
    if (!decision.hide || revealed || (options.showBadgeOnHidden && !root.parentElement)) {
      this.show(root, card);
      return;
    }

    if (!card.hidden) this.hiddenCount++;
    card.hidden = true;
    if (!root.classList.contains(HIDDEN)) {
      root.classList.add(HIDDEN);
      card.addedHidden = true;
    }
    setAttribute(root, card, MARKER, 'true');
    if (options.showBadgeOnHidden) {
      const owner = card;
      card.badge ??= createHiddenBadge(root, id, () => this.reveal(root, owner));
      card.badge.update(post.facts, decision, Boolean(debug));
    } else {
      clearBadge(card);
    }
  }

  release(root: HTMLElement) {
    const card = this.cards.get(root);
    if (!card) return;
    this.show(root, card);
    for (const key of card.attributes.keys()) setAttribute(root, card, key, null);
    this.cards.delete(root);
    const copies = this.copies.get(card.id);
    copies?.delete(root);
    if (!copies?.size) this.copies.delete(card.id);
  }

  releaseSubtree(subtree: HTMLElement) {
    if (subtree.isConnected || !this.cards.size) return;
    this.release(subtree);
    // Membership in the route map, never a page-supplied marker, establishes
    // ownership. Inspect only removed descendants, even for a whole feed swap.
    for (const root of Array.from(subtree.getElementsByTagName('*'))) {
      if (root instanceof HTMLElement && this.cards.has(root)) this.release(root);
    }
  }

  dispose() {
    for (const root of this.cards.keys()) this.release(root);
    this.revealed.clear();
  }
}
