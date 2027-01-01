import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { FocusButton } from '../../components/FocusButton';
import { IconVolume, IconVolumeMute } from '../../components/Icons';
import { applyBoostedVolume, isMediaCorsLimited, MAX_BOOST_VOLUME } from '../audioGain';
import { nativeVolumeCap } from '../iosEngine';

export const PLAYER_MUTE_ID = 'player-mute';
export const VOLUME_STEP = 0.1;
export const VOLUME_WHEEL_STEP = 0.05;
export const OS_VOLUME_HINT = 'Use the TV volume buttons';
export const CORS_VOLUME_LIMIT_HINT = 'Max for this stream';

export type VolumeMode = 'programmable' | 'os' | 'pending';

export interface VolumeControlProps {
  videoRef?: RefObject<HTMLVideoElement | null>;
  video?: HTMLVideoElement | null;
  engine?: 'loading' | 'html5' | 'native' | string;
  volume?: number;
  muted?: boolean;
  controlsVisible?: boolean;
  visible?: boolean;
  /** Force the OS-only hint (native/mpv). When omitted, probed from engine + video.volume. */
  osOnly?: boolean;
  adjustVolume?: (delta: number) => void;
  /** Absolute gain, 0–1. Dragging the track uses this so the level is not only mute. */
  setVolume?: (volume: number) => void;
  setMuted?: (muted: boolean) => void;
  showControls?: () => void;
}

const STYLE_ID = 'tvm-player-volume-css';
const probeCache = new WeakMap<HTMLMediaElement, boolean>();

const CSS = `
.player-volume {
  position: relative;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 12.5rem;
  max-width: min(22rem, 42vw);
  padding: 0.2rem 0.35rem 0.2rem 0.1rem;
  border-radius: var(--tvm-radius-pill, 999rem);
  background: transparent;
  box-shadow: none;
  color: var(--player-ink, var(--tvm-text, #f5f5f5));
  pointer-events: auto;
  user-select: none;
  opacity: 1;
  transition: opacity var(--player-motion, var(--tvm-motion-base, 200ms)) var(--player-ease, var(--tvm-motion-ease, cubic-bezier(0.22, 1, 0.36, 1)));
}

.player-volume[data-hidden='true'] {
  opacity: 0;
  pointer-events: none;
}

.player-volume--os {
  pointer-events: none;
}

.player-volume .tvm-button.player-volume__mute {
  flex: 0 0 auto;
  width: 3.1rem;
  min-width: 3.1rem;
  height: 3.1rem;
  min-height: 3.1rem;
  padding: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--player-chip, rgba(255, 255, 255, 0.08)) 55%, transparent);
  color: var(--player-ink, #fff);
  box-shadow: none;
}

.player-volume .tvm-button.player-volume__mute .tvm-button__label {
  justify-content: center;
  gap: 0;
}

.player-volume .tvm-button.player-volume__mute[data-focused='true'] {
  background: rgba(255, 255, 255, 0.2);
  box-shadow: 0 0 0 var(--tvm-focus-ring-width, 0.18rem) var(--tvm-focus-ring-color, #fff);
}

.player-volume__glyph {
  width: 1.35rem;
  height: 1.35rem;
}

.player-volume__meter {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-width: 0;
  min-height: 2.75rem;
  flex: 1 1 auto;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  touch-action: none;
}

.player-volume__track {
  position: relative;
  display: block;
  width: 8.6rem;
  height: 0.42rem;
  overflow: visible;
  border-radius: var(--tvm-radius-pill, 999rem);
  background: var(--player-track, rgba(255, 255, 255, 0.22));
  pointer-events: none;
}

.player-volume__tick {
  position: absolute;
  left: 50%;
  top: -0.22rem;
  bottom: -0.22rem;
  width: 2px;
  border-radius: 1px;
  background: rgba(255, 255, 255, 0.72);
  transform: translateX(-50%);
  pointer-events: none;
}

.player-volume__fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background: var(--player-fill, #fff);
  transform: scaleX(0);
  transform-origin: left center;
  transition: transform var(--tvm-motion-fast, 140ms) var(--tvm-motion-ease, cubic-bezier(0.22, 1, 0.36, 1));
}

.player-volume__pct {
  min-width: 2.4rem;
  color: var(--player-ink, var(--tvm-text, #f5f5f5));
  font-size: var(--tvm-font-size-caption, 0.8125rem);
  font-weight: 750;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}

.player-volume__hint {
  color: color-mix(in srgb, var(--tvm-text, #f5f5f5) 78%, transparent);
  font-size: var(--tvm-font-size-caption, 0.8125rem);
  font-weight: 650;
  letter-spacing: 0.04em;
  line-height: 1.25;
}

.player-volume__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

:root[data-motion='reduced'] .player-volume,
:root[data-motion='reduced'] .player-volume__fill,
:root[data-perf='on'] .player-volume,
:root[data-perf='on'] .player-volume__fill {
  transition: none;
}
`;

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID) !== null) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

