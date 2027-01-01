import { useFocusable } from '@noriginmedia/norigin-spatial-navigation';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { FocusButton } from '../../components/FocusButton';
import { SeekStill } from './SeekStill';
import { IconChevronLeft } from '../../components/Icons';
import type { PlaybackSegments } from '../../data/media';
import { uiExtraEnabled, useExtraPrefs } from '../../data/uiExtras';
import { revealFocused } from '../../nav/revealFocused';
import { useScopedFocusKey } from '../../nav/ViewStackContext';

export const PROGRESS_FOCUS_ID = 'player-progress';
export const DEFAULT_SEEK_STEP = 10;
/** Arrow nudges on the bar — a slice of duration, not a 10s skip. */
export const BAR_NUDGE_RATIO = 0.015;
export const BAR_NUDGE_MIN_SECONDS = 8;
/** Wait until the D-pad rests before committing, so HLS keeps the last frame. */
export const BAR_COMMIT_MS = 280;

export type VideoRef = RefObject<HTMLVideoElement | null>;

export interface ProgressBarProps {
  currentTime?: number;
  /** Session alias for {@link currentTime}. */
  position?: number;
  duration?: number;
  /** Buffered end in seconds, 0–1 ratio, or a live TimeRanges object. */
  buffered?: number | TimeRanges;
  video?: HTMLVideoElement | VideoRef | null;
  videoRef?: VideoRef;
  /** Absolute seek in seconds. Wins over touching the video element. */
  onSeek?: (seconds: number) => void;
  /** Session alias for {@link onSeek}. */
  seekTo?: (seconds: number) => void;
  /** Relative skip. Not used by bar arrows — those scrub the playhead. */
  seekBy?: (deltaSeconds: number) => void;
  engine?: string;
  live?: boolean;
  segments?: PlaybackSegments | null;
  disabled?: boolean;
  stepSeconds?: number;
  className?: string;
}

interface Clock {
  time: number;
  duration: number;
  buffered: number;
}

const MARKER_LABELS = { intro: 'Intro', recap: 'Recap', credits: 'Credits', chapter: 'Chapter' } as const;
export type MarkerKind = keyof typeof MARKER_LABELS;
export type TimelineMarker = { kind: MarkerKind; start: number; end: number };

/** Return the marker kind under a timeline position, prioritizing span segments over chapter ticks. */
export function markerAtTime(markers: readonly TimelineMarker[], seconds: number, duration: number): MarkerKind | null {
  if (!Number.isFinite(seconds) || !isSeekableDuration(duration)) return null;
  for (const marker of markers) {
    if (marker.kind !== 'chapter' && seconds >= marker.start && seconds <= marker.end) return marker.kind;
  }
  const chapterSnap = Math.min(5, Math.max(1.5, duration * 0.008));
  for (const marker of markers) {
    if (marker.kind === 'chapter' && Math.abs(seconds - marker.start) <= chapterSnap) return 'chapter';
  }
  return null;
}

export function timelineMarkers(duration: number, segments?: PlaybackSegments | null, chapters: readonly number[] = []): TimelineMarker[] {
  if (!isSeekableDuration(duration)) return [];
  const markers: TimelineMarker[] = [];
  for (const kind of ['intro', 'recap', 'credits'] as const) {
    const segment = segments?.[kind];
    if (!segment) continue;
    const end = Math.min(segment.end ?? duration, duration);
    const start = Math.max(0, segment.start);
    if (Number.isFinite(segment.start) && Number.isFinite(end) && end > start) markers.push({ kind, start, end });
  }
  for (const start of new Set(chapters)) {
    if (Number.isFinite(start) && start > 0 && start < duration) markers.push({ kind: 'chapter', start, end: start });
  }
  return markers;
}

