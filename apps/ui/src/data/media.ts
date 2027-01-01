import { inMacApp } from '../mac/macApp';
import { TITLES, type Title } from './catalog';
import { preferBackdrop, preferPoster } from './artwork';
import { imdbScore } from './playId';
import { normalizeTitle, titlesMatch } from './matchTitle';
import { asSeason } from './seasons';
import { createRequestCache } from './requestCache';
import { readToken } from './sessionToken';
import { chosenVersion, rememberPlaybackInfo, type Version, type QualityInfo } from './playbackVersions';
import { extraEnabled, isExtraAllowed } from './polishPrefs';

export { normalizeTitle };

export interface MediaItem extends QualityInfo {
  id: string;
  title: string;
  year: number | null;
  kind: 'movie' | 'series' | 'file';
  synopsis: string;
  poster: string;
  backdrop: string;
  genres: string[];
  rating: string;
  runtime?: string;
  playable: boolean;
  progress?: number;
  watched?: boolean;
  filename?: string;
  hue: number;
  mimeType?: string;
  season?: number;
  episode?: number;
  episodeName?: string;
  showTitle?: string;
  aired?: string;
}

export interface PremiumStatus {
  configured: boolean;
  username: string | null;
  premium: boolean;
  expiresAt?: string | null;
  plan?: number | null;
  error: string | null;
  /** Whose key is in use: the account's own, the owner's shared key, or the one saved on this device. */
  source?: 'account' | 'shared' | 'universal' | 'device' | null;
}

export function isSharedPremiumKey(status: Pick<PremiumStatus, 'source'> | null | undefined): boolean {
  return status?.source === 'shared' || status?.source === 'universal';
}

export type RdStatus = PremiumStatus;

export interface CatalogRail {
  id: string;
  title: string;
  items: MediaItem[];
  more?: boolean;
  page?: number;
}

export interface HomePayload {
  finished?: Array<{ id: string; title: string; year: number | null }>;
  adaptationGeneration?: number;
  rd: RdStatus;
  featured: MediaItem | null;
  library: MediaItem[];
  continueWatching: MediaItem[];
  watchlist: MediaItem[];
  fileCount: number;
  rails?: CatalogRail[];
}

export interface LiveChannel {
  id: string;
  name: string;
  url?: string;
  group?: string;
  logo?: string;
  picked?: boolean;
}

export interface LiveGroup {
  name: string;
  count: number;
  picked: number;
}

export interface LiveStatus {
  url: string | null;
  host?: string | null;
  username?: string | null;
  configured?: boolean;
  channels: LiveChannel[];
  error: string | null;
  picked?: number;
  total?: number;
  groups?: LiveGroup[];
  needsPicks?: boolean;
  pickLimit?: number;
}

export interface LiveCatalogPage {
  items: LiveChannel[];
  groups: LiveGroup[];
  total: number;
  matched: number;
  offset: number;
  limit: number;
  picked: number;
  pickLimit: number;
  query: string;
  group: string | null;
}

export type StreamTransport = 'direct' | 'hls-session' | 'hls' | 'ts-live' | 'file';

export interface PlaybackSubtitle {
  id?: string;
  url: string;
  language: string;
  label: string;
}

export interface PlaybackSegmentWindow {
  start: number;
  end: number;
}

export interface PlaybackCreditsWindow {
  start: number;
  end: number | null;
}

export interface PlaybackSegments {
  intro: PlaybackSegmentWindow | null;
  recap: PlaybackSegmentWindow | null;
  credits: PlaybackCreditsWindow | null;
  source: 'theintrodb' | 'aniskip' | null;
}

export type PlaybackResult =
  | {
      kind: 'stream';
      url: string;
      title: string;
      filename: string;
      mimeType: string;
      engine: 'html5' | 'native';
      startAt?: number;
      /** How core delivers the bytes; decides the engine attach path. */
      transport?: StreamTransport;
      /** Present when transport is `hls-session`; drives seek/stop endpoints. */
      sessionId?: string;
      /** Movie time of the session's first second; engine adds it to element time. */
      timeOffset?: number;
      /** Probed duration for in-flight HLS sessions. */
      durationSeconds?: number;
      fallbackUrl?: string;
      fallbackEngine?: 'html5' | 'native';
      subtitles?: PlaybackSubtitle[];
      segments?: PlaybackSegments | null;
      version?: Version;
      sizeBytes?: number;
      /** The title's original language (ISO 639-2, e.g. "eng"), when the engine knows it. */
      originalLanguage?: string | null;
    }
  | { kind: 'unavailable'; reason: string };

