import { describeVersion, supportsVersion, type PlaybackClient } from './versions.ts';
import { chooseAudioTrack, createFfmpegToolkit, decidePlayback, type FfmpegToolkit } from './ffmpeg.ts';
import { createDirectRegistry, createStreamSessions, type DirectRegistry, type StreamSessionService } from './streamSessions.ts';

/**
 * The one place that turns "a URL to some media file" into "something the
 * in-app player is guaranteed to play". Everything the player receives is
 * same-origin: either a Range proxy token or a local HLS session playlist.
 */

export interface ResolvedFileStream {
  url: string;
  mimeType: string;
  transport: 'direct' | 'hls-session';
  sessionId?: string;
  timeOffset?: number;
  durationSeconds?: number;
  audioLanguages?: string[];
}

export interface StreamerService {
  ready(): boolean;
  resolveFile(url: string, options: { maxHeight: number; startAt?: number; filename?: string; client?: PlaybackClient;
    audioLanguages?: readonly string[] }): Promise<ResolvedFileStream | null>;
  sessions: StreamSessionService;
  direct: DirectRegistry;
}

export interface StreamerOptions {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  toolkit?: FfmpegToolkit;
  sessions?: StreamSessionService;
}

/** Extension fallback when ffprobe is unavailable: only trivially safe files. */
export function extensionDirectMime(nameOrUrl: string): string | null {
  if (/\.(mp4|m4v|mov)(\?|$)/i.test(nameOrUrl)) return 'video/mp4';
  if (/\.webm(\?|$)/i.test(nameOrUrl)) return 'video/webm';
  return null;
}

/**
 * Last resort without ffprobe. Chromium demuxes Matroska natively, so an
 * H.264/AAC MKV (the majority of premium streams) plays through the Range proxy;
 * anything HEVC or 10-bit fails in the player with an honest decode error
 * instead of being refused here as "unsupported" before it is even tried.
 */
export function extensionLooseMime(nameOrUrl: string): string | null {
  return /\.mkv(\?|$)/i.test(nameOrUrl) ? 'video/x-matroska' : null;
}

export function createStreamer(options: StreamerOptions): StreamerService {
  const env = options.env ?? process.env;
  const toolkit = options.toolkit ?? createFfmpegToolkit(env, options.dataDir);
  const sessions =
    options.sessions ??
    createStreamSessions({
      cacheDir: `${options.dataDir}/cache`,
      ffmpegPath: () => toolkit.ffmpegPath(),
      h264Encoder: () => toolkit.h264Encoder(),
      // Players ping every 20s; a minute of silence means the viewer left.
      idleMs: 60_000,
    });
  const direct = createDirectRegistry();
  let warnedMissing = false;

  return {
    ready: () => toolkit.available(),
    sessions,
    direct,

    async resolveFile(url, opts) {
      const available = toolkit.available();
      if (!available && !warnedMissing) {
        warnedMissing = true;
        console.warn(
          'tvm-core: ffmpeg/ffprobe not found. Only MP4/WebM (and H.264 MKV) can play until it is installed ' +
            '(Windows: winget install Gyan.FFmpeg, then restart TVM).',
        );
      }
      const probe = available ? await toolkit.probe(url) : null;
      if (probe === null) {
        const name = opts.filename ?? url;
        const guessed = describeVersion({ title: name, url, quality: 0, cached: true }, null);
        if ((guessed.height ?? 0) > opts.maxHeight || !supportsVersion(guessed, name, opts.client)) return null;
        const mime =
          extensionDirectMime(name) ?? extensionDirectMime(url) ?? extensionLooseMime(name) ?? extensionLooseMime(url);
        if (mime === null || (opts.client && mime === 'video/x-matroska' && opts.client.mkv !== true)) return null;
        const token = direct.mint(url, mime);
        return { url: `/api/stream/direct/${token}`, mimeType: mime, transport: 'direct' };
      }

      const audioTrack = chooseAudioTrack(probe, opts.audioLanguages);
      const decision = decidePlayback(probe, opts.maxHeight, { client: opts.client, filename: opts.filename, audioTrack });
      if (decision.mode === 'direct') {
        const token = direct.mint(url, decision.mimeType);
        return {
          url: `/api/stream/direct/${token}`,
          mimeType: decision.mimeType,
          transport: 'direct',
          durationSeconds: probe.durationSeconds,
          audioLanguages: probe.audioLanguages,
        };
      }

      const session = sessions.open({
        inputUrl: url,
        decision,
        startAt: opts.startAt ?? 0,
        durationSeconds: probe.durationSeconds,
      });
      return {
        url: `/api/stream/hls/${session.id}/index.m3u8`,
        mimeType: 'application/vnd.apple.mpegurl',
        transport: 'hls-session',
        sessionId: session.id,
        timeOffset: session.offset,
        durationSeconds: probe.durationSeconds,
        audioLanguages: audioTrack ? (audioTrack.language ? [audioTrack.language] : []) : probe.audioLanguages,
      };
    },
  };
}
