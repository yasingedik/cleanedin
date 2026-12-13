import { resolveLinkedInLeftRailMountTarget, resolveRailInsertionAnchor, railWidthReferences } from '../sites/linkedin/panel-mount';
import type { PageStorage } from '../platform/contracts';
import { PANEL_LAYOUT_KEY } from '../settings/panel-preferences';
import type { FilterSettings, PostDecision, PostFacts } from '../features/linkedin/types';
import type { ExtractedPost } from '../sites/linkedin/post';

const HIDDEN_CLASS = 'cleanedin-hidden';
const BADGE_CLASS = 'cleanedin-badge';
const BADGE_FOR_ATTR = 'data-cleanedin-badge-for';
const POST_ID_ATTR = 'data-cleanedin-post-id';
const FLOATING_PANEL_ID = 'cleanedin-floating-options';
const FLOATING_PANEL_POPUP_HEIGHT_ATTR = 'data-cleanedin-popup-height';
const FLOATING_PANEL_MARGIN = 12;
const FLOATING_PANEL_DEFAULT_TOP = 84;
const FLOATING_PANEL_DEFAULT_WIDTH = 330;
const FLOATING_PANEL_DEFAULT_HEIGHT = 620;
const FLOATING_PANEL_MIN_WIDTH = 260;
const FLOATING_PANEL_MIN_HEIGHT = 320;
const POPUP_MESSAGE_SOURCE = 'cleanedin-popup';
const POPUP_HEIGHT_MESSAGE_TYPE = 'popup-height';

const temporaryRevealPostIds = new Set<string>();
let lastKnownRailMountTarget: HTMLElement | null = null;

export interface PanelOptions {
  popupUrl: string;
  preferences: PageStorage;
}

type FloatingPanelLayout = {
  undocked: boolean;
  left: number;
  top: number;
  width: number;
  height: number;
};

