import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createWebExtension, pageStorage } from '../../../src/platform/webextension';
import { createSettingsClient, registerSettingsWriter } from '../../../src/settings/commands';
import { createSettingsStorage } from '../../../src/shared/storage';

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  vi.restoreAllMocks();
  fakeBrowser.reset();
});

it('shows a failed write in the popup and allows a durable retry', async () => {
  const html = readFileSync('entrypoints/popup/index.html', 'utf8');
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  const { startPopup } = await import('../../../src/popup');
  const platform = createWebExtension(fakeBrowser);
  const settings = createSettingsStorage(platform.storage);
  // The fake browser sends an empty sender. Supply the verified page here;
  // the command integration suite tests rejection of untrusted senders.
  registerSettingsWriter({ ...platform, isExtensionPage: () => true }, settings);
  await settings.initializeStorageDefaults();
  await startPopup(createSettingsClient(settings, platform.messaging), pageStorage);
  const enabled = document.querySelector<HTMLInputElement>('#enabled')!;
  const status = document.querySelector('#status')!;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(fakeBrowser.storage.sync, 'set').mockImplementationOnce(() => Promise.reject(new Error('quota')));
  enabled.click();
  await vi.waitFor(() => expect(status.textContent).toContain('Save failed'));
  expect((await settings.getSettings()).enabled).toBe(true);

  document.querySelector<HTMLInputElement>('#showBadgeOnHidden')!.click();
  await vi.waitFor(() => expect(status.textContent).toBe('Saved'));
  expect((await settings.getSettings()).enabled).toBe(false);
  window.dispatchEvent(new Event('pagehide'));
  expect(fakeBrowser.storage.onChanged.hasListeners()).toBe(false);
});
