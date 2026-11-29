import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { rdTokenPath } from '../update/paths.ts';
import { deleteSecret } from './secrets.ts';
import type { PremiumStatus, ProviderManifest } from './types.ts';

export interface PremiumConfig {
  api: string;
  torrentio: string;
  linkHosts: string[];
}

export interface PremiumTorrentFile {
  id: number;
  name: string;
  short_name?: string;
  size: number;
}

export interface PremiumTorrent {
  id: number;
  hash: string;
  name: string;
  size: number;
  download_finished: boolean;
  progress: number;
  created_at?: string;
  files: PremiumTorrentFile[];
}

export interface PremiumTranscode {
  url: string;
  mimeType: string;
}

export interface PremiumProvider {
  manifest(): ProviderManifest;
  configured(): boolean;
  tokenValue(): string | null;
  premiumConfig(): PremiumConfig | null;
  ensurePremiumConfig(): Promise<PremiumConfig | null>;
  setToken(token: string): Promise<PremiumStatus>;
  status(): Promise<PremiumStatus>;
  torrents(): Promise<PremiumTorrent[]>;
  torrentInfo(id: string | number): Promise<PremiumTorrent | null>;
  requestDownload(torrentId: string | number, fileId?: string | number): Promise<string>;
  createTorrent(magnet: string): Promise<{ torrentId: number }>;
  checkCached(hashes: readonly string[]): Promise<Record<string, unknown>>;
  createStream(torrentId: string | number, fileId?: string | number): Promise<PremiumTranscode | null>;
}

export interface PremiumOptions {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  /** Authoritative account key. When provided, machine/environment keys are ignored. */
  accountToken?: () => string | null;
  /** Whether the active key is the user's own account key or the owner's shared key. */
  keySource?: () => 'own' | 'universal' | null;
  onUnauthorized?: (rejected: string) => void;
  /** Runtime premium configuration fetched from the accounts service. */
  config?: () => PremiumConfig | null;
  /** Async fallback to fetch the premium configuration if not yet loaded. */
  ensureConfig?: () => Promise<PremiumConfig | null>;
}

interface ApiEnvelope<T = unknown> {
  success?: boolean;
  error?: string | null;
  detail?: string;
  data?: T;
}

interface UserMeData {
  email?: string;
  plan?: number;
  premium_expires_at?: string | null;
  is_subscribed?: boolean;
}

export function premiumConfigPath(dataDir: string): string {
  return join(dataDir, 'cache', 'premium-config.json');
}

export function parsePremiumConfig(input: unknown): PremiumConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  if (typeof record.api !== 'string' || typeof record.torrentio !== 'string' || !Array.isArray(record.linkHosts)) {
    return null;
  }
  const rawApi = record.api.trim().replace(/\/+$/, '');
  let parsedApi: URL;
  try {
    parsedApi = new URL(rawApi);
  } catch {
    return null;
  }
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(parsedApi.hostname);
  if (parsedApi.protocol !== 'https:' && !(parsedApi.protocol === 'http:' && isLocal)) return null;
  if (parsedApi.username || parsedApi.password) return null;

  const torrentio = record.torrentio.trim();
  if (!/^[a-z0-9_-]{1,64}$/i.test(torrentio)) return null;

  const linkHosts = record.linkHosts
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim().toLowerCase().replace(/^\.+/, ''))
    .filter((entry) => /^[a-z0-9.-]{2,253}$/.test(entry) && entry.includes('.'));
  if (linkHosts.length === 0) return null;

  return { api: rawApi, torrentio, linkHosts: [...new Set(linkHosts)] };
}

export function readCachedPremiumConfig(dataDir: string): PremiumConfig | null {
  try {
    const path = premiumConfigPath(dataDir);
    if (!existsSync(path)) return null;
    return parsePremiumConfig(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return null;
  }
}

export function writeCachedPremiumConfig(dataDir: string, config: PremiumConfig): void {
  try {
    const path = premiumConfigPath(dataDir);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(config), 'utf8');
  } catch {
    // Ignore disk cache write errors.
  }
}

