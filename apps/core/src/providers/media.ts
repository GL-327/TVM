import { createHash, randomInt } from 'node:crypto';
import { createCatalogService, dedupeItems, GENRE_RAILS, seriesGenresForRail, type CatalogService, type TitleMeta } from './cinemeta.ts';
import { createLibraryArtwork } from './libraryArtwork.ts';
import { clearCacheDir, factoryResetDir } from './maintenance.ts';
import {
  createProfileService,
  MAX_PROFILES,
  profileMaxAge,
  publicRegistry,
  type ProfileChanges,
  type ProfileService,
  type PublicProfile,
} from './profiles.ts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ContentService } from './content.ts';
import { createCertificateService } from './certificates.ts';
import { filterForLevel, levelFor, parseLevels, type AgeLevel } from './parental.ts';
import { filterNewFilms } from './cinemeta.ts';
import { finishedTitles, isFinished, pickContinueWatching, ratio, readProgress, removeContinueWatching, resumePosition, setWatched, writeProgress } from './progress.ts';
import type { PremiumProvider, PremiumTorrent } from './premium.ts';
import type { StreamerService } from './streamer.ts';
import { adaptedForYou, becauseYouWatched, interleaveUnused, pickYouMightLike, takeUnused } from './recommend.ts';
import {
  episodeLabel,
  hueFor,
  isDisplayTitle,
  isHttpUrl,
  isPlayableFile,
  looksLikePack,
  parseEpisode,
  parseEpisodeTitle,
  parseFilename,
  parseSeason,
  titlesMatch,
} from './title.ts';
import {
  extractImdb,
  fetchTorrentioReleases,
  fetchTorrentioStreams,
  isLikelyDirectPlayUrl,
  isTorrentioHost,
  parsePlayId,
  parseSeasonEpisode,
  PLAYABLE_STREAM_LIMIT,
  capStreamsToHeight,
  rankDebridStreams,
  streamHeight,
  resolveTorrentioUrl,
  withCinemaFallback,
} from './torrentio.ts';
import type { CatalogRail, HomePayload, MediaItem, PlaybackResolution, PremiumStatus } from './types.ts';
import { addWatchlist, readWatchlist, removeWatchlist, type WatchlistItem } from './watchlist.ts';
import { downloadLanguageMatches, type DownloadPreferences } from './downloadPreferences.ts';
import { createPlaybackWebhook, type PlaybackEvent } from './playbackWebhook.ts';
import { currentSyncDirectory } from '../requestContext.ts';
import { readPrefs } from '../prefs.ts';
import { describeVersion, languageCode, preferredAudio, qualityCap, rankVersions, runtimeSeconds, supportsVersion, type PlaybackClient, type Version } from './versions.ts';
import { createCoreExtras, type CoreExtras, type ExtrasPlaybackResolution } from './extras.ts';

export interface MediaService {
  extras?: CoreExtras;
  configured(): boolean;
  status(fresh?: boolean): Promise<PremiumStatus>;
  versions?(id: string, season?: number, episode?: number): Promise<{ originalLanguage: string | null; versions: Version[] }>;
  setToken(token: string): Promise<PremiumStatus>;
  home(): Promise<HomePayload & { trending?: MediaItem[] }>;
  library(): Promise<MediaItem[]>;
  item(id: string): Promise<MediaItem | null>;
  children(id: string): Promise<MediaItem[]>;
  search(query: string): Promise<MediaItem[]>;
  play(input: {
    id?: string;
    link?: string;
    title?: string;
    season?: number;
    episode?: number;
    download?: DownloadPreferences;
    startAt?: number;
    native?: boolean;
    client?: PlaybackClient;
    versionId?: string;
    /** Physical pixel height of the screen: sources taller than it are skipped. */
    screenHeight?: number;
    /** A quality the viewer picked (e.g. 720): the best source at or under it. */
    maxHeight?: number;
  }): Promise<ExtrasPlaybackResolution>;
  saveProgress(id: string, position: number, duration: number): void;
  removeProgress?(id: string): void;
  watched?(id: string, watched: boolean): void;
  surprise?(): Promise<MediaItem | null>;
  playbackEvent?(event: PlaybackEvent): void;
  watchlist(): WatchlistItem[];
  addToWatchlist(item: unknown): WatchlistItem[];
  removeFromWatchlist(id: string): WatchlistItem[];
  profiles(): PublicRegistry;
  reloadSyncedProfiles?(directory: string): void;
  createProfile(name: string, extra?: Omit<ProfileChanges, 'name'>): PublicRegistry;
  renameProfile(id: string, name: string): PublicRegistry;
  updateProfile(id: string, changes: ProfileChanges, currentPin?: unknown): PublicRegistry;
  removeProfile(id: string, pin?: unknown): PublicRegistry;
  /** Choosing a locked profile needs its PIN; once unlocked it stays open until Core restarts. */
  switchProfile(id: string, pin?: unknown): PublicRegistry;
  /** The per-request X-TVM-Profile header: never opens a locked profile that was not unlocked. */
  followProfileHeader(id: string): void;
  verifyPin(id: string, pin: unknown): boolean;
  /** The active profile's age rule. */
  ageLevel(): AgeLevel;
  railMore(id: string, skip: number, page?: number): Promise<{ items: MediaItem[]; more: boolean; page: number }>;
  activeEvents(now?: Date): Promise<ActiveEvent[]>;
  connectedServices(): string[];
  setServiceConnected(id: string, connected: boolean): string[];
  clearCache(): void;
  factoryReset(): void;
}

export interface PublicRegistry {
  activeId: string;
  profiles: PublicProfile[];
}

export interface ActiveEvent {
  id: string;
  title: string;
  imdbId: string;
  release: string;
  start: string;
  end: string;
  accent: string;
  glow: string;
  line: string;
  avatarSet: string | null;
  rail: { id: string; title: string; items: string[] };
  live: true;
  released: boolean;
  kicker: string;
  featured: MediaItem | null;
  items: MediaItem[];
}

/** Quality ladder steps a screen is rounded up to. */
const LADDER = [480, 720, 1080, 1440, 2160];

/**
 * The tallest source to pick: the screen height rounded up to a ladder step
 * (a 1600-pixel-tall screen still gets 2160p), or a quality the viewer chose.
 */
export function screenCapFor(screenHeight?: number, maxHeight?: number): number {
  if (typeof maxHeight === "number" && Number.isFinite(maxHeight) && maxHeight >= 240) return Math.min(2160, Math.round(maxHeight));
  if (typeof screenHeight !== "number" || !Number.isFinite(screenHeight) || screenHeight < 240) return 2160;
  return LADDER.find((step) => step >= screenHeight - 8) ?? 2160;
}

export const RAIL_LIMIT = 40;
const PAGE_SIZE = 50;

type RailSource = { kind: 'movie' | 'series'; list: 'top' | 'imdbRating' | 'last-videos'; genre: string | null };

/** Where each Home row's later pages come from. Rows built from history do not page. */
export function railSources(id: string): RailSource[] {
  switch (id) {
    case 'films':
    case 'new-films':
      return [{ kind: 'movie', list: 'top', genre: null }];
    case 'series':
      return [{ kind: 'series', list: 'top', genre: null }];
    case 'top-films':
      return [{ kind: 'movie', list: 'imdbRating', genre: null }];
    case 'top-series':
      return [{ kind: 'series', list: 'imdbRating', genre: null }];
    case 'new-series':
      return [{ kind: 'series', list: 'last-videos', genre: null }];
    default: {
      const rail = GENRE_RAILS.find((entry) => entry.id === id);
      if (rail === undefined) return [];
      const seriesGenres = rail.genre === 'Anime'
        ? seriesGenresForRail(rail.genre)
        : [...new Set(rail.genres.flatMap((genre) => seriesGenresForRail(genre)))];
      return [
        ...rail.genres.map((genre): RailSource => ({ kind: 'movie', list: 'top', genre })),
        ...seriesGenres.map((genre): RailSource => ({ kind: 'series', list: 'top', genre })),
      ];
    }
  }
}

