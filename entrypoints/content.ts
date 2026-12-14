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
  main(ctx) {
    const platform = createWebExtension();
    const reportPanelError = (error: unknown) => console.warn('[cleanedin] Panel preferences unavailable:', error);
    // Load geometry only when mounting a panel. A slow or denied legacy read
    // must not delay feed startup or force a write on a non-feed page.
    const popupUrl = platform.assetUrl('popup.html');
    let preferences: ReturnType<typeof loadPanelPreferences> | undefined;
    async function panel() {
      preferences ??= loadPanelPreferences(platform.storage.local, pageStorage, reportPanelError).catch((error) => {
        reportPanelError(error);
        return {
          getItem: () => null,
          setItem: () => {
            throw new Error('Panel preferences unavailable');
          }
        };
      });
      return { popupUrl, preferences: await preferences };
    }

    const dispose = startContent({
      settings: createSettingsRepository(platform.storage),
      // The legacy layout belongs to this origin. A broader injection match
      // must never migrate another site's page storage into the extension.
      panel: window.location.origin === 'https://www.linkedin.com' ? panel : undefined
    });
    ctx.onInvalidated(dispose);
  }
});
