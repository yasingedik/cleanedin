import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

export function extensionScriptFailed(line) {
  return line.includes('JavaScript error: moz-extension://') ||
    (line.includes('JavaScript warning: moz-extension://') && line.includes('Script terminated by timeout'));
}

export async function waitFor(label, probe, timeout = 15000) {
  const end = Date.now() + timeout;
  do {
    if (await probe()) return;
    await delay(150);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + label);
}

// Mozilla's WebDriver add-on and context endpoints. Start a fresh profile
// and bind only to loopback. No privileges are added to the extension.
export async function launch(port, downloadDir) {
  const proc = spawn('geckodriver', ['--host', '127.0.0.1', '--port', '0', '--allow-system-access'], {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  // Firefox diagnostics can arrive on either stream during DELETE /session.
  let extensionError = false;
  for (const stream of [proc.stdout, proc.stderr]) {
    createInterface({ input: stream }).on('line', (line) => {
      if (stream === proc.stderr) console.error(line);
      if (extensionScriptFailed(line)) {
        extensionError = true;
        if (stream === proc.stdout) console.error(line);
      }
    });
  }
  let endpoint, session;
  const closed = once(proc, 'close');
  async function request(path, body, method = body ? 'POST' : 'GET') {
    const response = await fetch(endpoint + (session ? '/session/' + session : '') + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000)
    });
    const { value } = await response.json();
    if (!response.ok) throw new Error(path + ': ' + value.message);
    return value;
  }
  async function close() {
    try {
      if (session) await request('', undefined, 'DELETE');
    } finally {
      proc.kill();
      await closed;
    }
    if (extensionError) throw new Error('Firefox reported an extension JavaScript error or timeout');
  }
  try {
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (line) => {
      const address = line.match(/Listening on (127\.0\.0\.1:\d+)/);
      if (address) endpoint = 'http://' + address[1];
    });
    await Promise.race([
      waitFor('geckodriver', () => endpoint),
      closed.then(() => {
        throw new Error('geckodriver stopped');
      })
    ]);
    const result = await request('/session', {
      capabilities: {
        alwaysMatch: {
          browserName: 'firefox',
          acceptInsecureCerts: true,
          'moz:firefoxOptions': {
            binary: process.env.FIREFOX_BINARY,
            args: ['-headless'],
            prefs: {
              'browser.download.folderList': 2,
              'browser.download.dir': downloadDir,
              'browser.download.useDownloadDir': true,
              'browser.helperApps.neverAsk.saveToDisk': 'application/json',
              'network.proxy.type': 1,
              'network.proxy.ssl': '127.0.0.1',
              'network.proxy.ssl_port': port,
              'network.proxy.http': '127.0.0.1',
              'network.proxy.http_port': port,
              'network.proxy.failover_direct': false,
              'network.trr.mode': 5
            }
          }
        }
      }
    });
    session = result.sessionId;
    const { browserVersion, platformName } = result.capabilities;
    console.log('Firefox', browserVersion, platformName, 'geckodriver', result.capabilities['moz:geckodriverVersion']);
    const run = (script, ...args) => request('/execute/sync', { script, args });
    async function chrome(script, ...args) {
      await request('/moz/context', { context: 'chrome' });
      try {
        return await run(script, ...args);
      } finally {
        await request('/moz/context', { context: 'content' });
      }
    }
    return { request, run, chrome, close, browserVersion, platformName };
  } catch (error) {
    await close();
    throw error;
  }
}
