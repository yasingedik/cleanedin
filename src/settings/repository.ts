import {
  DEFAULT_LOCAL_SETTINGS,
  DEFAULT_SYNC_SETTINGS,
  SCHEMA_VERSION,
  mergeSettings,
  migrateLocalSettings,
  migrateSyncSettings
} from './schema';
import type { FilterSettings, FilterSettingsLocal, FilterSettingsSync } from '../shared/types';
import type { Dispose, ExtensionStorage, StorageValues } from '../platform/contracts';
import { mergePatch, type SettingsPatch } from './patch';
import { parseSettingsImport, prepareSettingsImport, serializeSettings } from './import-export';

const LEGACY_SYNC_STORAGE_KEYS = ['mode', 'selectedCategories', 'unknownPolicy'];
const LEGACY_LOCAL_STORAGE_KEYS = [
  'connectionLevels', 'connectionLevelsAction', 'profileTypes', 'profileTypesAction'
];
const SYNC_STORAGE_KEYS = [...Object.keys(DEFAULT_SYNC_SETTINGS), ...LEGACY_SYNC_STORAGE_KEYS];
const LOCAL_STORAGE_KEYS = [
  ...Object.keys(DEFAULT_LOCAL_SETTINGS), ...LEGACY_LOCAL_STORAGE_KEYS, ...LEGACY_SYNC_STORAGE_KEYS
];

function checkVersion(raw: StorageValues): void {
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > SCHEMA_VERSION) {
    throw new Error('These settings require a newer version of CleanedIn. Update the extension.');
  }
}

// Storage can return object properties in a different order. Schema 6 only
// stores primitives, flat action/age maps and ordered lists of strings.
function unchanged(previous: unknown, next: unknown): boolean {
  if (previous === next) return true;
  if (!previous || !next || typeof previous !== 'object' || typeof next !== 'object') return false;
  if (Array.isArray(previous) !== Array.isArray(next)) return false;
  return Object.keys(previous).length === Object.keys(next).length &&
    Object.entries(next).every(([key, value]) => (previous as StorageValues)[key] === value);
}

function changedValues(previous: StorageValues, next: StorageValues): StorageValues {
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => !unchanged(previous[key], value)));
}

function writeChanged(area: ExtensionStorage['local'], values: StorageValues): Promise<void> {
  return Object.keys(values).length ? area.set(values) : Promise.resolve();
}

export interface SettingsWatch {
  ready: Promise<void>;
  refresh(): Promise<void>;
  dispose: Dispose;
}

