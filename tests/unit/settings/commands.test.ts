import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createWebExtension } from '../../../src/platform/webextension';
import type { MessageHandler } from '../../../src/platform/contracts';
import { createSettingsClient, registerSettingsWriter } from '../../../src/settings/commands';
import { createSettingsRepository } from '../../../src/settings/repository';

afterEach(() => {
  vi.restoreAllMocks();
  fakeBrowser.reset();
});

async function setup() {
  const platform = createWebExtension(fakeBrowser);
  const storage = platform.storage;
  const repository = createSettingsRepository(storage);
  await repository.initializeStorageDefaults();
  const sender = { id: fakeBrowser.runtime.id, url: platform.assetUrl('popup.html') };
  let handle: MessageHandler;
  function start() {
    return registerSettingsWriter({
      ...platform,
      messaging: {
        ...platform.messaging,
        listen(fn) {
          handle = fn;
          return () => { handle = () => undefined; };
        }
      }
    }, createSettingsRepository(storage));
  }
  const stop = start();
  const send = async (message: unknown, from = sender) => handle(message, from);
  const client = () => createSettingsClient(createSettingsRepository(storage), { send });
  return { client, send, start, stop, sender, repository, storage };
}

it('serializes two clients against fresh state, merges leaves and honors queue order on conflicts', async () => {
  const { client, repository, storage } = await setup();
  const toolbar = client();
  const panel = client();
  const sync = vi.spyOn(storage.sync!, 'set');
  const local = vi.spyOn(storage.local, 'set');
  await Promise.all([
    toolbar.save({ categoryActions: { ad: 'show' }, debug: true, ageFilter: { action: 'hide' } }),
    panel.save({ categoryActions: { video: 'hide' }, ageFilter: { maxAgeDays: 4 } }),
    toolbar.save({ categoryActions: { video: 'show' }, connectionLevelActions: { first: 'hide' } }),
    panel.save({ connectionLevelActions: { second: 'hide' }, hiddenNames: ['Sample'] })
  ]);
  expect(await repository.getSettings()).toMatchObject({
    categoryActions: { ad: 'show', video: 'show' }, debug: true, hiddenNames: ['sample'],
    connectionLevelActions: { first: 'hide', second: 'hide' }, ageFilter: { action: 'hide', maxAgeDays: 4 }
  });
  expect(sync.mock.calls.map(([values]) => Object.keys(values))).toEqual([
    ['categoryActions'], ['categoryActions'], ['categoryActions']
  ]);
  expect(local.mock.calls[1][0]).toEqual({ ageFilter: { action: 'hide', maxAgeDays: 4 } });
  expect(await fakeBrowser.storage.sync.get()).not.toHaveProperty('hiddenNames');
});

it('replays an unacknowledged assignment after restart and preserves an external sync edit', async () => {
  const { storage, repository, start, stop, send, client } = await setup();
  const sync = storage.sync!;
  const patch = { categoryActions: { ad: 'show' } } as const;
  const lost = createSettingsClient(repository, {
    async send(message) {
      await send(message);
      return undefined;
    }
  });
  await expect(lost.save(patch)).rejects.toThrow('not confirmed');
  stop();
  await sync.set({ categoryActions: { ...(await repository.getSettings()).categoryActions, video: 'hide' } });
  const writes = vi.spyOn(sync, 'set');
  start();
  await client().save(patch);
  expect(writes).not.toHaveBeenCalled();
  await client().save({ categoryActions: { liked: 'hide' } });
  expect((await repository.getSettings()).categoryActions).toMatchObject({ ad: 'show', video: 'hide', liked: 'hide' });
});

it('waits for both areas after a rejected write, then runs the next queued import', async () => {
  const { client, storage, repository } = await setup();
  const original = storage.local.set.bind(storage.local);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  vi.spyOn(storage.local, 'set').mockImplementationOnce(async (values) => {
    await gate;
    return original(values);
  });
  vi.spyOn(storage.sync!, 'set').mockRejectedValueOnce(new Error('quota'));
  const first = client().save({ enabled: false, profileTypeActions: { group: 'hide' } });
  const rejected = expect(first).rejects.toThrow('quota');
  const second = client().importSettings('{"profileTypeActions":{"company":"hide"}}');
  await vi.waitFor(() => expect(storage.local.set).toHaveBeenCalledOnce());
  release();
  await Promise.all([rejected, second]);
  expect(await repository.getSettings()).toMatchObject({
    enabled: true, profileTypeActions: { group: 'hide', company: 'hide' }
  });
});

it('rejects invalid senders and malformed commands without writing, and ignores unrelated messages', async () => {
  const { send, sender, storage } = await setup();
  const sync = vi.spyOn(storage.sync!, 'set');
  const local = vi.spyOn(storage.local, 'set');
  const command = { type: 'cleanedin.settings.patch', patch: { enabled: false } };
  await expect(send(command, { ...sender, id: 'other' })).rejects.toThrow();
  await expect(send(command, { ...sender, url: 'https://www.linkedin.com/feed/' })).rejects.toThrow();
  await expect(send({ ...command, extra: true })).rejects.toThrow();
  await expect(send({ type: 'cleanedin.settings.import', text: '{"enabled":7}' })).rejects.toThrow();
  for (const patch of [
    null, [], {}, { schemaVersion: 1 }, { arbitrary: true, enabled: false }, { debug: 1 },
    { categoryActions: { ad: 'off' } }, { profileTypeActions: { unknown: 'hide' } },
    { ageFilter: { maxAgeDays: -1 } }, { ageFilter: { action: 'show' } },
    { includeKeywords: [1] }, { hiddenNamesAction: 'show' }, JSON.parse('{"__proto__":{"enabled":false}}')
  ]) await expect(send({ ...command, patch })).rejects.toThrow();
  await expect(send({ type: 'another.feature' })).resolves.toBeUndefined();
  expect(sync).not.toHaveBeenCalled();
  expect(local).not.toHaveBeenCalled();
});