export function toMediaItem(title: Title): MediaItem {
  return {
    id: title.id,
    title: title.title,
    year: title.year > 0 ? title.year : null,
    kind: title.kind,
    synopsis: title.synopsis,
    poster: title.poster,
    backdrop: title.backdrop,
    genres: [...title.genres],
    rating: title.rating,
    runtime: title.runtime,
    playable: title.playable === true,
    hue: title.hue,
    height: title.height,
    hdr: title.hdr,
    audio: title.audio,
  };
}

export function asTitle(item: MediaItem): Title {
  const episodeLabel =
    item.season !== undefined && item.episode !== undefined ? `S${item.season} E${item.episode}` : undefined;
  const base: Title = {
    id: item.id,
    title: item.showTitle ?? item.title,
    year: item.year ?? 0,
    kind: item.kind === 'series' || episodeLabel !== undefined || item.season !== undefined ? 'series' : 'movie',
    synopsis: item.synopsis !== '' ? item.synopsis : item.playable ? 'Ready to play.' : '',
    poster: preferPoster(item.id, item.poster, item.backdrop),
    backdrop: preferBackdrop(item.id, item.backdrop, item.poster),
    genres: item.genres,
    rating: item.rating ?? '',
    runtime: episodeLabel ?? item.runtime,
    hue: item.hue,
    progress: item.progress,
    playable: item.playable,
    episodeLabel,
    height: item.height,
    hdr: item.hdr,
    audio: item.audio,
  };
  const names = [item.title, item.showTitle ?? '', item.filename ?? ''];
  let match: Title | undefined;
  let matchLength = 0;
  for (const catalog of TITLES) {
    if (!names.some((name) => titlesMatch(catalog.title, name))) continue;
    if (catalog.title.length > matchLength) {
      match = catalog;
      matchLength = catalog.title.length;
    }
  }
  if (match === undefined) return base;
  if (/^tt\d+/i.test(item.id)) {
    return {
      ...base,
      // A film can share its name with a series TVM knows (Severance). The Mac app believes Core, as Windows does.
      kind: inMacApp() ? base.kind : base.kind === 'series' || match.kind === 'series' ? 'series' : match.kind,
      poster: base.poster !== '' ? base.poster : match.poster,
      backdrop: base.backdrop !== '' ? base.backdrop : match.backdrop,
    };
  }
  return {
    ...base,
    title: match.title,
    poster: base.poster !== '' ? base.poster : match.poster,
    backdrop: base.backdrop !== '' ? base.backdrop : match.backdrop,
    synopsis: match.synopsis,
    rating: imdbScore(base.rating) !== null ? base.rating : match.rating !== '' ? match.rating : base.rating,
    genres: match.genres,
    runtime: episodeLabel ?? match.runtime ?? base.runtime,
    year: base.year > 0 ? base.year : match.year,
    hue: match.hue,
    kind: base.kind === 'series' || episodeLabel !== undefined || match.kind === 'series' ? 'series' : 'movie',
    episodeLabel,
  };
}

let lastHome: HomePayload | null = null;
let activeProfileId = '';
let homeGeneration = 0;
const homeRequests = createRequestCache(1);
const detailsRequests = createRequestCache();

export function currentProfileId(): string { return activeProfileId; }

export function peekHome(): HomePayload | null {
  return lastHome;
}

export function invalidateHome(): void {
  lastHome = null;
  homeGeneration += 1;
  homeRequests.clear();
  detailsRequests.clear();
}

export function setActiveProfileId(id: string): void {
  if (activeProfileId === id) return;
  activeProfileId = id;
  invalidateHome();
  window.dispatchEvent(new CustomEvent('tvm:home', { detail: null }));
}

export function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (activeProfileId !== '') headers.set('X-TVM-Profile', activeProfileId);
  // Core needs to know whose request this is, for one: an account can have
  // its own TVM Premium key.
  const token = readToken();
  if (token !== null && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers, signal: init.signal ?? AbortSignal.timeout(20_000) });
}

export function looksLikePack(title: string, filename = ''): boolean {
  const name = `${title} ${filename}`;
  if (/\bS\d{1,2}[\s._-]*E\d{1,2}\s*[-–]\s*E?\d{1,2}\b/i.test(name) || /\bS\d{1,2}\s*[-–]\s*S?\d{1,2}\b/i.test(name)) {
    return true;
  }
  if (/\bS\d{1,2}[\s._-]*E\d{1,2}\b/i.test(name)) return false;
  return /\b(S\d{1,2}|season|seasons|complete|collection|box\s*set|temporada)\b/i.test(name);
}