function redact(value: string): string {
  return value
    .replace(/(Bearer\s+)(\S+)/gi, '$1[redacted]')
    .replace(/([?&]token=)([^&]+)/gi, '$1[redacted]');
}

function log(...parts: unknown[]): void {
  console.log(parts.map((part) => (typeof part === 'string' ? redact(part) : part)).join(' '));
}

function parseRetryAfterMs(header: string | null): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  if (Number.isFinite(at)) return Math.max(0, at - Date.now());
  return null;
}

function makeError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function isAuthErrorCode(code: unknown): boolean {
  return code === 'BAD_TOKEN' || code === 'AUTH_ERROR';
}

export function createPremium(options: PremiumOptions): PremiumProvider {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetch ?? fetch;
  const { dataDir } = options;

  // Own/device-saved keys are no longer allowed: delete any legacy key saved by older versions.
  deleteSecret(rdTokenPath(dataDir));

  const token = (): string | null => {
    if (options.accountToken !== undefined) return options.accountToken() ?? null;
    // Never read a device-saved key from disk; env is allowed only for isolated test fixtures.
    return env['TVM_PREMIUM_KEY']?.trim() || null;
  };

  const currentConfig = (): PremiumConfig | null => {
    const live = options.config?.() ?? null;
    if (live !== null) return live;
    return readCachedPremiumConfig(dataDir);
  };

  const ensureConfig = async (): Promise<PremiumConfig | null> => {
    const live = currentConfig();
    if (live !== null) return live;
    if (options.ensureConfig) {
      const fetched = await options.ensureConfig();
      if (fetched !== null) return fetched;
    }
    return readCachedPremiumConfig(dataDir);
  };

  const requestJson = async <T>(path: string, init: RequestInit = {}, retried = false): Promise<T> => {
    const secret = token();
    if (secret === null) throw makeError('PremiumAuth', 'not-configured');
    const cfg = await ensureConfig();
    if (cfg === null) throw makeError('PremiumNoConfig', 'no-config');

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${secret}`);
    headers.set('User-Agent', 'tvm-core');
    log('tvm-core: premium', init.method ?? 'GET', path);

    const response = await fetchImpl(`${cfg.api}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? AbortSignal.timeout(15_000),
      redirect: 'error',
    });

    if (response.status === 429) {
      const retryMs = parseRetryAfterMs(response.headers.get('retry-after'));
      if (!retried && retryMs !== null && retryMs > 0 && retryMs <= 3_000) {
        await new Promise((resolve) => setTimeout(resolve, retryMs));
        return requestJson<T>(path, init, true);
      }
      throw makeError('PremiumRateLimit', 'rate-limited');
    }

    if (response.status === 401 || response.status === 403) {
      if (response.status === 401) options.onUnauthorized?.(secret);
      throw makeError('PremiumAuth', 'needs-auth');
    }

    const body = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
    if (body && body.success === false) {
      if (isAuthErrorCode(body.error)) {
        options.onUnauthorized?.(secret);
        throw makeError('PremiumAuth', 'needs-auth');
      }
      throw new Error(body.detail || body.error || `TVM Premium replied ${response.status}`);
    }

    if (!response.ok || body === null) {
      throw new Error(`TVM Premium replied ${response.status}`);
    }

    return body.data as T;
  };

  const toStatus = (
    user: UserMeData | null,
    error: string | null,
  ): PremiumStatus => {
    const plan = typeof user?.plan === 'number' && Number.isFinite(user.plan) ? user.plan : null;
    const rawExpires = typeof user?.premium_expires_at === 'string' ? new Date(user.premium_expires_at) : null;
    const expiresAt = rawExpires && Number.isFinite(rawExpires.getTime()) ? rawExpires.toISOString() : null;
    const notExpired = !expiresAt || Date.parse(expiresAt) > Date.now();
    const valid = user !== null && (plan ?? 0) > 0 && notExpired;
    const hasKey = token() !== null;
    // Every key comes from the shared account service: never expose owner email, plan, or expiry.
    return {
      configured: hasKey,
      username: null,
      premium: valid,
      expiresAt: null,
      plan: null,
      source: hasKey ? 'shared' : null,
      error: error ?? (user !== null && !valid ? 'expired' : null),
    };
  };

  return {
    manifest: () => ({
      id: 'premium',
      name: 'TVM Premium',
      capabilities: ['catalog', 'meta', 'playback', 'search'],
    }),

    configured: () => token() !== null,
    tokenValue: () => token(),
    premiumConfig: () => currentConfig(),
    ensurePremiumConfig: () => ensureConfig(),

    async setToken(_value: string): Promise<PremiumStatus> {
      deleteSecret(rdTokenPath(dataDir));
      throw makeError('PremiumGone', 'Own keys are no longer supported.');
    },

    async status(): Promise<PremiumStatus> {
      if (token() === null) return toStatus(null, null);
      try {
        const user = await requestJson<UserMeData>('/user/me');
        return toStatus(user ?? {}, null);
      } catch (error) {
        if (error instanceof Error) {
          if (error.name === 'PremiumAuth') return toStatus(null, 'needs-auth');
          if (error.name === 'PremiumRateLimit') return toStatus(null, 'rate-limited');
          if (error.name === 'PremiumNoConfig') return toStatus(null, 'no-config');
        }
        return toStatus(null, 'unreachable');
      }
    },

    async torrents(): Promise<PremiumTorrent[]> {
      const data = await requestJson<PremiumTorrent[] | null>('/torrents/mylist?limit=1000');
      return Array.isArray(data) ? data : [];
    },

    async torrentInfo(id: string | number): Promise<PremiumTorrent | null> {
      const data = await requestJson<PremiumTorrent | PremiumTorrent[] | null>(
        `/torrents/mylist?id=${encodeURIComponent(String(id))}`,
      );
      if (Array.isArray(data)) return data[0] ?? null;
      return data && typeof data === 'object' ? data : null;
    },

    async requestDownload(torrentId: string | number, fileId?: string | number): Promise<string> {
      const secret = token();
      if (secret === null) throw makeError('PremiumAuth', 'not-configured');
      const params = new URLSearchParams({
        token: secret,
        torrent_id: String(torrentId),
        ...(fileId !== undefined ? { file_id: String(fileId) } : {}),
      });
      const url = await requestJson<string>(`/torrents/requestdl?${params.toString()}`);
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
        throw new Error('TVM Premium returned an invalid download link');
      }
      return url;
    },

    async createTorrent(magnet: string): Promise<{ torrentId: number }> {
      const form = new FormData();
      form.set('magnet', magnet);
      form.set('seed', '3');
      form.set('allow_zip', 'false');
      const data = await requestJson<{ torrent_id?: number }>('/torrents/createtorrent', {
        method: 'POST',
        body: form,
      });
      if (typeof data?.torrent_id !== 'number') {
        throw new Error('TVM Premium did not return a torrent id');
      }
      return { torrentId: data.torrent_id };
    },

    async checkCached(hashes: readonly string[]): Promise<Record<string, unknown>> {
      if (hashes.length === 0) return {};
      const params = new URLSearchParams({
        hash: hashes.join(','),
        format: 'object',
        list_files: 'true',
      });
      const data = await requestJson<Record<string, unknown> | null>(`/torrents/checkcached?${params.toString()}`);
      return data && typeof data === 'object' ? data : {};
    },

    async createStream(torrentId: string | number, fileId?: string | number): Promise<PremiumTranscode | null> {
      try {
        const params = new URLSearchParams({
          id: String(torrentId),
          type: 'torrent',
          ...(fileId !== undefined ? { file_id: String(fileId) } : {}),
        });
        const data = await requestJson<{ hls_url?: unknown }>(`/stream/createstream?${params.toString()}`);
        if (typeof data?.hls_url === 'string' && /^https?:\/\//i.test(data.hls_url)) {
          return { url: data.hls_url, mimeType: 'application/vnd.apple.mpegurl' };
        }
        return null;
      } catch {
        return null;
      }
    },
  };
}

export function isBrowserStream(mimeType: string, url: string): boolean {
  if (/mpegurl|x-mpegurl/i.test(mimeType) || mimeType === 'video/webm' || mimeType === 'video/mp4') {
    return true;
  }
  return /\.(m3u8|mp4|m4v|webm)(\?|$)/i.test(url);
}
