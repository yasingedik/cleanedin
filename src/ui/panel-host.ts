import { createFeedStatus, type FeedStatusSource } from './feed-status';
import { readPanelHeight } from './panel-message';
import type { PageStorage } from '../platform/contracts';
import { PANEL_LAYOUT_KEY } from '../settings/panel-preferences';

const FLOATING_PANEL_ID = 'cleanedin-floating-options';
const FLOATING_PANEL_POPUP_HEIGHT_ATTR = 'data-cleanedin-popup-height';
const FLOATING_PANEL_MARGIN = 12;
const FLOATING_PANEL_DEFAULT_TOP = 84;
const FLOATING_PANEL_DEFAULT_WIDTH = 330;
const FLOATING_PANEL_DEFAULT_HEIGHT = 620;
const FLOATING_PANEL_MIN_WIDTH = 260;
const FLOATING_PANEL_MIN_HEIGHT = 320;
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
  const width = clamp(
    typeof input.width === 'number' ? input.width : defaults.width,
    FLOATING_PANEL_MIN_WIDTH,
    maxWidth
  );
  const height = clamp(
    typeof input.height === 'number' ? input.height : defaults.height,
    FLOATING_PANEL_MIN_HEIGHT,
    maxHeight
  );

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

  const reportedHeight = readReportedPopupHeight(panel);
  const mount = panel.dataset.mount;
  // In compact mode the wrapper scrolls beneath the fixed controls.
  // Keep the frame at its natural height so touch targets do not move
  // inside a second, independently scrolling viewport.
  if (mount === 'rail' && reportedHeight) frameWrap.style.height = `${reportedHeight}px`;
  else frameWrap.style.removeProperty('height');
  if (mount === 'fixed' || !reportedHeight) {
    iframe.style.removeProperty('height');
    return;
  }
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

interface RailAdapter {
  locate(): HTMLElement | null;
  anchor(rail: HTMLElement): HTMLElement | null;
  references(panel: HTMLElement, rail: HTMLElement): (HTMLElement | null)[];
}