export function matchPlayback(title: Title, library: readonly MediaItem[]): string | null {
  return matchLibraryItems(title, library)[0]?.id ?? null;
}

export function matchLibraryItems(title: Title, library: readonly MediaItem[]): MediaItem[] {
  return library.filter((item) =>
    [item.showTitle ?? '', item.title, item.filename ?? ''].some((name) => titlesMatch(title.title, name)),
  );
}

export function packIdFor(title: Title, library: readonly MediaItem[]): string | null {
  const matches = matchLibraryItems(title, library);
  const pack = matches.find((item) => looksLikePack(item.title, item.filename ?? '') && item.id.startsWith('rd:t:'));
  if (pack !== undefined) return pack.id;
  return matches.find((item) => item.id.startsWith('rd:t:'))?.id ?? null;
}

export function uniqueShows(items: readonly MediaItem[]): Title[] {
  const seen = new Set<string>();
  const out: Title[] = [];
  for (const item of items) {
    const title = asTitle(item);
    const key = normalizeTitle(title.title);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(title);
  }
  return out;
}

export function sortEpisodes(items: readonly MediaItem[]): MediaItem[] {
  return [...items].sort((left, right) => {
    const season = (left.season ?? 99) - (right.season ?? 99);
    if (season !== 0) return season;
    return (left.episode ?? 99) - (right.episode ?? 99);
  });
}

const PREMIUM_DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatPremiumExpiry(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return PREMIUM_DATE_FORMAT.format(new Date(ms));
}

export function premiumErrorMessage(error: string): string {
  switch (error) {
    case 'needs-auth':
      return "Your TVM Premium key isn't working.";
    case 'expired':
      return 'TVM Premium has run out.';
    case 'rate-limited':
      return 'TVM Premium is busy. Try again in a minute.';
    case 'no-config':
      return "Can't reach TVM to set up TVM Premium.";
    case 'unreachable':
    case 'network':
      return 'Could not reach TVM Premium. Check your connection.';
    default:
      return error;
  }
}

