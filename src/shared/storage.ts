import {
  DEFAULT_LOCAL_SETTINGS,
  DEFAULT_SYNC_SETTINGS,
  mergeSettings,
  migrateLocalSettings,
  migrateSyncSettings
} from './schema';
import type { FilterSettings, FilterSettingsLocal, FilterSettingsSync } from './types';
import type { ExtensionStorage } from '../platform/contracts';

const SYNC_STORAGE_KEYS = [...Object.keys(DEFAULT_SYNC_SETTINGS), 'mode', 'selectedCategories', 'unknownPolicy'];
const LOCAL_STORAGE_KEYS = [
  ...Object.keys(DEFAULT_LOCAL_SETTINGS),
  'connectionLevels',
  'connectionLevelsAction',
  'profileTypes',
  'profileTypesAction',
  'mode',
  'selectedCategories',
  'unknownPolicy'
];
const LEGACY_SYNC_STORAGE_KEYS = ['mode', 'selectedCategories', 'unknownPolicy'];
const LEGACY_LOCAL_STORAGE_KEYS = [
  'mode',
  'selectedCategories',
  'unknownPolicy',
  'connectionLevels',
  'connectionLevelsAction',
  'profileTypes',
  'profileTypesAction'
];

export function createSettingsStorage(areas: ExtensionStorage) {
  // Choose once by capability. A rejected sync operation must never redirect
  // writes to another store. The two current settings key sets are disjoint.
  const preferences = areas.sync ?? areas.local;
  const localLegacyKeys = areas.sync
    ? LEGACY_LOCAL_STORAGE_KEYS
    : LEGACY_LOCAL_STORAGE_KEYS.filter((key) => !LEGACY_SYNC_STORAGE_KEYS.includes(key));

  async function getSyncSettings(): Promise<FilterSettingsSync> {
    return migrateSyncSettings(await preferences.get(SYNC_STORAGE_KEYS));
  }

  async function getLocalSettings(): Promise<FilterSettingsLocal> {
    return migrateLocalSettings(await areas.local.get(LOCAL_STORAGE_KEYS));
  }

  async function getSettings(): Promise<FilterSettings> {
    const [sync, local] = await Promise.all([getSyncSettings(), getLocalSettings()]);
    return mergeSettings(sync, local);
  }

  async function initializeStorageDefaults(): Promise<void> {
    const [sync, local] = await Promise.all([getSyncSettings(), getLocalSettings()]);
    await Promise.all([preferences.set({ ...sync }), areas.local.set({ ...local })]);
    await Promise.all([preferences.remove(LEGACY_SYNC_STORAGE_KEYS), areas.local.remove(localLegacyKeys)]);
  }

  async function updateSyncSettings(partial: Partial<FilterSettingsSync>): Promise<void> {
    const next = migrateSyncSettings({ ...(await getSyncSettings()), ...partial });
    await preferences.set({ ...next });
    await preferences.remove(LEGACY_SYNC_STORAGE_KEYS);
  }

  async function updateLocalSettings(partial: Partial<FilterSettingsLocal>): Promise<void> {
    const next = migrateLocalSettings({ ...(await getLocalSettings()), ...partial });
    await areas.local.set({ ...next });
    await areas.local.remove(localLegacyKeys);
  }

  return {
    getSettings,
    initializeStorageDefaults,
    updateSyncSettings,
    updateLocalSettings,
    subscribeToStorageChanges: areas.subscribe.bind(areas)
  };
}

export type SettingsStorage = ReturnType<typeof createSettingsStorage>;
