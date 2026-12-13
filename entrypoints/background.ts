import { defineBackground } from 'wxt/utils/define-background';
import { createWebExtension } from '../src/platform/webextension';
import { createSettingsStorage } from '../src/shared/storage';

export default defineBackground(() => {
  const platform = createWebExtension();
  const settings = createSettingsStorage(platform.storage);
  platform.onInstalled(() => {
    void settings.initializeStorageDefaults().catch((error) => {
      console.error('[cleanedin] Could not initialize extension settings:', error);
    });
  });
});