export async function fetchPremiumStatus(): Promise<PremiumStatus | null> {
  try {
    const response = await apiFetch('/api/premium/status', { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return null;
    return (await response.json()) as PremiumStatus;
  } catch {
    return null;
  }
}

export const fetchRdStatus = fetchPremiumStatus;

export async function fetchHome(): Promise<HomePayload | null> {
  const generation = homeGeneration;
  const profile = activeProfileId;
  try {
    const payload = await homeRequests.load(profile, async () => {
      const response = await apiFetch('/api/home', { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error('Home could not be loaded');
      return await response.json() as HomePayload;
    });
    if (profile !== activeProfileId || generation !== homeGeneration) return null;
    lastHome = payload;
    window.dispatchEvent(new CustomEvent('tvm:home', { detail: payload }));
    return payload;
  } catch {
    return profile === activeProfileId && generation === homeGeneration ? lastHome : null;
  }
}

export async function fetchLibrary(): Promise<MediaItem[]> {
  try {
    const response = await apiFetch('/api/library');
    if (!response.ok) return [];
    const body = (await response.json()) as { items?: MediaItem[] };
    return body.items ?? [];
  } catch {
    return [];
  }
}

export async function fetchMedia(id: string): Promise<MediaItem | null> {
  try {
    return await detailsRequests.load(`media/${id}`, async () => {
      const response = await apiFetch(`/api/media?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15_000) });
      return response.ok ? await response.json() as MediaItem : null;
    });
  } catch {
    return null;
  }
}

export function dedupeMediaItems(existing: readonly MediaItem[], incoming: readonly MediaItem[]): MediaItem[] {
  const seen = new Set<string>();
  const out: MediaItem[] = [];
  for (const item of existing) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

export async function fetchMoreRail(
  railId: string,
  skip: number,
  page?: number,
): Promise<{ items: MediaItem[]; more: boolean; page?: number }> {
  try {
    const params = new URLSearchParams({ id: railId, skip: String(skip) });
    if (page !== undefined && Number.isFinite(page)) params.set('page', String(page));
    const response = await apiFetch(`/api/rails/more?${params.toString()}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return { items: [], more: false };
    const body = (await response.json()) as { items?: MediaItem[]; more?: boolean; page?: number };
    const items = Array.isArray(body.items) ? body.items : [];
    const nextPage = typeof body.page === 'number' && Number.isFinite(body.page) ? body.page : undefined;
    return {
      items,
      more: body.more === true && items.length > 0,
      page: nextPage,
    };
  } catch {
    return { items: [], more: false };
  }
}

export async function searchLibrary(query: string, signal?: AbortSignal): Promise<MediaItem[]> {
  const timeout = AbortSignal.timeout(15_000);
  const response = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`, {
    signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
  });
  if (!response.ok) throw new Error('Search is unavailable. Please try again.');
  const body = (await response.json()) as { items?: MediaItem[] };
  return body.items ?? [];
}

export const PLAYBACK_RESOLVE_TIMEOUT_MS = 60_000;

export async function requestPlayback(input: {
  id?: string;
  link?: string;
  title?: string;
  season?: number;
  episode?: number;
  startAt?: number;
  native?: boolean;
  screenHeight?: number;
  versionId?: string;
}, signal?: AbortSignal): Promise<PlaybackResult> {
  const timeout = AbortSignal.timeout(PLAYBACK_RESOLVE_TIMEOUT_MS);
  try {
    const response = await apiFetch('/api/playback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, ...(isExtraAllowed('versionPicker') && extraEnabled('versionPicker')
        ? { versionId: input.versionId ?? chosenVersion(input) } : { versionId: undefined }) }),
      signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]),
    });
    const body = (await response.json()) as {
      kind?: string;
      error?: string;
      reason?: string;
    } & Partial<Omit<Extract<PlaybackResult, { kind: 'stream' }>, 'kind'>>;
    if (response.ok && body.kind === 'stream' && typeof body.url === 'string' && body.url !== '' &&
      typeof body.mimeType === 'string' && typeof body.title === 'string') {
      rememberPlaybackInfo(input, { version: body.version, mimeType: body.mimeType,
        filename: body.filename, sizeBytes: body.sizeBytes, durationSeconds: body.durationSeconds });
      return body as Extract<PlaybackResult, { kind: 'stream' }>;
    }
    if (body.kind === 'unavailable') {
      return { kind: 'unavailable', reason: typeof body.reason === 'string' && body.reason !== '' ? body.reason : 'internal' };
    }
    return {
      kind: 'unavailable',
      reason: typeof body.error === 'string' && body.error !== '' ? body.error : 'internal',
    };
  } catch {
    return { kind: 'unavailable', reason: timeout.aborted ? 'timeout' : 'network' };
  }
}

export async function saveProgress(id: string, position: number, duration: number): Promise<void> {
  const response = await apiFetch('/api/progress', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, position, duration }),
  });
  if (response.ok) { invalidateHome(); window.dispatchEvent(new Event('tvm:progress')); }
}

export async function fetchChildren(id: string): Promise<MediaItem[]> {
  try {
    const items = await detailsRequests.load(`children/${id}`, async () => {
      const response = await apiFetch(`/api/media/children?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) return null;
      const body = await response.json() as { items?: MediaItem[] };
      return (body.items ?? []).map((item) => {
        const season = asSeason(item.season);
        const episode = asSeason(item.episode);
        return {
          ...item,
          ...(season !== undefined ? { season } : {}),
          ...(episode !== undefined ? { episode } : {}),
        };
      });
    });
    return items ?? [];
  } catch {
    return [];
  }
}

export async function fetchWatchlist(): Promise<MediaItem[]> {
  try {
    const response = await apiFetch('/api/watchlist');
    if (!response.ok) return [];
    const body = (await response.json()) as { items?: MediaItem[] };
    return body.items ?? [];
  } catch {
    return [];
  }
}

export async function addWatchlist(item: MediaItem): Promise<MediaItem[]> {
  const response = await apiFetch('/api/watchlist', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ item }),
  });
  const body = (await response.json()) as { items?: MediaItem[] };
  if (!response.ok) throw new Error('The title could not be saved. Please try again.');
  invalidateHome();
  return body.items ?? [];
}

