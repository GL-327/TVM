import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { activeEntry } from '@tvm/nav';
import { Artwork } from '../../components/Artwork';
import { FocusButton } from '../../components/FocusButton';
import { IconPlay } from '../../components/Icons';
import { episodeHeading } from '../../data/episodes';
import { inMacApp } from '../../data/macApp';
import {
  asTitle,
  fetchChildren,
  fetchMedia,
  looksLikePack,
  sortEpisodes,
  type MediaItem,
  type PlaybackSegments,
} from '../../data/media';
import { imdbIdFrom, playIdFor } from '../../data/playId';
import { PREFS_CHANGED_EVENT, readPrefs } from '../../data/prefs';
import { requestFocus } from '../../nav/focusEngine';
import { useNavigate, useScopedFocusKey, useViewStack } from '../../nav/ViewStackContext';
import { usePlayerSession, type PlayerOverlay } from '../PlayerRoot';
import { isLivePlayback } from './LiveOverlay';

/** Show in the last 30 s when credits are unknown. */
export const NEXT_UP_MIN_SECONDS = 30;
export const NEXT_UP_MAX_SECONDS = 30;
export const NEXT_UP_PREFERRED_SECONDS = 30;
export const NEXT_UP_COUNTDOWN_SECONDS = 10;

const SHORT_TITLE_CAP = 0.2;
const PLAY_FOCUS_ID = 'player-next-up';
const DISMISS_FOCUS_ID = 'player-next-up-dismiss';

export interface NextUpProps {
  position?: number;
  duration?: number;
  id?: string;
  mediaId?: string;
  title?: string;
  season?: number;
  episode?: number;
  paused?: boolean;
  segments?: PlaybackSegments | null;
  autoplayNext?: boolean;
  video?: HTMLVideoElement | null;
  videoRef?: { readonly current: HTMLVideoElement | null };
  hidden?: boolean;
  busy?: boolean;
  error?: string | null;
  overlay?: PlayerOverlay;
}

interface PlaybackIdentity {
  playId: string;
  showId: string;
  title: string;
  season?: number;
  episode?: number;
  live: boolean;
}

export function nextUpWindowSeconds(duration: number): number | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const preferred = Math.min(NEXT_UP_MAX_SECONDS, Math.max(NEXT_UP_MIN_SECONDS, NEXT_UP_PREFERRED_SECONDS));
  return Math.min(preferred, Math.max(1, duration * SHORT_TITLE_CAP));
}

export function shouldShowNextUp(position: number, duration: number, creditsStart?: number | null): boolean {
  if (!Number.isFinite(position) || position < 0) return false;
  if (typeof creditsStart === 'number' && Number.isFinite(creditsStart) && creditsStart > 0) {
    if (duration <= 0 || creditsStart < duration - 0.5) {
      return position >= creditsStart - 0.15 && (duration <= 0 || position <= duration + 0.25);
    }
  }
  const window = nextUpWindowSeconds(duration);
  if (window === null) return false;
  const remaining = duration - position;
  return remaining <= window && remaining >= -0.25;
}

export function showIdFromPlayId(id: string): string {
  if (id === '' || id.startsWith('live:')) return id;
  const imdbEpisode = id.match(/^(tt\d+):(\d+):(\d+)$/i);
  if (imdbEpisode?.[1] !== undefined) return imdbEpisode[1].toLowerCase();
  if (id.startsWith('rd:')) return id;
  const catalogEpisode = id.match(/^([^:]+):(\d+):(\d+)$/);
  if (catalogEpisode?.[1] !== undefined) return catalogEpisode[1];
  return id;
}

export function episodeFromPlayId(id: string): { season?: number; episode?: number } {
  if (id.startsWith('rd:') || id.startsWith('live:')) return {};
  const match = id.match(/^[^:]+:(\d+):(\d+)$/);
  if (match?.[1] === undefined || match?.[2] === undefined) return {};
  return { season: Number(match[1]), episode: Number(match[2]) };
}