/**
 * The page a "load more" asks for. Clients that pass back the `page` they
 * were given get the next one exactly; a bare item count maps to the page
 * that count has reached (the first 40 come from page 0).
 */
export function railPageFor(skip: number, sources: number, page?: number): number {
  if (page !== undefined && Number.isInteger(page) && page >= 0) return Math.min(100, page + 1);
  const perPage = PAGE_SIZE * Math.max(1, sources);
  return Math.min(100, Math.max(1, Math.floor(Math.max(0, skip) / perPage) + 1));
}

export function interleave(first: readonly MediaItem[], second: readonly MediaItem[]): MediaItem[] {
  const out: MediaItem[] = [];
  for (let index = 0; index < Math.max(first.length, second.length); index += 1) {
    const a = first[index];
    const b = second[index];
    if (a !== undefined) out.push(a);
    if (b !== undefined) out.push(b);
  }
  return dedupeItems(out);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function localDay(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "In cinemas 16 December" before the release day, "In cinemas now" from it. */
export function eventKicker(release: string, today: string): string {
  if (today >= release) return 'In cinemas now';
  const [, month, day] = release.split('-').map(Number);
  const name = MONTHS[(month ?? 1) - 1] ?? '';
  return `In cinemas ${day ?? ''} ${name}`.trim();
}

export function liveEvents<T extends { start: string; end: string }>(events: readonly T[], today: string): T[] {
  return events.filter((event) => typeof event.start === 'string' && typeof event.end === 'string' && event.start <= today && today <= event.end);
}

export interface MediaServiceOptions {
  dataDir: string;
  env?: NodeJS.ProcessEnv;
  premium?: PremiumProvider;
  rd?: PremiumProvider;
  streamer?: StreamerService;
  fetch?: typeof fetch;
  plan?: () => { id: string; maxHeight: number; profilesMax: number };
  poolToken?: () => string | null;
  content?: ContentService;
}

async function mapPool<T, R>(items: readonly T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next;
        next += 1;
        out[index] = await fn(items[index] as T);
      }
    }),
  );
  return out;
}

function itemFromName(
  id: string,
  filename: string,
  progress: ReturnType<typeof readProgress>,
  mimeType?: string,
): MediaItem | null {
  if (!isPlayableFile(filename, mimeType)) return null;
  const parsed = parseFilename(filename);
  const episode = parseEpisode(filename);
  const episodeName = parseEpisodeTitle(filename);
  return {
    id,
    title: parsed.title,
    year: parsed.year,
    kind: episode !== null ? 'series' : 'file',
    synopsis: filename,
    poster: '',
    backdrop: '',
    genres: ['Your files'],
    rating: '',
    playable: true,
    progress: ratio(progress[id]),
    filename,
    hue: hueFor(parsed.title),
    mimeType,
    showTitle: parsed.title,
    ...(episode !== null ? { season: episode.season, episode: episode.episode } : {}),
    ...(episodeName !== null ? { episodeName } : {}),
  };
}

function fromTorrent(torrent: PremiumTorrent, progress: ReturnType<typeof readProgress>): MediaItem | null {
  const ready = torrent.download_finished === true || torrent.progress >= 1;
  if (!ready) return null;
  const files = (torrent.files ?? []).filter((file) => isPlayableFile(file.short_name || fileNameFromPath(file.name)));
  if (files.length === 1) {
    const file = files[0]!;
    return itemFromName(`pm:t:${torrent.id}:${file.id}`, file.short_name || fileNameFromPath(file.name), progress);
  }
  if (files.length > 1) {
    const item = itemFromName(`pm:t:${torrent.id}`, torrent.name, progress)
      ?? itemFromName(`pm:t:${torrent.id}`, files[0]!.short_name || fileNameFromPath(files[0]!.name), progress);
    if (item === null) return null;
    return {
      ...item,
      id: `pm:t:${torrent.id}`,
      title: parseFilename(torrent.name).title,
      filename: torrent.name,
      kind: 'series',
      season: undefined,
      episode: undefined,
      episodeName: undefined,
    };
  }
  const item = itemFromName(`pm:t:${torrent.id}:0`, torrent.name, progress);
  if (item === null) return null;
  if (looksLikePack(item.title, torrent.name)) {
    return {
      ...item,
      kind: 'series',
      season: undefined,
      episode: undefined,
      episodeName: undefined,
    };
  }
  return item;
}

export function torrentIdFrom(id: string): string | null {
  const prefix = id.startsWith('pm:t:') ? 'pm:t:' : id.startsWith('rd:t:') ? 'rd:t:' : null;
  if (prefix === null) return null;
  const rest = id.slice(prefix.length);
  const cut = rest.lastIndexOf(':');
  if (cut === -1) return rest === '' ? null : rest;
  const maybeIndex = rest.slice(cut + 1);
  return /^\d+$/.test(maybeIndex) ? rest.slice(0, cut) : rest;
}

export function torrentIndexFrom(id: string): number {
  const prefix = id.startsWith('pm:t:') ? 'pm:t:' : id.startsWith('rd:t:') ? 'rd:t:' : null;
  if (prefix === null) return 0;
  const rest = id.slice(prefix.length);
  const cut = rest.lastIndexOf(':');
  if (cut === -1) return 0;
  const maybeIndex = rest.slice(cut + 1);
  return /^\d+$/.test(maybeIndex) ? Number(maybeIndex) : 0;
}

function ownedFileIdFrom(id: string): number | undefined {
  const prefix = id.startsWith('pm:t:') ? 'pm:t:' : id.startsWith('rd:t:') ? 'rd:t:' : null;
  if (prefix === null) return undefined;
  const rest = id.slice(prefix.length);
  const cut = rest.lastIndexOf(':');
  if (cut === -1) return undefined;
  const maybeId = rest.slice(cut + 1);
  return /^\d+$/.test(maybeId) ? Number(maybeId) : undefined;
}

function sortByEpisode(items: readonly MediaItem[]): MediaItem[] {
  return [...items].sort((left, right) => {
    const season = (left.season ?? 99) - (right.season ?? 99);
    if (season !== 0) return season;
    return (left.episode ?? 99) - (right.episode ?? 99);
  });
}

function itemMatchesTitle(item: MediaItem, title: string): boolean {
  return [item.title, item.showTitle ?? '', item.filename ?? ''].some(
    (name) => name !== '' && titlesMatch(title, name),
  );
}

function fileNameFromPath(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] ?? path;
}

const LIBRARY_TTL_MS = 45_000;
const STATUS_TTL_MS = 20_000;

interface PremiumCache {
  library: { at: number; torrents: PremiumTorrent[]; items: MediaItem[] } | null;
  status: { at: number; value: PremiumStatus } | null;
  libraryPending: Promise<MediaItem[]> | null;
  statusPending: Promise<PremiumStatus> | null;
}

export function applyProgress(items: readonly MediaItem[], progress: ReturnType<typeof readProgress>): MediaItem[] {
  // Index ancestor IDs once. Previously every card scanned the entire watch history.
  const descendants = new Map<string, number>();
  for (const [id, entry] of Object.entries(progress)) {
    const value = entry.hiddenFromContinueWatching ? undefined : ratio(entry);
    if (value === undefined) continue;
    let separator = id.lastIndexOf(':');
    while (separator > 0) {
      const parent = id.slice(0, separator);
      if (value > (descendants.get(parent) ?? -1)) descendants.set(parent, value);
      separator = id.lastIndexOf(':', separator - 1);
    }
  }
  return items.map((item) => {
    const entry = progress[item.id];
    const value = (entry?.hiddenFromContinueWatching ? undefined : ratio(entry)) ?? descendants.get(item.id);
    return item.progress === value ? item : { ...item, progress: value };
  });
}

