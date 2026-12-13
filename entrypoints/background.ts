import { defineBackground } from 'wxt/utils/define-background';
import { createWebExtension } from '../src/platform/webextension';
import { registerSettingsWriter } from '../src/settings/commands';
import { createSettingsRepository } from '../src/settings/repository';

export default defineBackground(() => {
  const platform = createWebExtension();
  registerSettingsWriter(platform, createSettingsRepository(platform.storage));
});