export async function removeWatchlist(id: string): Promise<MediaItem[]> {
  const response = await apiFetch('/api/watchlist/remove', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  const body = (await response.json()) as { items?: MediaItem[] };
  if (!response.ok) throw new Error('The title could not be removed. Please try again.');
  invalidateHome();
  return body.items ?? [];
}

export async function fetchLive(): Promise<LiveStatus | null> {
  try {
    const response = await apiFetch('/api/live');
    if (!response.ok) return null;
    return (await response.json()) as LiveStatus;
  } catch {
    return null;
  }
}

export async function saveLivePlaylist(input: string | { url?: string; text?: string }): Promise<LiveStatus> {
  const body = typeof input === 'string' ? { url: input } : input;
  const response = await apiFetch('/api/live', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await response.json()) as LiveStatus;
}

export async function saveXtream(input: { host: string; username: string; password: string }): Promise<LiveStatus> {
  const response = await apiFetch('/api/live/xtream', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await response.json()) as LiveStatus & { error?: string };
  if (!response.ok) {
    throw new Error(typeof body.error === 'string' ? body.error : 'The login was not stored.');
  }
  return body;
}

export async function clearXtream(): Promise<LiveStatus> {
  const response = await apiFetch('/api/live/xtream', { method: 'DELETE' });
  return (await response.json()) as LiveStatus;
}

export async function fetchLiveCatalog(query: {
  q?: string;
  group?: string;
  offset?: number;
  limit?: number;
}): Promise<LiveCatalogPage> {
  const params = new URLSearchParams();
  if (query.q !== undefined && query.q !== '') params.set('q', query.q);
  if (query.group !== undefined && query.group !== '') params.set('group', query.group);
  if (query.offset !== undefined) params.set('offset', String(query.offset));
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  const response = await apiFetch(`/api/live/catalog${suffix}`);
  return (await response.json()) as LiveCatalogPage;
}

export async function toggleLivePick(id: string, picked: boolean): Promise<LiveStatus> {
  const response = await apiFetch('/api/live/picks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, picked }),
  });
  return (await response.json()) as LiveStatus;
}

export async function setLiveGroupPicks(group: string, picked: boolean): Promise<LiveStatus> {
  const response = await apiFetch('/api/live/picks/group', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ group, picked }),
  });
  return (await response.json()) as LiveStatus;
}

export async function clearCache(): Promise<void> {
  await apiFetch('/api/maintenance/clear-cache', { method: 'POST' });
  invalidateHome();
}

export async function factoryReset(): Promise<void> {
  await apiFetch('/api/maintenance/factory-reset', { method: 'POST' });
  invalidateHome();
  activeProfileId = '';
}

export interface SessionStatus {
  appliance: boolean;
  mode: 'kiosk' | 'desktop' | 'unknown';
}

export async function fetchSession(): Promise<SessionStatus> {
  try {
    const response = await apiFetch('/api/system/session');
    if (!response.ok) return { appliance: false, mode: 'unknown' };
    return (await response.json()) as SessionStatus;
  } catch {
    return { appliance: false, mode: 'unknown' };
  }
}

export async function requestSession(mode: 'kiosk' | 'desktop'): Promise<{ ok: boolean; reason?: string }> {
  try {
    const response = await apiFetch('/api/system/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
    return (await response.json()) as { ok: boolean; reason?: string };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** One channel, opened for real to see whether it streams. */
export interface ChannelCheck {
  id: string;
  name: string;
  group: string;
  verdict: 'working' | 'unauthorized' | 'missing' | 'offline' | 'silent' | 'empty' | 'unplayable' | 'unreachable';
  ok: boolean;
  status: number | null;
  transport: 'hls' | 'mpegts' | null;
  detail: string;
  ms: number;
}

export interface LiveCheckSummary {
  startedAt: string;
  finishedAt: string;
  total: number;
  checked: number;
  working: number;
  /** The plain-language answer to "is Live TV working?" */
  verdict: string;
  counts: Record<string, number>;
  results: ChannelCheck[];
}

/**
 * Opens channels one by one and reports which actually stream.
 *
 * Slow on purpose — it fetches real video — so it runs only when asked, and
 * the generous timeout reflects that a sweep of 25 channels against a slow
 * provider can take a couple of minutes.
 */
export async function checkLiveChannels(input: { group?: string; ids?: string[]; limit?: number } = {}): Promise<LiveCheckSummary> {
  const response = await apiFetch('/api/live/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
    // apiFetch otherwise imposes 20s, and a sweep of real channels takes
    // minutes: each one is a live video fetch, not an API call.
    signal: AbortSignal.timeout(300_000),
  });
  const body = (await response.json()) as LiveCheckSummary & { error?: string };
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'The channel check could not run.');
  return body;
}

/** The last sweep, so the screen can show a result without re-running one. */
export async function fetchLastLiveCheck(): Promise<LiveCheckSummary | null> {
  try {
    const response = await apiFetch('/api/live/check');
    if (!response.ok) return null;
    const body = (await response.json()) as LiveCheckSummary;
    return Array.isArray(body.results) && body.results.length > 0 ? body : null;
  } catch {
    return null;
  }
}
