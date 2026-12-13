import { afterEach, describe, expect, it } from 'vitest';
import { PostEffects } from '../../src/ui/post-effects';
import { element, evaluate, features, settings } from './baseline/helpers';

const effects = new PostEffects(features);
const config = settings();
const hidden = (root: HTMLElement) => root.classList.contains('cleanedin-hidden');

function render(root: HTMLElement, showBadgeOnHidden = true) {
  const post = features(root);
  effects.render(post, evaluate(post, config), { showBadgeOnHidden }, { 'data-cleanedin-decision': 'hide' });
  return post;
}

function ad(id?: number) {
  const root = document.createElement('article');
  if (id) root.dataset.urn = 'urn:li:activity:' + id;
  root.dataset.sponsoredUpdate = 'true';
  root.textContent = 'Fixture ad';
  document.body.append(root);
  return root;
}

function button(root: HTMLElement) {
  return root.previousElementSibling!.querySelector('button')!;
}

afterEach(() => {
  effects.dispose();
  document.body.replaceChildren();
});

describe('route-owned post effects', () => {
  it('writes nothing for identical hidden, badge-free, revealed and visible decisions', () => {
    const root = ad(1);
    const observer = new MutationObserver(() => {});
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const check = (badge = true) => {
      render(root, badge);
      observer.takeRecords();
      render(root, badge);
      expect(observer.takeRecords()).toHaveLength(0);
    };
    try {
      check();
      check(false);
      expect(hidden(root)).toBe(true);
      expect(document.querySelector('.cleanedin-badge')).toBeNull();
      check();
      button(root).click();
      check();
      expect(hidden(root)).toBe(false);
      effects.dispose();
      delete root.dataset.sponsoredUpdate;
      check();
      expect(hidden(root)).toBe(false);
    } finally {
      observer.disconnect();
    }
  });

  it('keeps one control per connected copy and shares a strong reveal only within the route', () => {
    const a = ad(2);
    const b = ad(2);
    render(a);
    render(b);
    expect(button(a)).not.toBe(button(b));
    button(b).click();
    expect([hidden(a), hidden(b)]).toEqual([false, false]);
    a.remove();
    effects.releaseSubtree(a);
    const replacement = ad(2);
    render(replacement);
    expect(hidden(replacement)).toBe(false);
    effects.dispose();
    render(replacement);
    expect(hidden(replacement)).toBe(true);
  });

  it('isolates colliding fallback IDs and invalidates a weak reveal on reuse', () => {
    const a = ad();
    const b = ad();
    const first = render(a);
    expect(first.identity.strength).toBe('weak');
    expect(render(b).identity).toEqual(first.identity);
    button(a).click();
    render(a);
    render(b);
    expect([hidden(a), hidden(b)]).toEqual([false, true]);

    // Same weak ID, new content revision even though visible text is identical.
    a.dataset.activityType = 'LOVE';
    const changed = render(a);
    expect(changed.identity).toEqual(first.identity);
    expect(changed.contentRevision).not.toBe(first.contentRevision);
    expect(hidden(a)).toBe(true);
    button(b).click();
    b.remove();
    effects.releaseSubtree(b);
    document.body.append(b);
    render(b);
    expect(hidden(b)).toBe(true);
    const c = ad();
    render(c);
    expect(hidden(c)).toBe(true);
  });

  it('clears copied hiding markers on a recycled card while leaving a standalone page class alone', () => {
    const original = ad(6);
    render(original);
    const clone = original.cloneNode(true) as HTMLElement;
    clone.dataset.urn = 'urn:li:activity:7';
    delete clone.dataset.sponsoredUpdate;
    original.replaceWith(clone);
    effects.releaseSubtree(original);
    render(clone);
    expect(hidden(clone)).toBe(false);
    expect(clone.hasAttribute('data-cleanedin-hidden')).toBe(false);
    const other = ad(8);
    other.classList.add('cleanedin-hidden');
    render(other);
    effects.dispose();
    expect(hidden(other)).toBe(true);
    expect(clone.hasAttribute('data-cleanedin-post-id')).toBe(false);
  });

  it('ignores stale controls before and after reassigning a root', () => {
    const root = ad(3);
    render(root);
    const old = button(root);
    root.dataset.urn = 'urn:li:activity:4';
    old.click();
    expect(hidden(root)).toBe(true);
    render(root);
    old.click();
    expect(hidden(root)).toBe(true);
    button(root).click();
    expect(hidden(root)).toBe(false);
    root.dataset.urn = 'urn:li:activity:3';
    render(root);
    expect(hidden(root)).toBe(true);
  });

  it('restores only owned changes, preserving neighboring nodes, attributes and later page edits', () => {
    document.body.innerHTML = '<div class="cleanedin-badge" id="foreign">Page content</div>';
    const foreign = element('#foreign');
    const root = ad(5);
    root.classList.add('page');
    root.style.color = 'red';
    root.dataset.cleanedinPostId = 'page-id';
    render(root);
    const stale = button(root);
    root.dataset.cleanedinDecision = 'page edit';
    root.classList.add('edited');
    effects.dispose();
    stale.click();
    expect([...effects.roots()]).toEqual([]);
    expect(root.previousElementSibling).toBe(foreign);
    expect(root.className).toBe('page edited');
    expect(root.style.color).toBe('red');
    expect(root.dataset.cleanedinPostId).toBe('page-id');
    expect(root.dataset.cleanedinDecision).toBe('page edit');
    expect(root.hasAttribute('data-cleanedin-hidden')).toBe(false);
    render(root);
    expect(hidden(root)).toBe(true);
  });
});