type PopupHeightMessage = {
  source: typeof POPUP_MESSAGE_SOURCE;
  type: typeof POPUP_HEIGHT_MESSAGE_TYPE;
  height: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getViewportWidth(): number {
  return Math.max(window.innerWidth, document.documentElement?.clientWidth ?? 0, 0);
}

function getViewportHeight(): number {
  return Math.max(window.innerHeight, document.documentElement?.clientHeight ?? 0, 0);
}

function getDefaultFloatingPanelLayout(): FloatingPanelLayout {
  const viewportWidth = getViewportWidth();
  const viewportHeight = getViewportHeight();
  const maxWidth = Math.max(FLOATING_PANEL_MIN_WIDTH, viewportWidth - FLOATING_PANEL_MARGIN * 2);
  const maxHeight = Math.max(FLOATING_PANEL_MIN_HEIGHT, viewportHeight - FLOATING_PANEL_MARGIN * 2);
  const width = clamp(FLOATING_PANEL_DEFAULT_WIDTH, FLOATING_PANEL_MIN_WIDTH, maxWidth);
  const height = clamp(FLOATING_PANEL_DEFAULT_HEIGHT, FLOATING_PANEL_MIN_HEIGHT, maxHeight);
  const top = clamp(
    FLOATING_PANEL_DEFAULT_TOP,
    FLOATING_PANEL_MARGIN,
    Math.max(FLOATING_PANEL_MARGIN, viewportHeight - FLOATING_PANEL_MARGIN - height)
  );
  const left = clamp(
    FLOATING_PANEL_MARGIN,
    FLOATING_PANEL_MARGIN,
    Math.max(FLOATING_PANEL_MARGIN, viewportWidth - FLOATING_PANEL_MARGIN - width)
  );

  return {
    undocked: false,
    left,
    top,
    width,
    height
  };
}

function normalizeFloatingPanelLayout(input: Partial<FloatingPanelLayout>): FloatingPanelLayout {
  const defaults = getDefaultFloatingPanelLayout();
  const viewportWidth = getViewportWidth();
  const viewportHeight = getViewportHeight();

  const maxWidth = Math.max(FLOATING_PANEL_MIN_WIDTH, viewportWidth - FLOATING_PANEL_MARGIN * 2);
  const maxHeight = Math.max(FLOATING_PANEL_MIN_HEIGHT, viewportHeight - FLOATING_PANEL_MARGIN * 2);
  const width = clamp(typeof input.width === 'number' ? input.width : defaults.width, FLOATING_PANEL_MIN_WIDTH, maxWidth);
  const height = clamp(typeof input.height === 'number' ? input.height : defaults.height, FLOATING_PANEL_MIN_HEIGHT, maxHeight);

  const leftMin = FLOATING_PANEL_MARGIN;
  const leftMax = Math.max(leftMin, viewportWidth - FLOATING_PANEL_MARGIN - width);
  const topMin = FLOATING_PANEL_MARGIN;
  const topMax = Math.max(topMin, viewportHeight - FLOATING_PANEL_MARGIN - height);

  return {
    undocked: Boolean(input.undocked),
    left: clamp(typeof input.left === 'number' ? input.left : defaults.left, leftMin, leftMax),
    top: clamp(typeof input.top === 'number' ? input.top : defaults.top, topMin, topMax),
    width,
    height
  };
}

function readFloatingPanelLayout(preferences: PageStorage): FloatingPanelLayout | null {
  try {
    const raw = preferences.getItem(PANEL_LAYOUT_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<FloatingPanelLayout> | null;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }

    return normalizeFloatingPanelLayout(parsed);
  } catch {
    return null;
  }
}

function writeFloatingPanelLayout(preferences: PageStorage, layout: FloatingPanelLayout): void {
  try {
    preferences.setItem(PANEL_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    console.warn('[cleanedin] Could not save panel geometry');
  }
}

function readPanelRectLayout(panel: HTMLElement): FloatingPanelLayout {
  const rect = panel.getBoundingClientRect();
  return normalizeFloatingPanelLayout({
    undocked: panel.dataset.mount === 'fixed',
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height
  });
}

function clearPanelInlineLayoutStyles(panel: HTMLElement): void {
  panel.style.removeProperty('left');
  panel.style.removeProperty('top');
  panel.style.removeProperty('width');
  panel.style.removeProperty('height');
  panel.style.removeProperty('min-width');
  panel.style.removeProperty('max-width');
}

function applyFixedPanelLayout(panel: HTMLElement, layout: FloatingPanelLayout): void {
  panel.style.left = `${layout.left}px`;
  panel.style.top = `${layout.top}px`;
  panel.style.width = `${layout.width}px`;
  panel.style.height = `${layout.height}px`;
}

function isPopupHeightMessage(value: unknown): value is PopupHeightMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'source' in value &&
    'type' in value &&
    'height' in value &&
    (value as { source?: unknown }).source === POPUP_MESSAGE_SOURCE &&
    (value as { type?: unknown }).type === POPUP_HEIGHT_MESSAGE_TYPE &&
    typeof (value as { height?: unknown }).height === 'number'
  );
}

function getFloatingPanelFrameWrap(panel: HTMLElement): HTMLElement | null {
  return panel.querySelector<HTMLElement>('.cleanedin-floating-options__frame-wrap');
}

function getFloatingPanelFrame(panel: HTMLElement): HTMLIFrameElement | null {
  return panel.querySelector<HTMLIFrameElement>('.cleanedin-floating-options__frame');
}

