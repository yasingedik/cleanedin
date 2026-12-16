import { browser, type Browser } from 'wxt/browser';
import type { Dispose, ExtensionPlatform, PageStorage, StorageArea } from './contracts';

type Api = {
  storage?: Partial<Pick<typeof Browser.storage, 'local' | 'sync' | 'onChanged'>>;
  runtime?: Partial<Pick<typeof Browser.runtime, 'id' | 'getURL' | 'sendMessage' | 'onMessage' | 'onInstalled'>>;
};

function unavailable(name: string): never {
  throw new Error(`Extension API ${name} is unavailable. Check extension access and reload.`);
}

async function request<T>(name: string, call: () => Promise<T>): Promise<T> {
  try {
    const result = call();
    if (typeof result?.then !== 'function') unavailable(name);
    return await result;
  } catch (cause) {
    throw new Error(`Extension ${name} failed. Check extension access and retry.`, { cause });
  }
}

function storageArea(name: string, area?: Browser.storage.StorageArea): StorageArea {
  if (typeof area?.get !== 'function') unavailable(`${name}.get`);
  if (typeof area.set !== 'function') unavailable(`${name}.set`);
  if (typeof area.remove !== 'function') unavailable(`${name}.remove`);
  return {
    get: (keys) => request(`${name}.get`, () => area.get(keys)),
    set: (values) => request(`${name}.set`, () => area.set(values)),
    remove: (keys) => request(`${name}.remove`, () => area.remove(keys))
  };
}

function subscribe<T>(
  name: string,
  event: { addListener(fn: T): void; removeListener(fn: T): void } | undefined,
  listener: T
): Dispose {
  if (!event?.addListener || !event.removeListener) unavailable(name);
  event.addListener(listener);
  let active = true;
  return () => {
    if (!active) return;
    try {
      event.removeListener(listener);
    } catch (error) {
      // Firefox can invalidate the event wrapper before pagehide fires.
      // A dead event has no remaining listener to detach. Surface other errors.
      if (!(error instanceof TypeError && error.message === "can't access dead object")) throw error;
    }
    active = false;
  };
}

// Access localStorage lazily: even the getter can throw in restricted documents.
export const pageStorage: PageStorage = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value)
};

export function createWebExtension(api: Api = browser): ExtensionPlatform {
  const areas = api?.storage;
  const runtime = api?.runtime;
  const local = storageArea('storage.local', areas?.local);
  // Safari's first package is local-only. A sync-shaped API does not
  // demonstrate cross-device persistence. Do not probe it or mix stores.
  const sync = import.meta.env.BROWSER === 'safari' || areas?.sync == null
    ? undefined
    : storageArea('storage.sync', areas.sync);

  return {
    storage: {
      local,
      sync,
      subscribe(listener) {
        return subscribe('storage.onChanged', areas?.onChanged, (changes, area) => {
          if (area === 'local' || (area === 'sync' && sync)) listener(changes, area);
        });
      }
    },
    isExtensionPage(sender, path) {
      return Boolean(runtime?.id && runtime.getURL && sender.id === runtime.id && sender.url === runtime.getURL(path));
    },
    assetUrl(path) {
      if (!runtime?.getURL) unavailable('runtime.getURL');
      return runtime.getURL(path);
    },
    onInstalled(listener) {
      return subscribe('runtime.onInstalled', runtime?.onInstalled, () => listener());
    },
    messaging: {
      async send(message) {
        const send = runtime?.sendMessage?.bind(runtime);
        if (!send) unavailable('runtime.sendMessage');
        const response: unknown = await request('runtime.sendMessage', () => send(message));
        if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
          throw new Error('Extension message was not acknowledged. Reload and retry.');
        }
        return 'value' in response ? response.value : undefined;
      },
      listen(handler) {
        return subscribe('runtime.onMessage', runtime?.onMessage, (message, sender, reply) => {
          const result = handler(message, { id: sender.id, url: sender.url });
          if (result === undefined) return false;
          // Keep the response channel open even on hosts without Promise listeners.
          void result.then(
            (value) => reply({ ok: true, value }),
            () => reply({ ok: false })
          );
          return true;
        });
      }
    }
  };
}
