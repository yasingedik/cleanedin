import { createWebExtension, pageStorage } from '../../src/platform/webextension';
import { startPopup } from '../../src/popup';
import { createSettingsStorage } from '../../src/shared/storage';

async function main(): Promise<void> {
  const platform = createWebExtension();
  await startPopup(createSettingsStorage(platform.storage), pageStorage);
}

void main().catch((error) => {
  console.error('[cleanedin] Could not load extension settings:', error);
  const status = document.getElementById('status');
  if (status) status.textContent = 'Settings unavailable. Check extension access and reopen the popup.';
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement>(
    'input, button, textarea'
  )) {
    control.disabled = true;
  }
});
