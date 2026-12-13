import { defineBackground } from 'wxt/utils/define-background';
import { createWebExtension } from '../src/platform/webextension';
import { createSettingsRepository } from '../src/settings/repository';

export default defineBackground(() => {
  const platform = createWebExtension();
  const settings = createSettingsRepository(platform.storage);
  platform.onInstalled(() => {
    void settings.initializeStorageDefaults().catch((error) => {
      console.error('[cleanedin] Could not initialize extension settings:', error);
    });
  });
});