function useChapterStarts(resolveVideo: () => HTMLVideoElement | null, enabled: boolean): number[] {
  const [starts, setStarts] = useState<number[]>([]);
  useEffect(() => {
    const video = enabled ? resolveVideo() : null;
    if (!video) return;
    const sync = (): void => {
      const chapters = Array.from(video.textTracks).filter((track) => track.kind === 'chapters');
      for (const track of chapters) {
        // Hidden loads chapter cues without drawing them as subtitles.
        if (track.mode === 'disabled') track.mode = 'hidden';
      }
      setStarts(chapters.flatMap((track) => Array.from(track.cues ?? [], (cue) => cue.startTime)));
    };
    sync();
    video.addEventListener('load', sync, true);
    video.addEventListener('loadedmetadata', sync);
    video.textTracks.addEventListener('addtrack', sync);
    video.textTracks.addEventListener('removetrack', sync);
    return () => {
      video.removeEventListener('load', sync, true);
      video.removeEventListener('loadedmetadata', sync);
      video.textTracks.removeEventListener('addtrack', sync);
      video.textTracks.removeEventListener('removetrack', sync);
      setStarts([]);
    };
  }, [enabled, resolveVideo]);
  return starts;
}

const STYLE_ID = 'tvm-progress-css';

const CSS = `
.tvm-progress {
  display: grid;
  grid-template-columns: minmax(4.5rem, auto) minmax(0, 1fr) minmax(4.5rem, auto);
  align-items: center;
  gap: 1rem 1.15rem;
  width: 100%;
  min-height: 3.25rem;
  padding: 0.15rem 0;
  color: var(--tvm-text);
  font-family: var(--tvm-font-family);
  user-select: none;
  -webkit-user-select: none;
}

.tvm-progress__time {
  min-width: 4.5rem;
  color: var(--player-ink, var(--tvm-text));
  font-size: var(--tvm-font-size-body-lg);
  font-weight: 720;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  line-height: var(--tvm-line-height-tight);
  text-shadow: var(--player-shadow, 0 0.12rem 0.55rem rgba(0, 0, 0, 0.65));
  white-space: nowrap;
}

.tvm-progress__time--end {
  text-align: right;
}

.tvm-progress__remain {
  display: block;
  margin-top: 0.2rem;
  color: var(--player-ink-muted, var(--tvm-text-muted));
  font-size: var(--tvm-font-size-caption);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.tvm-progress__control {
  position: relative;
  display: block;
  width: 100%;
  margin: 0;
  padding: 1rem 0.35rem;
  border: none;
  border-radius: var(--tvm-radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  touch-action: none;
  cursor: inherit;
}

.tvm-progress__control:disabled {
  opacity: 0.45;
}

.tvm-progress__control:focus {
  outline: none;
}

.tvm-progress__track {
  position: relative;
  display: block;
  height: 0.52rem;
  border-radius: var(--tvm-radius-pill);
  background: var(--player-track, color-mix(in srgb, #fff 22%, transparent));
  box-shadow: inset 0 0 0 0.06rem rgba(255, 255, 255, 0.1);
}

.tvm-progress__buffered,
.tvm-progress__played {
  position: absolute;
  inset: 0 auto 0 0;
  display: block;
  height: 100%;
  width: 100%;
  border-radius: inherit;
  pointer-events: none;
  transform-origin: left center;
  transition: transform 400ms linear;
}

.tvm-progress__marker,
.tvm-progress__legend-key {
  background: var(--marker-color);
}
.tvm-progress [data-marker='intro'] { --marker-color: #fdcb65; }
.tvm-progress [data-marker='recap'] { --marker-color: #c5a3ff; }
.tvm-progress [data-marker='credits'] { --marker-color: #71e1b2; }
.tvm-progress [data-marker='chapter'] { --marker-color: #fff; }
.tvm-progress__marker {
  position: absolute;
  inset-block: 0;
  min-width: 2px;
  border-radius: 2px;
  pointer-events: none;
}
.tvm-progress__marker[data-marker='chapter'] {
  inset-block: -3px;
  box-shadow: 0 0 0 1px #1119;
}
.tvm-progress__legend {
  grid-column: 2;
  display: flex;
  flex-wrap: wrap;
  gap: .25rem .85rem;
  margin: -.25rem 0 0;
  padding: 0;
  list-style: none;
  color: #fff;
  font-size: .75rem;
  text-shadow: 0 1px 4px #000;
  pointer-events: none;
}
.tvm-progress__legend li { display: inline-flex; align-items: center; gap: .3rem; }
.tvm-progress__legend .tvm-button.tvm-progress__chapter {
  width: 32px; min-width: 32px; min-height: 30px; padding: 0; border-radius: 6px; border: 0;
  background: rgb(0 0 0 / .45); color: #fff; font-size: inherit; pointer-events: auto;
}
.tvm-progress__chapter svg { width: 16px; height: 16px; }
.tvm-progress__chapter--next svg { transform: rotate(180deg); }
.tvm-progress__legend-key { width: .7rem; height: .2rem; border-radius: 2px; }
.tvm-progress__legend-key[data-marker='chapter'] { width: 2px; height: .65rem; }

.tvm-progress__control[data-scrubbing='true'] .tvm-progress__played { transition: none; }

.tvm-progress__buffered {
  background: color-mix(in srgb, #fff 34%, transparent);
}

.tvm-progress__played {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--player-fill, var(--tvm-mark)) 82%, #fff) 0%,
    var(--player-fill, var(--tvm-mark)) 100%
  );
  box-shadow: 0 0 0.9rem var(--player-fill-glow, var(--tvm-mark-glow));
}

.tvm-progress__knob {
  position: absolute;
  top: 50%;
  z-index: 1;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: #fff;
  box-shadow:
    0 0 0 0.18rem color-mix(in srgb, var(--player-fill, var(--tvm-mark)) 72%, transparent),
    0 0.28rem 0.8rem rgba(0, 0, 0, 0.48);
  transform: translate(-50%, -50%);
  pointer-events: none;
  transition: transform var(--tvm-motion-fast) var(--tvm-motion-ease);
}

.tvm-progress__control[data-focused='true'] .tvm-progress__knob,
.tvm-progress__control[data-scrubbing='true'] .tvm-progress__knob {
  transform: translate(-50%, -50%) scale(1.22);
  box-shadow:
    0 0 0 var(--tvm-focus-ring-width) var(--player-focus, var(--tvm-focus-ring-color)),
    0 0 0 calc(var(--tvm-focus-ring-width) + var(--tvm-focus-ring-offset))
      color-mix(in srgb, var(--player-fill, var(--tvm-mark)) 55%, transparent),
    0 0.35rem 1rem rgba(0, 0, 0, 0.5);
}

.tvm-progress__still {
  display: block;
  width: 15rem;
  aspect-ratio: 16 / 9;
  margin: 0.15rem 0 0.35rem;
  border-radius: 0.5rem;
  object-fit: cover;
}
.tvm-progress__bubble {
  position: absolute;
  bottom: calc(100% + 0.45rem);
  z-index: 2;
  padding: 0.28rem 0.62rem;
  border-radius: var(--tvm-radius-sm);
  background: color-mix(in srgb, var(--tvm-bg-elevated) 88%, transparent);
  box-shadow: var(--tvm-shadow-card);
  color: var(--tvm-text);
  font-size: var(--tvm-font-size-body);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
  line-height: 1;
  pointer-events: none;
  transform: translateX(-50%);
  white-space: nowrap;
}

.tvm-progress__live {
  justify-self: end;
  padding: 0.2rem 0.55rem;
  border-radius: var(--tvm-radius-pill);
  background: color-mix(in srgb, var(--tvm-danger) 28%, transparent);
  color: #fff;
  font-size: var(--tvm-font-size-caption);
  font-weight: 750;
  letter-spacing: 0.12em;
}

:root[data-motion='reduced'] .tvm-progress__track,
:root[data-motion='reduced'] .tvm-progress__buffered,
:root[data-motion='reduced'] .tvm-progress__played,
:root[data-motion='reduced'] .tvm-progress__knob,
:root[data-perf='on'] .tvm-progress__track,
:root[data-perf='on'] .tvm-progress__knob {
  transition: none;
}
`;

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** A speed/audio/quality row sitting under this point, even when the seek bar is painted above it. */
export function menuButtonAtPoint(nodes: readonly EventTarget[]): HTMLButtonElement | null {
  for (const node of nodes) {
    if (!(node instanceof Element)) continue;
    if (node.closest('[data-player-menu]') === null) continue;
    const button = node.closest('button');
    if (button instanceof HTMLButtonElement) return button;
  }
  return null;
}

