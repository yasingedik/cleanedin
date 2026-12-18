import { afterEach, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createWebExtension } from '../../../src/platform/webextension';
import { createSettingsStorage } from '../../../src/shared/storage';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fakeBrowser.reset();
});

function localOnly() {
  const { local, onChanged } = fakeBrowser.storage;
  return createWebExtension({ storage: { local, onChanged } });
}

it('uses durable local preferences across clients when sync is absent', async () => {
  const platform = localOnly();
  expect(platform.storage.sync).toBeUndefined();
  const client = createSettingsStorage(platform.storage);
  await client.initializeStorageDefaults();
  await client.updateSyncSettings({ enabled: false });
  await client.updateLocalSettings({ includeKeywords: ['  Example  '] });
  expect(await fakeBrowser.storage.local.get(['enabled', 'includeKeywords'])).toEqual({
    enabled: false, includeKeywords: ['example']
  });
  expect(await createSettingsStorage(localOnly().storage).getSettings()).toMatchObject({
    enabled: false, includeKeywords: ['example']
  });
});

it('uses only local storage on Safari even if an optional sync API is exposed', async () => {
  vi.stubEnv('BROWSER', 'safari');
  const syncRead = vi.spyOn(fakeBrowser.storage.sync, 'get');
  const syncWrite = vi.spyOn(fakeBrowser.storage.sync, 'set');
  const storage = createWebExtension(fakeBrowser).storage;
  const client = createSettingsStorage(storage);
  await client.initializeStorageDefaults();
  await client.updateSyncSettings({ enabled: false });
  await client.updateLocalSettings({ hiddenNames: ['Sample Person'] });
  const reopened = createSettingsStorage(createWebExtension(fakeBrowser).storage);
  expect(await reopened.getSettings()).toMatchObject({ enabled: false, hiddenNames: ['sample person'] });
  const changed = vi.fn();
  const dispose = storage.subscribe(changed);
  await fakeBrowser.storage.onChanged.trigger({ enabled: { newValue: true } }, 'sync');
  expect(changed).not.toHaveBeenCalled();
  dispose();
  expect(syncRead).not.toHaveBeenCalled();
  expect(syncWrite).not.toHaveBeenCalled();
});

it('keeps private lists local while sync stores common settings', async () => {
  const platform = createWebExtension(fakeBrowser);
  const client = createSettingsStorage(platform.storage);
  await client.updateLocalSettings({ hiddenNames: ['Sample Person'] });
  await client.updateSyncSettings({ enabled: false });
  expect(await fakeBrowser.storage.sync.get()).toMatchObject({ enabled: false });
  expect(await fakeBrowser.storage.sync.get()).not.toHaveProperty('hiddenNames');
  expect(await fakeBrowser.storage.local.get()).not.toHaveProperty('enabled');
  expect((await client.getSettings()).hiddenNames).toHaveLength(1);
  expect(platform.assetUrl('popup.html')).toBe(fakeBrowser.runtime.getURL('popup.html'));
});

it('reports unavailable storage and missing context-specific capabilities', async () => {
  expect(() => createWebExtension({})).toThrow('storage.local');
  const platform = createWebExtension({ storage: { local: fakeBrowser.storage.local } });
  expect(() => platform.storage.subscribe(vi.fn())).toThrow('storage.onChanged');
  expect(() => platform.assetUrl('popup.html')).toThrow('runtime.getURL');
  expect(() => platform.onInstalled(vi.fn())).toThrow('runtime.onInstalled');
  expect(() => platform.messaging.listen(vi.fn())).toThrow('runtime.onMessage');
  await expect(platform.messaging.send({})).rejects.toThrow('runtime.sendMessage');
});

it('does not treat a rejected sync read or write as absence of sync', async () => {
  const client = createSettingsStorage(createWebExtension(fakeBrowser).storage);
  const denied = new Error('access denied');
  vi.spyOn(fakeBrowser.storage.sync, 'get').mockImplementationOnce(() => Promise.reject(denied));
  await expect(client.getSettings()).rejects.toMatchObject({ cause: denied });
  vi.spyOn(fakeBrowser.storage.sync, 'set').mockImplementationOnce(() => Promise.reject(denied));
  await expect(client.updateSyncSettings({ enabled: false })).rejects.toThrow('storage.sync.set');
  expect(await fakeBrowser.storage.local.get()).not.toHaveProperty('enabled');
});

it('preserves the previous keys if local storage rejects the replacement', async () => {
  await fakeBrowser.storage.local.set({ connectionLevels: ['first'] });
  const client = createSettingsStorage(localOnly().storage);
  vi.spyOn(fakeBrowser.storage.local, 'set').mockImplementationOnce(() => Promise.reject(new Error('quota')));
  await expect(client.updateLocalSettings({ debug: true })).rejects.toThrow('storage.local.set');
  expect(await fakeBrowser.storage.local.get()).toEqual({ connectionLevels: ['first'] });
});