function readReportedPopupHeight(panel: HTMLElement): number | null {
  const raw = panel.getAttribute(FLOATING_PANEL_POPUP_HEIGHT_ATTR);
  if (!raw) {
    return null;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return Math.round(parsed);
}

function syncEmbeddedPopupHeight(panel: HTMLElement): void {
  const frameWrap = getFloatingPanelFrameWrap(panel);
  const iframe = getFloatingPanelFrame(panel);
  if (!frameWrap || !iframe) {
    return;
  }

  if (panel.dataset.mount !== 'rail') {
    frameWrap.style.removeProperty('height');
    iframe.style.removeProperty('height');
    return;
  }

  const reportedHeight = readReportedPopupHeight(panel);
  if (!reportedHeight) {
    frameWrap.style.removeProperty('height');
    iframe.style.removeProperty('height');
    return;
  }

  frameWrap.style.height = `${reportedHeight}px`;
  iframe.style.height = `${reportedHeight}px`;
}

function getMeasuredWidth(element: HTMLElement | null | undefined): number | null {
  if (!element) {
    return null;
  }

  const width = element.getBoundingClientRect().width;
  if (!Number.isFinite(width) || width <= 0) {
    return null;
  }

  return width;
}

function resolveDockedPanelWidth(panel: HTMLElement, railMountTarget: HTMLElement): number | null {
  const widthCandidates = new Set<number>();

  const registerWidth = (width: number | null): void => {
    if (typeof width !== 'number') {
      return;
    }

    widthCandidates.add(Math.max(0, Math.floor(width)));
  };

  for (const node of railWidthReferences(panel, railMountTarget)) registerWidth(getMeasuredWidth(node));

  if (widthCandidates.size === 0) {
    return null;
  }

  return Math.max(0, Math.min(...widthCandidates));
}

function applyRailPanelLayout(panel: HTMLElement, railMountTarget: HTMLElement): void {
  clearPanelInlineLayoutStyles(panel);
  panel.style.width = '100%';
  panel.style.minWidth = '0px';

  const dockedWidth = resolveDockedPanelWidth(panel, railMountTarget);
  if (typeof dockedWidth === 'number' && dockedWidth > 0) {
    panel.style.maxWidth = `${dockedWidth}px`;
  } else {
    panel.style.maxWidth = '100%';
  }

  syncEmbeddedPopupHeight(panel);
}

function syncDockButtonVisibility(panel: HTMLElement): void {
  const dockButton = panel.querySelector<HTMLButtonElement>('.cleanedin-floating-options__dock-btn');
  if (!dockButton) {
    return;
  }

  dockButton.hidden = panel.dataset.mount !== 'fixed';
}

function mountPanelAsFixed(panel: HTMLElement, rawLayout: Partial<FloatingPanelLayout>): FloatingPanelLayout {
  const nextLayout = normalizeFloatingPanelLayout({ ...rawLayout, undocked: true });
  panel.dataset.mount = 'fixed';
  if (panel.parentElement !== document.body) {
    document.body.appendChild(panel);
  }

  clearPanelInlineLayoutStyles(panel);
  applyFixedPanelLayout(panel, nextLayout);
  syncEmbeddedPopupHeight(panel);
  syncDockButtonVisibility(panel);
  return nextLayout;
}

function mountPanelAsRail(panel: HTMLElement, railMountTarget: HTMLElement): void {
  lastKnownRailMountTarget = railMountTarget;
  const anchor = resolveRailInsertionAnchor(railMountTarget);
  if (anchor?.parentElement) {
    anchor.parentElement.insertBefore(panel, anchor.nextSibling);
  } else {
    railMountTarget.append(panel);
  }

  panel.dataset.mount = 'rail';
  applyRailPanelLayout(panel, railMountTarget);
  syncDockButtonVisibility(panel);
}

function undockPanel(panel: HTMLElement, preferences: PageStorage): FloatingPanelLayout {
  const currentLayout = readPanelRectLayout(panel);
  const undockedLayout = mountPanelAsFixed(panel, { ...currentLayout, undocked: true });
  writeFloatingPanelLayout(preferences, undockedLayout);
  return undockedLayout;
}

function dockPanel(panel: HTMLElement, preferences: PageStorage): boolean {
  const railMountTarget =
    (lastKnownRailMountTarget && lastKnownRailMountTarget.isConnected ? lastKnownRailMountTarget : null) ??
    resolveLinkedInLeftRailMountTarget();
  if (!railMountTarget) {
    return false;
  }

  const currentLayout = readPanelRectLayout(panel);
  writeFloatingPanelLayout(preferences, { ...currentLayout, undocked: false });
  mountPanelAsRail(panel, railMountTarget);
  return true;
}

function setupFloatingPanelInteractions(panel: HTMLElement, preferences: PageStorage): void {
  if (panel.getAttribute('data-cleanedin-panel-ready') === '1') {
    syncEmbeddedPopupHeight(panel);
    syncDockButtonVisibility(panel);
    return;
  }

  const header = panel.querySelector<HTMLElement>('.cleanedin-floating-options__header');
  const resizeHandle = panel.querySelector<HTMLElement>('.cleanedin-floating-options__resize-handle');
  const dockButton = panel.querySelector<HTMLButtonElement>('.cleanedin-floating-options__dock-btn');
  const iframe = getFloatingPanelFrame(panel);

  if (!header || !resizeHandle || !dockButton || !iframe) {
    return;
  }

  panel.setAttribute('data-cleanedin-panel-ready', '1');

  const syncFrameHeightFromMessage = (event: MessageEvent): void => {
    if (!panel.isConnected) {
      window.removeEventListener('message', syncFrameHeightFromMessage);
      return;
    }

    if (event.source !== iframe.contentWindow) {
      return;
    }

    if (!isPopupHeightMessage(event.data)) {
      return;
    }

    panel.setAttribute(FLOATING_PANEL_POPUP_HEIGHT_ATTR, String(Math.max(1, Math.round(event.data.height))));
    syncEmbeddedPopupHeight(panel);
  };

  window.addEventListener('message', syncFrameHeightFromMessage);

  const setPointerCaptureIfSupported = (target: HTMLElement, pointerId: number): void => {
    if (typeof target.setPointerCapture === 'function') {
      target.setPointerCapture(pointerId);
    }
  };

  const releasePointerCaptureIfSupported = (target: HTMLElement, pointerId: number): void => {
    if (typeof target.hasPointerCapture === 'function' && target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  };

  const stopGesture = (
    pointerId: number,
    move: (event: PointerEvent) => void,
    finish: (event: PointerEvent) => void
  ): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    releasePointerCaptureIfSupported(header, pointerId);
    releasePointerCaptureIfSupported(resizeHandle, pointerId);
  };

  const startDrag = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }

    if (event.target instanceof Element && event.target.closest('button')) {
      return;
    }

    event.preventDefault();
    let currentLayout = undockPanel(panel, preferences);
    const pointerId = event.pointerId;
    const startLeft = currentLayout.left;
    const startTop = currentLayout.top;
    const startX = event.clientX;
    const startY = event.clientY;

    panel.dataset.dragging = 'true';
    setPointerCaptureIfSupported(header, pointerId);

    const move = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }

      currentLayout = normalizeFloatingPanelLayout({
        undocked: true,
        left: startLeft + (moveEvent.clientX - startX),
        top: startTop + (moveEvent.clientY - startY),
        width: currentLayout.width,
        height: currentLayout.height
      });
      applyFixedPanelLayout(panel, currentLayout);
    };

    const finish = (finishEvent: PointerEvent): void => {
      if (finishEvent.pointerId !== pointerId) {
        return;
      }

      panel.removeAttribute('data-dragging');
      stopGesture(pointerId, move, finish);
      currentLayout = normalizeFloatingPanelLayout({ ...readPanelRectLayout(panel), undocked: true });
      applyFixedPanelLayout(panel, currentLayout);
      writeFloatingPanelLayout(preferences, currentLayout);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const startResize = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    let currentLayout = undockPanel(panel, preferences);
    const pointerId = event.pointerId;
    const startWidth = currentLayout.width;
    const startHeight = currentLayout.height;
    const startLeft = currentLayout.left;
    const startTop = currentLayout.top;
    const startX = event.clientX;
    const startY = event.clientY;

    panel.dataset.resizing = 'true';
    setPointerCaptureIfSupported(resizeHandle, pointerId);

    const move = (moveEvent: PointerEvent): void => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }

      currentLayout = normalizeFloatingPanelLayout({
        undocked: true,
        left: startLeft,
        top: startTop,
        width: startWidth + (moveEvent.clientX - startX),
        height: startHeight + (moveEvent.clientY - startY)
      });
      applyFixedPanelLayout(panel, currentLayout);
    };

    const finish = (finishEvent: PointerEvent): void => {
      if (finishEvent.pointerId !== pointerId) {
        return;
      }

      panel.removeAttribute('data-resizing');
      stopGesture(pointerId, move, finish);
      currentLayout = normalizeFloatingPanelLayout({ ...readPanelRectLayout(panel), undocked: true });
      applyFixedPanelLayout(panel, currentLayout);
      writeFloatingPanelLayout(preferences, currentLayout);
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  header.addEventListener('pointerdown', startDrag);
  resizeHandle.addEventListener('pointerdown', startResize);
  dockButton.addEventListener('pointerdown', (event) => {
    event.stopPropagation();
  });
  dockButton.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    dockPanel(panel, preferences);
  });

  syncDockButtonVisibility(panel);
}

