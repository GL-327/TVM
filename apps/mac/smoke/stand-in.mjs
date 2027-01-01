// For the build's own check only: a stand-in for the accounts service, and a film to play.
// node stand-in.mjs <port> <folder with sample.mkv> <core/providers/terms.js>
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [port, folder, terms] = process.argv.slice(2);
const { TERMS_VERSION } = await import(pathToFileURL(resolve(terms)).href);
const account = {
  id: 'acc_check', email: 'check@tvm.test', displayName: 'Check', role: 'member', status: 'active', tier: 'stream-live', liveTv: true,
  emailVerified: true, termsVersion: TERMS_VERSION, hasPremiumKey: true, createdAt: '2026-01-01T00:00:00.000Z',
};
createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  const json = (body, status = 200) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)); };
  if (path.startsWith('/sample')) {
    const file = join(folder, path.slice(1));
    const size = statSync(file).size;
    const [, from, to] = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? '') ?? [];
    const start = Number(from ?? 0), end = to ? Number(to) : size - 1;
    response.writeHead(from === undefined ? 200 : 206, {
      'content-type': 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': end - start + 1,
      ...(from === undefined ? {} : { 'content-range': `bytes ${start}-${end}/${size}` }),
    });
    createReadStream(file, { start, end }).on('error', () => response.destroy()).pipe(response);
    return;
  }
  request.resume();
  if (path === '/v1/config') json({ announcement: null, minVersion: null, flags: {}, openSignups: false, mail: false, maintenance: { on: false, message: '' },
    premium: { api: `http://127.0.0.1:${port}/premium`, torrentio: 'premium', linkHosts: ['cdn.premium.test'] } });
  else if (path === '/premium/user/me') json({ success: true, data: { plan: 2, premium_expires_at: '2099-01-01T00:00:00Z' } });
  else if (path.startsWith('/premium/')) json({ success: true, data: [] });
  else if (path === '/v1/signin') json({ session: 'check-session', account });
  else if (path === '/v1/me/premium-key') json({ token: 'only-for-this-check', source: 'own' });
  else if (path === '/v1/me/data') json({ items: [] });
  else if (path.startsWith('/v1/me')) json({ account });
  else json({ error: 'not_found' }, 404);
}).listen(Number(port), '127.0.0.1');
