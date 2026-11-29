import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { rdTokenPath } from '../update/paths.ts';
import { writeSecret } from './secrets.ts';
import {
  createPremium,
  parsePremiumConfig,
  readCachedPremiumConfig,
  writeCachedPremiumConfig,
  type PremiumConfig,
} from './premium.ts';

const CONFIG: PremiumConfig = {
  api: 'https://api.premium.test/v1/api',
  torrentio: 'premium',
  linkHosts: ['cdn.premium.test', 'media.premium.test'],
};

describe('premium provider', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function dir() {
    const d = await mkdtemp(join(tmpdir(), 'tvm-premium-'));
    dirs.push(d);
    return d;
  }

  it('validates and caches the runtime premium config on disk', async () => {
    const d = await dir();
    expect(readCachedPremiumConfig(d)).toBeNull();
    expect(parsePremiumConfig({ api: 'http://insecure.example', torrentio: 'x', linkHosts: ['a.test'] })).toBeNull();
    expect(parsePremiumConfig({ api: 'https://api.premium.test/v1/api/', torrentio: 'premium', linkHosts: ['CDN.Premium.Test'] }))
      .toEqual({ api: 'https://api.premium.test/v1/api', torrentio: 'premium', linkHosts: ['cdn.premium.test'] });

    writeCachedPremiumConfig(d, CONFIG);
    expect(readCachedPremiumConfig(d)).toEqual(CONFIG);
  });

  it('reports no-config when no runtime config has ever been fetched', async () => {
    const d = await dir();
    const provider = createPremium({ dataDir: d, env: { TVM_PREMIUM_KEY: 'key-1' } });
    expect(await provider.status()).toMatchObject({ configured: true, premium: false, error: 'no-config' });
  });

  it('deletes and ignores any legacy device-saved key file on startup', async () => {
    const d = await dir();
    const legacyPath = rdTokenPath(d);
    writeSecret(legacyPath, 'legacy-device-key');
    expect(existsSync(legacyPath)).toBe(true);
    const provider = createPremium({ dataDir: d, env: {}, config: () => CONFIG });
    expect(existsSync(legacyPath)).toBe(false);
    expect(provider.configured()).toBe(false);
    expect(provider.tokenValue()).toBeNull();
    await expect(provider.setToken('new-key')).rejects.toThrow(/no longer supported/i);
  });

  it('parses /user/me for valid, expired, invalid-token, and rate-limited states without exposing email/plan/expiry', async () => {
    const d = await dir();
    const active = createPremium({
      dataDir: d,
      env: { TVM_PREMIUM_KEY: 'key-active' },
      config: () => CONFIG,
      fetch: async (input, init) => {
        expect(String(input)).toBe('https://api.premium.test/v1/api/user/me');
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer key-active');
        return Response.json({
          success: true, error: null, detail: 'ok',
          data: { email: 'owner@example.com', plan: 2, is_subscribed: true, premium_expires_at: '2099-06-15T00:00:00Z' },
        });
      },
    });
    expect(await active.status()).toEqual({
      configured: true, username: null, premium: true,
      expiresAt: null, plan: null, source: 'shared', error: null,
    });

    const expired = createPremium({
      dataDir: d,
      env: { TVM_PREMIUM_KEY: 'key-expired' },
      config: () => CONFIG,
      fetch: async () => Response.json({
        success: true, error: null, detail: 'ok',
        data: { email: 'old@example.com', plan: 1, is_subscribed: false, premium_expires_at: '2020-01-01T00:00:00Z' },
      }),
    });
    expect(await expired.status()).toMatchObject({ configured: true, premium: false, error: 'expired' });

    const badToken = createPremium({
      dataDir: d,
      env: { TVM_PREMIUM_KEY: 'key-bad' },
      config: () => CONFIG,
      fetch: async () => Response.json({ success: false, error: 'BAD_TOKEN', detail: 'bad', data: null }, { status: 200 }),
    });
    expect(await badToken.status()).toMatchObject({ configured: true, premium: false, error: 'needs-auth' });

    const limited = createPremium({
      dataDir: d,
      env: { TVM_PREMIUM_KEY: 'key-429' },
      config: () => CONFIG,
      fetch: async () => new Response('slow down', { status: 429, headers: { 'retry-after': '60' } }),
    });
    expect(await limited.status()).toMatchObject({ configured: true, premium: false, error: 'rate-limited' });
  });

  it('calls mylist, requestdl, createtorrent, checkcached and createstream', async () => {
    const d = await dir();
    const seen: string[] = [];
    const provider = createPremium({
      dataDir: d,
      env: { TVM_PREMIUM_KEY: 'key-ops' },
      config: () => CONFIG,
      fetch: async (input, init) => {
        const url = String(input);
        seen.push(`${init?.method ?? 'GET'} ${url}`);
        if (url.includes('/torrents/mylist?limit=1000')) {
          return Response.json({ success: true, error: null, detail: 'ok', data: [{ id: 7, hash: 'h1', name: 'Film.mp4', size: 10, download_finished: true, progress: 1, files: [] }] });
        }
        if (url.includes('/torrents/requestdl')) {
          expect(url).toContain('token=key-ops');
          expect(url).toContain('torrent_id=7');
          expect(url).toContain('file_id=3');
          expect(new Headers(init?.headers).get('authorization')).toBe('Bearer key-ops');
          return Response.json({ success: true, error: null, detail: 'ok', data: 'https://cdn.premium.test/dl/7' });
        }
        if (url.includes('/torrents/createtorrent')) {
          expect(init?.method).toBe('POST');
          return Response.json({ success: true, error: null, detail: 'ok', data: { torrent_id: 99 } });
        }
        if (url.includes('/torrents/checkcached')) {
          return Response.json({ success: true, error: null, detail: 'ok', data: { h1: { name: 'Film' } } });
        }
        if (url.includes('/stream/createstream')) {
          return Response.json({ success: true, error: null, detail: 'ok', data: { hls_url: 'https://cdn.premium.test/hls/index.m3u8' } });
        }
        return new Response('no', { status: 404 });
      },
    });

    expect((await provider.torrents()).length).toBe(1);
    expect(await provider.requestDownload(7, 3)).toBe('https://cdn.premium.test/dl/7');
    expect(await provider.createTorrent('magnet:?xt=urn:btih:abc')).toEqual({ torrentId: 99 });
    expect(await provider.checkCached(['h1'])).toEqual({ h1: { name: 'Film' } });
    expect(await provider.createStream(7, 3)).toEqual({
      url: 'https://cdn.premium.test/hls/index.m3u8',
      mimeType: 'application/vnd.apple.mpegurl',
    });
    expect(seen.length).toBe(5);
  });
});
