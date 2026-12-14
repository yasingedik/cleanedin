import { afterEach, describe, expect, it, vi } from 'vitest';
import { PostEffects } from '../../../src/ui/post-effects';
import { ensureFloatingOptionsPanel, removeFloatingOptionsPanel } from '../../../src/content/panel';
import { extractPostFeatures } from '../../../src/content/extractor';
import { ALL_CATEGORIES } from '../../../src/shared/schema';
import type { CategoryActions, FilterSettings, PostDecision, DecisionReason } from '../../../src/shared/types';

const effects = new PostEffects(extractPostFeatures);

const FLOATING_PANEL_LAYOUT_STORAGE_KEY = 'cleanedin:floating-panel-layout:v1';
const localStorageState = new Map<string, string>();

const panelOptions = {
  popupUrl: 'https://extension.example/popup.html',
  preferences: {
    getItem: (key: string) => localStorageState.get(key) ?? null,
    setItem(key: string, value: string) {
      localStorageState.set(key, value);
    }
  }
};

function createCategoryActions(action: 'show' | 'hide' = 'show'): CategoryActions {
  return ALL_CATEGORIES.reduce((acc, category) => {
    acc[category] = action;
    return acc;
  }, {} as CategoryActions);
}

function hidden(reason: DecisionReason): PostDecision {
  return { hide: true, reasons: [reason], primaryReason: reason, isUnknown: false };
}

const settings: FilterSettings = {
  enabled: true,
  categoryActions: {
    ...createCategoryActions('show'),
    ad: 'hide'
  },
  showBadgeOnHidden: true,
  showInFeedOptionsPanel: true,
  includeKeywords: [],
  includeKeywordsAction: 'off',
  excludeKeywords: [],
  excludeKeywordsAction: 'off',
  hiddenNames: [],
  hiddenNamesAction: 'off',
  connectionLevelActions: {
    following: 'show',
    first: 'show',
    second: 'show',
    third_plus: 'show'
  },
  profileTypeActions: {
    individual: 'show',
    group: 'show',
    company: 'show',
    other: 'show'
  },
  ageFilter: { maxAgeDays: null, action: 'off' },
  debug: false,
  schemaVersion: 6
};

const hideDecision = hidden({ kind: 'category_match', category: 'ad' });

function buildPost(postId = 'urn:li:activity:27000') {
  const root = document.createElement('article');
  root.setAttribute('data-urn', postId);
  document.body.appendChild(root);
  const post = extractPostFeatures(root);
  post.facts.labels = ['ad'];
  return post;
}

function mockElementRect(element: HTMLElement, width: number, height = 400): void {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON: () => ({})
    })
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  effects.dispose();
  removeFloatingOptionsPanel();
  localStorageState.delete(FLOATING_PANEL_LAYOUT_STORAGE_KEY);
  document.body.innerHTML = '';
});

