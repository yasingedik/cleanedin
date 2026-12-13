import type { ExtensionPlatform, Messaging } from '../platform/contracts';
import { parseSettingsImport } from './import-export';
import { isRecord, isSettingsPatch, type SettingsPatch } from './patch';
import type { SettingsRepository } from './repository';

const PATCH = 'cleanedin.settings.patch';
const IMPORT = 'cleanedin.settings.import';
type Command = { type: typeof PATCH; patch: SettingsPatch } | { type: typeof IMPORT; text: string };

export function createSettingsClient(repository: Pick<SettingsRepository, 'watchSettings' | 'exportSettings'>,
  messaging: Pick<Messaging, 'send'>) {
  async function send(command: Command) {
    const response = await messaging.send(command);
    if (response !== 'persisted') throw new Error('Settings write was not confirmed');
  }

  return {
    watchSettings: repository.watchSettings,
    exportSettings: repository.exportSettings,
    save: (patch: SettingsPatch) => send({ type: PATCH, patch }),
    async importSettings(text: string) {
      // Preserve the popup's separate file and storage errors. The receiver
      // independently validates the file against its own fresh snapshot.
      parseSettingsImport(text);
      await send({ type: IMPORT, text });
    }
  };
}

export type SettingsClient = ReturnType<typeof createSettingsClient>;

export function registerSettingsWriter(
  platform: Pick<ExtensionPlatform, 'messaging' | 'onInstalled' | 'isExtensionPage'>,
  repository: Pick<SettingsRepository, 'applyPatch' | 'initializeStorageDefaults' | 'importSettings'>
) {
  // One queue per background lifetime, not per sender. A failure must reject
  // the caller's promise but leave the queue usable.
  let tail = Promise.resolve();
  function enqueue(write: () => Promise<void>) {
    const result = tail.then(write);
    tail = result.catch(() => undefined);
    return result;
  }

  const stopInstall = platform.onInstalled(() => {
    void enqueue(repository.initializeStorageDefaults).catch((error) => {
      console.error('[cleanedin] Could not initialize extension settings:', error);
    });
  });

  const stopMessages = platform.messaging.listen((message, sender) => {
    if (!isRecord(message) || (message.type !== PATCH && message.type !== IMPORT)) return undefined;
    if (!platform.isExtensionPage(sender, 'popup.html') || Object.keys(message).length !== 2) {
      return Promise.reject(new Error('Invalid settings request'));
    }
    const { patch, text } = message;
    if (message.type === PATCH && isSettingsPatch(patch)) {
      return enqueue(() => repository.applyPatch(patch)).then(() => 'persisted');
    }
    if (message.type === IMPORT && typeof text === 'string') {
      return enqueue(() => repository.importSettings(text)).then(() => 'persisted');
    }
    return Promise.reject(new Error('Invalid settings command'));
  });

  return () => {
    stopMessages();
    stopInstall();
  };
}