export function createPanelHost(rail: RailAdapter) {
  let lastKnownRailMountTarget: HTMLElement | null = null;
  let mounted:
    | { panel: HTMLElement; listeners: AbortController; status?: ReturnType<typeof createFeedStatus> }
    | undefined;

  function resolveDockedPanelWidth(panel: HTMLElement, railMountTarget: HTMLElement): number | null {
    const widthCandidates = new Set<number>();

    const registerWidth = (width: number | null): void => {
      if (typeof width !== 'number') {
        return;
      }

      widthCandidates.add(Math.max(0, Math.floor(width)));
    };

    for (const node of rail.references(panel, railMountTarget)) registerWidth(getMeasuredWidth(node));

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

  // Preserve the embedded document and uncommitted drafts when supported.
  function place(panel: HTMLElement, parent: HTMLElement, before: ChildNode | null = null) {
    if (panel.isConnected && parent.isConnected && typeof parent.moveBefore === 'function') {
      parent.moveBefore(panel, before);
    } else {
      parent.insertBefore(panel, before);
    }
  }

  function mountPanelAsFixed(panel: HTMLElement, rawLayout: Partial<FloatingPanelLayout>): FloatingPanelLayout {
    const nextLayout = normalizeFloatingPanelLayout({ ...rawLayout, undocked: true });
    panel.dataset.mount = 'fixed';
    if (panel.parentElement !== document.body) {
      place(panel, document.body);
    }

    clearPanelInlineLayoutStyles(panel);
    applyFixedPanelLayout(panel, nextLayout);
    syncEmbeddedPopupHeight(panel);
    syncDockButtonVisibility(panel);
    return nextLayout;
  }

  function mountPanelAsRail(panel: HTMLElement, railMountTarget: HTMLElement): void {
    lastKnownRailMountTarget = railMountTarget;
    const anchor = rail.anchor(railMountTarget);
    if (anchor?.parentElement) {
      if (anchor.nextElementSibling !== panel) place(panel, anchor.parentElement, anchor.nextSibling);
    } else {
      if (railMountTarget.lastElementChild !== panel) place(panel, railMountTarget);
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
      rail.locate();
    if (!railMountTarget) {
      return false;
    }

    const currentLayout = readPanelRectLayout(panel);
    writeFloatingPanelLayout(preferences, { ...currentLayout, undocked: false });
    mountPanelAsRail(panel, railMountTarget);
    return true;
  }

  function setupFloatingPanelInteractions(
    panel: HTMLElement,
    preferences: PageStorage,
    signal: AbortSignal,
    popupUrl: string
  ): void {
    if (panel.getAttribute('data-cleanedin-panel-ready') === '1') {
      syncEmbeddedPopupHeight(panel);
      syncDockButtonVisibility(panel);
      return;
    }

    const header = panel.querySelector<HTMLElement>('.cleanedin-floating-options__header');
    const resizeHandle = panel.querySelector<HTMLElement>('.cleanedin-floating-options__resize-handle');
    const dockButton = panel.querySelector<HTMLButtonElement>('.cleanedin-floating-options__dock-btn');
    const iframe = getFloatingPanelFrame(panel);

    const toggle = panel.querySelector<HTMLButtonElement>('.cleanedin-floating-options__toggle');
    if (!header || !resizeHandle || !dockButton || !iframe || !toggle) {
      return;
    }

    panel.setAttribute('data-cleanedin-panel-ready', '1');
    toggle.addEventListener(
      'click',
      () => {
        const open = panel.toggleAttribute('data-expanded');
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? 'Close' : 'Open';
      },
      { signal }
    );
    const relayout = () => {
      if (panel.isConnected) layout(panel, preferences);
    };
    window.addEventListener('resize', relayout, { signal });
    window.matchMedia?.('(pointer: coarse)').addEventListener('change', relayout, { signal });

    // Keyboard alternatives to dragging the title and resize grip.
    header.tabIndex = 0;
    header.setAttribute('role', 'group');
    const adjust = (event: KeyboardEvent, resize: boolean) => {
      if (panel.dataset.mount === 'compact' || event.target !== event.currentTarget) return;
      const dx = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0;
      const dy = event.key === 'ArrowUp' ? -16 : event.key === 'ArrowDown' ? 16 : 0;
      if (!dx && !dy) return;
      event.preventDefault();
      const rect = readPanelRectLayout(panel);
      const next = mountPanelAsFixed(
        panel,
        resize
          ? { ...rect, width: rect.width + dx, height: rect.height + dy }
          : { ...rect, left: rect.left + dx, top: rect.top + dy }
      );
      writeFloatingPanelLayout(preferences, next);
      (resize ? resizeHandle : header).focus();
    };
    header.addEventListener('keydown', (event) => adjust(event, false), { signal });
    resizeHandle.addEventListener('keydown', (event) => adjust(event, true), { signal });

    const syncFrameHeightFromMessage = (event: MessageEvent): void => {
      if (!panel.isConnected) {
        window.removeEventListener('message', syncFrameHeightFromMessage);
        return;
      }

      const height = readPanelHeight(event, iframe, popupUrl);
      if (height === null) return;
      panel.setAttribute(FLOATING_PANEL_POPUP_HEIGHT_ATTR, String(height));
      syncEmbeddedPopupHeight(panel);
    };

    window.addEventListener('message', syncFrameHeightFromMessage, { signal });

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
      if (panel.dataset.mount === 'compact' || event.button !== 0) {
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
        if (panel.dataset.mount === 'compact' || moveEvent.pointerId !== pointerId) {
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
        if (panel.dataset.mount === 'compact') return;
        currentLayout = normalizeFloatingPanelLayout({ ...readPanelRectLayout(panel), undocked: true });
        applyFixedPanelLayout(panel, currentLayout);
        writeFloatingPanelLayout(preferences, currentLayout);
      };

      window.addEventListener('pointermove', move, { signal });
      window.addEventListener('pointerup', finish, { signal });
      window.addEventListener('pointercancel', finish, { signal });
    };

    const startResize = (event: PointerEvent): void => {
      if (panel.dataset.mount === 'compact' || event.button !== 0) {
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
        if (panel.dataset.mount === 'compact' || moveEvent.pointerId !== pointerId) {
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
        if (panel.dataset.mount === 'compact') return;
        currentLayout = normalizeFloatingPanelLayout({ ...readPanelRectLayout(panel), undocked: true });
        applyFixedPanelLayout(panel, currentLayout);
        writeFloatingPanelLayout(preferences, currentLayout);
      };

      window.addEventListener('pointermove', move, { signal });
      window.addEventListener('pointerup', finish, { signal });
      window.addEventListener('pointercancel', finish, { signal });
    };

    header.addEventListener('pointerdown', startDrag, { signal });
    resizeHandle.addEventListener('pointerdown', startResize, { signal });
    dockButton.addEventListener(
      'pointerdown',
      (event) => {
        event.stopPropagation();
      },
      { signal }
    );
    dockButton.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (dockPanel(panel, preferences)) header.focus();
      },
      { signal }
    );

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
    iframe.id = 'cleanedin-options-frame';

    const resizeHandle = document.createElement('button');
    resizeHandle.type = 'button';
    resizeHandle.className = 'cleanedin-floating-options__resize-handle';
    resizeHandle.setAttribute('aria-label', 'Resize options panel with arrow keys');

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'cleanedin-floating-options__toggle';
    toggle.setAttribute('aria-controls', iframe.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = 'Open';
    headerActions.append(dockButton, toggle);
    header.append(title, headerActions);
    frameWrap.appendChild(iframe);
    panel.append(header, frameWrap, resizeHandle);

    return panel;
  }

  function updateFeedStatus(status: FeedStatusSource['status']) {
    mounted?.status?.update(status);
  }

  function ensureFloatingOptionsPanel({ popupUrl, preferences }: PanelOptions, source?: FeedStatusSource): void {
    if (!mounted?.panel.isConnected) {
      removeFloatingOptionsPanel();
      const panel = getFloatingPanelRoot(popupUrl);
      const listeners = new AbortController();
      const status = source && createFeedStatus(source, listeners.signal);
      if (status) panel.insertBefore(status.row, getFloatingPanelFrameWrap(panel));
      mounted = { panel, listeners, status };
    }
    const { panel, listeners } = mounted;
    setupFloatingPanelInteractions(panel, preferences, listeners.signal, popupUrl);
    layout(panel, preferences);
  }

  function layout(panel: HTMLElement, preferences: PageStorage) {
    // A landscape phone or a tablet may have a desktop-sized viewport
    // but still rely on touch. Never require dragging to reach settings.
    const compact =
      window.innerWidth <= 600 || window.innerHeight < 350 || window.matchMedia?.('(pointer: coarse)').matches;
    const header = panel.querySelector<HTMLElement>('.cleanedin-floating-options__header')!;
    header.tabIndex = compact ? -1 : 0;
    header.setAttribute('aria-label', compact ? 'Options panel' : 'Move options panel with arrow keys');
    if (compact) {
      panel.dataset.mount = 'compact';
      clearPanelInlineLayoutStyles(panel);
      if (panel.parentElement !== document.body) place(panel, document.body);
      syncDockButtonVisibility(panel);
      syncEmbeddedPopupHeight(panel);
      return;
    }
    const railMountTarget = rail.locate();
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

  function removeFloatingOptionsPanel(): void {
    mounted?.listeners.abort();
    mounted?.panel.remove();
    mounted = undefined;
    lastKnownRailMountTarget = null;
  }

  return { ensureFloatingOptionsPanel, removeFloatingOptionsPanel, updateFeedStatus };
}
