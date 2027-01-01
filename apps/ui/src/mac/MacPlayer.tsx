import { useEffect, useMemo, useState } from 'react';
import { FocusButton } from '../components/FocusButton';
import { useVersions } from '../components/VersionSelect';
import { episodeHeading } from '../data/episodes';
import { fetchChildren } from '../data/media';
import { chooseVersion, chosenVersion, readPlaybackInfo } from '../data/playbackVersions';
import { sendNativePlayerCommand } from '../player/iosEngine';
import type { PlayerSession } from '../player/PlayerRoot';
import { screenTargetHeight } from '../player/quality';

function timeLeft(seconds: number): string {
  const total = Math.floor(seconds);
  const pad = (value: number): string => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60;
  return `${hours > 0 ? `${hours}:${pad(minutes)}` : minutes}:${pad(total % 60)} left`;
}

/** The top of the Windows player: what is on, which episode, and how long is left. */
export function MacNowPlaying({ session }: { session: PlayerSession }): React.JSX.Element {
  const { mediaId, season, episode, live } = session;
  const [episodeName, setEpisodeName] = useState('');
  useEffect(() => {
    setEpisodeName('');
    if (live || season === undefined || episode === undefined) return undefined;
    let gone = false;
    void fetchChildren(mediaId.replace(/^(tt\d+):\d+:\d+$/, '$1')).then((all) => {
      const found = all.find((item) => item.season === season && item.episode === episode);
      if (!gone && found !== undefined) setEpisodeName(episodeHeading(found));
    }).catch(() => undefined);
    return () => { gone = true; };
  }, [episode, live, mediaId, season]);
  const left = live ? 0 : session.duration - session.position;
  const facts = [
    season !== undefined && episode !== undefined && !live ? `S${season} · E${episode}` : '', episodeName, left >= 0.5 ? timeLeft(left) : '',
  ].filter((fact) => fact !== '');
  return <div className="mac-now">
    {live ? <span className="mac-now__live">LIVE</span> : <span className="mac-now__kicker">NOW PLAYING</span>}
    {session.title !== 'Loading' && <strong>{session.title}</strong>}
    {facts.length > 0 && <small>{facts.map((fact) => <span key={fact}>{fact}</span>)}</small>}
  </div>;
}

type MacKeys = Window & { __tvmMac?: { chapter: (way: 1 | -1) => void } };

/** Previous and Next chapter in the menu, when the film has chapters. */
export function MacChapters(): React.JSX.Element | null {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const hear = (raw: Event): void => {
      const data = (raw as CustomEvent<{ command?: string; chapters?: unknown[] }>).detail;
      if (data?.command === 'tracks') setCount(data.chapters?.length ?? 0);
    };
    window.addEventListener('tvm:native-player', hear);
    return () => window.removeEventListener('tvm:native-player', hear);
  }, []);
  if (count < 2) return null;
  return <>
    <FocusButton id="player-extra-chapter-previous" onSelect={() => (window as MacKeys).__tvmMac?.chapter(-1)}>Previous chapter</FocusButton>
    <FocusButton id="player-extra-chapter-next" onSelect={() => (window as MacKeys).__tvmMac?.chapter(1)}>Next chapter</FocusButton>
  </>;
}

/** What is playing, as Windows writes it: 4K, 1080p, with DV or HDR after it. */
export function qualityLabel(height: number, hdr: string | null | undefined): string {
  if (height <= 0) return 'Quality';
  const light = hdr ?? '';
  return `${height >= 2000 ? '4K' : `${height}p`}${/dolby|\bdv\b/i.test(light) ? ' DV' : /hdr|hlg|pq/i.test(light) ? ' HDR' : ''}`;
}

/** The Windows player's Quality menu: Auto, then each height this film or channel comes in. */
export function MacQuality({ session }: { session: PlayerSession }): React.JSX.Element | null {
  const identity = useMemo(() => ({ id: session.mediaId, season: session.season, episode: session.episode }),
    [session.episode, session.mediaId, session.season]);
  const versions = useVersions(identity, !session.live);
  const [channel, setChannel] = useState<number[]>([]);
  const [cap, setCap] = useState(0);
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState(0);

  // A channel's heights are read from its playlist by the app (TVMMacWeb.swift).
  useEffect(() => {
    setChannel([]); setCap(0); setOpen(false); setHeight(0);
    const hear = (raw: Event): void => {
      const data = (raw as CustomEvent<{ command?: string; heights?: number[]; videoHeight?: number }>).detail;
      if (data?.command === 'state' && typeof data.videoHeight === 'number' && data.videoHeight > 0) setHeight(data.videoHeight);
      if (data?.command === 'qualities' && Array.isArray(data.heights)) setChannel(data.heights);
    };
    window.addEventListener('tvm:native-player', hear);
    return () => window.removeEventListener('tvm:native-player', hear);
  }, [session.mediaId]);
  useEffect(() => { if (!session.controlsVisible) setOpen(false); }, [session.controlsVisible]);

  const heights = session.live ? channel : [...new Set(versions.flatMap((version) => version.height ? [version.height] : []))].sort((a, b) => b - a);
  const chosen = session.live ? cap : versions.find((version) => version.id === chosenVersion(identity))?.height ?? 0;
  if (heights.length < (session.live ? 2 : 1)) return null;
  // Auto never goes past what this screen can show.
  const best = heights.find((each) => each <= screenTargetHeight()) ?? heights[heights.length - 1]!;
  const hdr = session.live ? null : readPlaybackInfo(identity)?.version?.hdr;
  const pick = (wanted: number): void => {
    setOpen(false);
    if (session.live) {
      setCap(wanted);
      sendNativePlayerCommand('quality', { height: wanted });
      return;
    }
    // Versions come best first, so the first of a height is the one Core would choose at that height.
    chooseVersion(identity, wanted === 0 ? undefined : versions.find((version) => version.height === wanted)?.id);
    session.retry();
  };
  return <div className="player-speed" data-player-feature="quality">
    <FocusButton id="player-quality" className="player-speed__toggle" ariaLabel="Quality" ariaExpanded={open}
      onSelect={() => { session.showControls(); setOpen(!open); }}>{qualityLabel(height, hdr)}</FocusButton>
    {open && <div className="player-speed__menu" data-player-menu="quality" role="listbox" aria-label="Quality" data-wrap="y">
      <p className="player-speed__heading">Quality</p>
      <FocusButton id="player-quality-auto" className={`player-speed__option${chosen === 0 ? ' mac-picked' : ''}`} onSelect={() => pick(0)}>{`Auto (best: ${best}p)`}</FocusButton>
      {heights.map((each) => <FocusButton key={each} id={`player-quality-${each}`} className={`player-speed__option${chosen === each ? ' mac-picked' : ''}`}
        onSelect={() => pick(each)}>{each >= 2000 ? '4K' : `${each}p`}</FocusButton>)}
    </div>}
  </div>;
}
