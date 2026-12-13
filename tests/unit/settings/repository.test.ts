import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createWebExtension } from '../../../src/platform/webextension';
import { createSettingsRepository } from '../../../src/settings/repository';
import { DEFAULT_LOCAL_SETTINGS, DEFAULT_SYNC_SETTINGS } from '../../../src/settings/schema';
import { loadPanelPreferences, PANEL_LAYOUT_KEY } from '../../../src/settings/panel-preferences';

afterEach(() => {
  vi.restoreAllMocks();
  fakeBrowser.reset();
});

function repository() {
  return createSettingsRepository(createWebExtension(fakeBrowser).storage);
}

it('preserves every schema 6 setting and does not rewrite an already migrated store', async () => {
  const sync = {
    ...DEFAULT_SYNC_SETTINGS, enabled: false, showBadgeOnHidden: false, showInFeedOptionsPanel: false,
    categoryActions: { ...DEFAULT_SYNC_SETTINGS.categoryActions, ad: 'show', video: 'hide', liked: 'hide' }
  } as const;
  const local = {
    ...DEFAULT_LOCAL_SETTINGS, includeKeywords: ['include'], excludeKeywords: ['exclude'], hiddenNames: ['sample person'],
    includeKeywordsAction: 'hide', excludeKeywordsAction: 'hide', hiddenNamesAction: 'hide',
    connectionLevelActions: { ...DEFAULT_LOCAL_SETTINGS.connectionLevelActions, first: 'hide' },
    profileTypeActions: { ...DEFAULT_LOCAL_SETTINGS.profileTypeActions, company: 'hide' },
    ageFilter: { maxAgeDays: 3, action: 'hide' }, debug: true
  } as const;
  await fakeBrowser.storage.sync.set(sync);
  await fakeBrowser.storage.local.set(local);
  const syncWrite = vi.spyOn(fakeBrowser.storage.sync, 'set');
  const localWrite = vi.spyOn(fakeBrowser.storage.local, 'set');
  const client = repository();
  await client.initializeStorageDefaults();
  await client.initializeStorageDefaults();
  expect(await client.getSettings()).toEqual({ ...sync, ...local });
  expect(syncWrite).not.toHaveBeenCalled();
  expect(localWrite).not.toHaveBeenCalled();
});

it('retains legacy values after interrupted migration and retries safely', async () => {
  await fakeBrowser.storage.sync.set({ mode: 'hide_selected', selectedCategories: ['promoted', 'liked'] });
  await fakeBrowser.storage.local.set({
    schemaVersion: 3, connectionLevels: ['1st'], profileTypes: ['companies'],
    ageFilter: { enabled: true, maxAgeHours: 48 }, hiddenNames: ['Sample Person'],
    includeKeywords: ['include'], excludeKeywords: ['exclude']
  });
  const client = repository();
  const expected = await client.getSettings();
  vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValueOnce(new Error('quota'));
  await expect(client.initializeStorageDefaults()).rejects.toThrow();
  expect(await fakeBrowser.storage.sync.get()).toHaveProperty('selectedCategories');
  expect(await fakeBrowser.storage.local.get()).toHaveProperty('connectionLevels');
  await client.initializeStorageDefaults();
  await client.initializeStorageDefaults();
  expect(await repository().getSettings()).toEqual(expected);
  expect(await fakeBrowser.storage.sync.get()).not.toHaveProperty('selectedCategories');
  expect(await fakeBrowser.storage.local.get()).not.toHaveProperty('connectionLevels');
});