function getFloatingPanelRoot(popupUrl: string): HTMLElement {
  const panel = document.createElement('section');
  panel.id = FLOATING_PANEL_ID;
  panel.setAttribute('data-cleanedin-ui', '1');
  panel.setAttribute('data-mount', 'rail');

  const header = document.createElement('header');
  header.className = 'cleanedin-floating-options__header';

  const title = document.createElement('strong');
  title.textContent = 'CleanedIn Options';

  const headerActions = document.createElement('div');
  headerActions.className = 'cleanedin-floating-options__actions';

  const dockButton = document.createElement('button');
  dockButton.type = 'button';
  dockButton.className = 'cleanedin-floating-options__dock-btn';
  dockButton.textContent = 'Dock';
  dockButton.hidden = true;

  const frameWrap = document.createElement('div');
  frameWrap.className = 'cleanedin-floating-options__frame-wrap';

  const iframe = document.createElement('iframe');
  iframe.className = 'cleanedin-floating-options__frame';
  iframe.src = popupUrl;
  iframe.title = 'CleanedIn options';
  iframe.scrolling = 'no';

  const resizeHandle = document.createElement('button');
  resizeHandle.type = 'button';
  resizeHandle.className = 'cleanedin-floating-options__resize-handle';
  resizeHandle.setAttribute('aria-label', 'Resize options panel');

  headerActions.appendChild(dockButton);
  header.append(title, headerActions);
  frameWrap.appendChild(iframe);
  panel.append(header, frameWrap, resizeHandle);

  return panel;
}

