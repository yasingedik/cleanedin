import type { FilterSettings, FilterSettingsLocal, FilterSettingsSync } from '../shared/types';
import {
  DEFAULT_LOCAL_SETTINGS, DEFAULT_SYNC_SETTINGS, SCHEMA_VERSION, migrateLocalSettings, migrateSyncSettings,
  normalizeSelectedCategories, sanitizeConnectionLevels, sanitizeProfileTypes, sanitizeHiddenNames, sanitizeKeywords
} from './schema';

export class InvalidSettingsFileError extends SyntaxError {
  constructor() {
    super('Invalid settings file');
  }
}

const legacyKeys = ['mode', 'selectedCategories', 'unknownPolicy', 'connectionLevels', 'connectionLevelsAction', 'profileTypes', 'profileTypesAction'];
const allowedKeys = new Set([...Object.keys(DEFAULT_LOCAL_SETTINGS), ...Object.keys(DEFAULT_SYNC_SETTINGS), ...legacyKeys]);
const booleanKeys = ['enabled', 'showBadgeOnHidden', 'showInFeedOptionsPanel', 'debug'];
const lists = {
  includeKeywords: sanitizeKeywords,
  excludeKeywords: sanitizeKeywords,
  hiddenNames: sanitizeHiddenNames,
  selectedCategories: normalizeSelectedCategories,
  connectionLevels: sanitizeConnectionLevels,
  profileTypes: sanitizeProfileTypes
};
const mapDefaults = {
  categoryActions: DEFAULT_SYNC_SETTINGS.categoryActions,
  connectionLevelActions: DEFAULT_LOCAL_SETTINGS.connectionLevelActions,
  profileTypeActions: DEFAULT_LOCAL_SETTINGS.profileTypeActions
};
const mapKeys = Object.keys(mapDefaults) as Array<keyof typeof mapDefaults>;
const actionKeys = ['includeKeywordsAction', 'excludeKeywordsAction', 'hiddenNamesAction', 'connectionLevelsAction', 'profileTypesAction'];

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function action(value: unknown): boolean {
  return value === 'show' || value === 'hide' || value === 'off';
}

// Accept legacy and partial exports, including the existing normalization of
// mixed list entries. Reject malformed known fields before touching storage.
export function parseSettingsImport(text: string): Record<string, unknown> {
  const input: unknown = JSON.parse(text);
  if (!record(input)) throw new InvalidSettingsFileError();
  const keys = Object.keys(input).filter((key) => allowedKeys.has(key) && key !== 'schemaVersion' && key !== 'unknownPolicy');
  if (keys.length === 0) throw new InvalidSettingsFileError();

  for (const key of booleanKeys) {
    if (Object.hasOwn(input, key) && typeof input[key] !== 'boolean') throw new InvalidSettingsFileError();
  }
  for (const [key, normalize] of Object.entries(lists)) {
    if (!Object.hasOwn(input, key)) continue;
    const list = input[key];
    if (!Array.isArray(list) || (list.length && !normalize(list)?.length)) {
      throw new InvalidSettingsFileError();
    }
  }
  for (const key of mapKeys) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (!record(value)) throw new InvalidSettingsFileError();
    // Canonicalize legacy aliases before combining a partial map with current values.
    if (key === 'categoryActions') {
      for (const [alias, name] of [['promoted', 'ad'], ['recommended', 'suggested']]) {
        if (!Object.hasOwn(value, alias)) continue;
        if (!Object.hasOwn(value, name)) value[name] = value[alias];
        delete value[alias];
      }
    }
    if (!Object.keys(value).length || Object.entries(value).some(([name, entry]) =>
      !Object.hasOwn(mapDefaults[key], name) || !action(entry)
    )) throw new InvalidSettingsFileError();
  }
  for (const key of actionKeys) {
    if (Object.hasOwn(input, key) && !action(input[key])) throw new InvalidSettingsFileError();
  }
  if (Object.hasOwn(input, 'schemaVersion')) {
    const version = input.schemaVersion;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > SCHEMA_VERSION) {
      throw new InvalidSettingsFileError();
    }
  }
  if (Object.hasOwn(input, 'mode') && input.mode !== 'hide_selected' && input.mode !== 'show_only_selected') {
    throw new InvalidSettingsFileError();
  }
  for (const [option, selection] of [
    ['mode', 'selectedCategories'], ['connectionLevelsAction', 'connectionLevels'], ['profileTypesAction', 'profileTypes']
  ]) {
    if (Object.hasOwn(input, option) && !Object.hasOwn(input, selection)) throw new InvalidSettingsFileError();
  }
  if (Object.hasOwn(input, 'ageFilter')) {
    const age = input.ageFilter;
    if (!record(age) || !['maxAgeDays', 'action', 'enabled', 'maxAgeHours'].some((key) => Object.hasOwn(age, key))) {
      throw new InvalidSettingsFileError();
    }
    if (Object.hasOwn(age, 'action') && !action(age.action)) throw new InvalidSettingsFileError();
    if (Object.hasOwn(age, 'enabled') && typeof age.enabled !== 'boolean') throw new InvalidSettingsFileError();
    for (const key of ['maxAgeDays', 'maxAgeHours']) {
      const value = age[key];
      if (Object.hasOwn(age, key) && value !== null &&
        (typeof value !== 'number' || !Number.isFinite(value) || value < (key === 'maxAgeDays' ? 1 : 0))) {
        throw new InvalidSettingsFileError();
      }
    }
  }
  // Unknown keys are not carried forward into either storage area.
  return Object.fromEntries(Object.entries(input).filter(([key]) => allowedKeys.has(key)));
}

export function prepareSettingsImport(
  input: Record<string, unknown>,
  current: FilterSettings
): { sync: FilterSettingsSync; local: FilterSettingsLocal } {
  const merged: Record<string, unknown> = { ...current, ...input };

  for (const key of mapKeys) {
    const map = input[key];
    if (record(map)) merged[key] = { ...current[key], ...map };
  }
  const age = input.ageFilter;
  if (record(age)) {
    const next: Record<string, unknown> = { ...current.ageFilter, ...age };
    if ('maxAgeHours' in age && !('maxAgeDays' in age)) delete next.maxAgeDays;
    if ('enabled' in age && !('action' in age)) delete next.action;
    merged.ageFilter = next;
  }

  // Explicit legacy representations must not be masked by existing modern maps.
  if (!Object.hasOwn(input, 'categoryActions') && Object.hasOwn(input, 'selectedCategories')) {
    delete merged.categoryActions;
  }
  if (!Object.hasOwn(input, 'connectionLevelActions') && Object.hasOwn(input, 'connectionLevels')) {
    delete merged.connectionLevelActions;
  }
  if (!Object.hasOwn(input, 'profileTypeActions') && Object.hasOwn(input, 'profileTypes')) {
    delete merged.profileTypeActions;
  }
  return { sync: migrateSyncSettings(merged), local: migrateLocalSettings(merged) };
}

export function serializeSettings(settings: FilterSettings): string {
  return JSON.stringify(settings, null, 2);
}