export function createSettingsRepository(areas: ExtensionStorage) {
  // Choose once by capability. A rejected sync operation must never redirect
  // writes to another store. The two current settings key sets are disjoint.
  const preferences = areas.sync ?? areas.local;
  const localLegacyKeys = areas.sync
    ? [...LEGACY_LOCAL_STORAGE_KEYS, ...LEGACY_SYNC_STORAGE_KEYS]
    : LEGACY_LOCAL_STORAGE_KEYS;
  const watchedLocalKeys = new Set(areas.sync ? LOCAL_STORAGE_KEYS : [...LOCAL_STORAGE_KEYS, ...SYNC_STORAGE_KEYS]);

  async function getSyncSettings(): Promise<FilterSettingsSync> {
    return migrateSyncSettings(await preferences.get(SYNC_STORAGE_KEYS));
  }

  async function getLocalSettings(): Promise<FilterSettingsLocal> {
    const raw = await areas.local.get(LOCAL_STORAGE_KEYS);
    checkVersion(raw);
    return migrateLocalSettings(raw);
  }

  async function getSettings(): Promise<FilterSettings> {
    const [sync, local] = await Promise.all([getSyncSettings(), getLocalSettings()]);
    return mergeSettings(sync, local);
  }

  async function writeAreas(sync: StorageValues, local: StorageValues): Promise<void> {
    if (!areas.sync) {
      await writeChanged(areas.local, { ...sync, ...local });
      return;
    }
    // Never release the queue while a sibling write is still in flight.
    const results = await Promise.allSettled([writeChanged(preferences, sync), writeChanged(areas.local, local)]);
    for (const result of results) if (result.status === 'rejected') throw result.reason;
  }

  async function readRaw() {
    const [rawLocal, rawSync] = await Promise.all([
      areas.local.get(LOCAL_STORAGE_KEYS), preferences.get(SYNC_STORAGE_KEYS)
    ]);
    checkVersion(rawLocal);
    return { rawLocal, rawSync };
  }

  async function initializeStorageDefaults(): Promise<void> {
    const { rawSync, rawLocal } = await readRaw();
    const sync = changedValues(rawSync, { ...migrateSyncSettings(rawSync) });
    const local = changedValues(rawLocal, { ...migrateLocalSettings(rawLocal) });
    // Only write missing/changed values. Never delete legacy keys before both
    // replacement writes succeed; a retry after interruption is safe.
    await writeAreas(sync, local);
    const syncLegacy = LEGACY_SYNC_STORAGE_KEYS.filter((key) => rawSync[key] !== undefined);
    const localLegacy = localLegacyKeys.filter((key) => rawLocal[key] !== undefined);
    if (syncLegacy.length) await preferences.remove(syncLegacy);
    if (localLegacy.length) await areas.local.remove(localLegacy);
  }

  async function applyPatch(patch: SettingsPatch): Promise<void> {
    const { rawSync, rawLocal } = await readRaw();
    const current = mergeSettings(migrateSyncSettings(rawSync), migrateLocalSettings(rawLocal));
    const next = mergePatch(current, patch);
    // Compare only the addressed keys. Do not fill unrelated defaults on an edit.
    const edited = (normalized: StorageValues) =>
      Object.fromEntries(Object.entries(normalized).filter(([key]) => Object.hasOwn(patch, key)));
    await writeAreas(
      changedValues(rawSync, edited({ ...migrateSyncSettings(next) })),
      changedValues(rawLocal, edited({ ...migrateLocalSettings(next) }))
    );
  }

  async function importSettings(text: string): Promise<void> {
    const input = parseSettingsImport(text);
    const { rawSync, rawLocal } = await readRaw();
    const current = mergeSettings(migrateSyncSettings(rawSync), migrateLocalSettings(rawLocal));
    const { sync, local } = prepareSettingsImport(input, current);
    await writeAreas(changedValues({ ...current }, { ...sync }), changedValues({ ...current }, { ...local }));
  }

  async function exportSettings(): Promise<string> {
    return serializeSettings(await getSettings());
  }

  function watchSettings(
    onSnapshot: (snapshot: FilterSettings) => void,
    onError: (error: unknown) => void
  ): SettingsWatch {
    let revision = 0;
    let delivered = -1;
    let disposed = false;
    let inFlight: Promise<void> | undefined;

    function read(): Promise<void> {
      if (inFlight) return inFlight;
      inFlight = (async () => {
        while (!disposed && delivered !== revision) {
          const attempt = revision;
          let snapshot: FilterSettings;
          try {
            snapshot = await getSettings();
          } catch (error) {
            if (disposed) return;
            if (attempt !== revision) continue;
            delivered = attempt;
            onError(error);
            throw error;
          }
          if (disposed) return;
          // A change during the read invalidates the snapshot, even on startup.
          if (attempt !== revision) continue;
          delivered = attempt;
          onSnapshot(snapshot);
        }
      })().finally(() => {
        inFlight = undefined;
        if (!disposed && delivered !== revision) void read().catch(() => undefined);
      });
      return inFlight;
    }

    function refresh(): Promise<void> {
      if (disposed) return Promise.resolve();
      revision += 1;
      return read();
    }

    // Subscribe before reading, and ignore unrelated UI preference changes.
    const unsubscribe = areas.subscribe((changes, area) => {
      if (Object.keys(changes).some((key) =>
        area === 'sync' ? SYNC_STORAGE_KEYS.includes(key) : watchedLocalKeys.has(key)
      )) {
        void refresh().catch(() => undefined);
      }
    });
    return {
      ready: read(),
      refresh,
      dispose() {
        if (disposed) return;
        disposed = true;
        unsubscribe();
      }
    };
  }

  return {
    getSettings,
    initializeStorageDefaults,
    applyPatch,
    importSettings,
    exportSettings,
    watchSettings
  };
}

export type SettingsRepository = ReturnType<typeof createSettingsRepository>;
