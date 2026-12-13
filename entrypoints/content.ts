import { defineContentScript } from 'wxt/utils/define-content-script';
import { startContent } from '../src/content';
import { createWebExtension, pageStorage } from '../src/platform/webextension';
import { createSettingsStorage } from '../src/shared/storage';
import '../src/content/styles.css';

export default defineContentScript({
  matches: ['https://www.linkedin.com/*'],
  runAt: 'document_idle',
  registration: 'manifest',
  cssInjectionMode: 'manifest',
  main() {
    const platform = createWebExtension();
    startContent({
      settings: createSettingsStorage(platform.storage),
      panel: { popupUrl: platform.assetUrl('popup.html'), preferences: pageStorage }
    });
  }
});
