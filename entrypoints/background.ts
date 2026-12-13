import { defineBackground } from 'wxt/utils/define-background';
import { initializeStorageDefaults } from '../src/shared/storage';

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(async () => {
    await initializeStorageDefaults();
  });
});