export function clampVolume(value: number, maxVolume = MAX_BOOST_VOLUME): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(maxVolume, Math.round(value * 100) / 100));
}

/**
 * True when writing `media.volume` actually sticks. iOS and some TV browsers
 * expose the property but keep OS volume in charge.
 */
export function canSetVideoVolume(media: HTMLMediaElement | null | undefined): boolean {
  if (media == null) return false;
  const cached = probeCache.get(media);
  if (cached !== undefined) return cached;
  try {
    const before = media.volume;
    const probe = before > 0.5 ? before - 0.0625 : before + 0.0625;
    media.volume = probe;
    const ok = Math.abs(media.volume - probe) < 0.02;
    media.volume = before;
    probeCache.set(media, ok);
    return ok;
  } catch {
    probeCache.set(media, false);
    return false;
  }
}

/** 0 at the left edge of the track, `maxVolume` at the right edge (default 2 = 200%). */
export function volumeFromClientX(clientX: number, rect: { left: number; width: number }, maxVolume = MAX_BOOST_VOLUME): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(rect.left) || !Number.isFinite(rect.width) || rect.width <= 0) {
    return 0;
  }
  return clampVolume(((clientX - rect.left) / rect.width) * maxVolume, maxVolume);
}

export function resolveVolumeMode(input: {
  engine?: string;
  video?: HTMLVideoElement | null;
  osOnly?: boolean;
  /** Native shells (VLC / Media3) can set gain even when `video.volume` cannot. */
  programmable?: boolean;
}): VolumeMode {
  if (input.osOnly === true) return 'os';
  if (input.engine === 'native') return input.programmable === true ? 'programmable' : 'os';
  if (input.video != null) return canSetVideoVolume(input.video) ? 'programmable' : 'os';
  if (input.engine === 'html5') return 'programmable';
  return 'pending';
}

function unwrapVideo(
  video: HTMLVideoElement | null | undefined,
  videoRef: RefObject<HTMLVideoElement | null> | undefined,
): HTMLVideoElement | null {
  if (video != null) return video;
  return videoRef?.current ?? null;
}

function findPlayerVideo(host: HTMLElement | null): HTMLVideoElement | null {
  const scope = host?.closest('.player, [data-player], [data-player-root], .player-root') ?? document;
  const found = scope.querySelector('video.player__video, .player video, video');
  return found instanceof HTMLVideoElement ? found : null;
}

function nativeShell(host: HTMLElement | null): boolean {
  const root = host?.closest('.player, [data-player], [data-player-root], .player-root');
  if (root === null || root === undefined) {
    return document.querySelector('.player--native, [data-engine="native"]') !== null;
  }
  return root.classList.contains('player--native') || root.getAttribute('data-engine') === 'native';
}

function bumpActivity(showControls?: () => void): void {
  showControls?.();
  window.dispatchEvent(new CustomEvent('tvm:user-activity'));
}

/**
 * Remote mute + level when the desktop html5 player can set `video.volume`.
 * Native/mpv and OS-locked volume get a hint — never a fake slider.
 */