const CATEGORY_BADGE_LABELS = {
  ad: 'ads/promoted',
  suggested: 'suggested',
  recommendation: 'recommendation',
  liked: 'liked',
  loved: 'loved',
  supported: 'supported',
  celebrated: 'celebrated',
  funny: 'funny',
  insightful: 'insightful',
  commented: 'commented',
  followed: 'followed/following',
  shared: 'shared/reposted',
  video: 'video',
  poll: 'poll',
  image: 'image',
  link: 'link',
  carousel: 'carousel/document'
} as const;

const CONNECTION_LEVEL_LABELS = {
  following: 'following',
  first: '1st',
  second: '2nd',
  third_plus: '3rd+'
} as const;

const PROFILE_TYPE_LABELS = {
  individual: 'individual',
  company: 'company',
  group: 'group',
  other: 'other'
} as const;

const REACTION_CATEGORIES = new Set(['liked', 'loved', 'supported', 'celebrated', 'funny', 'insightful', 'commented']);

function formatActorName(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const value = raw.trim();
  if (!value) {
    return null;
  }

  if (/[A-Z]/.test(value)) {
    return value;
  }

  return value
    .split(/\s+/)
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1))
    .join(' ');
}

function getPrimaryActorName(post: PostFacts): string | null {
  return formatActorName(post.actorNames[0] ?? null);
}

