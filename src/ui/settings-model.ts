import type { SettingsClient } from '../settings/commands';
import { mergePatch, type SettingsPatch } from '../settings/patch';
import type { FilterSettings } from '../features/linkedin/types';

export async function createSettingsModel(
  settings: SettingsClient,
  hydrate: (snapshot: FilterSettings) => void,
  setStatus: (message: string) => void,
  signal: AbortSignal
) {
  // Preserve only our unsaved edits over incoming snapshots. A time-based
  // suppression window would also hide unrelated changes from the other UI.
  const pending: SettingsPatch[] = [];
  let failed: SettingsPatch = {};
  let tail = Promise.resolve();
  let revision = 0;
  const watch = settings.watchSettings(
    (snapshot) => {
      let view = mergePatch(snapshot, failed);
      for (const edit of pending) view = mergePatch(view, edit);
      hydrate(view);
    },
    () => {
      console.error('[cleanedin] Failed to sync popup state from storage.');
      setStatus('Refresh failed. Reopen the popup to load saved settings.');
    }
  );
  signal.addEventListener('abort', watch.dispose, { once: true });
  try {
    await watch.ready;
  } catch (error) {
    watch.dispose();
    throw error;
  }

  function save(edit: SettingsPatch) {
    pending.push(edit);
    const request = ++revision;
    setStatus('');
    tail = tail.then(async () => {
      // Preserve the existing retry-on-next-edit behavior, without resending
      // a stale copy of every other setting.
      const patch = mergePatch(failed, edit);
      try {
        await settings.save(patch);
        failed = {};
      } catch {
        failed = patch;
        if (signal.aborted) return;
        console.error('[cleanedin] Failed to save settings.');
        setStatus('Save failed. Check extension storage and retry.');
        return;
      } finally {
        pending.shift();
      }
      if (signal.aborted) return;
      if (request === revision) setStatus('Saved');
      await watch.refresh().catch(() => undefined);
    });
  }

  function importFileContents(file: Pick<File, 'text'>) {
    const request = ++revision;
    setStatus('');
    tail = tail.then(async () => {
      try {
        await settings.importSettings(await file.text());
        failed = {};
        if (signal.aborted) return;
        if (request === revision) setStatus('Imported');
        await watch.refresh().catch(() => undefined);
      } catch (error) {
        if (signal.aborted) return;
        setStatus(
          error instanceof SyntaxError ? 'Invalid settings file' : 'Import failed. Check extension storage and retry.'
        );
      }
    });
  }

  async function exportSettings() {
    await tail;
    return settings.exportSettings();
  }

  return { save, importFileContents, exportSettings };
}
