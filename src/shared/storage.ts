// Compatibility for older callers. Production controls use the background client.
import { createSettingsRepository } from '../settings/repository';
import type { ExtensionStorage } from '../platform/contracts';
import type { FilterSettingsLocal, FilterSettingsSync } from './types';

export function createSettingsStorage(storage: ExtensionStorage) {
  const repository = createSettingsRepository(storage);
  return {
    ...repository,
    updateSyncSettings: (edit: Partial<FilterSettingsSync>) => repository.applyPatch(edit),
    updateLocalSettings: (edit: Partial<FilterSettingsLocal>) => repository.applyPatch(edit)
  };
}

export type SettingsStorage = ReturnType<typeof createSettingsStorage>;