/** Adds the active profile's finished state to episode lists; progress alone hides finished ones. */
export function markWatched(items: readonly MediaItem[], progress: ReturnType<typeof readProgress>): MediaItem[] {
  return items.map((item) => {
    const entry = Object.hasOwn(progress, item.id) ? progress[item.id] : undefined;
    const watched = isFinished(entry) || !!entry?.completedAt;
    return item.watched === watched ? item : { ...item, watched };
  });
}

function markUsed(used: Set<string>, items: readonly MediaItem[]): void {
  for (const item of items) {
    used.add(item.id);
    used.add(item.title);
  }
}

export function createMediaService(options: MediaServiceOptions): MediaService {
  const fetchImpl = options.fetch ?? fetch;
  const { dataDir } = options;
  const premium = options.premium ?? options.rd!;
  let localProfiles = createProfileService(dataDir);
  const accountProfiles = new Map<string, ProfileService>();
  const profileDirectory = () => currentSyncDirectory(dataDir);
  const profiles = (): ProfileService => {
    const directory = profileDirectory();
    if (!directory) return localProfiles;
    let service = accountProfiles.get(directory);
    if (!service) {
      service = createProfileService(directory, Date.now, Infinity);
      accountProfiles.set(directory, service);
    }
    return service;
  };
  const catalog: CatalogService = createCatalogService({ dataDir, fetch: fetchImpl });
  const artwork = createLibraryArtwork(dataDir, fetchImpl);
  const scope = (): string => profiles().scope();
  const certificates = createCertificateService({ dataDir, fetch: fetchImpl });
  const certOf = (id: string) => certificates.get(id);
  const sendWebhook = createPlaybackWebhook(dataDir, fetchImpl);
  /** Looks up certificates for a limited profile; adults never wait for it. */
  const primeFor = async (level: AgeLevel, items: readonly { id: string }[]): Promise<void> => {
    if (level.maxAge < 18) await certificates.prime(items.map((item) => item.id));
  };
  // Locked profiles opened with their PIN since Core started.
  const unlocked = new Map<string, string>();
  const unlockKey = (id: string) => join(profileDirectory() ?? dataDir, id);
  const pinVersion = (id: string) => JSON.stringify(profiles().find(id)?.pin ?? null);
  const isUnlocked = (id: string): boolean => unlocked.has(unlockKey(id))
    && unlocked.get(unlockKey(id)) === pinVersion(id);
  const rememberUnlock = (id: string) => unlocked.set(unlockKey(id), pinVersion(id));
  const ageLevel = (): AgeLevel => {
    const active = profiles().active();
    const levels = parseLevels(options.content?.get('parental')['levels']);
    const needsPin = profileDirectory() && active?.pin && !isUnlocked(active.id);
    return levelFor(needsPin ? 7 : active === undefined ? 18 : profileMaxAge(active), levels);
  };
  const extras = createCoreExtras({
    dataDir, scope, fetch: fetchImpl, env: options.env,
    title: async id => {
      const meta = await catalog.meta(id);
      return meta ? { tmdbId: meta.tmdbId, series: meta.item.kind === 'series' } : null;
    },
    item: async (id) => (await catalog.meta(id))?.item ?? null,
    filter: () => {
      const level = ageLevel();
      return async (items) => { await primeFor(level, items); return filterForLevel(items, level, certOf); };
    },
  });
  const servicesPath = (): string => join(scope(), 'services.json');
  const readConnected = (): string[] => {
    try {
      const path = servicesPath();
      if (!existsSync(path)) return [];
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as { connected?: unknown };
      return Array.isArray(parsed.connected)
        ? parsed.connected.filter((id): id is string => typeof id === 'string' && /^[a-z0-9-]{1,32}$/.test(id))
        : [];
    } catch {
      return [];
    }
  };
  // One set of caches per TVM Premium key: an account can have its own key,
  // and one account must never be shown another's library.
  const caches = new Map<string, PremiumCache>();
  const playbackPending = new Map<string, Promise<PlaybackResolution>>();
  const cacheFor = (): PremiumCache => {
    const token = premium.tokenValue();
    const key = token ? createHash('sha256').update(token).digest('hex') : '';
    let entry = caches.get(key);
    if (entry === undefined) {
      if (caches.size >= 16) caches.clear();
      entry = { library: null, status: null, libraryPending: null, statusPending: null };
      caches.set(key, entry);
    }
    return entry;
  };
  let generation = 0;

  const refreshLibrary = async (version: number, cache: PremiumCache): Promise<MediaItem[]> => {
    const previous = cache.library;
    let torrents: PremiumTorrent[];
    try {
      torrents = await premium.torrents();
    } catch (error) {
      if (previous !== null) return previous.items;
      throw error;
    }
    if (version !== generation) return [];
    const items = torrents
      .map((torrent) => fromTorrent(torrent, {}))
      .filter((item): item is MediaItem => item !== null);
    console.log(`tvm-core: premium library torrents=${torrents.length} playable=${items.length}`);
    const eager = items.slice(0, 24);
    const rest = items.slice(24);
    const decoratedEager = await mapPool(eager, 6, async (item) => version === generation ? artwork.decorate(item) : item);
    const next = [...decoratedEager, ...rest];
    if (version !== generation) return next;
    artwork.flush();
    const snapshot = { at: Date.now(), torrents, items: next };
    cache.library = snapshot;
    if (rest.length > 0) {
      void mapPool(rest, 4, async (item) => version === generation ? artwork.decorate(item) : item)
        .then((decoratedRest) => {
          if (cache.library !== snapshot || version !== generation) return;
          snapshot.items = [...decoratedEager, ...decoratedRest];
          artwork.flush();
        }).catch(() => undefined);
    }
    return next;
  };

  const loadLibrary = async (): Promise<MediaItem[]> => {
    if (!premium.configured()) return [];
    const cache = cacheFor();
    if (cache.library !== null && Date.now() - cache.library.at < LIBRARY_TTL_MS) return cache.library.items;
    if (cache.libraryPending !== null) return cache.libraryPending;
    const promise = refreshLibrary(generation, cache).finally(() => {
      if (cache.libraryPending === promise) cache.libraryPending = null;
    });
    cache.libraryPending = promise;
    return promise;
  };

  const cachedStatus = async (fresh = false): Promise<PremiumStatus> => {
    const cache = cacheFor();
    if (!fresh && cache.status !== null && Date.now() - cache.status.at < STATUS_TTL_MS) return cache.status.value;
    if (!fresh && cache.statusPending !== null) return cache.statusPending;
    const version = generation;
    const promise = premium.status().then((value) => {
      if (version === generation && cache.statusPending === promise && value.error !== 'needs-auth') {
        cache.status = { at: Date.now(), value };
      }
      if (value.error === 'needs-auth') { cache.status = null; cache.library = null; }
      return value;
    }).finally(() => {
      if (cache.statusPending === promise) cache.statusPending = null;
    });
    cache.statusPending = promise;
    return promise;
  };

  const probePlaybackAuth = async (): Promise<PlaybackResolution | null> => {
    if (!premium.configured()) return { kind: 'unavailable', reason: 'not-configured' };
    const cache = cacheFor();
    cache.status = null;
    const status = await premium.status();
    if (status.error !== 'needs-auth') cache.status = { at: Date.now(), value: status };
    else cache.library = null;
    if (status.error === 'no-config') return { kind: 'unavailable', reason: 'no-config' };
    if (status.error === 'needs-auth') return { kind: 'unavailable', reason: 'needs-auth' };
    if (status.error === 'rate-limited') return { kind: 'unavailable', reason: 'rate-limited' };
    if (status.error === 'expired' || (status.error === null && !status.premium)) return { kind: 'unavailable', reason: 'expired' };
    return null;
  };

    const loadChildren = async (id: string): Promise<MediaItem[]> => {
      const version = generation;
      const torrentId = torrentIdFrom(id);
      if (torrentId === null || !premium.configured()) return [];
      const progress = readProgress(scope());
      try {
        const info = await premium.torrentInfo(torrentId);
        if (info === null || version !== generation) return [];
        const playableFiles = (info.files ?? []).filter((file) => isPlayableFile(file.short_name || fileNameFromPath(file.name)));
        const fromFiles = playableFiles
          .map((file, index) => {
            const name = file.short_name || fileNameFromPath(file.name);
            const item = itemFromName(`pm:t:${torrentId}:${file.id}`, name, progress);
            if (item === null) return null;
            if (item.season !== undefined && item.episode !== undefined) return item;
            const season = parseSeason(name) ?? parseSeason(info.name);
            if (season === null && playableFiles.length < 2) return item;
            return { ...item, kind: 'series' as const, season: season ?? 1, episode: item.episode ?? index + 1 };
          })
          .filter((item): item is MediaItem => item !== null);
        const decorated = await mapPool(fromFiles, 4, async (item) => version === generation ? artwork.decorate(item) : item);
        if (version === generation) artwork.flush();
        return decorated;
      } catch {
        return [];
      }
    };

    const resolveOwnedTorrent = async (id: string): Promise<{ torrentId: string; fileId?: number; filename: string } | null> => {
      const torrentId = torrentIdFrom(id);
      if (torrentId === null || !premium.configured()) return null;
      const fileId = ownedFileIdFrom(id);
      await loadLibrary();
      const cached = cacheFor().library?.torrents.find((entry) => String(entry.id) === torrentId) ?? null;
      const info = cached ?? await premium.torrentInfo(torrentId).catch(() => null);
      if (info === null) return { torrentId, fileId, filename: 'stream' };
      const files = info.files ?? [];
      const chosen = fileId !== undefined
        ? files.find((f) => f.id === fileId)
        : files.find((f) => isPlayableFile(f.short_name || fileNameFromPath(f.name))) ?? files[0];
      const filename = chosen ? (chosen.short_name || fileNameFromPath(chosen.name)) : info.name;
      return { torrentId, fileId: chosen?.id ?? fileId, filename };
    };

    const resolveOwnedLink = async (id: string): Promise<{ url: string; filename: string; torrentId: string; fileId?: number } | null> => {
      const target = await resolveOwnedTorrent(id);
      if (target === null) return null;
      try {
        const url = await premium.requestDownload(target.torrentId, target.fileId);
        return { url, filename: target.filename, torrentId: target.torrentId, fileId: target.fileId };
      } catch {
        return null;
      }
    };

  const pickEpisode = (
    items: readonly MediaItem[],
    season?: number,
    episode?: number,
  ): MediaItem | undefined => {
    const playable = items.filter((item) => item.playable);
    if (season !== undefined && episode !== undefined) {
      const exact = playable.find((item) => item.season === season && item.episode === episode);
      if (exact !== undefined) return exact;
    }
    return sortByEpisode(playable.filter((item) => item.season !== undefined))[0] ?? playable[0];
  };

  const findLibraryPlayback = async (
    title: string,
    season?: number,
    episode?: number,
  ): Promise<string | null> => {
    const library = await loadLibrary();
    const matches = library.filter((item) => itemMatchesTitle(item, title));
    if (matches.length === 0) return null;

    const direct = pickEpisode(
      matches.filter((item) => !looksLikePack(item.title, item.filename ?? '')),
      season,
      episode,
    );
    if (direct !== undefined && (direct.season !== undefined || !looksLikePack(direct.title, direct.filename ?? ''))) {
      return direct.id;
    }

    const packs = matches.filter((item) => item.id.startsWith('pm:t:') || item.id.startsWith('rd:t:')).slice(0, 8);
    for (const pack of packs) {
      const kids = await loadChildren(pack.id);
      const picked = pickEpisode(kids, season, episode);
      if (picked !== undefined) return picked.id;
    }

    return matches.find((item) => item.playable)?.id ?? null;
  };

  const originalLanguageCache = new Map<string, { until: number; value: Promise<string | null> }>();
  const originalLanguageFor = (imdb: string, meta: TitleMeta | null): Promise<string | null> => {
    const declared = languageCode(meta?.originalLanguage);
    if (declared) return Promise.resolve(declared);
    const cached = originalLanguageCache.get(imdb);
    if (cached && cached.until > Date.now()) return cached.value;
    if (originalLanguageCache.size >= 512) originalLanguageCache.delete(originalLanguageCache.keys().next().value!);
    const read = async () => {
      if (meta?.tmdbId) {
        try {
          const kind = meta.item.kind === 'series' ? 'tv' : 'movie';
          const response = await fetchImpl(`https://www.themoviedb.org/${kind}/${meta.tmdbId}?language=en-US`, {
            signal: AbortSignal.timeout(3500),
          });
          if (response.ok) {
            const raw = (await response.text()).match(/Original Language(?:<\/bdi>)?\s*<\/strong>\s*([^<]+)/i)?.[1];
            const code = languageCode(raw);
            if (code) return code;
          }
        } catch { /* Use the IMDb mapping when the TMDB page cannot be read. */ }
      }
      const query = `SELECT DISTINCT ?code WHERE { ?title wdt:P345 "${imdb}"; wdt:P364 ?language. ?language wdt:P220 ?code. } LIMIT 2`;
      const response = await fetchImpl(`https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}`, {
        headers: { accept: 'application/sparql-results+json', 'user-agent': 'TVM-client (https://github.com/GL-327/TVM)' },
        signal: AbortSignal.timeout(2500),
      });
      if (!response.ok) return null;
      const data = await response.json() as { results?: { bindings?: Array<{ code?: { value?: unknown } }> } };
      const codes = [...new Set(data.results?.bindings?.map(row => languageCode(row.code?.value)).filter(Boolean))];
      return codes.length === 1 ? codes[0]! : null;
    };
    const entry = { until: Date.now() + 7 * 86_400_000, value: read().catch(() => null) };
    void entry.value.then(value => { if (value === null) entry.until = Date.now() + 60_000; });
    originalLanguageCache.set(imdb, entry);
    return entry.value;
  };

  const resolveFileStream = async (
    downloadUrl: string,
    filename: string,
    title: string,
    startAt: number | undefined,
    download?: DownloadPreferences,
    native = false,
    client?: PlaybackClient,
    cap?: number,
    originalLanguage: string | null = null,
  ): Promise<PlaybackResolution> => {
    if (download !== undefined) {
      const limit = Math.min(download.maxHeight, options.plan?.().maxHeight ?? 2160);
      if (/\b(2160p|1080p|720p|480p|4k|uhd)\b/i.test(filename) && streamHeight(filename) > limit) {
        return { kind: 'unavailable', reason: 'empty' };
      }
      return { kind: 'stream', url: downloadUrl, title, filename, mimeType: 'application/octet-stream', engine: 'html5', transport: 'file' };
    }
    const prefs = readPrefs(dataDir);
    const maxHeight = Math.min(options.plan?.().maxHeight ?? 2160, cap ?? Infinity, client?.maxHeight ?? Infinity, qualityCap(prefs.quality));
    const version = describeVersion({ url: downloadUrl, title: filename, quality: 0, cached: true }, null);
    if (client && client.player !== 'html5' &&
        (!supportsVersion(version, filename, client) || (version.height ?? 0) > maxHeight)) {
      return { kind: 'unavailable', reason: 'unsupported' };
    }
    // Desktop mpv decodes the original file and owns its finite timeline.
    // Converting an HEVC film to a growing "live" playlist first adds a
    // second decoder, a cold encoder startup and live-edge corrections.
    if (client ? client.player !== 'html5' : native) {
      const mimeType = !client ? 'application/octet-stream' : /\.mkv$/i.test(filename) ? 'video/x-matroska' : /\.webm$/i.test(filename) ? 'video/webm' :
        /\.m(?:p4|4v|ov)$/i.test(filename) ? 'video/mp4' : 'application/octet-stream';
      return { kind: 'stream', url: downloadUrl, title, filename, mimeType,
        engine: client?.player === 'mpv' || native ? 'native' : 'html5', transport: 'file', startAt };
    }
    const streamer = options.streamer;
    if (streamer === undefined) {
      const mime = /\.webm(\?|$)/i.test(filename) ? 'video/webm' : 'video/mp4';
      return {
        kind: 'stream', url: downloadUrl, title, filename, mimeType: mime, engine: 'html5', transport: 'file',
        ...(startAt !== undefined ? { startAt } : {}),
      };
    }
    const preferred = preferredAudio(prefs, originalLanguage);
    const audioLanguages = originalLanguage && originalLanguage !== preferred ? [preferred, originalLanguage] : [preferred];
    const resolved = await streamer.resolveFile(downloadUrl, { maxHeight, filename, client, audioLanguages, startAt });
    if (resolved === null) return { kind: 'unavailable', reason: streamer.ready() ? 'unsupported' : 'needs-converter' };
    console.log(`tvm-core: play transport=${resolved.transport} mime=${resolved.mimeType} file=${filename}`);
    return {
      kind: 'stream',
      url: resolved.url,
      title,
      filename,
      mimeType: resolved.mimeType,
      engine: 'html5',
      transport: resolved.transport,
      ...(resolved.sessionId !== undefined ? { sessionId: resolved.sessionId } : {}),
      ...(resolved.timeOffset !== undefined ? { timeOffset: resolved.timeOffset } : {}),
      ...(resolved.audioLanguages ? { audioLanguages: resolved.audioLanguages } : {}),
      ...(resolved.durationSeconds !== undefined && resolved.durationSeconds > 0
        ? { durationSeconds: resolved.durationSeconds }
        : {}),
      ...(startAt !== undefined ? { startAt } : {}),
    };
  };

  const playFromLink = async (link: string, mediaId?: string, download?: DownloadPreferences, requestedStart?: number,
    native = false, client?: PlaybackClient, cap?: number, originalLanguage?: string | null, fallbackFilename?: string): Promise<PlaybackResolution> => {
    if (!isHttpUrl(link)) return { kind: 'unavailable', reason: 'unsupported' };
    try {
      const imdb = mediaId ? extractImdb(mediaId) : null;
      const language = originalLanguage === undefined && !download && imdb
        ? await originalLanguageFor(imdb, await catalog.meta(imdb)) : originalLanguage;
      const startAt = requestedStart ?? (mediaId === undefined ? undefined : resumePosition(readProgress(scope())[mediaId]));
      const linkHosts = premium.premiumConfig()?.linkHosts ?? [];
      if (!isLikelyDirectPlayUrl(link, linkHosts)) {
        return { kind: 'unavailable', reason: 'unsupported' };
      }
      const tail = new URL(link).pathname.split('/').pop() || '';
      let decodedTail = tail;
      try { decodedTail = decodeURIComponent(tail); } catch { /* Keep the original name. */ }
      const filename = fallbackFilename && /\.[a-z0-9]{2,5}$/i.test(fallbackFilename)
        ? fallbackFilename
        : (decodedTail && /\.[a-z0-9]{2,5}$/i.test(decodedTail) ? decodedTail : (fallbackFilename || decodedTail || 'stream'));
      if (download !== undefined && !downloadLanguageMatches(filename, download.language)) return { kind: 'unavailable', reason: 'empty' };
      const parsed = parseFilename(filename);
      const episode = parseEpisode(filename);
      const title = episode !== null ? `${parsed.title} · ${episodeLabel(episode.season, episode.episode)}` : parsed.title;
      if (/\.m3u8(\?|$)/i.test(link)) {
        return {
          kind: 'stream',
          url: link,
          title,
          filename,
          mimeType: 'application/vnd.apple.mpegurl',
          engine: 'html5',
          transport: 'hls',
          ...(startAt !== undefined ? { startAt } : {}),
        };
      }
      return resolveFileStream(link, filename, title, startAt, download, native, client, cap, language);
    } catch (error) {
      if (error instanceof Error && error.name === 'PremiumAuth') return { kind: 'unavailable', reason: 'needs-auth' };
      if (error instanceof Error && error.name === 'PremiumRateLimit') return { kind: 'unavailable', reason: 'rate-limited' };
      return { kind: 'unavailable', reason: 'unsupported' };
    }
  };

  const torrentioContext = (imdb: string, season?: number, episode?: number) => catalog.meta(imdb).then(meta => {
    if (meta?.item.kind === 'series') {
      season ??= meta.children.find(child => child.season === 1)?.season ?? meta.children[0]?.season;
      episode ??= meta.children.find(child => child.season === season)?.episode;
    }
    const episodeMeta = meta?.children.find(child => child.season === season && child.episode === episode);
    const runtime = runtimeSeconds(episodeMeta?.runtime ?? meta?.item.runtime);
    if (meta) extras.remember(meta.item);
    return { originalLanguage: originalLanguageFor(imdb, meta), runtime, season, episode };
  });

  const playFromTorrentio = async (
    imdb: string,
    season?: number,
    episode?: number,
    mediaId?: string,
    download?: DownloadPreferences,
    requestedStart?: number,
    native = false,
    screenCap = 2160,
    client?: PlaybackClient,
    versionId?: string,
  ): Promise<PlaybackResolution> => {
    try {
      const personal = premium.tokenValue();
      const pooled = options.plan?.().id === 'free' ? options.poolToken?.() ?? null : null;
      const token = personal ?? pooled;
      if (token === null) return { kind: 'unavailable', reason: 'not-configured' };
      const cfg = await premium.ensurePremiumConfig();
      if (cfg === null) return { kind: 'unavailable', reason: 'no-config' };
      const context = await torrentioContext(imdb, season, episode);
      const { runtime, season: seasonNo, episode: episodeNo } = context;
      const [streams, originalLanguage] = await Promise.all([
        fetchTorrentioStreams(token, cfg.torrentio, imdb, seasonNo, episodeNo, fetchImpl), context.originalLanguage,
      ]);
      const height = Math.min(options.plan?.().maxHeight ?? 2160, download?.maxHeight ?? 2160, screenCap);
      const ranked = download === undefined
        ? rankVersions(streams, { prefs: readPrefs(dataDir), originalLanguage, runtime, maxHeight: height, client,
          canConvert: options.streamer?.ready() })
          .filter(row => versionId === undefined || row.version.id === versionId).slice(0, PLAYABLE_STREAM_LIMIT)
        : capStreamsToHeight(rankDebridStreams(withCinemaFallback(streams).filter(stream =>
          downloadLanguageMatches(stream.description ?? stream.title, download.language) &&
          streamHeight(stream.description ?? stream.title) <= height)), height)
          .slice(0, PLAYABLE_STREAM_LIMIT).map(stream => ({ stream, version: undefined }));
      if (ranked.length === 0) return { kind: 'unavailable', reason: 'empty' };
      const id =
        mediaId ?? (seasonNo !== undefined && episodeNo !== undefined ? `${imdb}:${seasonNo}:${episodeNo}` : imdb);
      if (!download) {
        const lookups = extras.playbackExtras({ id: imdb, season: seasonNo, episode: episodeNo, originalLanguage });
        void Promise.all([lookups.subtitles, lookups.segments]).catch(() => {});
      }
      let last: PlaybackResolution = { kind: 'unavailable', reason: 'empty' };
      for (const { stream, version } of ranked) {
        const resolved = await resolveTorrentioUrl(stream.url, fetchImpl);
        if (resolved === null || isTorrentioHost(resolved) || /\.m3u8(?:\?|$)/i.test(resolved)) continue;
        // Language was checked against the release metadata, which also
        // describes multilingual files whose hoster filename omits it.
        const result = await playFromLink(resolved, id, download === undefined ? undefined : { ...download, language: 'original' },
          requestedStart, native, client, height, originalLanguage, stream.filename ?? stream.title);
        if (result.kind === 'stream') return version ? {
          ...result, version, originalLanguage, audioLanguages: result.audioLanguages ?? version.languages,
          season: seasonNo, episode: episodeNo,
        } : result;
        last = result;
        if (result.reason === 'needs-auth') return result;
      }
      return last;
    } catch {
      return { kind: 'unavailable', reason: 'empty' };
    }
  };

  const buildRails = async (watching: MediaItem[], watchlist: MediaItem[], level: AgeLevel): Promise<CatalogRail[]> => {
    let bundle;
    try {
      bundle = await catalog.bundle();
    } catch {
      return [];
    }
    await primeFor(level, bundle.catalog);
    const fit = (items: readonly MediaItem[]): MediaItem[] => filterForLevel(items, level, certOf);
    const used = new Set<string>();
    markUsed(used, watching);
    markUsed(used, watchlist);
    const history = [...watchlist, ...watching];
    const rails: CatalogRail[] = [];
    const pool = fit(bundle.catalog);
    const forYou = pickYouMightLike(pool, history, used, 24);
    markUsed(used, forYou);
    if (forYou.length > 0) rails.push({ id: 'for-you', title: 'You might like', items: forYou });

    // Each row starts with up to 40 titles and loads more from /api/rails/more.
    const paged = (id: string, title: string, items: MediaItem[]): void => {
      if (items.length > 0) rails.push({ id, title, items, more: railSources(id).length > 0 });
    };
    paged('films', 'Popular films', takeUnused(fit(bundle.moviesTop), used, RAIL_LIMIT));
    paged('series', 'Popular series', takeUnused(fit(bundle.seriesTop), used, RAIL_LIMIT));
    paged('top-films', 'Top rated films', takeUnused(fit(bundle.moviesRated), used, RAIL_LIMIT));
    paged('top-series', 'Top rated series', takeUnused(fit(bundle.seriesRated), used, RAIL_LIMIT));
    paged('new-films', 'New films', takeUnused(fit(bundle.newFilms), used, RAIL_LIMIT));
    paged('new-series', 'Recently updated', takeUnused(fit(bundle.recentTv), used, RAIL_LIMIT));

    const autoCollections = readPrefs(dataDir).extras.autoCollections;
    const because = autoCollections ? becauseYouWatched(watching[0], pool, used, 24) : [];
    markUsed(used, because);
    if (because.length > 0 && watching[0] !== undefined) {
      rails.push({ id: 'because', title: `Because you watched ${watching[0].title}`, items: because });
    }

    const genreLists = await Promise.all(
      GENRE_RAILS.map(async (rail) => {
        try {
          const movieGenres = rail.genres;
          const seriesGenres = rail.genre === 'Anime'
            ? seriesGenresForRail(rail.genre)
            : [...new Set(movieGenres.flatMap((genre) => seriesGenresForRail(genre)))];
          const [movieLists, showLists] = await Promise.all([
            Promise.all(movieGenres.map((genre) => catalog.genre('movie', genre))),
            Promise.all(seriesGenres.map((genre) => catalog.genre('series', genre))),
          ]);
          const movies = dedupeItems(movieLists.flat());
          const shows = dedupeItems(showLists.flat());
          await primeFor(level, [...movies, ...shows]);
          return { rail, movies: fit(movies), shows: fit(shows) };
        } catch {
          return { rail, movies: [], shows: [] };
        }
      }),
    );
    for (const { rail, movies, shows } of genreLists) {
      paged(rail.id, rail.title, interleaveUnused(movies, shows, used, RAIL_LIMIT));
    }
    if (autoCollections) {
      const rated = fit(dedupeItems([...bundle.moviesRated, ...bundle.seriesRated]));
      const preferredGenre = history[0]?.genres[0] ?? 'Drama';
      const inGenre = rated.filter(item => item.genres.includes(preferredGenre)).slice(0, 18);
      if (inGenre.length >= 4) rails.push({ id: 'top-rated-genre', title: `Top rated ${preferredGenre.toLowerCase()}`, items: inGenre });
      for (const decade of [1990, 2000, 2010]) {
        const items = rated.filter(item => item.year !== null && item.year >= decade && item.year < decade + 10).slice(0, 16);
        if (items.length >= 4) rails.push({ id: `decade-${decade}`, title: `From the ${decade}s`, items });
      }
    }
    return rails;
  };

  const railMore = async (id: string, skip: number, pageHint?: number): Promise<{ items: MediaItem[]; more: boolean; page: number }> => {
    const sources = railSources(id);
    let page = railPageFor(skip, sources.length, pageHint);
    if (sources.length === 0) return { items: [], more: false, page };
    const level = ageLevel();
    // A page can filter down to nothing (an age limit, "new" films): look a little further.
    for (let attempt = 0; attempt < 3; attempt += 1, page += 1) {
      const lists = await Promise.all(sources.map((source) => catalog.page(source.kind, source.list, source.genre, page * PAGE_SIZE)));
      const full = lists.some((list) => list.length >= PAGE_SIZE);
      const movies = dedupeItems(lists.filter((_, index) => sources[index]?.kind === 'movie').flat());
      const shows = dedupeItems(lists.filter((_, index) => sources[index]?.kind === 'series').flat());
      const mixed = interleave(movies, shows);
      await primeFor(level, mixed);
      let items = filterForLevel(mixed, level, certOf);
      if (id === 'new-films') items = filterNewFilms(items);
      if (items.length > 0 || !full) return { items: applyProgress(items, readProgress(scope())), more: full, page };
    }
    return { items: [], more: false, page };
  };

  const activeEvents = async (now = new Date()): Promise<ActiveEvent[]> => {
    const today = localDay(now);
    const raw = options.content?.list<Record<string, unknown>>('events') ?? [];
    const live = liveEvents(
      raw.filter((event): event is Record<string, unknown> & { start: string; end: string } =>
        typeof event['start'] === 'string' && typeof event['end'] === 'string' && typeof event['imdbId'] === 'string'),
      today,
    );
    const level = ageLevel();
    const resolve = async (id: string): Promise<MediaItem | null> => {
      try {
        return (await catalog.meta(id))?.item ?? null;
      } catch {
        return null;
      }
    };
    return Promise.all(live.map(async (event): Promise<ActiveEvent> => {
      const rail = (event['rail'] ?? {}) as { id?: unknown; title?: unknown; items?: unknown };
      const ids = Array.isArray(rail.items) ? rail.items.filter((id): id is string => typeof id === 'string').slice(0, 40) : [];
      const [featured, ...items] = await mapPool([String(event['imdbId']), ...ids], 4, resolve);
      await primeFor(level, [String(event['imdbId']), ...ids].map((id) => ({ id })));
      const release = typeof event['release'] === 'string' ? event['release'] : event.start;
      const text = (key: string, fallback = ''): string => (typeof event[key] === 'string' ? (event[key] as string) : fallback);
      return {
        id: text('id'),
        title: text('title', featured?.title ?? ''),
        imdbId: text('imdbId'),
        release,
        start: event.start,
        end: event.end,
        accent: text('accent', '#2f6bff'),
        glow: text('glow', '#2f6bff'),
        line: text('line'),
        avatarSet: typeof event['avatarSet'] === 'string' ? event['avatarSet'] : null,
        rail: { id: typeof rail.id === 'string' ? rail.id : `event-${text('id')}`, title: typeof rail.title === 'string' ? rail.title : text('title'), items: ids },
        live: true,
        released: today >= release,
        kicker: eventKicker(release, today),
        featured: featured !== null && featured !== undefined && filterForLevel([featured], level, certOf).length > 0 ? featured : null,
        items: filterForLevel(items.filter((item): item is MediaItem => item !== null), level, certOf),
      };
    }));
  };

  return {
    extras,
    configured: () => premium.configured(),
    status: cachedStatus,
    async versions(id, season, episode) {
      const imdb = extractImdb(id);
      const token = premium.tokenValue();
      if (!imdb || !await extras.canPreview(imdb)) return { originalLanguage: null, versions: [] };
      const tail = parseSeasonEpisode(id);
      const context = await torrentioContext(imdb, season ?? tail?.season, episode ?? tail?.episode);
      const cfg = token ? await premium.ensurePremiumConfig() : null;
      const [streams, originalLanguage] = await Promise.all([
        token && cfg ? fetchTorrentioStreams(token, cfg.torrentio, imdb, context.season, context.episode, fetchImpl)
          : fetchTorrentioReleases(imdb, context.season, context.episode, fetchImpl),
        context.originalLanguage,
      ]);
      return {
        originalLanguage,
        versions: rankVersions(streams, { prefs: readPrefs(dataDir), originalLanguage, runtime: context.runtime,
          maxHeight: options.plan?.().maxHeight ?? 2160 }).map(row => row.version),
      };
    },
    async setToken(token) {
      generation += 1;
      caches.clear();
      return premium.setToken(token);
    },

    async home(): Promise<HomePayload & { trending: MediaItem[] }> {
      const profileScope = scope();
      const status = await cachedStatus();
      let library: MediaItem[] = [];
      let error = status.error;
      try {
        library = await loadLibrary();
      } catch (caught) {
        error = caught instanceof Error && caught.name === 'PremiumAuth' ? 'needs-auth'
          : caught instanceof Error && caught.name === 'PremiumRateLimit' ? 'rate-limited'
          : caught instanceof Error && caught.name === 'PremiumNoConfig' ? 'no-config'
          : 'unreachable';
        library = cacheFor().library?.items ?? [];
      }
      const level = ageLevel();
      if (level.maxAge < 18) {
        try {
          await primeFor(level, (await catalog.bundle()).catalog);
        } catch {
          // No catalogue yet: genres decide.
        }
      }
      const progress = readProgress(profileScope);
      library = filterForLevel(applyProgress(library, progress), level, certOf);
      let catalogItems: MediaItem[] = [];
      let trending: MediaItem[] = [];
      try {
        const bundle = await catalog.bundle();
        catalogItems = filterForLevel(applyProgress(bundle.catalog, progress), level, certOf);
        trending = applyProgress(filterForLevel(dedupeItems(bundle.moviesTop), level, certOf)
          .filter(item => item.kind === 'movie' && isHttpUrl(item.backdrop))
          .slice(0, 8), progress);
      } catch {
        catalogItems = [];
      }
      const continueWatching = pickContinueWatching(
        [...catalogItems, ...library],
        progress,
      );
      const watchlist = filterForLevel(readWatchlist(profileScope), level, certOf);
      let rails: CatalogRail[] = [];
      try {
        rails = await buildRails(continueWatching, watchlist, level);
      } catch {
        rails = [];
      }
      const finished = [...catalogItems, ...library, ...watchlist].filter((item, index, all) =>
        all.findIndex(other => other.id === item.id) === index && (isFinished(progress[item.id]) || !!progress[item.id]?.completedAt));
      finished.sort((a, b) => (progress[b.id]?.completedAt ?? progress[b.id]?.updated ?? '').localeCompare(progress[a.id]?.completedAt ?? progress[a.id]?.updated ?? ''));
      const completedTitles = finishedTitles(profileScope, [...catalogItems, ...library, ...watchlist], progress);
      const adaptationGeneration = Object.values(progress).reduce((sum, entry) => sum + (entry.completions ?? (isFinished(entry) ? 1 : 0)), 0);
      if (adaptationGeneration > 0) rails.unshift({ id: 'anime-adapted', title: 'Adapted for you', items: adaptedForYou(catalogItems, finished, adaptationGeneration) });
      const featured =
        continueWatching[0] ??
        rails.find((rail) => rail.id === 'new-films')?.items[0] ??
        rails.find((rail) => rail.id === 'films')?.items[0] ??
        catalogItems[0] ??
        library.find((item) => isDisplayTitle(item.title) && (item.backdrop !== '' || item.poster !== '')) ??
        library[0] ??
        null;
      return {
        premium: { ...status, error },
        rd: { ...status, error },
        featured,
        trending,
        library: library.slice(0, 400),
        continueWatching,
        watchlist,
        finished: completedTitles,
        adaptationGeneration,
        fileCount: library.length,
        rails,
      };
    },

    async library() {
      const profileScope = scope();
      return applyProgress(await loadLibrary(), readProgress(profileScope));
    },

    async item(id: string): Promise<MediaItem | null> {
      const profileScope = scope();
      const parsed = parsePlayId(id);
      if (parsed !== null) {
        const meta = await catalog.meta(parsed.imdb);
        if (meta !== null) {
          extras.remember(meta.item);
          if (parsed.season !== undefined && parsed.episode !== undefined) {
            return (
              meta.children.find((entry) => entry.season === parsed.season && entry.episode === parsed.episode) ??
              meta.item
            );
          }
          return meta.item;
        }
      }
      const library = applyProgress(await loadLibrary(), readProgress(profileScope));
      const found = library.find((entry) => entry.id === id);
      if (found !== undefined) return found;
      const children = await loadChildren(id);
      return children.find((entry) => entry.id === id) ?? null;
    },

    async children(id: string): Promise<MediaItem[]> {
      const parsed = parsePlayId(id);
      if (parsed !== null) {
        const meta = await catalog.meta(parsed.imdb);
        if (meta !== null) return markWatched(meta.children, readProgress(scope()));
      }
      return markWatched(await loadChildren(id), readProgress(scope()));
    },

    async surprise() {
      if (!readPrefs(dataDir).extras.surpriseMe) return null;
      const profileScope = scope();
      const level = ageLevel();
      const watchlist = readWatchlist(profileScope);
      const catalogItems = await catalog.bundle().then(bundle => bundle.catalog).catch(() => []);
      await primeFor(level, [...watchlist, ...catalogItems]);
      const allowed = filterForLevel(watchlist, level, certOf);
      const recommendations = pickYouMightLike(filterForLevel(catalogItems, level, certOf), allowed, new Set(), 24);
      const candidates = dedupeItems([...allowed, ...recommendations]);
      return candidates.length ? candidates[randomInt(candidates.length)]! : null;
    },
    watchlist: () => readWatchlist(scope()),
    addToWatchlist: (item) => addWatchlist(scope(), item),
    removeFromWatchlist: (id) => removeWatchlist(scope(), id),
    profiles: () => publicRegistry(profiles().list()),
    reloadSyncedProfiles: directory => { accountProfiles.get(directory)?.reload(); },
    createProfile: (name, extra) => publicRegistry(profiles().create(name, options.plan?.().profilesMax ?? MAX_PROFILES, extra)),
    renameProfile: (id, name) => publicRegistry(profiles().update(id, { name }, undefined)),
    updateProfile: (id, changes, currentPin) => {
      const next = publicRegistry(profiles().update(id, changes, currentPin));
      rememberUnlock(id);
      return next;
    },
    removeProfile: (id, pin) => {
      profiles().unlock(id, pin);
      unlocked.delete(unlockKey(id));
      return publicRegistry(profiles().remove(id));
    },
    switchProfile: (id, pin) => {
      if (profiles().activeId() !== id || !isUnlocked(id)) {
        if (!isUnlocked(id)) profiles().unlock(id, pin);
      }
      rememberUnlock(id);
      return publicRegistry(profiles().switchTo(id));
    },
    followProfileHeader: (id) => {
      const target = profiles().find(id);
      if (target === undefined || target.id === profiles().activeId()) return;
      if (target.pin && !isUnlocked(id)) return;
      profiles().switchTo(id);
    },
    verifyPin: (id, pin) => {
      try {
        profiles().unlock(id, pin);
        rememberUnlock(id);
        return true;
      } catch (error) {
        if (error instanceof Error && error.name === 'PinError') throw error;
        return false;
      }
    },
    ageLevel,
    railMore,
    activeEvents,
    connectedServices: () => readConnected(),
    setServiceConnected: (id, connected) => {
      const current = new Set(readConnected());
      if (connected) current.add(id);
      else current.delete(id);
      const list = [...current].filter((entry) => /^[a-z0-9-]{1,32}$/.test(entry)).slice(0, 40);
      mkdirSync(scope(), { recursive: true });
      writeFileSync(servicesPath(), JSON.stringify({ connected: list }));
      return list;
    },

    async search(query: string): Promise<MediaItem[]> {
      const needle = query.trim();
      if (needle === '') return [];
      try {
        const level = ageLevel();
        const found = await catalog.search(needle);
        await primeFor(level, found);
        return filterForLevel(found, level, certOf);
      } catch {
        return [];
      }
    },

    async play(input: {
      id?: string;
      link?: string;
      title?: string;
      season?: number;
      episode?: number;
      download?: DownloadPreferences;
      startAt?: number;
      native?: boolean;
      client?: PlaybackClient;
      versionId?: string;
      screenHeight?: number;
      maxHeight?: number;
    }): Promise<ExtrasPlaybackResolution> {
      // StrictMode/remounts and two rapid Play presses must share resolution,
      // rather than start competing probes and conversions for one film.
      const plan = options.plan?.();
      const profileScope = scope();
      const token = premium.tokenValue();
      const prefs = readPrefs(dataDir);
      const cap = screenCapFor(input.screenHeight, input.maxHeight);
      const key = JSON.stringify([token ? createHash('sha256').update(token).digest('hex') : null,
        profileScope, plan?.id, plan?.maxHeight, prefs.quality, prefs.audioLanguage, prefs.skipUpscaled, input]);
      const pending = playbackPending.get(key);
      if (pending) return pending;
      const resolve = async (): Promise<PlaybackResolution> => {
      try {
        const blocked = await probePlaybackAuth();
        if (blocked !== null) return blocked;

        let mediaId = input.id;
        let link = input.link?.trim() ?? '';
        if (link !== '' && input.versionId === undefined) return playFromLink(link, mediaId, input.download, input.startAt, input.native, input.client, cap);

        const playOwned = async (ownedId: string): Promise<PlaybackResolution | null> => {
          const owned = await resolveOwnedLink(ownedId);
          if (owned === null) return null;
          const isBrowser = !input.download && (input.client ? input.client.player === 'html5' : !input.native);
          if (isBrowser && !/\.(mp4|m4v|webm|m3u8)(\?|$)/i.test(owned.filename)) {
            const transcoded = await premium.createStream(owned.torrentId, owned.fileId);
            if (transcoded !== null) {
              const startAt = input.startAt ?? resumePosition(readProgress(scope())[ownedId]);
              const parsedName = parseFilename(owned.filename);
              const ep = parseEpisode(owned.filename);
              const title = ep !== null ? `${parsedName.title} · ${episodeLabel(ep.season, ep.episode)}` : parsedName.title;
              return {
                kind: 'stream',
                url: transcoded.url,
                title,
                filename: owned.filename,
                mimeType: transcoded.mimeType,
                engine: 'html5',
                transport: 'hls',
                ...(startAt !== undefined ? { startAt } : {}),
              };
            }
          }
          return playFromLink(owned.url, ownedId, input.download, input.startAt, input.native, input.client, cap, undefined, owned.filename);
        };

        if (mediaId !== undefined && (mediaId.startsWith('pm:') || mediaId.startsWith('rd:')) && input.versionId === undefined) {
          const played = await playOwned(mediaId);
          if (played !== null) return played;
        }

        const parsed = mediaId !== undefined ? parsePlayId(mediaId) : null;
        if (parsed !== null) {
          return playFromTorrentio(
            parsed.imdb,
            input.season ?? parsed.season,
            input.episode ?? parsed.episode,
            mediaId,
            input.download,
            input.startAt,
            input.native,
            cap, input.client, input.versionId,
          );
        }

        const imdb = mediaId !== undefined ? extractImdb(mediaId) : null;
        const tail = mediaId !== undefined ? parseSeasonEpisode(mediaId) : null;
        const season = input.season ?? tail?.season;
        const episode = input.episode ?? tail?.episode;

        if (imdb !== null) {
          return playFromTorrentio(imdb, season, episode, mediaId, input.download, input.startAt, input.native, cap, input.client, input.versionId);
        }

        if (mediaId !== undefined && (mediaId.startsWith('pm:') || mediaId.startsWith('rd:'))) {
          return { kind: 'unavailable', reason: 'not-in-library' };
        }

        const wanted = input.title?.trim() ?? '';
        if (wanted !== '' && input.versionId === undefined) {
          const matchedId = await findLibraryPlayback(wanted, season, episode);
          if (matchedId !== null) {
            const played = await playOwned(matchedId);
            if (played !== null) return played;
          }
          try {
            const hits = await catalog.search(wanted);
            const hit = hits.find((item) => item.kind === (season !== undefined ? 'series' : item.kind)) ?? hits[0];
            if (hit !== undefined) {
              return playFromTorrentio(hit.id, season, episode, hit.id, input.download, input.startAt, input.native, cap, input.client, input.versionId);
            }
          } catch {
            // Fall through to not-in-library.
          }
        }

        return { kind: 'unavailable', reason: 'not-in-library' };
      } catch {
        return { kind: 'unavailable', reason: 'empty' };
      }
      };
      const task = resolve().then(async (result) => {
        if (result.kind !== 'stream') return result;
        const parsed = input.id ? parsePlayId(input.id) : null;
        const id = parsed?.imdb ?? (input.id ? extractImdb(input.id) : null);
        if (input.download) return result;
        const version = result.version ?? describeVersion({ url: result.url, title: result.filename, quality: 0, cached: true },
          result.durationSeconds || null);
        const originalLanguage = result.originalLanguage !== undefined ? result.originalLanguage
          : id ? await originalLanguageFor(id, await catalog.meta(id)) : null;
        const enriched = { ...result, version, originalLanguage, audioLanguages: result.audioLanguages ?? version.languages };
        if (!id) return enriched;
        const tail = input.id ? parseSeasonEpisode(input.id) : null;
        const season = result.season ?? input.season ?? tail?.season;
        const episode = result.episode ?? input.episode ?? tail?.episode;
        return extras.enrichPlayback(enriched, { id, season, episode, title: input.title,
          originalLanguage }, profileScope);
      }).finally(() => { if (playbackPending.get(key) === task) playbackPending.delete(key); });
      playbackPending.set(key, task);
      return task;
    },

    saveProgress(id, position, duration) {
      const profileScope = scope();
      const previous = readProgress(profileScope)[id];
      extras.recordProgress(id, position, duration, previous);
      writeProgress(profileScope, id, position, duration);
      if (isFinished({ position, duration }) && !isFinished(previous)) {
        sendWebhook(profileScope, { event: 'finish', id, position, duration });
      }
    },
    removeProgress: id => removeContinueWatching(scope(), id),
    watched: (id, watched) => setWatched(scope(), id, watched),
    playbackEvent: event => sendWebhook(scope(), event),

    clearCache() {
      generation += 1;
      playbackPending.clear();
      caches.clear();
      artwork.clear();
      catalog.clear();
      originalLanguageCache.clear();
      clearCacheDir(dataDir);
    },

    factoryReset() {
      this.clearCache();
      factoryResetDir(dataDir);
      caches.clear();
      accountProfiles.clear();
      unlocked.clear();
      localProfiles = createProfileService(dataDir);
    },
  };
}
