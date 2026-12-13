import type { FilterSettings } from '../shared/types';
import { DEFAULT_LOCAL_SETTINGS, DEFAULT_SYNC_SETTINGS } from './schema';

const maps = {
  categoryActions: DEFAULT_SYNC_SETTINGS.categoryActions,
  connectionLevelActions: DEFAULT_LOCAL_SETTINGS.connectionLevelActions,
  profileTypeActions: DEFAULT_LOCAL_SETTINGS.profileTypeActions
};
const nested = ['categoryActions', 'connectionLevelActions', 'profileTypeActions', 'ageFilter'] as const;
type Nested = typeof nested[number];

export type SettingsPatch = Partial<Omit<FilterSettings, Nested | 'schemaVersion'>> & {
  [K in Nested]?: Partial<FilterSettings[K]>;
};

// A list is one field. Map entries and the two age controls are independent.
export function mergePatch(base: FilterSettings, edit: SettingsPatch): FilterSettings;
export function mergePatch(base: SettingsPatch, edit: SettingsPatch): SettingsPatch;
export function mergePatch(base: SettingsPatch, edit: SettingsPatch): SettingsPatch {
  const result = { ...base, ...edit };
  for (const key of nested) {
    if (edit[key]) Object.assign(result, { [key]: { ...base[key], ...edit[key] } });
  }
  return result;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function validField([key, value]: [string, unknown]): boolean {
  switch (key) {
    case 'enabled':
    case 'showBadgeOnHidden':
    case 'showInFeedOptionsPanel':
    case 'debug':
      return typeof value === 'boolean';
    case 'includeKeywords':
    case 'excludeKeywords':
    case 'hiddenNames':
      return Array.isArray(value) && value.every((item) => typeof item === 'string');
    case 'includeKeywordsAction':
    case 'excludeKeywordsAction':
    case 'hiddenNamesAction':
      return value === 'hide' || value === 'off';
    case 'categoryActions':
    case 'connectionLevelActions':
    case 'profileTypeActions':
      return isRecord(value) && Object.keys(value).length > 0 &&
        Object.entries(value).every(([name, action]) =>
          Object.hasOwn(maps[key], name) && (action === 'show' || action === 'hide'));
    case 'ageFilter':
      return isRecord(value) && Object.keys(value).length > 0 &&
        Object.entries(value).every(([name, field]) => {
          if (name === 'action') return field === 'hide' || field === 'off';
          return name === 'maxAgeDays' && (field === null ||
            (typeof field === 'number' && Number.isSafeInteger(field) && field >= 1));
        });
    default:
      return false;
  }
}

// Unlike file imports, commands do not accept aliases, schema versions or unknown keys.
export function isSettingsPatch(value: unknown): value is SettingsPatch {
  return isRecord(value) && Object.keys(value).length > 0 && Object.entries(value).every(validField);
}