export function pickNextEpisode(
  items: readonly MediaItem[],
  current: { id?: string; season?: number; episode?: number },
): MediaItem | null {
  const playable = sortEpisodes(
    items.filter((item) => item.playable && !looksLikePack(item.title, item.filename ?? '')),
  );
  const season = current.season;
  const episode = current.episode;
  if (season !== undefined && episode !== undefined) {
    return (
      playable.find((item) => {
        const nextSeason = item.season;
        const nextEpisode = item.episode;
        if (nextSeason === undefined || nextEpisode === undefined) return false;
        return nextSeason > season || (nextSeason === season && nextEpisode > episode);
      }) ?? null
    );
  }
  if (current.id !== undefined && current.id !== '') {
    const index = playable.findIndex((item) => item.id === current.id);
    if (index !== -1) return playable[index + 1] ?? null;
  }
  return null;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function formatRemain(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function episodeCode(item: MediaItem): string | null {
  if (item.season === undefined || item.episode === undefined) return null;
  return `S${String(item.season).padStart(2, '0')}E${String(item.episode).padStart(2, '0')}`;
}

function findPlayerVideo(explicit?: HTMLVideoElement | null): HTMLVideoElement | null {
  if (explicit !== null && explicit !== undefined) return explicit;
  return document.querySelector('.player video, video.player__video, .player__video');
}

function playerBlocksNextUp(): boolean {
  return (
    document.querySelector('.player__queue, .player__ad, .player__error, .player__error-block') !== null ||
    document.querySelector('.player.player--busy') !== null
  );
}

function readClock(
  video: HTMLVideoElement | null,
  native: { position: number; duration: number } | null,
  props: NextUpProps,
): { position: number; duration: number } {
  if (video !== null && Number.isFinite(video.duration) && video.duration > 0) {
    return { position: video.currentTime, duration: video.duration };
  }
  if (native !== null) return native;
  return {
    position: asNumber(props.position) ?? 0,
    duration: asNumber(props.duration) ?? 0,
  };
}

function sessionBlocksNextUp(props: NextUpProps): boolean {
  if (props.hidden === true) return true;
  if (props.overlay === 'queue' || props.overlay === 'ad') return true;
  if (props.busy === true) return true;
  if (props.error !== undefined && props.error !== null && props.error !== '') return true;
  if (props.overlay !== undefined || props.busy !== undefined || props.error !== undefined) return false;
  return playerBlocksNextUp();
}

export function NextUp(props: NextUpProps = {}): React.JSX.Element | null {
  const session = usePlayerSession();
  const mediaId = props.mediaId ?? props.id ?? session?.mediaId ?? '';
  const title = props.title ?? session?.title ?? '';
  const season = props.season ?? session?.season;
  const episode = props.episode ?? session?.episode;
  const position = props.position ?? session?.position;
  const duration = props.duration ?? session?.duration;
  const paused = props.paused ?? session?.paused ?? false;
  const segments = props.segments !== undefined ? props.segments : session?.segments;
  const overlay = props.overlay ?? session?.overlay;
  const busy = props.busy ?? session?.busy;
  const error = props.error ?? session?.error ?? null;
  const videoRef = props.videoRef ?? session?.videoRef;
  const explicitVideo = props.video ?? videoRef?.current ?? null;

  const navigate = useNavigate();
  const stack = useViewStack();
  const playFocusKey = useScopedFocusKey(PLAY_FOCUS_ID);
  const jumping = useRef(false);
  const native = null;
  const [fallbackClock, setFallbackClock] = useState({ position: 0, duration: 0 });
  const [domBlocked, setDomBlocked] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [next, setNext] = useState<MediaItem | null>(null);
  const [prefAutoplay, setPrefAutoplay] = useState(() => readPrefs().autoplayNext);
  const [countdown, setCountdown] = useState<number>(NEXT_UP_COUNTDOWN_SECONDS);

  useEffect(() => {
    const sync = (): void => setPrefAutoplay(readPrefs().autoplayNext);
    window.addEventListener(PREFS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, sync);
  }, []);

  const autoplayNext = props.autoplayNext ?? prefAutoplay;

  const entry = activeEntry(stack);
  const params = entry.name === 'player' ? entry.params : {};
  const paramId = asString(params['id']);
  const paramTitle = asString(params['title']);
  const paramSeason = asNumber(params['season']);
  const paramEpisode = asNumber(params['episode']);

  const identity = useMemo<PlaybackIdentity>(() => {
    const playId = mediaId || paramId;
    const parsed = episodeFromPlayId(playId);
    const nextSeason = season ?? paramSeason ?? parsed.season;
    const nextEpisode = episode ?? paramEpisode ?? parsed.episode;
    return {
      playId,
      showId: showIdFromPlayId(playId),
      title: title || paramTitle,
      ...(nextSeason !== undefined ? { season: nextSeason } : {}),
      ...(nextEpisode !== undefined ? { episode: nextEpisode } : {}),
      live: isLivePlayback(playId),
    };
  }, [episode, mediaId, paramEpisode, paramId, paramSeason, paramTitle, season, title]);

  const hasSessionClock = position !== undefined && duration !== undefined;
  const clock = hasSessionClock ? { position, duration } : native ?? fallbackClock;
  const blocked = sessionBlocksNextUp({ hidden: props.hidden ?? session?.settingsOpen, overlay, busy, error }) || domBlocked;

  useEffect(() => {
    setDismissed(false);
    setNext(null);
    setCountdown(NEXT_UP_COUNTDOWN_SECONDS);
    jumping.current = false;
  }, [identity.playId]);

  useEffect(() => {
    const sessionHasBlockers = overlay !== undefined || busy !== undefined || error !== null;
    if (hasSessionClock && sessionHasBlockers) return;

    let cancelled = false;
    const tick = (): void => {
      if (cancelled) return;
      const video = findPlayerVideo(explicitVideo);
      setFallbackClock(readClock(video, native, { position, duration }));
      if (!sessionHasBlockers) setDomBlocked(playerBlocksNextUp());
    };
    tick();
    const video = findPlayerVideo(explicitVideo);
    video?.addEventListener('timeupdate', tick);
    video?.addEventListener('durationchange', tick);
    return () => {
      cancelled = true;
      video?.removeEventListener('timeupdate', tick);
      video?.removeEventListener('durationchange', tick);
    };
  }, [busy, duration, error, explicitVideo, hasSessionClock, native, overlay, position]);

  useEffect(() => {
    if (identity.live || identity.playId === '') {
      setNext(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const attempts = [identity.showId];
      if (identity.playId !== identity.showId) attempts.push(identity.playId);
      const imdb = imdbIdFrom(identity.playId);
      if (imdb !== null && !attempts.includes(imdb)) attempts.push(imdb);

      let siblings: MediaItem[] = [];
      for (const id of attempts) {
        const items = await fetchChildren(id);
        if (cancelled) return;
        if (items.length > 0) {
          siblings = items;
          break;
        }
      }
      if (siblings.length === 0) {
        const media = await fetchMedia(identity.playId);
        if (cancelled) return;
        if (media !== null) {
          const fromMedia = showIdFromPlayId(media.id);
          if (!attempts.includes(fromMedia)) siblings = await fetchChildren(fromMedia);
          if (
            identity.season === undefined &&
            media.season !== undefined &&
            media.episode !== undefined &&
            siblings.length > 0
          ) {
            const picked = pickNextEpisode(siblings, {
              id: identity.playId,
              season: media.season,
              episode: media.episode,
            });
            if (!cancelled) setNext(picked);
            return;
          }
        }
      }
      if (cancelled) return;
      setNext(pickNextEpisode(siblings, identity));
    })();
    return () => {
      cancelled = true;
    };
  }, [identity]);

  const playNext = useCallback((): void => {
    if (next === null || jumping.current) return;
    jumping.current = true;
    const showTitle = next.showTitle ?? (identity.title || next.title);
    const seed = next.id.startsWith('tt') ? next.id : identity.showId || next.id;
    const playId =
      next.season !== undefined && next.episode !== undefined ? playIdFor(seed, next.season, next.episode) : next.id;
    navigate.pop();
    navigate.pushModal('player', {
      params: {
        id: playId,
        title: showTitle,
        ...(next.season !== undefined ? { season: next.season } : {}),
        ...(next.episode !== undefined ? { episode: next.episode } : {}),
        ...(next.genres.length > 0 ? { genres: next.genres } : {}),
      },
    });
  }, [identity.showId, identity.title, navigate, next]);

  useEffect(() => {
    const onIntent = (raw: Event): void => {
      if ((raw as CustomEvent<string>).detail !== 'next') return;
      if (next === null) return;
      playNext();
    };
    const onEnded = (event: Event): void => {
      if (next === null || identity.live || dismissed || !autoplayNext) return;
      event.preventDefault();
      playNext();
    };
    window.addEventListener('tvm:media-intent', onIntent);
    window.addEventListener('tvm:playback-ended', onEnded);
    return () => {
      window.removeEventListener('tvm:media-intent', onIntent);
      window.removeEventListener('tvm:playback-ended', onEnded);
    };
  }, [autoplayNext, dismissed, identity.live, next, playNext]);

  const creditsStart = segments?.credits?.start ?? null;
  const inWindow = shouldShowNextUp(clock.position, clock.duration, creditsStart);
  const visible = !identity.live && !blocked && !dismissed && next !== null && inWindow;

  useEffect(() => {
    if (!visible) {
      setCountdown(NEXT_UP_COUNTDOWN_SECONDS);
      return undefined;
    }
    const focusTimer = window.setTimeout(() => requestFocus(playFocusKey), 40);
    return () => window.clearTimeout(focusTimer);
  }, [playFocusKey, visible]);

  useEffect(() => {
    if (!visible || !autoplayNext || paused) return undefined;
    const timer = window.setInterval(() => {
      setCountdown((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          playNext();
          return 0;
        }
        return current - 1;
      });
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [autoplayNext, paused, playNext, visible]);

  // As in the Windows player, the Mac's keeps Next episode beside the other tools for the whole episode.
  const tools = !visible && next !== null && !identity.live && !blocked && inMacApp() ? document.querySelector('.cinema-chrome__tools') : null;
  if (tools !== null) {
    return createPortal(<FocusButton id="player-next-episode" ariaLabel="Next episode" title="Next episode" onSelect={playNext}>Next episode</FocusButton>, tools);
  }
  if (!visible || next === null) return null;

  const remaining = Math.max(0, clock.duration - clock.position);
  const drain = autoplayNext
    ? Math.max(0, Math.min(1, countdown / NEXT_UP_COUNTDOWN_SECONDS))
    : Math.min(1, remaining / (nextUpWindowSeconds(clock.duration) ?? NEXT_UP_PREFERRED_SECONDS));
  const code = episodeCode(next);
  const heading = episodeHeading(next);
  const showName = next.showTitle ?? (identity.title || next.title);
  const art = asTitle(next);

  return (
    <div className="next-up-layer" data-next-up="true">
      <style>{NEXT_UP_STYLES}</style>
      <aside className="next-up glass glass--sheet glass-appear" aria-label="Next episode">
        <span className="next-up__drain" style={{ transform: `scaleX(${drain})` }} aria-hidden="true" />
        <Artwork title={art} kind="backdrop" className="next-up__still" eager />
        <div className="next-up__body">
          <p className="next-up__kicker">
            Up next
            <span className="next-up__remain">
              {autoplayNext ? `Playing in ${countdown} s` : formatRemain(remaining)}
            </span>
          </p>
          <p className="next-up__show">{showName}</p>
          <p className="next-up__episode">
            {code !== null ? <span className="next-up__code">{code}</span> : null}
            {heading}
          </p>
          <div className="next-up__actions" data-wrap="row">
            <FocusButton id={PLAY_FOCUS_ID} variant="primary" className="next-up__play" onSelect={playNext}>
              <IconPlay className="next-up__play-icon" />
              Play now
            </FocusButton>
            <FocusButton
              id={DISMISS_FOCUS_ID}
              className="tvm-button--glass next-up__dismiss"
              onSelect={() => setDismissed(true)}
            >
              Cancel
            </FocusButton>
          </div>
        </div>
      </aside>
    </div>
  );
}

const NEXT_UP_STYLES = `
.next-up-layer {
  position: absolute;
  inset: 0;
  z-index: 6;
  pointer-events: none;
}
.next-up {
  pointer-events: auto;
  position: absolute;
  right: var(--player-safe-x, 2.2rem);
  bottom: 7.2rem;
  display: flex;
  width: min(34rem, 46vw);
  overflow: hidden;
  border-radius: 22px;
  -webkit-backdrop-filter: var(--player-chip-filter, none);
  backdrop-filter: var(--player-chip-filter, none);
  color: var(--player-ink, var(--tvm-text, #fff));
  animation: next-up-in 360ms var(--tvm-glass27-spring, cubic-bezier(0.34, 1.36, 0.64, 1)) both;
}
.player[data-chrome-visible='true'] .next-up { bottom: 10.5rem; }
.next-up__drain {
  position: absolute;
  inset: 0 auto auto 0;
  width: 100%;
  height: 0.18rem;
  transform-origin: left center;
  background: var(--player-fill, var(--tvm-glass27-accent, #2f6bff));
  box-shadow: 0 0 0.7rem var(--player-fill-glow, color-mix(in srgb, var(--tvm-glass27-accent, #2f6bff) 70%, transparent));
  transition: transform 280ms linear;
}
.next-up__still {
  display: block;
  flex: 0 0 10.2rem;
  width: 10.2rem;
  min-height: 8.4rem;
  overflow: hidden;
  background:
    radial-gradient(70% 80% at 50% 30%, hsl(var(--poster-hue, 260) 45% 32%), #14141c);
}
.next-up__still img,
.next-up__still .art__card {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.next-up__body {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 0.28rem;
  padding: 0.85rem 1rem 0.9rem;
}
.next-up__kicker {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0;
  color: var(--player-fill, var(--tvm-accent-strong, var(--tvm-mark)));
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.next-up__remain {
  color: var(--tvm-glass27-text-secondary, rgba(255, 255, 255, 0.7));
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
.next-up__show {
  margin: 0;
  overflow: hidden;
  font-size: 1.05rem;
  font-weight: 750;
  letter-spacing: -0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.next-up__episode {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0.45rem;
  overflow: hidden;
  color: var(--tvm-glass27-text-secondary, rgba(255, 255, 255, 0.72));
  font-size: 0.92rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.next-up__code {
  flex: 0 0 auto;
  color: var(--tvm-glass27-text, #fff);
  font-weight: 700;
  letter-spacing: 0.04em;
}
.next-up__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: auto;
}
.next-up__play {
  min-height: 2.6rem;
  padding-inline: 1rem;
}
.next-up__play .tvm-button__label {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.next-up__play-icon {
  width: 1.05rem;
  height: 1.05rem;
}
.next-up__dismiss {
  min-height: 2.6rem;
}
@media (max-width: 650px) {
  .next-up {
    left: 1rem;
    right: 1rem;
    bottom: 8rem;
    width: auto;
  }
  .next-up__still {
    flex: 0 0 6.8rem;
    width: 6.8rem;
    min-height: 6.5rem;
  }
}
@keyframes next-up-in {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
:root[data-motion='reduced'] .next-up,
:root[data-perf='on'] .next-up {
  animation: none;
}
:root[data-motion='reduced'] .next-up__drain,
:root[data-perf='on'] .next-up__drain {
  transition: none;
}
`;

export default NextUp;
