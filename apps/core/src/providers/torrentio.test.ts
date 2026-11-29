import { describe, expect, it } from 'vitest';
import {
  capStreamsToHeight,
  extractImdb,
  fetchTorrentioStreams,
  isLinkHost,
  isTorrentioHost,
  needsUnrestrict,
  parseDebridStream,
  parsePlayId,
  parseSeasonEpisode,
  pickDebridStream,
  rankDebridStreams,
  resolveTorrentioUrl,
  releaseTier,
  TORRENTIO_USER_AGENT,
  torrentioBaseUrl,
  torrentioStreamPaths,
} from './torrentio.ts';

describe('torrentio stream pick', () => {
  it('parses an IMDb play id with an episode', () => {
    expect(parsePlayId('tt0944947:1:2')).toEqual({ imdb: 'tt0944947', season: 1, episode: 2 });
    expect(parsePlayId('tt0111161')).toEqual({ imdb: 'tt0111161' });
    expect(parsePlayId('pm:t:abc')).toBeNull();
    expect(extractImdb('show-tt0944947:1:2')).toBe('tt0944947');
    expect(parseSeasonEpisode('the-last-of-us:1:8')).toEqual({ season: 1, episode: 8 });
  });

  it('builds the Torrentio base URL from the runtime config key', () => {
    expect(torrentioBaseUrl('my-key', 'premium')).toBe('https://torrentio.strem.fun/premium=my-key');
  });

  it('asks Torrentio for the episode path first', () => {
    expect(torrentioStreamPaths('tt0944947', 1, 1)[0]).toBe('stream/series/tt0944947:1:1.json');
  });

  it('classifies CAM rips and prefers a cached 1080p', () => {
    const cam = parseDebridStream({ name: 'CAM', title: 'camrip', url: 'https://cdn.premium.test/cam.mp4' });
    const cached = parseDebridStream({
      name: 'Torrentio\n1080p ⚡',
      title: 'Oppenheimer 1080p',
      url: 'https://cdn.premium.test/d/OPP',
    });
    const hd = parseDebridStream({
      name: '720p',
      title: 'Oppenheimer 720p',
      url: 'https://cdn.premium.test/d/LOW',
    });
    expect(cam && releaseTier(cam)).toBe('cinema');
    expect(pickDebridStream([hd!, cached!])?.url).toBe('https://cdn.premium.test/d/OPP');
    expect(rankDebridStreams([hd!, cached!]).map((stream) => stream.url)).toEqual([
      'https://cdn.premium.test/d/OPP',
      'https://cdn.premium.test/d/LOW',
    ]);
    expect(capStreamsToHeight([cached!, hd!], 720).map((stream) => stream.url)).toEqual(['https://cdn.premium.test/d/LOW']);
  });

  it('prefers 4K over a cached lower resolution file when the plan allows it', () => {
    const low = parseDebridStream({ name: '720p cached', title: 'Film 720p', url: 'https://example.test/low' })!;
    const ultra = parseDebridStream({ name: '4K', title: 'Film 2160p', url: 'https://example.test/ultra' })!;
    expect(rankDebridStreams([low, ultra])[0]).toBe(ultra);
    expect(capStreamsToHeight([low, ultra], 2160)).toContain(ultra);
    expect(capStreamsToHeight([low, ultra], 720)).toEqual([low]);
  });

  it('returns no streams when Torrentio fetch aborts', async () => {
    const streams = await fetchTorrentioStreams('token', 'premium', 'tt0111161', undefined, undefined, async () => {
      const error = new Error('The operation was aborted');
      error.name = 'TimeoutError';
      throw error;
    });
    expect(streams).toEqual([]);
  });

  it('sends a user agent and treats a 403 as empty rather than throwing', async () => {
    let agent = '';
    const streams = await fetchTorrentioStreams('token', 'premium', 'tt0111161', undefined, undefined, async (_input, init) => {
      agent = new Headers(init?.headers).get('user-agent') ?? '';
      return new Response('no', { status: 403 });
    });
    expect(streams).toEqual([]);
    expect(agent).toBe(TORRENTIO_USER_AGENT);
  });

  it('does not parse a video body when Torrentio resolve has no Location', async () => {
    const resolved = await resolveTorrentioUrl(
      'https://torrentio.strem.fun/premium=token/resolve/premium/abc/file',
      async () =>
        new Response(null, {
          status: 200,
          headers: { 'content-type': 'video/mp4' },
        }),
    );
    expect(resolved).toBeNull();
  });

  it('follows a Torrentio resolve URL to a premium CDN link', async () => {
    const resolved = await resolveTorrentioUrl(
      'https://torrentio.strem.fun/premium=token/resolve/premium/abc/file',
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://edge1.cdn.premium.test/d/OPP' },
        }),
    );
    expect(resolved).toBe('https://edge1.cdn.premium.test/d/OPP');
    expect(isTorrentioHost('https://torrentio.strem.fun/resolve/x')).toBe(true);
    expect(isTorrentioHost('https://edge1.cdn.premium.test/d/OPP')).toBe(false);
  });

  it('recognizes configured linkHosts and direct media extensions as directly playable', () => {
    const hosts = ['cdn.premium.test', 'media.premium.test'];
    expect(isLinkHost('https://cdn.premium.test/d/ABC', hosts)).toBe(true);
    expect(isLinkHost('https://edge2.cdn.premium.test/d/ABC', hosts)).toBe(true);
    expect(isLinkHost('https://evilcdn.premium.test/d/ABC', hosts)).toBe(false);
    expect(needsUnrestrict('https://edge2.cdn.premium.test/d/ABC', hosts)).toBe(false);
    expect(needsUnrestrict('https://hoster.example/file', hosts)).toBe(true);
    expect(needsUnrestrict('https://cdn.example/file.mp4', hosts)).toBe(false);
  });
});