export function VolumeControl({
  videoRef,
  video,
  engine,
  volume: volumeProp,
  muted: mutedProp,
  controlsVisible,
  visible,
  osOnly,
  adjustVolume,
  setVolume,
  setMuted,
  showControls,
}: VolumeControlProps): React.JSX.Element | null {
  const hostRef = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<HTMLVideoElement | null>(null);
  const [localVolume, setLocalVolume] = useState(1);
  const [localMuted, setLocalMuted] = useState(false);
  const [corsLimited, setCorsLimited] = useState(false);
  const logicalVolRef = useRef(1);
  const chromeVisible = controlsVisible ?? visible ?? true;

  const resolveVideo = useCallback(
    (): HTMLVideoElement | null => unwrapVideo(video, videoRef) ?? found ?? findPlayerVideo(hostRef.current),
    [found, video, videoRef],
  );

  useEffect(() => {
    ensureStyles();
  }, []);

  useEffect(() => {
    const scan = (): void => {
      const next = unwrapVideo(video, videoRef) ?? findPlayerVideo(hostRef.current);
      setFound((current) => (current === next ? current : next));
    };
    scan();
    // The session owns a stable video ref; no DOM scan timer is needed.
  }, [video, videoRef]);

  useEffect(() => {
    const node = resolveVideo();
    if (node === null) return;
    setCorsLimited(isMediaCorsLimited(node));
    const sync = (): void => {
      // Element.volume peaks at 1.0 even when Web Audio GainNode boosts above 100%.
      if (!(logicalVolRef.current > 1 && node.volume >= 0.99)) {
        logicalVolRef.current = node.volume;
        setLocalVolume(node.volume);
      }
      setLocalMuted(node.muted);
    };
    sync();
    node.addEventListener('volumechange', sync);
    return () => node.removeEventListener('volumechange', sync);
  }, [resolveVideo]);

  const node = resolveVideo();
  const mode = resolveVolumeMode({
    engine: engine ?? (nativeShell(hostRef.current) ? 'native' : undefined),
    video: node,
    osOnly,
    programmable: setVolume !== undefined,
  });

  const canBoost = engine !== 'native' && !nativeShell(hostRef.current);
  const maxVolume = canBoost && !corsLimited ? MAX_BOOST_VOLUME : nativeVolumeCap();
  const maxPercent = Math.round(maxVolume * 100);
  const volume = clampVolume(volumeProp ?? localVolume, maxVolume);
  logicalVolRef.current = volume;
  const muted = mutedProp ?? localMuted;
  const silent = muted || volume === 0;
  const shown = Math.round((silent ? 0 : volume) * 100);

  const applyLevel = useCallback(
    (next: number): void => {
      if (mode !== 'programmable') return;
      const requested = clampVolume(next, canBoost ? MAX_BOOST_VOLUME : nativeVolumeCap());
      bumpActivity(showControls);
      const media = resolveVideo();
      let value = requested;
      if (media !== null && canBoost) {
        const res = applyBoostedVolume(media, requested, false, canBoost);
        value = res.applied;
        if (res.corsLimited) setCorsLimited(true);
      }
      logicalVolRef.current = value;
      if (setVolume !== undefined) {
        setVolume(value);
        return;
      }
      if (media !== null && !canBoost) {
        media.volume = Math.min(1, value);
        media.muted = value === 0;
      } else if (media !== null) {
        media.muted = value === 0;
      }
      setLocalVolume(value);
      setLocalMuted(value === 0);
    },
    [canBoost, mode, resolveVideo, setVolume, showControls],
  );

  const applyDelta = useCallback(
    (delta: number): void => {
      if (mode !== 'programmable') return;
      bumpActivity(showControls);
      if (adjustVolume !== undefined) {
        const media = resolveVideo();
        const target = clampVolume(volume + delta, canBoost ? MAX_BOOST_VOLUME : 1);
        if (media !== null && canBoost && target > 1) {
          const res = applyBoostedVolume(media, target, false, canBoost);
          if (res.corsLimited) {
            setCorsLimited(true);
            setVolume?.(1);
            return;
          }
        }
        adjustVolume(delta);
        return;
      }
      const media = resolveVideo();
      const target = clampVolume(logicalVolRef.current + delta, canBoost ? MAX_BOOST_VOLUME : 1);
      let applied = target;
      if (media !== null) {
        const res = applyBoostedVolume(media, target, false, canBoost);
        applied = res.applied;
        if (res.corsLimited) setCorsLimited(true);
        media.muted = false;
      }
      logicalVolRef.current = applied;
      setLocalVolume(applied);
      setLocalMuted(false);
    },
    [adjustVolume, canBoost, mode, resolveVideo, setVolume, showControls, volume],
  );

  const toggleMute = useCallback((): void => {
    if (mode !== 'programmable') return;
    bumpActivity(showControls);
    const next = !muted;
    const media = resolveVideo();
    if (media !== null) media.muted = next;
    if (setMuted !== undefined) setMuted(next);
    else setLocalMuted(next);
  }, [mode, muted, resolveVideo, setMuted, showControls]);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null || mode !== 'programmable') return;
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      applyDelta(event.deltaY > 0 ? -VOLUME_WHEEL_STEP : VOLUME_WHEEL_STEP);
    };
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => host.removeEventListener('wheel', onWheel);
  }, [applyDelta, mode]);

  if (mode === 'pending') return null;

  if (mode === 'os') {
    return (
      <div
        ref={hostRef}
        className="player-volume player-volume--os player__vol"
        data-player-volume="os"
        data-hidden={chromeVisible ? undefined : 'true'}
        role="status"
        aria-live="polite"
      >
        <IconVolume className="player-volume__glyph player__glyph" />
        <span className="player-volume__hint">{OS_VOLUME_HINT}</span>
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className="player-volume player__vol"
      data-player-volume="programmable"
      data-hidden={chromeVisible ? undefined : 'true'}
      data-wrap="row"
    >
      <FocusButton
        id={PLAYER_MUTE_ID}
        className="player-volume__mute player__icon"
        variant="quiet"
        onSelect={toggleMute}
        onArrowPress={(direction) => {
          if (direction === 'up') {
            applyDelta(VOLUME_STEP);
            return false;
          }
          if (direction === 'down') {
            applyDelta(-VOLUME_STEP);
            return false;
          }
          return true;
        }}
      >
        {silent ? (
          <IconVolumeMute className="player-volume__glyph player__glyph" />
        ) : (
          <IconVolume className="player-volume__glyph player__glyph" />
        )}
        <span className="player-volume__sr">{silent ? 'Unmute' : 'Mute'}</span>
      </FocusButton>
      <button
        type="button"
        className="player-volume__meter"
        role="slider"
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={maxPercent}
        aria-valuenow={shown}
        aria-valuetext={silent ? 'Muted' : `${shown} percent`}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          const track = event.currentTarget.querySelector('.player-volume__track') ?? event.currentTarget;
          applyLevel(volumeFromClientX(event.clientX, track.getBoundingClientRect(), maxVolume));
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Capture is optional; the move handler still runs while the pointer stays on the track.
          }
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          event.preventDefault();
          event.stopPropagation();
          const track = event.currentTarget.querySelector('.player-volume__track') ?? event.currentTarget;
          applyLevel(volumeFromClientX(event.clientX, track.getBoundingClientRect(), maxVolume));
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
      >
        <span className="player-volume__track player__vol-track">
          <span
            className="player-volume__fill player__vol-fill"
            style={{ transform: `scaleX(${Math.min(1, shown / maxPercent)})` }}
          />
          {canBoost && !corsLimited && <span className="player-volume__tick" aria-hidden="true" title="100%" />}
        </span>
        <span className="player-volume__pct">{shown}%</span>
      </button>
      {corsLimited && <span className="player-volume__hint">{CORS_VOLUME_LIMIT_HINT}</span>}
    </div>
  );
}

export default VolumeControl;
