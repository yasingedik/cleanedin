import { createSectionPreferences } from '../settings/section-preferences';
import type { PageStorage } from '../platform/contracts';
import type { SettingsClient } from '../settings/commands';
import { mountSettingsView } from '../ui/settings-view';
import { bindEmbeddedSwitchTaps } from './embedded-taps';
import { reportPanelSize } from './embedded';

export async function startPopup(settings: SettingsClient, preferences: PageStorage): Promise<void> {
  const embedded = window.top !== window;
  document.documentElement.dataset.cleanedinPopupMode = embedded ? 'embedded' : 'standalone';
  const lifetime = new AbortController();
  window.addEventListener('pagehide', () => lifetime.abort(), { once: true });
  await mountSettingsView(settings, createSectionPreferences(preferences), lifetime.signal);
  if (embedded && !lifetime.signal.aborted) {
    bindEmbeddedSwitchTaps(lifetime.signal);
    reportPanelSize(lifetime.signal);
  }
}