it('rejects malformed imports before writes, preserves partial settings, and round trips exports', async () => {
  const client = repository();
  await client.initializeStorageDefaults();
  await client.updateSyncSettings({ enabled: false });
  await client.updateLocalSettings({ hiddenNames: ['sample person'] });
  const before = await client.getSettings();
  const invalid = ['null', '[]', '{}', '{', '{"unknown":true}', '{"enabled":"false"}',
    '{"hiddenNames":null}', '{"ageFilter":{"maxAgeDays":-1}}', '{"schemaVersion":99,"enabled":true}',
    '{"categoryActions":{"ad":"invalid"}}', '{"enabled":true,"excludeKeywords":7}'];
  for (const input of invalid) {
    await expect(client.importSettings(input)).rejects.toBeInstanceOf(SyntaxError);
    expect(await client.getSettings()).toEqual(before);
  }
  await client.importSettings(JSON.stringify({ excludeKeywords: [' Example ', null, 7], arbitrary: 'ignored' }));
  const snapshot = await client.getSettings();
  expect(snapshot).toMatchObject({ enabled: false, hiddenNames: ['sample person'], excludeKeywords: ['example'] });
  const exported = await client.exportSettings();
  await client.updateSyncSettings({ enabled: true });
  await client.importSettings(exported);
  expect(await repository().getSettings()).toEqual(snapshot);
  expect(await fakeBrowser.storage.sync.get()).not.toHaveProperty('hiddenNames');
  expect(await fakeBrowser.storage.local.get()).not.toHaveProperty('arbitrary');
});

it('does not mask legacy imports with modern settings', async () => {
  const client = repository();
  await client.initializeStorageDefaults();
  await client.importSettings(JSON.stringify({
    mode: 'hide_selected', selectedCategories: ['liked'],
    connectionLevels: ['1st'], profileTypes: ['companies'],
    ageFilter: { enabled: true, maxAgeHours: 48 }
  }));
  expect(await client.getSettings()).toMatchObject({
    categoryActions: { liked: 'hide' }, connectionLevelActions: { first: 'hide' },
    profileTypeActions: { company: 'hide' }, ageFilter: { maxAgeDays: 2, action: 'hide' }
  });
});

it('discards a stale initial read and delivers the latest settings before ready', async () => {
  const storage = createWebExtension(fakeBrowser).storage;
  const client = createSettingsRepository(storage);
  await client.initializeStorageDefaults();
  const sync = storage.sync!;
  const old = await sync.get(['enabled']);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const original = sync.get.bind(sync);
  vi.spyOn(sync, 'get').mockImplementationOnce(async (keys) => {
    const stale = { ...await original(keys), ...old };
    await blocked;
    return stale;
  });
  const snapshots = vi.fn();
  const errors = vi.fn();
  const watch = client.watchSettings(snapshots, errors);
  try {
    await sync.set({ enabled: false });
    // Explicit notification makes the interleaving deterministic independently
    // of fake browser scheduling.
    await fakeBrowser.storage.onChanged.trigger({ enabled: { newValue: false } }, 'sync');
    release();
    await watch.ready;
    expect(snapshots).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ enabled: false }));
    expect(errors).not.toHaveBeenCalled();
  } finally {
    watch.dispose();
  }
  expect(fakeBrowser.storage.onChanged.hasListeners()).toBe(false);
});

it('migrates panel geometry once, retains legacy data on failure, and persists later changes locally', async () => {
  const local = createWebExtension(fakeBrowser).storage.local;
  const legacyValue = JSON.stringify({ undocked: true, left: 45, top: 60, width: 400, height: 500 });
  const legacy = { getItem: vi.fn(() => legacyValue) };
  const errors = vi.fn();
  vi.spyOn(local, 'set').mockRejectedValueOnce(new Error('quota'));
  await expect(loadPanelPreferences(local, legacy, errors)).rejects.toThrow();
  expect(await local.get([PANEL_LAYOUT_KEY])).not.toHaveProperty(PANEL_LAYOUT_KEY);
  const preferences = await loadPanelPreferences(local, legacy, errors);
  expect(preferences.getItem(PANEL_LAYOUT_KEY)).toBe(legacyValue);
  const next = JSON.stringify({ undocked: false, left: 55, top: 65, width: 410, height: 510 });
  preferences.setItem(PANEL_LAYOUT_KEY, next);
  await vi.waitFor(async () => expect(await local.get([PANEL_LAYOUT_KEY])).toEqual({ [PANEL_LAYOUT_KEY]: next }));
  legacy.getItem.mockReturnValue('{"undocked":true}');
  const reopened = await loadPanelPreferences(local, legacy, errors);
  expect(reopened.getItem(PANEL_LAYOUT_KEY)).toBe(next);
  expect(legacy.getItem).toHaveBeenCalledTimes(2);
  expect(await fakeBrowser.storage.sync.get()).not.toHaveProperty(PANEL_LAYOUT_KEY);
});
