import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

// Serve the shared synthetic feed at the production origin without modifying
// the archive, system DNS, trust store or any persistent browser profile.
export async function fixtureProxy() {
  const dir = mkdtempSync(join(tmpdir(), 'cleanedin-fixture-'));
  const html = readFileSync('tests/e2e/fixtures/feed.html');
  let tls;
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=www.linkedin.com',
        '-addext',
        'subjectAltName=DNS:www.linkedin.com',
        '-keyout',
        'key.pem',
        '-out',
        'cert.pem'
      ],
      { cwd: dir, stdio: 'ignore' }
    );
    tls = createSecureServer(
      { key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) },
      (req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
        res.end(html);
      }
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const proxy = createServer((req, res) => res.writeHead(403).end());
  const sockets = new Set();
  proxy.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  proxy.on('connect', (req, socket, head) => {
    if (req.url !== 'www.linkedin.com:443') return socket.destroy();
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) socket.unshift(head);
    tls.emit('connection', socket);
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  return {
    port: proxy.address().port,
    close() {
      for (const socket of sockets) socket.destroy();
      proxy.close();
    }
  };
}
