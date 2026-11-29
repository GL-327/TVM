import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createMediaService } from './media.ts';
import { createPremium, type PremiumConfig } from './premium.ts';
import { episodeLabel, httpAssetUrl, hueFor, isDisplayTitle, isHttpUrl, isVideoFile, looksLikePack, parseEpisode, parseEpisodeTitle, parseFilename, parseSeason } from './title.ts';
import { artworkQueries } from './artwork.ts';

const TEST_PREMIUM_CONFIG: PremiumConfig = {
  api: 'https://api.premium.test/v1/api',
  torrentio: 'premium',
  linkHosts: ['cdn.premium.test'],
};

function okUser(overrides: Record<string, unknown> = {}) {
  return new Response(
    JSON.stringify({
      success: true,
      error: null,
      detail: 'ok',
      data: {
        email: 'ada@example.com',
        plan: 2,
        is_subscribed: true,
        premium_expires_at: '2099-01-01T00:00:00.000Z',
        ...overrides,
      },
    }),
    { status: 200 },
  );
}

describe('filename parsing', () => {
  it('pulls a title and year out of a release name', () => {
    expect(parseFilename('Dune.Part.Two.2024.1080p.BluRay.x264.mkv')).toEqual({
      title: 'Dune Part Two',
      year: 2024,
    });
  });

  it('keeps a plain name', () => {
    expect(parseFilename('holiday-video.mp4').title).toBe('holiday-video');
  });

  it('recognises video files', () => {
    expect(isVideoFile('a.mkv')).toBe(true);
    expect(isVideoFile('notes.txt')).toBe(false);
    expect(isVideoFile('clip.bin', 'video/mp4')).toBe(true);
  });

  it('accepts only http(s) links', () => {
    expect(isHttpUrl('https://example.com/a.mp4')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('file:///etc/passwd')).toBe(false);
    expect(httpAssetUrl('//cdn.example/logo.png')).toBe('https://cdn.example/logo.png');
    expect(httpAssetUrl('https://cdn.example/logo.png')).toBe('https://cdn.example/logo.png');
    expect(httpAssetUrl('javascript:alert(1)')).toBeUndefined();
  });

  it('hashes a stable hue', () => {
    expect(hueFor('Dune')).toBe(hueFor('Dune'));
  });

  it('rejects release-style names for the hero', () => {
    expect(isDisplayTitle('The Devil Wears Prada')).toBe(true);
    expect(isDisplayTitle('[ OxTorrent com ] Le Diable')).toBe(false);
    expect(isDisplayTitle('A')).toBe(false);
  });

  it('treats season packs as folders, not a single play', () => {
    expect(looksLikePack('The Boys', 'The.Boys.S01.2160p.mkv')).toBe(true);
    expect(looksLikePack('The Boys', 'The.Boys.S01E01.mkv')).toBe(false);
    expect(looksLikePack('The Boys', 'The.Boys.S01.E01.mkv')).toBe(false);
    expect(looksLikePack('The Boys', 'The.Boys.S01E01-08.mkv')).toBe(true);
    expect(looksLikePack('Breaking Bad', 'Breaking.Bad.S01-S05.1080p.mkv')).toBe(true);
  });

  it('reads season and episode from a release name', () => {
    expect(parseEpisode('The.Boys.S01E05.1080p.mkv')).toEqual({ season: 1, episode: 5 });
    expect(parseEpisode('The.Boys.S01.E05.1080p.mkv')).toEqual({ season: 1, episode: 5 });
    expect(parseEpisode('Show 2x09.mp4')).toEqual({ season: 2, episode: 9 });
    expect(parseEpisode('Movie.2024.mkv')).toBeNull();
    expect(parseSeason('The.Boys.S01.Complete.mkv')).toBe(1);
    expect(episodeLabel(1, 5)).toBe('S1 E5');
    expect(parseEpisode('The.Boys.S01E01-08.mkv')).toBeNull();
    expect(parseEpisodeTitle('The Boys S01E01 The Name of the Game.mkv')).toBe('The Name of the Game');
  });

  it('drops episode titles from the parsed show name', () => {
    expect(parseFilename('Stranger.Things.S04E01.Chapter.One.The.Hellfire.Club.1080p.mkv')).toEqual({
      title: 'Stranger Things',
      year: null,
    });
    expect(parseFilename('The.Boys.S01.Complete.1080p.mkv').title).toBe('The Boys');
  });

  it('shortens artwork queries for episode-style names', () => {
    expect(artworkQueries('The Boys The Name of the Game')[0]).toBe('The Boys The Name of the Game');
    expect(artworkQueries('The Boys The Name of the Game')).toContain('The Boys');
  });
});

