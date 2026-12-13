import githubSponsorsIcon from './assets/github-sponsors.svg';
import koFiIcon from './assets/ko-fi.svg';
import { getConfiguredDonationOptions } from '../shared/donations';
import { ALL_CATEGORIES } from '../settings/schema';
import type { SettingsClient } from '../settings/commands';
import { mergePatch, type SettingsPatch } from '../settings/patch';
import type { PageStorage } from '../platform/contracts';
import type {
  CategoryActions,
  ConnectionLevel,
  ConnectionLevelActions,
  FilterAction,
  FilterSettings,
  PostCategory,
  ProfileType,
  ProfileTypeActions,
  ValueFilterAction
} from '../shared/types';

const CATEGORY_LABELS: Record<PostCategory, string> = {
  ad: 'Ads / Promoted',
  suggested: 'Suggested',
  recommendation: 'Recommended for you',
  liked: 'Liked',
  loved: 'Loved',
  supported: 'Supported',
  celebrated: 'Celebrated',
  funny: 'Funny',
  insightful: 'Insightful',
  commented: 'Commented',
  followed: 'Followed / Following',
  shared: 'Shared/Reposted',
  video: 'Video',
  poll: 'Poll',
  image: 'Image',
  link: 'Link',
  carousel: 'Carousel/Document'
};

const CONNECTION_LEVEL_OPTIONS: Array<{ value: ConnectionLevel; label: string }> = [
  { value: 'following', label: 'Following authors' },
  { value: 'first', label: '1st' },
  { value: 'second', label: '2nd' },
  { value: 'third_plus', label: '3rd+' }
];

const PROFILE_TYPE_OPTIONS: Array<{ value: ProfileType; label: string }> = [
  { value: 'individual', label: 'Individuals' },
  { value: 'group', label: 'Groups' },
  { value: 'company', label: 'Companies' },
  { value: 'other', label: 'Other profiles' }
];

const DONATION_ICONS = {
  github_sponsors: githubSponsorsIcon,
  ko_fi: koFiIcon
} as const;

type ActionModel = 'category' | 'value';
type AnyAction = FilterAction | ValueFilterAction;

const CATEGORY_ACTION_ORDER: FilterAction[] = ['show', 'hide'];
const VALUE_ACTION_ORDER: ValueFilterAction[] = ['off', 'hide'];

const ACTION_LABELS: Record<AnyAction, string> = {
  off: 'Off',
  show: 'Show',
  hide: 'Hide'
};
const SECTION_STATE_STORAGE_KEY = 'cleanedin-popup-section-state-v1';
const POPUP_MESSAGE_SOURCE = 'cleanedin-popup';
const POPUP_HEIGHT_MESSAGE_TYPE = 'popup-height';

function getElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing element: ${id}`);
  }

  return el as T;
}

const enabled = getElement<HTMLInputElement>('enabled');
const showBadgeOnHidden = getElement<HTMLInputElement>('showBadgeOnHidden');
const showInFeedOptionsPanel = getElement<HTMLInputElement>('showInFeedOptionsPanel');
const categories = getElement<HTMLDivElement>('categories');

const includeKeywords = getElement<HTMLTextAreaElement>('includeKeywords');
const includeKeywordsAction = getElement<HTMLButtonElement>('includeKeywordsAction');
const excludeKeywords = getElement<HTMLTextAreaElement>('excludeKeywords');
const excludeKeywordsAction = getElement<HTMLButtonElement>('excludeKeywordsAction');

const hiddenNames = getElement<HTMLTextAreaElement>('hiddenNames');
const hiddenNamesAction = getElement<HTMLButtonElement>('hiddenNamesAction');
const connectionLevelActionsContainer = getElement<HTMLDivElement>('connectionLevelActions');
const profileTypeActionsContainer = getElement<HTMLDivElement>('profileTypeActions');

const maxAgeDays = getElement<HTMLInputElement>('maxAgeDays');
const ageAction = getElement<HTMLButtonElement>('ageAction');

const debug = getElement<HTMLInputElement>('debug');
const exportBtn = getElement<HTMLButtonElement>('exportBtn');
const importBtn = getElement<HTMLButtonElement>('importBtn');
const importFile = getElement<HTMLInputElement>('importFile');
const donationLinks = getElement<HTMLDivElement>('donationLinks');
const status = getElement<HTMLParagraphElement>('status');

const drafts = new Set<HTMLTextAreaElement | HTMLInputElement>();

function parseList(input: string): string[] {
  const set = new Set(
    input
      .split(/\n|,/)
      .map((value) => value.trim())
      .filter(Boolean)
  );

  return [...set];
}

function setStatus(text: string): void {
  status.textContent = text;
  window.setTimeout(() => {
    if (status.textContent === text) {
      status.textContent = '';
    }
  }, 1500);
}

function applyPopupModeClass(): void {
  const mode = window.top === window ? 'standalone' : 'embedded';
  document.documentElement.dataset.cleanedinPopupMode = mode;
}

function isEmbeddedPopup(): boolean {
  return document.documentElement.dataset.cleanedinPopupMode === 'embedded';
}

function computeEmbeddedPopupHeight(): number {
  const popup = document.querySelector<HTMLElement>('.popup');
  const popupHeight = popup ? popup.getBoundingClientRect().height : 0;
  return Math.max(
    Math.ceil(popupHeight),
    document.body.scrollHeight,
    document.body.offsetHeight,
    document.documentElement.scrollHeight,
    document.documentElement.offsetHeight
  );
}

function reportEmbeddedPopupHeight(): void {
  if (!isEmbeddedPopup()) {
    return;
  }

  window.parent.postMessage(
    {
      source: POPUP_MESSAGE_SOURCE,
      type: POPUP_HEIGHT_MESSAGE_TYPE,
      height: computeEmbeddedPopupHeight()
    },
    '*'
  );
}

function setupEmbeddedPopupHeightReporting(): void {
  if (!isEmbeddedPopup()) {
    return;
  }

  const scheduleReport = (): void => {
    window.requestAnimationFrame(() => {
      reportEmbeddedPopupHeight();
    });
  };

  scheduleReport();
  window.addEventListener('load', scheduleReport);
  window.addEventListener('resize', scheduleReport);

  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => {
      scheduleReport();
    });

    observer.observe(document.body);
    const popup = document.querySelector<HTMLElement>('.popup');
    if (popup) {
      observer.observe(popup);
    }
  }
}

function setActionSwitch(button: HTMLButtonElement, action: AnyAction): void {
  button.dataset.action = action;
  button.textContent = ACTION_LABELS[action];
  button.classList.remove('action-off', 'action-show', 'action-hide');
  button.classList.add(`action-${action}`);
}

function readSectionState(preferences: PageStorage): Record<string, boolean> {
  try {
    const raw = preferences.getItem(SECTION_STATE_STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const normalized: Record<string, boolean> = {};

    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'boolean') {
        normalized[key] = value;
      }
    }

    return normalized;
  } catch {
    return {};
  }
}

function persistSectionState(preferences: PageStorage, state: Record<string, boolean>): void {
  try {
    preferences.setItem(SECTION_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore localStorage failures in private/incognito contexts.
  }
}

function applyPersistedSectionState(preferences: PageStorage): void {
  const state = readSectionState(preferences);
  const sections = document.querySelectorAll<HTMLDetailsElement>('details.section[data-section-key]');

  for (const section of sections) {
    const key = section.dataset.sectionKey;
    if (!key || !(key in state)) {
      continue;
    }

    section.open = state[key];
  }
}

function readActionSwitch(button: HTMLButtonElement): FilterAction {
  return button.dataset.action === 'hide' ? 'hide' : 'show';
}

function readValueActionSwitch(button: HTMLButtonElement): ValueFilterAction {
  return button.dataset.action === 'hide' ? 'hide' : 'off';
}

function toggleAction(button: HTMLButtonElement): void {
  const model = (button.dataset.actionModel as ActionModel | undefined) ?? 'category';

  if (model === 'value') {
    const current = readValueActionSwitch(button);
    const index = VALUE_ACTION_ORDER.indexOf(current);
    const next = VALUE_ACTION_ORDER[(index + 1) % VALUE_ACTION_ORDER.length];
    setActionSwitch(button, next);
    return;
  }

  const current = readActionSwitch(button);
  const index = CATEGORY_ACTION_ORDER.indexOf(current);
  const next = CATEGORY_ACTION_ORDER[(index + 1) % CATEGORY_ACTION_ORDER.length];
  setActionSwitch(button, next);
}

function renderDonationLinks(): void {
  donationLinks.innerHTML = '';

  const options = getConfiguredDonationOptions();
  if (options.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'support-empty';
    empty.textContent = 'No donation links configured yet.';
    donationLinks.appendChild(empty);
    return;
  }

  for (const option of options) {
    const link = document.createElement('a');
    link.className = 'donation-link';
    link.href = option.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';

    const icon = document.createElement('img');
    icon.className = 'donation-icon';
    icon.src = DONATION_ICONS[option.id];
    icon.alt = option.iconAlt;
    icon.loading = 'lazy';

    const textWrap = document.createElement('div');
    textWrap.className = 'donation-text';

    const label = document.createElement('span');
    label.textContent = option.label;

    const detail = document.createElement('small');
    detail.textContent = option.description;

    textWrap.append(label, detail);
    link.append(icon, textWrap);
    donationLinks.appendChild(link);
  }
}

function renderCategories(actions: CategoryActions): void {
  for (const category of ALL_CATEGORIES) {
    const existing = categories.querySelector<HTMLButtonElement>(`button[data-category="${category}"]`);
    if (existing) {
      setActionSwitch(existing, actions[category]);
      continue;
    }
    const card = document.createElement('div');
    card.className = 'category-card';

    const text = document.createElement('span');
    text.className = 'category-label';
    text.textContent = CATEGORY_LABELS[category];

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-switch';
    button.dataset.actionSwitch = '1';
    button.dataset.actionModel = 'category';
    button.dataset.category = category;
    setActionSwitch(button, actions[category]);

    card.append(text, button);
    categories.appendChild(card);
  }
}

function renderConnectionLevelActions(actions: ConnectionLevelActions): void {
  for (const option of CONNECTION_LEVEL_OPTIONS) {
    const existing = connectionLevelActionsContainer.querySelector<HTMLButtonElement>(`button[data-connection-level-action="${option.value}"]`);
    if (existing) {
      setActionSwitch(existing, actions[option.value]);
      continue;
    }
    const card = document.createElement('div');
    card.className = 'identity-action-card';

    const text = document.createElement('span');
    text.className = 'category-label';
    text.textContent = option.label;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-switch';
    button.dataset.actionSwitch = '1';
    button.dataset.actionModel = 'category';
    button.dataset.connectionLevelAction = option.value;
    setActionSwitch(button, actions[option.value]);

    card.append(text, button);
    connectionLevelActionsContainer.appendChild(card);
  }
}

function renderProfileTypeActions(actions: ProfileTypeActions): void {
  for (const option of PROFILE_TYPE_OPTIONS) {
    const existing = profileTypeActionsContainer.querySelector<HTMLButtonElement>(`button[data-profile-type-action="${option.value}"]`);
    if (existing) {
      setActionSwitch(existing, actions[option.value]);
      continue;
    }
    const card = document.createElement('div');
    card.className = 'identity-action-card';

    const text = document.createElement('span');
    text.className = 'category-label';
    text.textContent = option.label;

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-switch';
    button.dataset.actionSwitch = '1';
    button.dataset.actionModel = 'category';
    button.dataset.profileTypeAction = option.value;
    setActionSwitch(button, actions[option.value]);

    card.append(text, button);
    profileTypeActionsContainer.appendChild(card);
  }
}

function hydrate(settings: FilterSettings): void {
  enabled.checked = settings.enabled;
  showBadgeOnHidden.checked = settings.showBadgeOnHidden;
  showInFeedOptionsPanel.checked = settings.showInFeedOptionsPanel;
  renderCategories(settings.categoryActions);

  if (!drafts.has(includeKeywords)) includeKeywords.value = settings.includeKeywords.join('\n');
  setActionSwitch(includeKeywordsAction, settings.includeKeywordsAction);

  if (!drafts.has(excludeKeywords)) excludeKeywords.value = settings.excludeKeywords.join('\n');
  setActionSwitch(excludeKeywordsAction, settings.excludeKeywordsAction);

  if (!drafts.has(hiddenNames)) hiddenNames.value = settings.hiddenNames.join('\n');
  setActionSwitch(hiddenNamesAction, settings.hiddenNamesAction);

  renderConnectionLevelActions(settings.connectionLevelActions);
  renderProfileTypeActions(settings.profileTypeActions);

  if (!drafts.has(maxAgeDays)) maxAgeDays.value = settings.ageFilter.maxAgeDays?.toString() ?? '';
  setActionSwitch(ageAction, settings.ageFilter.action);
  maxAgeDays.disabled = settings.ageFilter.action === 'off';

  debug.checked = settings.debug;
}

function actionPatch(button: HTMLButtonElement): SettingsPatch {
  const { category, connectionLevelAction, profileTypeAction } = button.dataset;
  const action = readActionSwitch(button);
  if (category) return { categoryActions: { [category]: action } };
  if (connectionLevelAction) return { connectionLevelActions: { [connectionLevelAction]: action } };
  if (profileTypeAction) return { profileTypeActions: { [profileTypeAction]: action } };
  const value = readValueActionSwitch(button);
  if (button === ageAction) return { ageFilter: { action: value } };
  if (button === includeKeywordsAction) return { includeKeywordsAction: value };
  if (button === excludeKeywordsAction) return { excludeKeywordsAction: value };
  if (button === hiddenNamesAction) return { hiddenNamesAction: value };
  throw new Error('Unknown settings action');
}

function bindUIEvents(
  settings: SettingsClient, preferences: PageStorage,
  save: (patch: SettingsPatch) => void, importFileContents: (file: File) => void,
  waitForEdits: () => Promise<void>
): void {
  const sections = document.querySelectorAll<HTMLDetailsElement>('details.section[data-section-key]');
  for (const section of sections) {
    section.addEventListener('toggle', () => {
      const key = section.dataset.sectionKey;
      if (!key) return;
      const next = readSectionState(preferences);
      next[key] = section.open;
      persistSectionState(preferences, next);
    });
  }

  enabled.addEventListener('change', () => save({ enabled: enabled.checked }));
  showBadgeOnHidden.addEventListener('change', () => save({ showBadgeOnHidden: showBadgeOnHidden.checked }));
  showInFeedOptionsPanel.addEventListener('change', () => save({ showInFeedOptionsPanel: showInFeedOptionsPanel.checked }));
  debug.addEventListener('change', () => save({ debug: debug.checked }));

  function bindDraft(input: HTMLTextAreaElement | HTMLInputElement, read: () => SettingsPatch) {
    input.addEventListener('input', () => drafts.add(input));
    input.addEventListener('change', () => {
      drafts.delete(input);
      save(read());
    });
    input.addEventListener('blur', () => {
      if (drafts.delete(input)) save(read());
    });
  }
  bindDraft(includeKeywords, () => ({ includeKeywords: parseList(includeKeywords.value) }));
  bindDraft(excludeKeywords, () => ({ excludeKeywords: parseList(excludeKeywords.value) }));
  bindDraft(hiddenNames, () => ({ hiddenNames: parseList(hiddenNames.value) }));
  bindDraft(maxAgeDays, () => {
    const days = Math.floor(Number(maxAgeDays.value));
    return { ageFilter: { maxAgeDays: days >= 1 ? days : null } };
  });

  document.body.addEventListener('click', (event) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const button = target?.closest<HTMLButtonElement>('button[data-action-switch]');
    if (!button) return;
    toggleAction(button);
    maxAgeDays.disabled = readValueActionSwitch(ageAction) === 'off';
    save(actionPatch(button));
  });

  exportBtn.addEventListener('click', async () => {
    let exported: string;
    try {
      await waitForEdits();
      exported = await settings.exportSettings();
    } catch (error) {
      console.error('[cleanedin] Could not read settings for export:', error);
      setStatus('Export failed. Check extension storage and retry.');
      return;
    }
    const blob = new Blob([exported], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'cleanedin-settings.json';
    anchor.click();

    URL.revokeObjectURL(url);
    setStatus('Exported');
  });

  importBtn.addEventListener('click', () => importFile.click());

  importFile.addEventListener('change', () => {
    const file = importFile.files?.[0];
    if (file) importFileContents(file);
    importFile.value = '';
  });
}

export async function startPopup(settings: SettingsClient, preferences: PageStorage): Promise<void> {
  applyPopupModeClass();
  applyPersistedSectionState(preferences);
  renderDonationLinks();

  // Preserve only our unsaved edits over incoming snapshots. A time-based
  // suppression window would also hide unrelated changes from the other UI.
  const pending: SettingsPatch[] = [];
  let failed: SettingsPatch = {};
  let tail = Promise.resolve();
  let revision = 0;
  const watch = settings.watchSettings(
    (snapshot) => {
      let view = mergePatch(snapshot, failed);
      for (const edit of pending) view = mergePatch(view, edit);
      hydrate(view);
    },
    (error) => {
      console.error('[cleanedin] Failed to sync popup state from storage:', error);
      setStatus('Refresh failed. Reopen the popup to load saved settings.');
    }
  );
  window.addEventListener('pagehide', watch.dispose, { once: true });
  try {
    await watch.ready;
  } catch (error) {
    watch.dispose();
    throw error;
  }

  function save(edit: SettingsPatch) {
    pending.push(edit);
    const request = ++revision;
    status.textContent = '';
    tail = tail.then(async () => {
      // Preserve the existing retry-on-next-edit behavior, without resending
      // a stale copy of every other setting.
      const patch = mergePatch(failed, edit);
      try {
        await settings.save(patch);
        failed = {};
      } catch (error) {
        failed = patch;
        console.error('[cleanedin] Failed to save settings:', error);
        setStatus('Save failed. Check extension storage and retry.');
        return;
      } finally {
        pending.shift();
      }
      if (request === revision) setStatus('Saved');
      await watch.refresh().catch(() => undefined);
    });
  }

  function importFileContents(file: File) {
    const request = ++revision;
    status.textContent = '';
    tail = tail.then(async () => {
      try {
        await settings.importSettings(await file.text());
        failed = {};
        if (request === revision) setStatus('Imported');
        await watch.refresh().catch(() => undefined);
      } catch (error) {
        if (debug.checked) console.error('[cleanedin] Settings import error:', error);
        setStatus(error instanceof SyntaxError ? 'Invalid settings file' : 'Import failed. Check extension storage and retry.');
      }
    });
  }

  bindUIEvents(settings, preferences, save, importFileContents, () => tail);
  setupEmbeddedPopupHeightReporting();
}