function formatKeywordList(keywords: readonly string[]): string {
  return keywords
    .map((keyword) => keyword.trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((keyword) => `"${keyword}"`)
    .join(', ');
}

function getBadgeTone({ primaryReason: reason }: PostDecision): string {
  switch (reason?.kind) {
    case 'category_match':
      if (reason.category === 'ad') return 'ad';
      if (reason.category === 'suggested' || reason.category === 'recommendation') return 'suggested';
      if (REACTION_CATEGORIES.has(reason.category)) return 'reaction';
      return reason.category === 'followed' ? 'connection' : 'media';
    case 'connection_level_match': return 'connection';
    case 'profile_type_match': return 'profile';
    case 'hidden_name_match': return 'name';
    case 'age_exceeded': return 'age';
    case 'include_keyword_miss':
    case 'exclude_keyword_match': return 'keyword';
    default: return 'generic';
  }
}

function badgeText(post: PostFacts, { primaryReason: reason }: PostDecision): string {
  switch (reason?.kind) {
    case 'category_match': {
      const { category } = reason;
      const actorName = getPrimaryActorName(post);
      if (category === 'followed' && post.connectionLevel) {
        return `Post hidden (${CONNECTION_LEVEL_LABELS[post.connectionLevel]})`;
      }
      if (category === 'followed' && actorName) return `Post hidden: followed by ${actorName}`;
      if (REACTION_CATEGORIES.has(category) && actorName) {
        return `Post hidden: ${CATEGORY_BADGE_LABELS[category]} by ${actorName}`;
      }
      return `Post hidden: ${CATEGORY_BADGE_LABELS[category]}`;
    }
    case 'connection_level_match':
      return `Post hidden (${CONNECTION_LEVEL_LABELS[reason.matchedConnectionLevel]})`;
    case 'profile_type_match':
      return `Post hidden (${PROFILE_TYPE_LABELS[reason.matchedProfileType]})`;
    case 'age_exceeded': {
      const days = reason.ageLimitDays;
      return `Post hidden (older than ${days} day${days === 1 ? '' : 's'})`;
    }
    case 'hidden_name_match': {
      const name = formatActorName(reason.matchedName) ?? getPrimaryActorName(post);
      return name ? `Post hidden (name: ${name})` : 'Post hidden (name filter)';
    }
    case 'exclude_keyword_match':
      return `Post hidden (keyword: "${reason.matchedKeyword}")`;
    case 'include_keyword_miss':
      return `Post hidden (missing include: ${formatKeywordList(reason.missingKeywords)})`;
    default: return 'Post hidden (rule match)';
  }
}

function isBadgeElement(node: Element | null): node is HTMLElement {
  return node instanceof HTMLElement && node.classList.contains(BADGE_CLASS);
}

function findAdjacentBadge(root: HTMLElement): HTMLElement | null {
  const previous = root.previousElementSibling;
  return isBadgeElement(previous) ? previous : null;
}

function removeAdjacentBadge(root: HTMLElement): void {
  findAdjacentBadge(root)?.remove();
}

function findBadgesByPostId(postId: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`.${BADGE_CLASS}[${BADGE_FOR_ATTR}]`)].filter(
    (badge) => badge.getAttribute(BADGE_FOR_ATTR) === postId
  );
}

function removeBadgesByPostId(postId: string): void {
  for (const badge of findBadgesByPostId(postId)) {
    badge.remove();
  }
}

function pruneStaleBadges(): void {
  for (const badge of document.querySelectorAll<HTMLElement>(`.${BADGE_CLASS}[${BADGE_FOR_ATTR}]`)) {
    const postId = badge.getAttribute(BADGE_FOR_ATTR);
    const root = badge.nextElementSibling;
    const isValidAdjacentRoot =
      postId &&
      root instanceof HTMLElement &&
      root.isConnected &&
      root.getAttribute(POST_ID_ATTR) === postId &&
      root.classList.contains(HIDDEN_CLASS);

    if (!isValidAdjacentRoot) {
      badge.remove();
    }
  }
}

function showPost(root: HTMLElement, postId: string): void {
  root.classList.remove(HIDDEN_CLASS);
  root.removeAttribute('data-cleanedin-hidden');
  root.setAttribute(POST_ID_ATTR, postId);
  removeBadgesByPostId(postId);
  removeAdjacentBadge(root);
}

