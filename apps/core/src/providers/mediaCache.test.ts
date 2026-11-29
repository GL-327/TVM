import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyProgress, createMediaService } from './media.ts';
import { createPremium, type PremiumTorrent } from './premium.ts';
import type { MediaItem } from './types.ts';

describe('media caching and progress', () => {
  const dirs: string[] = [];
  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  const torrent = (id = 1, fileId = 10, filename = 'Arrival.2016.mp4'): PremiumTorrent => ({
    id,
    hash: `hash-${id}`,
    name: filename,
    size: 1000,
    download_finished: true,
    progress: 1,
    files: [{ id: fileId, name: filename, short_name: filename, size: 1000 }],
  });

  async function fixture() {
    const dir = await mkdtemp(join(tmpdir(), 'tvm-media-cache-'));
    dirs.push(dir);
    const premium = createPremium({
      dataDir: dir,
      env: { TVM_PREMIUM_KEY: 'fixture-token' },
      config: () => ({ api: 'https://api.premium.test/v1/api', torrentio: 'premium', linkHosts: ['cdn.premium.test'] }),
    });
    const torrents = vi.spyOn(premium, 'torrents').mockResolvedValue([torrent()]);
    const status = vi.spyOn(premium, 'status').mockResolvedValue({ configured: true, username: 'fixture@example.com', premium: true, error: null });
    const media = createMediaService({ dataDir: dir, premium, fetch: async () => new Response('{}') });
    return { media, torrents, status };
  }

  it('shares simultaneous library and account requests', async () => {
    const { media, torrents, status } = await fixture();
    const libraries = await Promise.all(Array.from({ length: 8 }, () => media.library()));
    expect(libraries.every((items) => items[0]?.id === 'pm:t:1:10')).toBe(true);
    expect(torrents).toHaveBeenCalledTimes(1);
    await Promise.all(Array.from({ length: 8 }, () => media.status()));
    expect(status).toHaveBeenCalledTimes(1);
  });

  it('updates progress immediately without reloading files and isolates profiles', async () => {
    const { media, torrents } = await fixture();
    const firstProfile = media.profiles().activeId;
    await media.library();
    media.saveProgress('pm:t:1:10', 900, 3600);
    expect((await media.library())[0]?.progress).toBe(0.25);
    media.saveProgress('pm:t:1:10', 1800, 3600);
    expect((await media.item('pm:t:1:10'))?.progress).toBe(0.5);
    media.createProfile('Second');
    expect((await media.library())[0]?.progress).toBeUndefined();
    media.switchProfile(firstProfile);
    expect((await media.library())[0]?.progress).toBe(0.5);
    media.saveProgress('pm:t:1:10', 3599, 3600);
    expect((await media.library())[0]?.progress).toBeUndefined();
    expect(torrents).toHaveBeenCalledTimes(1);
  });

  it('keeps the requesting profile when another request switches profiles while Home loads', async () => {
    const { media, status } = await fixture();
    await media.library();
    media.saveProgress('pm:t:1:10', 900, 3600);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    status.mockImplementation(async () => {
      await gate;
      return { configured: true, username: 'fixture@example.com', premium: true, error: null };
    });
    const home = media.home();
    media.createProfile('Second');
    release();
    expect((await home).continueWatching[0]?.progress).toBe(0.25);
    expect((await media.home()).continueWatching).toEqual([]);
  });

  it('does not let an older request refill the library after cache clear', async () => {
    const { media, torrents } = await fixture();
    let release!: (items: PremiumTorrent[]) => void;
    torrents.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const old = media.library();
    media.clearCache();
    torrents.mockResolvedValue([torrent(2, 20)]);
    expect((await media.library())[0]?.id).toBe('pm:t:2:20');
    release([torrent(99, 99)]);
    await old;
    expect((await media.library())[0]?.id).toBe('pm:t:2:20');
    expect(torrents).toHaveBeenCalledTimes(2);
  });

  it('retains cached files when a refresh fails', async () => {
    const { media, torrents } = await fixture();
    await media.library();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 46_000);
    torrents.mockRejectedValue(new Error('offline'));
    expect((await media.library()).map((item) => item.id)).toEqual(['pm:t:1:10']);
  });

  it('indexes child progress with exact namespace boundaries and removes stale values', () => {
    const item: MediaItem = { id: 'tt1', title: 'One', year: null, kind: 'series', synopsis: '', poster: '', backdrop: '', genres: [], rating: '', hue: 0, playable: true, progress: 0.5 };
    const progress = {
      'tt1:1:1': { position: 900, duration: 3600, updated: '2026-01-01' },
      'tt10:1:1': { position: 2700, duration: 3600, updated: '2026-01-01' },
    };
    expect(applyProgress([item], progress)[0]?.progress).toBe(0.25);
    expect(applyProgress([item], {})[0]?.progress).toBeUndefined();
    expect(item.progress).toBe(0.5);
  });
});