describe('media service', () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  async function dataDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'tvm-pm-'));
    dirs.push(dir);
    return dir;
  }

  function makePremium(dir: string, fetchImpl?: typeof fetch, env: NodeJS.ProcessEnv = { TVM_PREMIUM_KEY: 'secret-token' }) {
    return createPremium({
      dataDir: dir,
      env,
      config: () => TEST_PREMIUM_CONFIG,
      fetch: fetchImpl ?? (async (input) => {
        if (String(input).endsWith('/user/me')) return okUser();
        return new Response('no', { status: 404 });
      }),
    });
  }

  it('refuses playback when no key is stored', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: createPremium({ dataDir: dir, env: {}, config: () => TEST_PREMIUM_CONFIG }),
    });
    expect(await media.play({ id: 'pm:t:1:1' })).toEqual({ kind: 'unavailable', reason: 'not-configured' });
  });

  it('refuses playback when TVM Premium rejects the key', async () => {
    const dir = await dataDir();
    let torrentioHits = 0;
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => {
        torrentioHits += 1;
        return new Response(JSON.stringify({ streams: [] }), { status: 200 });
      },
      premium: makePremium(dir, async () => new Response('no', { status: 401 })),
    });
    expect(await media.play({ id: 'tt15398776' })).toEqual({ kind: 'unavailable', reason: 'needs-auth' });
    expect(torrentioHits).toBe(0);
  });

  it('refuses playback when the TVM Premium plan has run out', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir, async () => okUser({ plan: 0, is_subscribed: false, premium_expires_at: null })),
    });
    expect(await media.play({ id: 'tt15398776' })).toEqual({ kind: 'unavailable', reason: 'expired' });
  });

  it('never returns a key, email, plan, or expiry from status', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
    });
    const status = await media.status();
    expect(status.configured).toBe(true);
    expect(status.username).toBeNull();
    expect(status.expiresAt).toBeNull();
    expect(status.plan).toBeNull();
    expect(status.premium).toBe(true);
    expect(JSON.stringify(status)).not.toContain('secret-token');
    expect(JSON.stringify(status)).not.toContain('ada@example.com');
  });

  it('plays a direct premium CDN link', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
    });

    const result = await media.play({ link: 'https://edge1.cdn.premium.test/Dune.Part.Two.2024.mp4' });
    expect(result).toMatchObject({
      kind: 'stream',
      url: 'https://edge1.cdn.premium.test/Dune.Part.Two.2024.mp4',
      title: 'Dune Part Two',
      filename: 'Dune.Part.Two.2024.mp4',
      mimeType: 'video/mp4',
      engine: 'html5',
      transport: 'file',
    });
  });

  it('does not play a title that is not in the user cloud', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.endsWith('/user/me')) return okUser();
        if (url.includes('/torrents/mylist')) return Response.json({ success: true, error: null, detail: 'ok', data: [] });
        return new Response('no', { status: 404 });
      }),
    });
    expect(await media.play({ id: 'pm:t:missing' })).toEqual({ kind: 'unavailable', reason: 'not-in-library' });
    expect(await media.play({ id: 'tmdb:dune' })).toEqual({ kind: 'unavailable', reason: 'not-in-library' });
  });

  it('plays an IMDb title through Torrentio using the configured key and linkHosts', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('torrentio.strem.fun/premium=secret-token') && url.includes('tt15398776')) {
          return new Response(
            JSON.stringify({
              streams: [
                { name: 'CAM', title: 'camrip', url: 'https://cdn.example/cam.mp4' },
                {
                  name: 'Torrentio\n1080p ⚡',
                  title: 'Oppenheimer.2023.1080p.mp4',
                  url: 'https://cdn.premium.test/d/Oppenheimer.2023.mp4',
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('cinemeta')) return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      },
      premium: makePremium(dir),
    });
    const result = await media.play({ id: 'tt15398776' });
    expect(result.kind).toBe('stream');
    if (result.kind === 'stream') {
      expect(result.url).toBe('https://cdn.premium.test/d/Oppenheimer.2023.mp4');
      expect(result.title).toBe('Oppenheimer');
    }
  });

  it('plays an episode when the IMDb id is buried in a slug', async () => {
    const dir = await dataDir();
    let torrentioPath = '';
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('torrentio.strem.fun')) {
          torrentioPath = url;
          return new Response(
            JSON.stringify({
              streams: [{ name: 'Torrentio\n1080p ⚡', title: 'GoT 1080p', url: 'https://cdn.premium.test/GoT.S01E02.mp4' }],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
      },
      premium: makePremium(dir),
    });
    const result = await media.play({ id: 'show-tt0944947:1:2' });
    expect(result.kind).toBe('stream');
    expect(torrentioPath).toContain('tt0944947:1:2');
  });

  it('searches Cinemeta by title when the play id is not IMDb', async () => {
    const dir = await dataDir();
    let torrentioPath = '';
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/catalog/series/top/search=')) {
          return new Response(
            JSON.stringify({ metas: [{ id: 'tt1230051', name: 'The Last of Us', type: 'series' }] }),
            { status: 200 },
          );
        }
        if (url.includes('torrentio.strem.fun')) {
          torrentioPath = url;
          return new Response(
            JSON.stringify({
              streams: [{ name: 'Torrentio\n1080p ⚡', title: 'TLOU 1080p', url: 'https://cdn.premium.test/TLOU.S01E01.mp4' }],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
      },
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.endsWith('/user/me')) return okUser();
        if (url.includes('/torrents/mylist')) return Response.json({ success: true, error: null, detail: 'ok', data: [] });
        return new Response('no', { status: 404 });
      }),
    });
    const result = await media.play({
      id: 'the-last-of-us:1:1',
      title: 'The Last of Us',
      season: 1,
      episode: 1,
    });
    expect(result.kind).toBe('stream');
    expect(torrentioPath).toContain('tt1230051:1:1');
  });

  it('reports empty when Torrentio returns no streams', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('torrentio.strem.fun')) {
          return new Response(JSON.stringify({ streams: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
      },
      premium: makePremium(dir),
    });
    expect(await media.play({ id: 'tt15398776' })).toEqual({ kind: 'unavailable', reason: 'empty' });
  });

  it('lists released cinema recordings without a premium key while keeping playback credential-gated', async () => {
    const dir = await dataDir();
    const calls: string[] = [];
    const id = 'tt32558705';
    const media = createMediaService({
      dataDir: dir,
      premium: createPremium({ dataDir: dir, env: {}, config: () => TEST_PREMIUM_CONFIG }),
      fetch: async (input) => {
        const url = String(input);
        calls.push(url);
        if (url.includes('/meta/movie/')) return Response.json({
          meta: { id, name: 'The Hunger Games: Sunrise on the Reaping', original_language: 'en', released: '2026-11-20', runtime: '158 min' },
        });
        if (url.includes('/stream/movie/')) return Response.json({ streams: [
          { name: 'Torrentio\nCAM', title: 'The.Hunger.Games.Sunrise.on.the.Reaping.2026.CAM.720p.FR.EN-CinemaCity',
            infoHash: 'a'.repeat(40), fileIdx: 0 },
        ] });
        return new Response(null, { status: 404 });
      },
    });
    expect(await media.item(id)).toMatchObject({ playable: true });
    const list = await media.versions!(id);
    expect(list).toEqual({ originalLanguage: 'eng', versions: [
      expect.objectContaining({ label: 'Cinema recording, low quality', height: 720, languages: ['fra', 'eng'], recommended: true }),
    ] });
    expect(calls).toContain(`https://torrentio.strem.fun/stream/movie/${id}.json`);
    expect(await media.play({ id })).toEqual({ kind: 'unavailable', reason: 'not-configured' });
  });

  it('reports empty when Torrentio fetch aborts', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('torrentio.strem.fun')) {
          const error = new Error('The operation was aborted');
          error.name = 'TimeoutError';
          throw error;
        }
        return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
      },
      premium: makePremium(dir),
    });
    expect(await media.play({ id: 'tt15398776' })).toEqual({ kind: 'unavailable', reason: 'empty' });
  });

  it('tries the next cached stream when the first Torrentio resolve fails', async () => {
    const dir = await dataDir();
    const resolved: string[] = [];
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/resolve/')) {
          resolved.push(url);
          if (url.includes('DEAD')) return new Response('gone', { status: 503 });
          return new Response(null, {
            status: 302,
            headers: { location: 'https://cdn.premium.test/Oppenheimer.2023.mp4' },
          });
        }
        if (url.includes('torrentio.strem.fun') && url.includes('.json')) {
          return new Response(
            JSON.stringify({
              streams: [
                { name: 'Torrentio\n1080p ⚡', title: 'Dead 1080p', url: 'https://torrentio.strem.fun/premium=t/resolve/premium/DEAD/0' },
                { name: 'Torrentio\n1080p ⚡', title: 'Live 1080p', url: 'https://torrentio.strem.fun/premium=t/resolve/premium/LIVE/0' },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
      },
      premium: makePremium(dir),
    });
    const result = await media.play({ id: 'tt15398776' });
    expect(resolved.some((u) => u.includes('DEAD'))).toBe(true);
    expect(result.kind).toBe('stream');
    if (result.kind === 'stream') expect(result.url).toBe('https://cdn.premium.test/Oppenheimer.2023.mp4');
  });

  it('resolves a Torrentio redirect directly to the premium CDN host', async () => {
    const dir = await dataDir();
    let resolved = false;
    const media = createMediaService({
      dataDir: dir,
      fetch: async (input) => {
        const url = String(input);
        if (url.includes('/resolve/')) {
          resolved = true;
          return new Response(null, {
            status: 302,
            headers: { location: 'https://edge1.cdn.premium.test/d/OPP' },
          });
        }
        if (url.includes('torrentio.strem.fun') && url.includes('.json')) {
          return new Response(
            JSON.stringify({
              streams: [
                {
                  name: 'Torrentio\n1080p ⚡',
                  title: 'Oppenheimer.2023.1080p.mp4',
                  url: 'https://torrentio.strem.fun/premium=token/resolve/premium/abc/file',
                },
              ],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ metas: [], meta: {} }), { status: 200 });
      },
      premium: makePremium(dir),
    });
    const result = await media.play({ id: 'tt15398776' });
    expect(resolved).toBe(true);
    expect(result.kind).toBe('stream');
    if (result.kind === 'stream') expect(result.url).toBe('https://edge1.cdn.premium.test/d/OPP');
  });

  it('lists a finished torrent as a playable file', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.endsWith('/user/me')) return okUser();
        if (url.includes('/torrents/mylist')) {
          return Response.json({
            success: true,
            error: null,
            detail: 'ok',
            data: [
              {
                id: 101,
                hash: 'abc',
                name: 'The.Batman.2022.1080p.mkv',
                size: 2000,
                download_finished: true,
                progress: 1,
                files: [{ id: 5, name: '/The.Batman.2022.1080p.mkv', short_name: 'The.Batman.2022.1080p.mkv', size: 2000 }],
              },
            ],
          });
        }
        return new Response('no', { status: 404 });
      }),
    });
    const items = await media.library();
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe('pm:t:101:5');
    expect(items[0]?.playable).toBe(true);
    expect(items[0]?.title).toBe('The Batman');
  });

  it('lists a season pack as a series folder, not episode 1', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.endsWith('/user/me')) return okUser();
        if (url.includes('/torrents/mylist')) {
          return Response.json({
            success: true,
            error: null,
            detail: 'ok',
            data: [
              {
                id: 202,
                hash: 'pack',
                name: 'The.Boys.S01E01-08.2160p',
                size: 8000,
                download_finished: true,
                progress: 1,
                files: [
                  { id: 1, name: '/The.Boys.S01E01.mkv', short_name: 'The.Boys.S01E01.mkv', size: 4000 },
                  { id: 2, name: '/The.Boys.S01E02.mkv', short_name: 'The.Boys.S01E02.mkv', size: 4000 },
                ],
              },
            ],
          });
        }
        return new Response('no', { status: 404 });
      }),
    });
    const items = await media.library();
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe('series');
    expect(items[0]?.episode).toBeUndefined();
    expect(items[0]?.title).toBe('The Boys');
  });

  it('plays a catalog title by matching the owned premium library file', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.endsWith('/user/me')) return okUser();
        if (url.includes('/torrents/mylist')) {
          return Response.json({
            success: true,
            error: null,
            detail: 'ok',
            data: [
              {
                id: 101,
                hash: 'abc',
                name: 'The.Batman.2022.1080p.mp4',
                size: 2000,
                download_finished: true,
                progress: 1,
                files: [{ id: 5, name: '/The.Batman.2022.1080p.mp4', short_name: 'The.Batman.2022.1080p.mp4', size: 2000 }],
              },
            ],
          });
        }
        if (url.includes('/torrents/requestdl')) {
          expect(url).toContain('torrent_id=101');
          expect(url).toContain('file_id=5');
          return Response.json({ success: true, error: null, detail: 'ok', data: 'https://cdn.premium.test/batman.mp4' });
        }
        return new Response('no', { status: 404 });
      }),
    });
    const result = await media.play({ id: 'the-batman', title: 'The Batman' });
    expect(result.kind).toBe('stream');
    if (result.kind === 'stream') {
      expect(result.url).toBe('https://cdn.premium.test/batman.mp4');
      expect(result.title).toBe('The Batman');
    }
  });

  it('plays a torrent file via requestdl and falls back when createstream is unavailable', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.endsWith('/user/me')) return okUser();
        if (url.includes('/torrents/mylist')) {
          return Response.json({
            success: true,
            error: null,
            detail: 'ok',
            data: [
              {
                id: 101,
                hash: 'abc',
                name: 'The.Batman.2022.1080p.mkv',
                size: 2000,
                download_finished: true,
                progress: 1,
                files: [{ id: 5, name: '/The.Batman.2022.1080p.mkv', short_name: 'The.Batman.2022.1080p.mkv', size: 2000 }],
              },
            ],
          });
        }
        if (url.includes('/stream/createstream')) return new Response('pro only', { status: 403 });
        if (url.includes('/torrents/requestdl')) {
          return Response.json({ success: true, error: null, detail: 'ok', data: 'https://cdn.premium.test/batman.mp4' });
        }
        return new Response('no', { status: 404 });
      }),
    });
    const result = await media.play({ id: 'pm:t:101:5' });
    expect(result.kind).toBe('stream');
    if (result.kind === 'stream') {
      expect(result.url).toBe('https://cdn.premium.test/batman.mp4');
      expect(result.engine).toBe('html5');
      expect(result.title).toBe('The Batman');
    }
  });

  it('lists files inside a torrent pack', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.includes('/torrents/mylist?id=301')) {
          return Response.json({
            success: true,
            error: null,
            detail: 'ok',
            data: {
              id: 301,
              hash: 'pack1',
              name: 'Show.S01',
              size: 5000,
              download_finished: true,
              progress: 1,
              files: [
                { id: 10, name: '/Show.S01E01.mkv', short_name: 'Show.S01E01.mkv', size: 2500 },
                { id: 11, name: '/Show.S01E02.mkv', short_name: 'Show.S01E02.mkv', size: 2500 },
                { id: 12, name: '/notes.txt', short_name: 'notes.txt', size: 10 },
              ],
            },
          });
        }
        return new Response('no', { status: 404 });
      }),
    });
    const items = await media.children('pm:t:301');
    expect(items.map((item) => item.id)).toEqual(['pm:t:301:10', 'pm:t:301:11']);
    expect(items[1]?.filename).toBe('Show.S01E02.mkv');
    expect(items[1]?.season).toBe(1);
    expect(items[1]?.episode).toBe(2);
  });

  it('reads dotted episode names and numbers files in a season pack', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      fetch: async () => new Response(JSON.stringify({ results: [] }), { status: 200 }),
      premium: makePremium(dir, async (input) => {
        const url = String(input);
        if (url.includes('/torrents/mylist?id=302')) {
          return Response.json({
            success: true,
            error: null,
            detail: 'ok',
            data: {
              id: 302,
              hash: 'pack2',
              name: 'The.Boys.S02.Complete',
              size: 9000,
              download_finished: true,
              progress: 1,
              files: [
                { id: 1, name: '/The.Boys.S02.E01.mkv', short_name: 'The.Boys.S02.E01.mkv', size: 3000 },
                { id: 2, name: '/Episode 2.mkv', short_name: 'Episode 2.mkv', size: 3000 },
                { id: 3, name: '/The.Boys.S02 E03.mkv', short_name: 'The.Boys.S02 E03.mkv', size: 3000 },
              ],
            },
          });
        }
        return new Response('no', { status: 404 });
      }),
    });
    const items = await media.children('pm:t:302');
    expect(items.map((item) => [item.season, item.episode])).toEqual([
      [2, 1],
      [2, 2],
      [2, 3],
    ]);
  });

  it('rejects setToken because own keys are no longer allowed', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
    });
    expect((await media.status()).configured).toBe(true);
    await expect(media.setToken('any-key')).rejects.toThrow(/no longer supported/i);
  });

  it('stores a watchlist item without a key', async () => {
    const dir = await dataDir();
    const media = createMediaService({
      dataDir: dir,
      premium: createPremium({ dataDir: dir, env: {}, config: () => TEST_PREMIUM_CONFIG }),
    });
    const items = media.addToWatchlist({
      id: 'dune-part-two',
      title: 'Dune: Part Two',
      year: 2024,
      kind: 'movie',
      synopsis: '',
      poster: '',
      backdrop: '',
      genres: ['Sci-Fi'],
      rating: '12',
      playable: false,
      hue: 32,
    });
    expect(items).toHaveLength(1);
    expect(media.watchlist()[0]?.id).toBe('dune-part-two');
    expect(media.removeFromWatchlist('dune-part-two')).toEqual([]);
  });

  const stubStreamer = (resolved: Parameters<typeof Object.assign>[0]) => {
    const calls: Array<{ url: string; maxHeight: number; startAt?: number }> = [];
    const streamer = {
      ready: () => true,
      resolveFile: async (url: string, opts: { maxHeight: number; startAt?: number }) => {
        calls.push({ url, maxHeight: opts.maxHeight, ...(opts.startAt !== undefined ? { startAt: opts.startAt } : {}) });
        return resolved as never;
      },
      sessions: {} as never,
      direct: {} as never,
    };
    return { streamer, calls };
  };

  it('resolves an MKV to a local HLS session, never the raw hoster URL', async () => {
    const dir = await dataDir();
    const { streamer, calls } = stubStreamer({
      url: '/api/stream/hls/abc123/index.m3u8',
      mimeType: 'application/vnd.apple.mpegurl',
      transport: 'hls-session',
      sessionId: 'abc123',
      timeOffset: 0,
      durationSeconds: 5400,
    });
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
      streamer: streamer as never,
      plan: () => ({ id: 'premium', maxHeight: 1080, profilesMax: 4 }),
    });

    const result = await media.play({ link: 'https://cdn.premium.test/The.Boys.S01E01.mkv' });
    expect(calls).toEqual([{ url: 'https://cdn.premium.test/The.Boys.S01E01.mkv', maxHeight: 1080 }]);
    expect(result).toMatchObject({
      kind: 'stream',
      url: '/api/stream/hls/abc123/index.m3u8',
      title: 'The Boys · S1 E1',
      filename: 'The.Boys.S01E01.mkv',
      mimeType: 'application/vnd.apple.mpegurl',
      engine: 'html5',
      transport: 'hls-session',
      sessionId: 'abc123',
      timeOffset: 0,
      durationSeconds: 5400,
    });
  });

  it('downloads the complete original file without starting an HLS conversion', async () => {
    const dir = await dataDir();
    const { streamer, calls } = stubStreamer({ url: '/unused', mimeType: 'video/mp4', transport: 'direct' });
    const media = createMediaService({ dataDir: dir, premium: makePremium(dir), streamer: streamer as never });
    const result = await media.play({ link: 'https://cdn.premium.test/Film.1080p.English.mkv', download: { language: 'en', maxHeight: 1080 } });
    expect(result).toMatchObject({ kind: 'stream', url: 'https://cdn.premium.test/Film.1080p.English.mkv', transport: 'file', filename: 'Film.1080p.English.mkv' });
    expect(calls).toHaveLength(0);
    const wrongLanguage = await media.play({ link: 'https://cdn.premium.test/Film.1080p.English.mkv', download: { language: 'ja', maxHeight: 1080 } });
    expect(wrongLanguage.kind).toBe('unavailable');
    const aboveCap = await media.play({ link: 'https://cdn.premium.test/Film.1080p.English.mkv', download: { language: 'original', maxHeight: 720 } });
    expect(aboveCap.kind).toBe('unavailable');
  });

  it('hands the original HEVC file to desktop decoding and preserves an explicit recovery position', async () => {
    const dir = await dataDir();
    const { streamer, calls } = stubStreamer({ url: '/unused', mimeType: 'video/mp4', transport: 'direct' });
    const media = createMediaService({ dataDir: dir, premium: makePremium(dir), streamer: streamer as never });
    const result = await media.play({ link: 'https://cdn.premium.test/Film.2160p.HEVC.mkv', native: true, startAt: 173.25 });
    expect(result).toMatchObject({ kind: 'stream', url: 'https://cdn.premium.test/Film.2160p.HEVC.mkv', transport: 'file', engine: 'native', startAt: 173.25 });
    expect(calls).toHaveLength(0);
  });

  it('shares overlapping playback resolution instead of spawning competing conversions', async () => {
    const dir = await dataDir();
    const { streamer, calls } = stubStreamer({ url: '/api/stream/direct/one', mimeType: 'video/mp4', transport: 'direct' });
    const media = createMediaService({ dataDir: dir, premium: makePremium(dir), streamer: streamer as never });
    const input = { link: 'https://cdn.premium.test/Film.mp4' };
    const results = await Promise.all([media.play(input), media.play(input)]);
    expect(results[0]).toEqual(results[1]);
    expect(calls).toHaveLength(1);
    await media.play(input); // A deliberate retry obtains a fresh resolution.
    expect(calls).toHaveLength(2);
  });

  it('resolves a browser-safe MP4 to the same-origin direct proxy', async () => {
    const dir = await dataDir();
    const { streamer } = stubStreamer({
      url: '/api/stream/direct/tok9',
      mimeType: 'video/mp4',
      transport: 'direct',
      durationSeconds: 6100,
    });
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
      streamer: streamer as never,
    });

    const result = await media.play({ link: 'https://cdn.premium.test/Dune.Part.Two.2024.mp4' });
    expect(result.kind).toBe('stream');
    if (result.kind === 'stream') {
      expect(result.url).toBe('/api/stream/direct/tok9');
      expect(result.transport).toBe('direct');
      expect(result.url).not.toContain('/api/live/hop/');
      expect(result.engine).toBe('html5');
    }
  });

  it('reports unsupported when the streamer cannot handle the file', async () => {
    const dir = await dataDir();
    const streamer = {
      ready: () => false,
      resolveFile: async () => null,
      sessions: {} as never,
      direct: {} as never,
    };
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
      streamer: streamer as never,
    });

    const result = await media.play({ link: 'https://cdn.premium.test/Weird.Codec.wtv' });
    expect(result).toEqual({ kind: 'unavailable', reason: 'needs-converter' });
  });

  it('reports unsupported when ffmpeg is present but the file still cannot be served', async () => {
    const dir = await dataDir();
    const streamer = {
      ready: () => true,
      resolveFile: async () => null,
      sessions: {} as never,
      direct: {} as never,
    };
    const media = createMediaService({
      dataDir: dir,
      premium: makePremium(dir),
      streamer: streamer as never,
    });

    const result = await media.play({ link: 'https://cdn.premium.test/Weird.Codec.wtv' });
    expect(result).toEqual({ kind: 'unavailable', reason: 'unsupported' });
  });
});
