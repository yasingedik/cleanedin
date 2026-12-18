import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { chromium, type BrowserContext } from '@playwright/test';

type Manifest = {
  host_permissions?: string[];
  web_accessible_resources?: Array<{
    resources?: string[];
    matches?: string[];
  }>;
  action?: {
    default_popup?: string;
  };
  content_scripts?: Array<{
    matches: string[];
    js: string[];
    run_at?: string;
  }>;
};

export interface ExtensionSession {
  context: BrowserContext;
  extensionId: string;
  popupUrl: string;
  close: () => Promise<void>;
  restart: () => Promise<BrowserContext>;
}

function uniqueEntries(values: string[]): string[] {
  return [...new Set(values)];
}

function buildTestExtensionDir(allowLocalhost: boolean): {
  extensionPath: string;
  userDataDir: string;
  popupPath: string;
  cleanup: () => void;
} {
  const input = process.env.CLEANEDIN_BROWSER_INPUT;
  if (input && (allowLocalhost || !process.env.CLEANEDIN_BROWSER_BINARY)) {
    throw new Error('Candidate smoke requires a browser binary and the original manifest');
  }
  const distPath = resolve(input || 'dist');
  if (!existsSync(distPath)) {
    throw new Error('dist/ not found. Run `npm run build` before e2e tests.');
  }

  const extensionPath = mkdtempSync(join(tmpdir(), 'cleanedin-extension-'));
  const userDataDir = mkdtempSync(join(tmpdir(), 'cleanedin-user-data-'));

  cpSync(distPath, extensionPath, { recursive: true });

  const manifestPath = resolve(extensionPath, 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;

  if (allowLocalhost) {
    const testMatches = ['http://127.0.0.1/*'];
    manifest.host_permissions = uniqueEntries([...(manifest.host_permissions ?? []), ...testMatches]);

    manifest.content_scripts = (manifest.content_scripts ?? []).map((script) => ({
      ...script,
      matches: uniqueEntries([...(script.matches ?? []), ...testMatches])
    }));

    manifest.web_accessible_resources = (manifest.web_accessible_resources ?? []).map((resource) => ({
      ...resource,
      matches: uniqueEntries([...(resource.matches ?? []), ...testMatches])
    }));

    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  }
  const popupPath = (manifest.action?.default_popup ?? 'popup.html').replace(/^\/+/, '');

  return {
    extensionPath,
    userDataDir,
    popupPath,
    cleanup: () => {
      rmSync(extensionPath, { recursive: true, force: true });
      rmSync(userDataDir, { recursive: true, force: true });
    }
  };
}

export async function launchExtensionSession({ allowLocalhost = true, mobile = false } = {}): Promise<ExtensionSession> {
  const { extensionPath, userDataDir, popupPath, cleanup } = buildTestExtensionDir(allowLocalhost);

  const usePipe = process.env.CLEANEDIN_BROWSER_INPUT && process.env.CLEANEDIN_CDP === '1';
  let loadedId: string | undefined;
  const launch = async () => {
    const browserContext = await chromium.launchPersistentContext(userDataDir, {
      // Use full Chromium (extension support), without a desktop window's
      // minimum width scaling the touch coordinates of a narrow viewport.
      headless: mobile,
      ...(process.env.CLEANEDIN_BROWSER_INPUT && {
        executablePath: process.env.CLEANEDIN_BROWSER_BINARY,
        // The tests fulfill every LinkedIn navigation from the local fixture.
        proxy: { server: 'http://127.0.0.1:1' }
      }),
      ...(mobile && { channel: 'chromium', isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }),
      ...(usePipe && { ignoreDefaultArgs: ['--disable-extensions'] }),
      args: usePipe ? ['--enable-unsafe-extension-debugging'] :
        [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
    });
    if (usePipe) {
      try {
        console.log('Installing candidate in', browserContext.browser()?.version());
        const cdp = await browserContext.browser()!.newBrowserCDPSession();
        const { id } = await cdp.send('Extensions.loadUnpacked', { path: extensionPath });
        loadedId = id;
        console.log('Loaded unpacked candidate', id);
        await cdp.detach();
      } catch (error) {
        await browserContext.close();
        cleanup();
        throw error;
      }
    }
    return browserContext;
  };

  let context = await launch();
  // Other browser components can have workers too. Match the tested writer.
  const writer = (worker: { url(): string }) => {
    const url = new URL(worker.url());
    return url.protocol === 'chrome-extension:' && url.pathname === '/settings-worker.js' &&
      (!loadedId || url.host === loadedId);
  };
  let extensionId: string;
  try {
    const serviceWorker = context.serviceWorkers().find(writer) ??
      await context.waitForEvent('serviceworker', { predicate: writer, timeout: 15000 });
    extensionId = new URL(serviceWorker.url()).host;
  } catch (error) {
    await context.close();
    cleanup();
    throw error;
  }

  return {
    get context() { return context; },
    extensionId,
    popupUrl: `chrome-extension://${extensionId}/${popupPath}`,
    restart: async () => {
      await context.close();
      context = await launch();
      return context;
    },
    close: async () => {
      await context.close();
      cleanup();
    }
  };
}
