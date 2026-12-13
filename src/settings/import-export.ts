import type { FilterSettings, FilterSettingsLocal, FilterSettingsSync } from '../shared/types';
import { DEFAULT_LOCAL_SETTINGS, DEFAULT_SYNC_SETTINGS, SCHEMA_VERSION, migrateLocalSettings, migrateSyncSettings } from './schema';

export class InvalidSettingsFileError extends SyntaxError {
  constructor() {
    super('Invalid settings file');
  }
}

const legacyKeys = ['mode', 'selectedCategories', 'unknownPolicy', 'connectionLevels', 'connectionLevelsAction', 'profileTypes', 'profileTypesAction'];
const allowedKeys = new Set([...Object.keys(DEFAULT_LOCAL_SETTINGS), ...Object.keys(DEFAULT_SYNC_SETTINGS), ...legacyKeys]);
const booleanKeys = ['enabled', 'showBadgeOnHidden', 'showInFeedOptionsPanel', 'debug'];
const listKeys = ['includeKeywords', 'excludeKeywords', 'hiddenNames', 'selectedCategories', 'connectionLevels', 'profileTypes'];
const mapKeys = ['categoryActions', 'connectionLevelActions', 'profileTypeActions'];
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
  for (const key of listKeys) {
    if (Object.hasOwn(input, key) && !Array.isArray(input[key])) throw new InvalidSettingsFileError();
  }
  for (const key of mapKeys) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    if (!record(value) || Object.values(value).some((entry) => !action(entry))) throw new InvalidSettingsFileError();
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
  if (Object.hasOwn(input, 'ageFilter')) {
    const age = input.ageFilter;
    if (!record(age)) throw new InvalidSettingsFileError();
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

  // Explicit legacy representations must not be masked by existing modern maps.
  if (!Object.hasOwn(input, 'categoryActions') && (Object.hasOwn(input, 'selectedCategories') || Object.hasOwn(input, 'mode'))) {
    delete merged.categoryActions;
  }
  if (!Object.hasOwn(input, 'connectionLevelActions') && Object.hasOwn(input, 'connectionLevels')) {
    delete merged.connectionLevelActions;
    if (!Object.hasOwn(input, 'connectionLevelsAction')) delete merged.connectionLevelsAction;
  }
  if (!Object.hasOwn(input, 'profileTypeActions') && Object.hasOwn(input, 'profileTypes')) {
    delete merged.profileTypeActions;
    if (!Object.hasOwn(input, 'profileTypesAction')) delete merged.profileTypesAction;
  }
  for (const [list, actionKey] of [
    ['includeKeywords', 'includeKeywordsAction'],
    ['excludeKeywords', 'excludeKeywordsAction'],
    ['hiddenNames', 'hiddenNamesAction']
  ]) {
    if (Object.hasOwn(input, list) && !Object.hasOwn(input, actionKey)) delete merged[actionKey];
  }
  return { sync: migrateSyncSettings(merged), local: migrateLocalSettings(merged) };
}

export function serializeSettings(settings: FilterSettings): string {
  return JSON.stringify(settings, null, 2);
}
