import githubSponsorsIcon from '../popup/assets/github-sponsors.svg';
import koFiIcon from '../popup/assets/ko-fi.svg';
import { getConfiguredDonationOptions } from '../shared/donations';
import { ALL_CATEGORIES } from '../settings/schema';
import type { SettingsClient } from '../settings/commands';
import { createSettingsModel } from './settings-model';
import type { SettingsPatch } from '../settings/patch';
import type { SectionPreferences } from '../settings/section-preferences';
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

function getElement<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing element: ${id}`);
  }

  return el as T;
}

export async function mountSettingsView(
  settings: SettingsClient,
  preferences: SectionPreferences,
  signal: AbortSignal
) {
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
    // Keep the result available to assistive technology until the next action.
    if (!signal.aborted) status.textContent = text;
  }

  function setActionSwitch(button: HTMLButtonElement, action: AnyAction): void {
    button.setAttribute('aria-pressed', String(action === 'hide'));
    button.dataset.action = action;
    button.textContent = ACTION_LABELS[action];
    button.classList.remove('action-off', 'action-show', 'action-hide');
    button.classList.add(`action-${action}`);
  }

  function applyPersistedSectionState(preferences: SectionPreferences): void {
    const state = preferences.read();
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
      button.setAttribute('aria-label', 'Hide ' + CATEGORY_LABELS[category]);
      button.dataset.category = category;
      setActionSwitch(button, actions[category]);

      card.append(text, button);
      categories.appendChild(card);
    }
  }

  function renderConnectionLevelActions(actions: ConnectionLevelActions): void {
    for (const option of CONNECTION_LEVEL_OPTIONS) {
      const existing = connectionLevelActionsContainer.querySelector<HTMLButtonElement>(
        `button[data-connection-level-action="${option.value}"]`
      );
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
      button.setAttribute('aria-label', 'Hide ' + option.label);
      button.dataset.connectionLevelAction = option.value;
      setActionSwitch(button, actions[option.value]);

      card.append(text, button);
      connectionLevelActionsContainer.appendChild(card);
    }
  }

  function renderProfileTypeActions(actions: ProfileTypeActions): void {
    for (const option of PROFILE_TYPE_OPTIONS) {
      const existing = profileTypeActionsContainer.querySelector<HTMLButtonElement>(
        `button[data-profile-type-action="${option.value}"]`
      );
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
      button.setAttribute('aria-label', 'Hide ' + option.label);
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

  applyPersistedSectionState(preferences);
  renderDonationLinks();
  const { save, importFileContents, exportSettings } = await createSettingsModel(settings, hydrate, setStatus, signal);
  if (signal.aborted) return;
  const sections = document.querySelectorAll<HTMLDetailsElement>('details.section[data-section-key]');
  for (const section of sections) {
    section.addEventListener(
      'toggle',
      () => {
        const key = section.dataset.sectionKey;
        if (!key) return;
        preferences.set(key, section.open);
      },
      { signal }
    );
  }

  enabled.addEventListener('change', () => save({ enabled: enabled.checked }), { signal });
  showBadgeOnHidden.addEventListener('change', () => save({ showBadgeOnHidden: showBadgeOnHidden.checked }), {
    signal
  });
  showInFeedOptionsPanel.addEventListener(
    'change',
    () => save({ showInFeedOptionsPanel: showInFeedOptionsPanel.checked }),
    { signal }
  );
  debug.addEventListener('change', () => save({ debug: debug.checked }), { signal });

  function bindDraft(input: HTMLTextAreaElement | HTMLInputElement, read: () => SettingsPatch) {
    input.addEventListener('input', () => drafts.add(input), { signal });
    input.addEventListener(
      'change',
      () => {
        drafts.delete(input);
        save(read());
      },
      { signal }
    );
    input.addEventListener(
      'blur',
      () => {
        if (drafts.delete(input)) save(read());
      },
      { signal }
    );
  }
  bindDraft(includeKeywords, () => ({ includeKeywords: parseList(includeKeywords.value) }));
  bindDraft(excludeKeywords, () => ({ excludeKeywords: parseList(excludeKeywords.value) }));
  bindDraft(hiddenNames, () => ({ hiddenNames: parseList(hiddenNames.value) }));
  bindDraft(maxAgeDays, () => {
    const days = Math.floor(Number(maxAgeDays.value));
    return { ageFilter: { maxAgeDays: days >= 1 ? days : null } };
  });

  document.body.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const button = target?.closest<HTMLButtonElement>('button[data-action-switch]');
      if (!button) return;
      toggleAction(button);
      maxAgeDays.disabled = readValueActionSwitch(ageAction) === 'off';
      save(actionPatch(button));
    },
    { signal }
  );

  exportBtn.addEventListener(
    'click',
    async () => {
      let exported: string;
      try {
        setStatus('');
        exported = await exportSettings();
        if (signal.aborted) return;
      } catch {
        if (signal.aborted) return;
        console.error('[cleanedin] Could not read settings for export.');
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
    },
    { signal }
  );

  importBtn.addEventListener('click', () => importFile.click(), { signal });

  importFile.addEventListener(
    'change',
    () => {
      const file = importFile.files?.[0];
      if (file) importFileContents(file);
      importFile.value = '';
    },
    { signal }
  );
}