it('ignores unrelated areas and disposes only the requested subscriptions', async () => {
  const platform = createWebExtension(fakeBrowser);
  const listener = vi.fn();
  const other = vi.fn();
  const stop = platform.storage.subscribe(listener);
  const stopOther = platform.storage.subscribe(other);
  const change = { enabled: { newValue: false } };
  await fakeBrowser.storage.onChanged.trigger(change, 'session');
  await fakeBrowser.storage.onChanged.trigger(change, 'sync');
  expect(listener).toHaveBeenCalledExactlyOnceWith(change, 'sync');
  stop();
  stop();
  await fakeBrowser.storage.onChanged.trigger(change, 'local');
  expect(listener).toHaveBeenCalledTimes(1);
  expect(other).toHaveBeenLastCalledWith(change, 'local');
  stopOther();
  expect(fakeBrowser.storage.onChanged.hasListeners()).toBe(false);
});

it('registers install listeners synchronously and removes them on disposal', async () => {
  const installed = vi.fn();
  const stop = createWebExtension(fakeBrowser).onInstalled(installed);
  await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
  stop();
  stop();
  await fakeBrowser.runtime.onInstalled.trigger({ reason: 'update', previousVersion: '1' });
  expect(installed).toHaveBeenCalledTimes(1);
});

it('handles async replies, rejects missing acknowledgements and disposes the receiver', async () => {
  const { messaging } = createWebExtension(fakeBrowser);
  const stop = messaging.listen((message) => {
    if (message === 'ping') return Promise.resolve('pong');
    if (message === 'fail') return Promise.reject(new Error('failed'));
    return undefined;
  });
  await expect(messaging.send('ping')).resolves.toBe('pong');
  await expect(messaging.send('fail')).rejects.toThrow('not acknowledged');
  await expect(messaging.send('unknown')).rejects.toThrow('not acknowledged');
  stop();
  stop();
  expect(fakeBrowser.runtime.onMessage.hasListeners()).toBe(false);
  await expect(messaging.send('ping')).rejects.toThrow('runtime.sendMessage');
});

it('tolerates only an already destroyed Firefox event during disposal', () => {
  const platform = createWebExtension(fakeBrowser);
  const stop = platform.storage.subscribe(vi.fn());
  const remove = vi.spyOn(fakeBrowser.storage.onChanged, 'removeListener');
  remove.mockImplementationOnce(() => { throw new TypeError('unexpected failure'); });
  expect(stop).toThrow('unexpected failure');
  remove.mockImplementationOnce(() => { throw new TypeError("can't access dead object"); });
  stop();
  stop();
  expect(remove).toHaveBeenCalledTimes(2);
});

it('recovers Safari local settings and subscriptions after a denied write and restart', async () => {
  vi.stubEnv('BROWSER', 'safari');
  const syncRead = vi.spyOn(fakeBrowser.storage.sync, 'get');
  const syncWrite = vi.spyOn(fakeBrowser.storage.sync, 'set');
  const reopen = () => createSettingsStorage(createWebExtension(fakeBrowser).storage);
  const first = reopen();
  await first.initializeStorageDefaults();
  const saved = { enabled: false, excludeKeywords: ['sample'] };
  await first.applyPatch(saved);
  const backup = await first.exportSettings();
  const old = vi.fn();
  const errors = vi.fn();
  const watch = first.watchSettings(old, errors);
  await watch.ready;
  watch.dispose();
  vi.spyOn(fakeBrowser.storage.local, 'set').mockRejectedValueOnce(new Error('denied'));
  await expect(first.applyPatch({ enabled: true, excludeKeywords: [] })).rejects.toThrow('storage.local.set');
  const next = reopen();
  const current = vi.fn();
  const resumed = next.watchSettings(current, errors);
  await resumed.ready;
  expect(current).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(saved));
  await next.applyPatch({ enabled: true, excludeKeywords: [] });
  await vi.waitFor(() => expect(current).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true })));
  await next.importSettings(backup);
  await vi.waitFor(() => expect(current).toHaveBeenLastCalledWith(expect.objectContaining(saved)));
  expect(await reopen().getSettings()).toMatchObject(saved);
  resumed.dispose();
  expect(old).toHaveBeenCalledTimes(1);
  expect(errors).not.toHaveBeenCalled();
  expect(fakeBrowser.storage.onChanged.hasListeners()).toBe(false);
  expect(syncRead).not.toHaveBeenCalled();
  expect(syncWrite).not.toHaveBeenCalled();
});
