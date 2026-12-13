// Keep the real elements for intrinsic image dimensions and layout. Read only
// the owning card, without cloning or modifying LinkedIn's document.
export const COMMENTS = [
  '[data-view-name*="comment-"]',
  '[data-testid*="comment" i]:not([data-testid*="commentary" i])',
  '[componentkey*="replaceableComment_"]',
  '.comments-comments-list',
  '.comments-comment-item'
].join(', ');
export const BODY = '[data-view-name*="commentary"], [data-testid="expandable-text-box"]';
const CARD = 'article, [role="article"]';
const OWN_CONTENT = 'header, [data-view-name*="feed-actor"], ' + BODY;
const QUOTE = '[data-view-name*="quoted"], [data-view-name*="reshared-content"], .update-components-mini-update';

export function isNestedCard(node: Element): boolean {
  return Boolean(node.closest(QUOTE) || node.closest(CARD)?.parentElement?.closest(CARD));
}

export function postScope(root: HTMLElement) {
  const excluded = new Set<Element>(root.querySelectorAll(COMMENTS + ', ' + QUOTE));
  const firstContent = root.querySelector(OWN_CONTENT);
  for (const child of root.querySelectorAll(CARD)) {
    // An article can be the main content of a listitem or feed-full-update.
    const parentCard = child.parentElement?.closest(CARD);
    // If the wrapper already has its own header or commentary before an
    // article, that article is a separate post even without a quote marker.
    const followsContent =
      firstContent &&
      !child.contains(firstContent) &&
      firstContent.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING;
    if ((parentCard && root.contains(parentCard)) || followsContent) excluded.add(child);
  }
  function owns(node: Element): boolean {
    if (!excluded.size) return true;
    for (let current: Element | null = node; current && current !== root; current = current.parentElement) {
      if (excluded.has(current)) return false;
    }
    return true;
  }
  function all<T extends Element = HTMLElement>(selector: string): T[] {
    return [...root.querySelectorAll<T>(selector)].filter(owns);
  }
  function first<T extends Element = HTMLElement>(selector: string): T | null {
    const node = root.querySelector<T>(selector);
    return node && !owns(node) ? (all<T>(selector)[0] ?? null) : node;
  }
  function has(selector: string): boolean {
    return root.matches(selector) || first(selector) !== null;
  }
  function text(node: Element | null = root, skipBody = false): string {
    if (!node || !owns(node)) return '';
    if (!excluded.size && !skipBody) return node.textContent ?? '';
    const pieces: string[] = [];
    function visit(part: Node) {
      if (part.nodeType === Node.TEXT_NODE) pieces.push(part.textContent ?? '');
      else if (part instanceof Element && !excluded.has(part) && !(skipBody && part.matches(BODY))) {
        for (const child of part.childNodes) visit(child);
      }
    }
    visit(node);
    return pieces.join('');
  }
  return { root, all, first, has, text, owns };
}

export type PostScope = ReturnType<typeof postScope>;
