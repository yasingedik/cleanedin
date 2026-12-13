import { defineContentScript } from 'wxt/utils/define-content-script';
import { startContent } from '../src/content';
import { createWebExtension, pageStorage } from '../src/platform/webextension';
import { createSettingsRepository } from '../src/settings/repository';
import { loadPanelPreferences } from '../src/settings/panel-preferences';
import '../src/content/styles.css';

export default defineContentScript({
  matches: ['https://www.linkedin.com/*'],
  runAt: 'document_idle',
  registration: 'manifest',
  cssInjectionMode: 'manifest',
  async main() {
    const platform = createWebExtension();
    const reportPanelError = (error: unknown) => console.warn('[cleanedin] Panel preferences unavailable:', error);
    const preferences = await loadPanelPreferences(platform.storage.local, pageStorage, reportPanelError).catch((error) => {
      reportPanelError(error);
      // Feed filtering must still work if geometry is inaccessible. No
      // production writes fall back to LinkedIn page storage.
      return {
        getItem: () => null,
        setItem: () => { throw new Error('Panel preferences unavailable'); }
      };
    });
    startContent({
      settings: createSettingsRepository(platform.storage),
      panel: { popupUrl: platform.assetUrl('popup.html'), preferences }
    });
  }
});