describe('render temporary reveal lifecycle', () => {
  it('resets temporary reveal on route disposal', () => {
    const post = buildPost();

    effects.render(post, hideDecision, settings);
    expect(post.handle.root.classList.contains('cleanedin-hidden')).toBe(true);
    expect(document.querySelector('.cleanedin-badge span')?.textContent).toBe('Post hidden: ads/promoted');

    const badgeButton = document.querySelector<HTMLButtonElement>('.cleanedin-badge button');
    expect(badgeButton).not.toBeNull();
    badgeButton?.click();

    effects.render(post, hideDecision, settings);
    expect(post.handle.root.classList.contains('cleanedin-hidden')).toBe(false);

    effects.dispose();
    effects.render(post, hideDecision, settings);
    expect(post.handle.root.classList.contains('cleanedin-hidden')).toBe(true);

    post.handle.root.remove();
  });

  it('renders category badge with actor name for reactions', () => {
    const post = buildPost();
    post.facts.labels = ['liked'];
    post.facts.actorNames = ['Sample Person'];

    const decision = hidden({ kind: 'category_match', category: 'liked' });

    effects.render(post, decision, settings);
    expect(document.querySelector('.cleanedin-badge span')?.textContent).toBe('Post hidden: liked by Sample Person');

    post.handle.root.remove();
  });

  it('renders connection-level badge context for following authors filter', () => {
    const post = buildPost();
    post.facts.connectionLevel = 'following';

    const decision = hidden({ kind: 'connection_level_match', matchedConnectionLevel: 'following' });

    effects.render(post, decision, settings);
    expect(document.querySelector('.cleanedin-badge span')?.textContent).toBe('Post hidden (following)');

    post.handle.root.remove();
  });

  it('renders keyword and name context in badges', () => {
    const post = buildPost();

    const keywordDecision = hidden({ kind: 'exclude_keyword_match', matchedKeyword: 'crypto' });

    effects.render(post, keywordDecision, settings);
    expect(document.querySelector('.cleanedin-badge span')?.textContent).toBe('Post hidden (keyword: "crypto")');

    const nameDecision = hidden({ kind: 'hidden_name_match', matchedName: 'acme inc' });

    effects.render(post, nameDecision, settings);
    expect(document.querySelector('.cleanedin-badge span')?.textContent).toBe('Post hidden (name: Acme Inc)');

    post.handle.root.remove();
  });

  it('keeps a single badge per hidden post across repeated renders', () => {
    const post = buildPost();

    effects.render(post, hideDecision, settings);
    effects.render(post, hideDecision, settings);

    expect(document.querySelectorAll('.cleanedin-badge').length).toBe(1);
    expect(post.handle.root.classList.contains('cleanedin-hidden')).toBe(true);

    post.handle.root.remove();
  });

  it('removes stale orphan badge when a post rerenders with the same post id', () => {
    const firstPost = buildPost('urn:li:activity:27002');
    effects.render(firstPost, hideDecision, settings);
    expect(document.querySelectorAll('.cleanedin-badge').length).toBe(1);

    firstPost.handle.root.remove();

    const rerenderedRoot = document.createElement('article');
    rerenderedRoot.setAttribute('data-urn', 'urn:li:activity:27002');
    document.body.appendChild(rerenderedRoot);
    const secondPost = {
      ...firstPost,
      handle: { root: rerenderedRoot, contentRoot: rerenderedRoot }
    };

    effects.render(secondPost, hideDecision, settings);

    const badges = document.querySelectorAll<HTMLElement>('.cleanedin-badge');
    expect(badges.length).toBe(1);
    expect(badges[0]?.nextElementSibling).toBe(rerenderedRoot);

    rerenderedRoot.remove();
  });

  it('preserves show once reveal across rerender for the same logical post id', () => {
    const firstPost = buildPost('urn:li:activity:27001');
    effects.render(firstPost, hideDecision, settings);
    const badgeButton = document.querySelector<HTMLButtonElement>('.cleanedin-badge button');
    expect(badgeButton).not.toBeNull();
    badgeButton?.click();
    expect(firstPost.handle.root.classList.contains('cleanedin-hidden')).toBe(false);

    firstPost.handle.root.remove();

    const rerenderedRoot = document.createElement('article');
    rerenderedRoot.setAttribute('data-urn', 'urn:li:activity:27001');
    document.body.appendChild(rerenderedRoot);
    const secondPost = {
      ...firstPost,
      handle: { root: rerenderedRoot, contentRoot: rerenderedRoot }
    };

    effects.render(secondPost, hideDecision, settings);
    expect(rerenderedRoot.classList.contains('cleanedin-hidden')).toBe(false);

    effects.dispose();
    effects.render(secondPost, hideDecision, settings);
    expect(rerenderedRoot.classList.contains('cleanedin-hidden')).toBe(true);

    rerenderedRoot.remove();
  });
});

