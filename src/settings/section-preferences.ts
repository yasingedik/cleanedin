import type { PageStorage } from '../platform/contracts';

const SECTION_STATE_STORAGE_KEY = 'cleanedin-popup-section-state-v1';

export function createSectionPreferences(preferences: PageStorage) {
  function read(): Record<string, boolean> {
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

  function set(key: string, open: boolean) {
    try {
      preferences.setItem(SECTION_STATE_STORAGE_KEY, JSON.stringify({ ...read(), [key]: open }));
    } catch {
      // Section state is optional in private browsing.
    }
  }
  return { read, set };
}

export type SectionPreferences = ReturnType<typeof createSectionPreferences>;