function hidePost(root: HTMLElement): void {
  root.classList.add(HIDDEN_CLASS);
  root.setAttribute('data-cleanedin-hidden', 'true');
}

function mountBadge(post: ExtractedPost, decision: PostDecision): void {
  const { handle: { root }, identity: { postId } } = post;
  if (!root.parentElement) {
    return;
  }

  const adjacentBadge = findAdjacentBadge(root);
  if (adjacentBadge && adjacentBadge.getAttribute(BADGE_FOR_ATTR) === postId) {
    const textEl = adjacentBadge.querySelector('span');
    if (textEl) {
      textEl.textContent = badgeText(post.facts, decision);
    }

    adjacentBadge.dataset.cleanedinTone = getBadgeTone(decision);
    return;
  }

  if (adjacentBadge) {
    adjacentBadge.remove();
  }

  removeBadgesByPostId(postId);

  const existing = findAdjacentBadge(root);
  if (existing) {
    const textEl = existing.querySelector('span');
    if (textEl) {
      textEl.textContent = badgeText(post.facts, decision);
    }

    existing.dataset.cleanedinTone = getBadgeTone(decision);
    return;
  }

  const badge = document.createElement('div');
  badge.className = BADGE_CLASS;
  badge.setAttribute(BADGE_FOR_ATTR, postId);
  badge.setAttribute('data-cleanedin-ui', '1');
  badge.dataset.cleanedinTone = getBadgeTone(decision);

  const text = document.createElement('span');
  text.textContent = badgeText(post.facts, decision);

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Show once';
  button.addEventListener('click', () => {
    temporaryRevealPostIds.add(postId);
    showPost(root, postId);
  });

  badge.append(text, button);
  root.parentElement.insertBefore(badge, root);
}

export function clearTemporaryReveals(): void {
  temporaryRevealPostIds.clear();
}

export function clearAllHiddenBadges(): void {
  for (const badge of document.querySelectorAll<HTMLElement>(`.${BADGE_CLASS}`)) {
    badge.remove();
  }
}

export function ensureFloatingOptionsPanel({ popupUrl, preferences }: PanelOptions): void {
  const existing = document.getElementById(FLOATING_PANEL_ID);
  const panel = existing instanceof HTMLElement ? existing : getFloatingPanelRoot(popupUrl);
  setupFloatingPanelInteractions(panel, preferences);
  const railMountTarget = resolveLinkedInLeftRailMountTarget();
  if (railMountTarget) {
    lastKnownRailMountTarget = railMountTarget;
  }

  const storedLayout = readFloatingPanelLayout(preferences);
  if (storedLayout?.undocked) {
    mountPanelAsFixed(panel, storedLayout);
    return;
  }

  if (railMountTarget) {
    mountPanelAsRail(panel, railMountTarget);
    return;
  }

  mountPanelAsFixed(panel, storedLayout ?? getDefaultFloatingPanelLayout());
}

export function removeFloatingOptionsPanel(): void {
  document.getElementById(FLOATING_PANEL_ID)?.remove();
}

export function applyPostRendering(post: ExtractedPost, decision: PostDecision, settings: FilterSettings): void {
  const { handle: { root }, identity: { postId } } = post;
  if (!root.isConnected) {
    temporaryRevealPostIds.delete(postId);
    removeBadgesByPostId(postId);
    return;
  }

  root.setAttribute(POST_ID_ATTR, postId);
  pruneStaleBadges();

  if (temporaryRevealPostIds.has(postId)) {
    showPost(root, postId);
    return;
  }

  if (decision.hide) {
    if (settings.showBadgeOnHidden && !root.parentElement) {
      // Keep post visible when a contextual badge cannot be mounted.
      showPost(root, postId);
      return;
    }

    hidePost(root);
    if (settings.showBadgeOnHidden) {
      mountBadge(post, decision);
    } else {
      removeBadgesByPostId(postId);
      removeAdjacentBadge(root);
    }
    return;
  }

  showPost(root, postId);
}
