import { createWebExtension, pageStorage } from '../../src/platform/webextension';
import { startPopup } from '../../src/popup';
import { createSettingsClient } from '../../src/settings/commands';
import { createSettingsRepository } from '../../src/settings/repository';

async function main(): Promise<void> {
  if (import.meta.env.BROWSER === 'safari' && window.top === window) {
    const help = document.createElement('p');
    help.textContent =
      'No filtering? Open Extensions in Safari, enable CleanedIn and allow www.linkedin.com. Reload the feed. Settings stay on this device.';
    document.querySelector('.hero')?.append(help);
  }
  const platform = createWebExtension();
  const client = createSettingsClient(createSettingsRepository(platform.storage), platform.messaging);
  await startPopup(client, pageStorage);
}

void main().catch(() => {
  console.error('[cleanedin] Could not load extension settings.');
  const status = document.getElementById('status');
  if (status) status.textContent = 'Settings unavailable. Check extension access and reopen the popup.';
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement>(
    'input, button, textarea'
  )) {
    control.disabled = true;
  }
});