describe('floating options panel', () => {
  it('mounts as the last box inside the left rail stack', () => {
    const main = document.createElement('main');
    const rightAside = document.createElement('aside');
    rightAside.className = 'scaffold-layout__aside';
    rightAside.innerHTML = `<div class="artdeco-card"></div>`;

    const leftSidebar = document.createElement('div');
    leftSidebar.className = 'scaffold-layout__sidebar';
    leftSidebar.innerHTML = `
      <div class="scaffold-layout__sticky">
        <div class="rail-stack">
          <div class="artdeco-card" data-row="1"></div>
          <div class="artdeco-card" data-row="2"></div>
          <div class="artdeco-card" data-row="3"></div>
          <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
          <a href="https://www.linkedin.com/groups/">Groups</a>
          <a href="https://www.linkedin.com/events/">Events</a>
          <a href="https://www.linkedin.com/newsletters/">Newsletters</a>
        </div>
      </div>
    `;

    main.append(leftSidebar, rightAside);
    document.body.appendChild(main);

    ensureFloatingOptionsPanel(panelOptions);

    expect(leftSidebar.querySelector('iframe')?.src).toBe(panelOptions.popupUrl);
    const stack = leftSidebar.querySelector('.rail-stack');
    const thirdCard = stack?.querySelector('[data-row="3"]');
    expect(thirdCard).not.toBeNull();
    expect(thirdCard?.nextElementSibling?.id).toBe('cleanedin-floating-options');
    expect(stack?.querySelector('#cleanedin-floating-options')?.getAttribute('data-mount')).toBe('rail');
    expect(rightAside.querySelector('#cleanedin-floating-options')).toBeNull();
  });

  it('falls back to signal-based rail placement when scaffold classes are absent', () => {
    document.body.innerHTML = `
      <main>
        <div id="layout">
          <div id="left-column">
            <div id="left-stack">
              <section id="card-1">
                <div data-view-name="identity-module">
                  <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
                </div>
              </section>
              <section id="card-2">
                <a data-view-name="home-nav-left-rail-growth-widgets-profile-views" href="https://www.linkedin.com/me/profile-views/">
                  Profile viewers
                </a>
              </section>
              <section id="card-3">
                <a data-view-name="home-nav-left-rail-common-module-groups" href="https://www.linkedin.com/groups/">
                  Groups
                </a>
              </section>
            </div>
          </div>
        </div>
      </main>
    `;

    ensureFloatingOptionsPanel(panelOptions);

    const stack = document.getElementById('left-stack');
    expect(stack?.lastElementChild?.id).toBe('cleanedin-floating-options');
    expect(stack?.querySelector('#cleanedin-floating-options')?.getAttribute('data-mount')).toBe('rail');
  });

  it('mounts fixed with persisted undocked layout even when a rail mount is available', () => {
    document.body.innerHTML = `
      <main>
        <div class="scaffold-layout__sidebar">
          <div class="scaffold-layout__sticky">
            <div class="rail-stack">
              <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
              <a href="https://www.linkedin.com/groups/">Groups</a>
            </div>
          </div>
        </div>
      </main>
    `;

    panelOptions.preferences.setItem(
      FLOATING_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ undocked: true, left: 56, top: 96, width: 420, height: 500 })
    );

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    expect(panel?.getAttribute('data-mount')).toBe('fixed');
    expect(panel?.parentElement).toBe(document.body);
    expect(panel?.style.left).toBe('56px');
    expect(panel?.style.top).toBe('96px');
    expect(panel?.style.width).toBe('420px');
    expect(panel?.style.height).toBe('500px');
  });

  it('undocks and persists layout when dragging from the header', () => {
    document.body.innerHTML = `
      <main>
        <div class="scaffold-layout__sidebar">
          <div class="scaffold-layout__sticky">
            <div class="rail-stack">
              <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
              <a href="https://www.linkedin.com/groups/">Groups</a>
            </div>
          </div>
        </div>
      </main>
    `;

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    const header = panel?.querySelector<HTMLElement>('.cleanedin-floating-options__header');
    expect(panel?.getAttribute('data-mount')).toBe('rail');
    expect(header).not.toBeNull();

    header?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 120, clientY: 120 }));
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 200, clientY: 190 }));
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 200, clientY: 190 }));

    const persisted = JSON.parse(panelOptions.preferences.getItem(FLOATING_PANEL_LAYOUT_STORAGE_KEY) ?? '{}') as {
      undocked?: boolean;
      left?: number;
      top?: number;
    };

    expect(panel?.getAttribute('data-mount')).toBe('fixed');
    expect(panel?.parentElement).toBe(document.body);
    expect(persisted.undocked).toBe(true);
    expect(typeof persisted.left).toBe('number');
    expect(typeof persisted.top).toBe('number');
  });

  it('undocks and persists size when resizing from the corner handle', () => {
    document.body.innerHTML = `
      <main>
        <div class="scaffold-layout__sidebar">
          <div class="scaffold-layout__sticky">
            <div class="rail-stack">
              <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
              <a href="https://www.linkedin.com/groups/">Groups</a>
            </div>
          </div>
        </div>
      </main>
    `;

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    const handle = panel?.querySelector<HTMLElement>('.cleanedin-floating-options__resize-handle');
    expect(panel?.getAttribute('data-mount')).toBe('rail');
    expect(handle).not.toBeNull();

    handle?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 280, clientY: 380 }));
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 360, clientY: 460 }));
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 360, clientY: 460 }));

    const persisted = JSON.parse(panelOptions.preferences.getItem(FLOATING_PANEL_LAYOUT_STORAGE_KEY) ?? '{}') as {
      undocked?: boolean;
      width?: number;
      height?: number;
    };

    expect(panel?.getAttribute('data-mount')).toBe('fixed');
    expect(panel?.parentElement).toBe(document.body);
    expect(persisted.undocked).toBe(true);
    expect(typeof persisted.width).toBe('number');
    expect(typeof persisted.height).toBe('number');
  });

  it('docks back to the rail when Dock is clicked from fixed mode', () => {
    document.body.innerHTML = `
      <main>
        <div class="scaffold-layout__sidebar">
          <div class="scaffold-layout__sticky">
            <div class="rail-stack">
              <div class="artdeco-card" data-row="1"></div>
              <div class="artdeco-card" data-row="2"></div>
              <div class="artdeco-card" data-row="3"></div>
              <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
              <a href="https://www.linkedin.com/groups/">Groups</a>
            </div>
          </div>
        </div>
      </main>
    `;

    panelOptions.preferences.setItem(
      FLOATING_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ undocked: true, left: 64, top: 120, width: 380, height: 500 })
    );

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    const dockButton = panel?.querySelector<HTMLButtonElement>('.cleanedin-floating-options__dock-btn');
    const leftSidebar = document.querySelector<HTMLElement>('.scaffold-layout__sidebar');
    const stack = document.querySelector<HTMLElement>('.rail-stack');

    expect(panel?.getAttribute('data-mount')).toBe('fixed');
    expect(dockButton?.hidden).toBe(false);

    if (leftSidebar) {
      leftSidebar.className = 'mutated-left-rail';
    }

    dockButton?.click();

    const persisted = JSON.parse(panelOptions.preferences.getItem(FLOATING_PANEL_LAYOUT_STORAGE_KEY) ?? '{}') as {
      undocked?: boolean;
    };
    const thirdCard = stack?.querySelector('[data-row="3"]');

    expect(panel?.getAttribute('data-mount')).toBe('rail');
    expect(panel?.parentElement).not.toBe(document.body);
    expect(thirdCard?.nextElementSibling?.id).toBe('cleanedin-floating-options');
    expect(persisted.undocked).toBe(false);
  });

  it('sizes the docked panel to the available rail width when returning from fixed mode', () => {
    document.body.innerHTML = `
      <main>
        <div class="scaffold-layout__sidebar">
          <div class="scaffold-layout__sticky">
            <div class="rail-stack">
              <div class="artdeco-card" data-row="1"></div>
              <div class="artdeco-card" data-row="2"></div>
              <div class="artdeco-card" data-row="3"></div>
              <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
              <a href="https://www.linkedin.com/groups/">Groups</a>
            </div>
          </div>
        </div>
      </main>
    `;

    const sidebar = document.querySelector<HTMLElement>('.scaffold-layout__sidebar');
    const stack = document.querySelector<HTMLElement>('.rail-stack');
    const lastCard = stack?.querySelector<HTMLElement>('[data-row="3"]');

    if (sidebar) {
      mockElementRect(sidebar, 248);
    }
    if (stack) {
      mockElementRect(stack, 236);
    }
    if (lastCard) {
      mockElementRect(lastCard, 224);
    }

    panelOptions.preferences.setItem(
      FLOATING_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ undocked: true, left: 64, top: 120, width: 420, height: 500 })
    );

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    const dockButton = panel?.querySelector<HTMLButtonElement>('.cleanedin-floating-options__dock-btn');

    dockButton?.click();

    expect(panel?.getAttribute('data-mount')).toBe('rail');
    expect(panel?.style.width).toBe('100%');
    expect(panel?.style.minWidth).toBe('0px');
    expect(panel?.style.maxWidth).toBe('224px');
  });

  it('keeps compact mode separate from saved desktop position and keyboard resizing', () => {
    const saved = JSON.stringify({ undocked: true, left: 64, top: 120, width: 420, height: 500 });
    localStorageState.set(FLOATING_PANEL_LAYOUT_STORAGE_KEY, saved);
    ensureFloatingOptionsPanel(panelOptions);
    const panel = document.getElementById('cleanedin-floating-options')!;
    const resize = panel.querySelector<HTMLButtonElement>('.cleanedin-floating-options__resize-handle')!;
    const toggle = panel.querySelector<HTMLButtonElement>('.cleanedin-floating-options__toggle')!;
    const arrow = () => resize.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(panel.dataset.mount).toBe('fixed');
    vi.stubGlobal('innerWidth', 320);
    window.dispatchEvent(new Event('resize'));
    expect(panel.dataset.mount).toBe('compact');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    ensureFloatingOptionsPanel(panelOptions);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    arrow();
    expect(localStorageState.get(FLOATING_PANEL_LAYOUT_STORAGE_KEY)).toBe(saved);
    vi.stubGlobal('innerWidth', 1024);
    window.dispatchEvent(new Event('resize'));
    expect(panel.style.width).toBe('420px');
    expect(panel.style.left).toBe('64px');
    panel.getBoundingClientRect = () => new DOMRect(64, 120, 420, 500);
    arrow();
    expect(panel.style.width).toBe('436px');
    expect(document.activeElement).toBe(resize);
    expect(JSON.parse(localStorageState.get(FLOATING_PANEL_LAYOUT_STORAGE_KEY)!)).toMatchObject({ width: 436 });
  });

  it('applies embedded popup height reports to the docked iframe', () => {
    document.body.innerHTML = `
      <main>
        <div class="scaffold-layout__sidebar">
          <div class="scaffold-layout__sticky">
            <div class="rail-stack">
              <div class="artdeco-card" data-row="1"></div>
              <div class="artdeco-card" data-row="2"></div>
              <div class="artdeco-card" data-row="3"></div>
              <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
              <a href="https://www.linkedin.com/groups/">Groups</a>
            </div>
          </div>
        </div>
      </main>
    `;

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    const iframe = panel?.querySelector<HTMLIFrameElement>('.cleanedin-floating-options__frame');
    const frameWrap = panel?.querySelector<HTMLElement>('.cleanedin-floating-options__frame-wrap');

    expect(panel?.getAttribute('data-mount')).toBe('rail');
    expect(iframe).not.toBeNull();
    expect(frameWrap).not.toBeNull();

    const message = {
      origin: new URL(panelOptions.popupUrl).origin,
      data: { source: 'cleanedin-popup', type: 'popup-height', height: 612 },
      source: iframe!.contentWindow
    };
    for (const override of [
      { source: window },
      { origin: 'https://www.linkedin.com' },
      { origin: 'null' },
      { data: { ...message.data, type: 'settings' } },
      { data: { ...message.data, names: [] } },
      ...[0, -1, NaN, 1.5, 8193, '612'].map((height) => ({ data: { ...message.data, height } }))
    ]) {
      window.dispatchEvent(new MessageEvent('message', { ...message, ...override }));
      expect(frameWrap?.style.height).toBe('');
    }
    window.dispatchEvent(new MessageEvent('message', message));

    expect(frameWrap?.style.height).toBe('612px');
    expect(iframe?.style.height).toBe('612px');
  });

  it('docks into a sidebar that is a sibling of main in the current LinkedIn scaffold layout', () => {
    document.body.innerHTML = `
      <div class="scaffold-layout">
        <div class="scaffold-layout__content scaffold-layout__content--sidebar-main-aside">
          <aside class="scaffold-layout__sidebar">
            <div class="scaffold-layout__sticky">
              <div class="scaffold-layout__sticky-content">
                <div role="region" aria-label="Side Bar">
                  <div class="artdeco-card" data-row="1">
                    <a href="https://www.linkedin.com/in/sample-person/">Sample Person</a>
                  </div>
                  <div class="artdeco-card" data-row="2">
                    <a href="https://www.linkedin.com/me/profile-views/">Profile viewers</a>
                  </div>
                  <div class="artdeco-card" data-row="3">
                    <a href="https://www.linkedin.com/groups/">Groups</a>
                    <a href="https://www.linkedin.com/events/">Events</a>
                    <a href="https://www.linkedin.com/mynetwork/network-manager/newsletters">Newsletters</a>
                  </div>
                </div>
              </div>
            </div>
          </aside>
          <main aria-label="Main Feed">
            <div class="scaffold-finite-scroll__content" data-finite-scroll-hotkey-context="FEED"></div>
          </main>
        </div>
      </div>
    `;

    const sidebar = document.querySelector<HTMLElement>('.scaffold-layout__sidebar');
    const stickyContent = document.querySelector<HTMLElement>('.scaffold-layout__sticky-content');
    const railRegion = document.querySelector<HTMLElement>('[role="region"][aria-label="Side Bar"]');
    const lastCard = railRegion?.querySelector<HTMLElement>('[data-row="3"]');

    if (sidebar) {
      mockElementRect(sidebar, 260);
    }
    if (stickyContent) {
      mockElementRect(stickyContent, 248);
    }
    if (railRegion) {
      mockElementRect(railRegion, 236);
    }
    if (lastCard) {
      mockElementRect(lastCard, 224);
    }

    panelOptions.preferences.setItem(
      FLOATING_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ undocked: true, left: 80, top: 120, width: 420, height: 500 })
    );

    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    const dockButton = panel?.querySelector<HTMLButtonElement>('.cleanedin-floating-options__dock-btn');

    expect(panel?.getAttribute('data-mount')).toBe('fixed');

    dockButton?.click();

    expect(panel?.getAttribute('data-mount')).toBe('rail');
    expect(panel?.parentElement).toBe(railRegion);
    expect(railRegion?.lastElementChild?.id).toBe('cleanedin-floating-options');
    expect(panel?.style.maxWidth).toBe('224px');
  });

  it('does not render a header visibility switch in embedded mode', () => {
    ensureFloatingOptionsPanel(panelOptions);

    const panel = document.getElementById('cleanedin-floating-options');
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('input[type="checkbox"]')).toBeNull();

    removeFloatingOptionsPanel();
  });
});