export function formatPlayerTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const total = Math.floor(value);
  const seconds = String(total % 60).padStart(2, '0');
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}:${seconds}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`;
}

export function clampTime(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  if (!Number.isFinite(duration) || duration <= 0) return seconds;
  return Math.min(duration, seconds);
}

export function isSeekableDuration(duration: number): boolean {
  return Number.isFinite(duration) && duration > 0;
}

/** Map a pointer X on the track to an absolute media time. */
export function timeFromClientX(clientX: number, track: DOMRect, duration: number): number {
  if (!isSeekableDuration(duration) || track.width <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, (clientX - track.left) / track.width));
  return ratio * duration;
}

export function bufferedEndSeconds(
  buffered: number | TimeRanges | undefined,
  currentTime: number,
  duration: number,
): number {
  if (typeof buffered === 'number') {
    if (!Number.isFinite(buffered)) return Math.max(0, currentTime);
    if (buffered >= 0 && buffered <= 1 && duration > 1) return buffered * duration;
    return Math.max(0, buffered);
  }
  if (buffered === undefined || buffered.length === 0) return Math.max(0, currentTime);
  const ranges = buffered;
  for (let i = 0; i < ranges.length; i += 1) {
    if (currentTime >= ranges.start(i) && currentTime <= ranges.end(i)) {
      return ranges.end(i);
    }
  }
  let end = 0;
  for (let i = 0; i < ranges.length; i += 1) end = Math.max(end, ranges.end(i));
  return end;
}

function unwrapVideo(video: ProgressBarProps['video']): HTMLVideoElement | null {
  if (video === undefined || video === null) return null;
  if (video instanceof HTMLVideoElement) return video;
  return video.current;
}

function findPlayerVideo(root: HTMLElement | null): HTMLVideoElement | null {
  const scope = root?.closest('.player') ?? document;
  return scope.querySelector<HTMLVideoElement>('video.player__video, .player__video, video');
}

function readVideoClock(video: HTMLVideoElement): Clock {
  const time = Number.isFinite(video.currentTime) ? video.currentTime : 0;
  const duration = Number.isFinite(video.duration) ? video.duration : 0;
  return {
    time,
    duration,
    buffered: bufferedEndSeconds(video.buffered, time, duration),
  };
}

export function barNudgeSeconds(duration: number): number {
  if (!isSeekableDuration(duration)) return BAR_NUDGE_MIN_SECONDS;
  return Math.max(BAR_NUDGE_MIN_SECONDS, duration * BAR_NUDGE_RATIO);
}

export function nudgeTime(from: number, direction: -1 | 1, duration: number): number {
  return clampTime(from + direction * barNudgeSeconds(duration), duration);
}

/**
 * Apply an absolute seek. Callbacks win so PlayerRoot can own the engine.
 * Native mpv is never written through the empty html5 element — that paints black.
 */
export function applyAbsoluteSeek(
  seconds: number,
  options: {
    duration: number;
    onSeek?: (seconds: number) => void;
    video?: HTMLVideoElement | null;
    currentTime?: number;
    engine?: string;
  },
): number {
  const target = clampTime(seconds, options.duration);
  if (options.onSeek !== undefined) {
    options.onSeek(target);
    return target;
  }
  if (options.engine !== 'native' && options.video !== null && options.video !== undefined) {
    options.video.currentTime = target;
    return target;
  }
  return target;
}

/** Left/Right on the knob: relative skip, same 10s default as transport. */
export function applyRelativeSeek(
  deltaSeconds: number,
  options: {
    currentTime: number;
    duration: number;
    seekBy?: (deltaSeconds: number) => void;
    onSeek?: (seconds: number) => void;
    video?: HTMLVideoElement | null;
  },
): void {
  if (options.seekBy !== undefined) {
    options.seekBy(deltaSeconds);
    return;
  }
  if (options.onSeek !== undefined) {
    options.onSeek(clampTime(options.currentTime + deltaSeconds, options.duration));
    return;
  }
  if (options.video !== null && options.video !== undefined) {
    options.video.currentTime = clampTime(options.video.currentTime + deltaSeconds, options.video.duration);
    return;
  }
}

export function ProgressBar({
  currentTime,
  position,
  duration,
  buffered,
  video,
  videoRef,
  onSeek,
  seekTo,
  engine,
  live = false,
  segments,
  disabled = false,
  className,
}: ProgressBarProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);
  const pending = useRef<number | null>(null);
  const commitTimer = useRef<number | null>(null);
  const resetTimer = useRef<number | null>(null);
  const [clock, setClock] = useState<Clock>({ time: 0, duration: 0, buffered: 0 });
  const [scrub, setScrub] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const resolvedOnSeek = onSeek ?? seekTo;
  const resolvedEngine = engine;
  const resolvedLive = live;

  useEffect(() => {
    ensureStyles();
  }, []);

  useEffect(() => {
    const events = ['timeupdate', 'durationchange', 'progress', 'seeked', 'loadedmetadata'] as const;
    let node: HTMLVideoElement | null = null;

    const syncFromVideo = (): void => {
      const found = unwrapVideo(video ?? videoRef) ?? findPlayerVideo(rootRef.current);
      if (found !== node) {
        for (const event of events) node?.removeEventListener(event, syncFromVideo);
        node = found;
        for (const event of events) node?.addEventListener(event, syncFromVideo);
      }
      if (node === null) return;
      const next = readVideoClock(node);
      setClock((current) => current.time === next.time && current.duration === next.duration && current.buffered === next.buffered ? current : next);
    };

    syncFromVideo();
    return () => {
      for (const event of events) node?.removeEventListener(event, syncFromVideo);
    };
  }, [video, videoRef]);

  const time = currentTime ?? position ?? clock.time;
  // A session starts with duration=0 before metadata arrives. That is an
  // unknown film length, never proof that it is a live broadcast.
  const length = isSeekableDuration(duration ?? 0) ? duration! : clock.duration;
  const bufferEnd =
    buffered !== undefined ? bufferedEndSeconds(buffered, time, length) : clock.buffered + Math.max(0, time - clock.time);
  const display = scrub ?? time;
  const seekable = !disabled && !resolvedLive && isSeekableDuration(length);
  const playedRatio = seekable ? Math.min(1, Math.max(0, display / length)) : 0;
  const bufferedRatio = seekable ? Math.min(1, Math.max(0, bufferEnd / length)) : 0;
  const remaining = seekable ? Math.max(0, length - display) : 0;
  const bubbleTime = hover ?? display;

  const resolveVideo = useCallback(
    (): HTMLVideoElement | null => unwrapVideo(video ?? videoRef) ?? findPlayerVideo(rootRef.current),
    [video, videoRef],
  );
  const prefs = useExtraPrefs();
  const chaptersEnabled = seekable && uiExtraEnabled('chapters', prefs);
  const chapters = useChapterStarts(resolveVideo, chaptersEnabled);
  const visibleSegments = prefs.skipSegments === 'off' ? null : segments;
  const markers = useMemo(() => seekable
    ? timelineMarkers(length, visibleSegments, chaptersEnabled ? chapters : undefined) : [],
  [chapters, chaptersEnabled, length, seekable, visibleSegments]);
  const chapterStarts = markers.filter(({ kind }) => kind === 'chapter').map(({ start }) => start).sort((a, b) => a - b);
  const previousChapter = [0, ...chapterStarts].filter((start) => start < time - 2).at(-1);
  const nextChapter = chapterStarts.find((start) => start > time + 0.5);
  const markerKinds = new Set(markers.map(({ kind }) => kind));
  const legendId = useId();

  const seekAbsolute = useCallback(
    (seconds: number): number =>
      applyAbsoluteSeek(seconds, {
        duration: length,
        onSeek: resolvedOnSeek,
        video: resolveVideo(),
        currentTime: time,
        engine: resolvedEngine,
      }),
    [length, resolveVideo, resolvedEngine, resolvedOnSeek, time],
  );

  const clearCommitTimer = (): void => {
    if (commitTimer.current !== null) {
      window.clearTimeout(commitTimer.current);
      commitTimer.current = null;
    }
  };

  const commitPreview = useCallback(
    (seconds?: number): void => {
      clearCommitTimer();
      const target = seconds ?? pending.current;
      if (target === null || !isSeekableDuration(length)) return;
      pending.current = null;
      seekAbsolute(target);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => {
        resetTimer.current = null;
        setScrub(null);
      }, 180);
    },
    [length, seekAbsolute],
  );

  const previewTo = useCallback(
    (seconds: number, commitMs: number | null): void => {
      if (!isSeekableDuration(length)) return;
      const next = clampTime(seconds, length);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      pending.current = next;
      setScrub(next);
      setHover(next);
      clearCommitTimer();
      window.dispatchEvent(new CustomEvent('tvm:user-activity'));
      if (commitMs === null) return;
      commitTimer.current = window.setTimeout(() => commitPreview(next), commitMs);
    },
    [commitPreview, length],
  );

  useEffect(() => {
    return () => {
      clearCommitTimer();
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    };
  }, []);

  const pointToTime = useCallback(
    (clientX: number): number => {
      const track = trackRef.current?.getBoundingClientRect();
      if (track === undefined) return display;
      return timeFromClientX(clientX, track, length);
    },
    [display, length],
  );

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!seekable) return;
    if (event.pointerType !== 'mouse' && event.pointerType !== 'touch' && event.pointerType !== 'pen') {
      return;
    }
    const stack = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(event.clientX, event.clientY) : [];
    const menuButton = menuButtonAtPoint(stack);
    if (menuButton !== null && menuButton !== event.currentTarget) {
      event.preventDefault();
      event.stopPropagation();
      menuButton.click();
      return;
    }
    event.preventDefault();
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    previewTo(pointToTime(event.clientX), null);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (!seekable) return;
    const next = pointToTime(event.clientX);
    if (dragging.current) {
      previewTo(next, null);
      return;
    }
    if (event.pointerType === 'mouse') setHover(next);
  };

  const endPointer = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (dragging.current) {
      dragging.current = false;
      commitPreview(pointToTime(event.clientX));
    }
    setHover(null);
  };

  const focusKey = useScopedFocusKey(PROGRESS_FOCUS_ID);
  const { ref, focused } = useFocusable<object, HTMLButtonElement>({
    focusKey,
    focusable: seekable,
    onArrowPress: (direction) => {
      if (!seekable) return true;
      if (direction === 'left' || direction === 'right') {
        const from = pending.current ?? display;
        previewTo(nudgeTime(from, direction === 'left' ? -1 : 1, length), BAR_COMMIT_MS);
        return false;
      }
      commitPreview();
      return true;
    },
    onEnterPress: () => {
      commitPreview();
    },
    onFocus: () => {
      const node = ref.current;
      if (node !== null) revealFocused(node);
    },
    onBlur: () => {
      commitPreview();
    },
  });

  const bubbleLeft = `${(hover !== null && seekable ? hover / length : playedRatio) * 100}%`;
  const showBubble = focused || hover !== null || scrub !== null;
  const classes = ['tvm-progress', 'player-progress', className].filter(Boolean).join(' ');
  const activeMarker = seekable ? markerAtTime(markers, bubbleTime, length) : null;
  const bubbleLabel = activeMarker ? `${formatPlayerTime(bubbleTime)} · ${MARKER_LABELS[activeMarker]}` : formatPlayerTime(bubbleTime);

  return (
    <div ref={rootRef} className={classes} data-seek-track="true">
      <span className="tvm-progress__time tvm-progress__time--now">{formatPlayerTime(display)}</span>
      <button
        ref={ref}
        type="button"
        className="tvm-progress__control"
        tabIndex={-1}
        data-focus-id={PROGRESS_FOCUS_ID}
        data-focused={focused ? 'true' : undefined}
        data-scrubbing={dragging.current || scrub !== null ? 'true' : undefined}
        data-seek-arrows="scrub"
        disabled={!seekable}
        role="slider"
        aria-label="Playback position"
        aria-describedby={markers.length > 0 ? legendId : undefined}
        aria-valuemin={0}
        aria-valuemax={seekable ? Math.floor(length) : 0}
        aria-valuenow={Math.floor(display)}
        aria-valuetext={
          seekable
            ? `${formatPlayerTime(display)} of ${formatPlayerTime(length)}`
            : resolvedLive ? 'Live' : 'Duration loading'
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={() => {
          if (!dragging.current) setHover(null);
        }}
        onClick={(event) => {
          event.preventDefault();
          commitPreview();
        }}
      >
        <span className="tvm-progress__track" ref={trackRef}>
          <span className="tvm-progress__buffered" style={{ transform: `scaleX(${bufferedRatio})` }} />
          <span className="tvm-progress__played" style={{ transform: `scaleX(${playedRatio})` }} />
          {markers.map(({ kind, start, end }) => (
            <span key={`${kind}-${start}`} className="tvm-progress__marker" data-marker={kind} aria-hidden="true"
              style={{ left: `${start / length * 100}%`, width: `${(end - start) / length * 100}%` }} />
          ))}
          <span className="tvm-progress__knob" style={{ left: `${playedRatio * 100}%` }} />
          {showBubble && seekable && (
            <span className="tvm-progress__bubble" style={{ left: bubbleLeft }}>
              {(hover !== null || scrub !== null) && <SeekStill time={bubbleTime} />}
              {bubbleLabel}
            </span>
          )}
        </span>
      </button>
      {seekable ? (
        <span className="tvm-progress__time tvm-progress__time--end">
          {formatPlayerTime(length)}
          <span className="tvm-progress__remain">−{formatPlayerTime(remaining)}</span>
        </span>
      ) : (
        <span className="tvm-progress__live">{resolvedLive ? 'Live' : '—:—'}</span>
      )}
      {markers.length > 0 && (
        <ul className="tvm-progress__legend" id={legendId} aria-label="Timeline markers">
          {Array.from(markerKinds, (kind) => (
            <li key={kind}>
              <span className="tvm-progress__legend-key" data-marker={kind} aria-hidden="true" />{MARKER_LABELS[kind]}
              {kind === 'chapter' && <>
                <FocusButton id="player-chapter-previous" className="tvm-progress__chapter" variant="quiet"
                  ariaLabel="Previous chapter" title="Previous chapter"
                  disabled={previousChapter === undefined} onSelect={() => commitPreview(previousChapter)}><IconChevronLeft /></FocusButton>
                <FocusButton id="player-chapter-next" className="tvm-progress__chapter tvm-progress__chapter--next" variant="quiet"
                  ariaLabel="Next chapter" title="Next chapter"
                  disabled={nextChapter === undefined} onSelect={() => commitPreview(nextChapter)}><IconChevronLeft /></FocusButton>
              </>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default ProgressBar;
