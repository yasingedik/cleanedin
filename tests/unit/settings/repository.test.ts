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
  await fakeBrowser.storage.sync.set({
    ...sync, categoryActions: Object.fromEntries(Object.entries(sync.categoryActions).reverse())
  });
  await fakeBrowser.storage.local.set(local);
  const syncRemove = vi.spyOn(fakeBrowser.storage.sync, 'remove');
  const localRemove = vi.spyOn(fakeBrowser.storage.local, 'remove');
  const syncWrite = vi.spyOn(fakeBrowser.storage.sync, 'set');
  const localWrite = vi.spyOn(fakeBrowser.storage.local, 'set');
  const client = repository();
  await client.initializeStorageDefaults();
  await client.initializeStorageDefaults();
  expect(await client.getSettings()).toEqual({ ...sync, ...local });
  expect(syncWrite).not.toHaveBeenCalled();
  expect(localWrite).not.toHaveBeenCalled();
  expect(syncRemove).not.toHaveBeenCalled();
  expect(localRemove).not.toHaveBeenCalled();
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
  expect(expected).toMatchObject({
    schemaVersion: 6, categoryActions: { ad: 'hide', liked: 'hide' },
    connectionLevelActions: { first: 'hide' }, profileTypeActions: { company: 'hide' },
    ageFilter: { maxAgeDays: 2, action: 'hide' }, hiddenNames: ['sample person'],
    includeKeywords: ['include'], excludeKeywords: ['exclude']
  });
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
    '{"selectedCategories":["garbage"]}', '{"mode":"hide_selected"}', '{"connectionLevels":["invalid"]}',
    '{"categoryActions":{"unknown":"hide"}}', '{"ageFilter":{}}', '{"hiddenNames":[null,7]}',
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
  expect(await fakeBrowser.storage.local.get()).not.toHaveProperty(PANEL_LAYOUT_KEY);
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

it('merges partial imports without resetting other actions or age settings', async () => {
  const client = repository();
  await client.importSettings(JSON.stringify({
    categoryActions: { video: 'hide' }, connectionLevelActions: { first: 'hide' },
    profileTypeActions: { group: 'hide' }, ageFilter: { maxAgeDays: 3, action: 'hide' }
  }));
  await client.importSettings(JSON.stringify({
    categoryActions: { promoted: 'show' }, connectionLevelActions: { second: 'hide' },
    profileTypeActions: { company: 'hide' }, ageFilter: { maxAgeDays: 5 }
  }));
  expect(await client.getSettings()).toMatchObject({
    categoryActions: { ad: 'show', video: 'hide' }, connectionLevelActions: { first: 'hide', second: 'hide' },
    profileTypeActions: { group: 'hide', company: 'hide' }, ageFilter: { maxAgeDays: 5, action: 'hide' }
  });
});

it('does not downgrade an unknown newer schema during initialization or import', async () => {
  const raw = { schemaVersion: 7, hiddenNames: ['example'], futureSetting: true };
  await fakeBrowser.storage.local.set(raw);
  const client = repository();
  await expect(client.initializeStorageDefaults()).rejects.toThrow('newer version');
  await expect(client.importSettings('{"enabled":false}')).rejects.toThrow('newer version');
  expect(await fakeBrowser.storage.local.get()).toEqual(raw);
  expect(await fakeBrowser.storage.sync.get()).toEqual({});
});

it('marks absent panel geometry once and rolls back failed changes to the last durable layout', async () => {
  const local = createWebExtension(fakeBrowser).storage.local;
  const legacy = { getItem: vi.fn(() => null) };
  const errors = vi.fn();
  await loadPanelPreferences(local, legacy, errors);
  const current = await loadPanelPreferences(local, legacy, errors);
  expect(legacy.getItem).toHaveBeenCalledTimes(1);
  expect(current.getItem(PANEL_LAYOUT_KEY)).toBeNull();
  const saved = '{"left":80}';
  const write = local.set.bind(local);
  vi.spyOn(local, 'set').mockImplementationOnce(write).mockRejectedValueOnce(new Error('quota'));
  current.setItem(PANEL_LAYOUT_KEY, saved);
  current.setItem(PANEL_LAYOUT_KEY, '{"left":90}');
  await vi.waitFor(() => expect(errors).toHaveBeenCalledTimes(1));
  expect(current.getItem(PANEL_LAYOUT_KEY)).toBe(saved);
  expect(await local.get([PANEL_LAYOUT_KEY])).toEqual({ [PANEL_LAYOUT_KEY]: saved });
});
