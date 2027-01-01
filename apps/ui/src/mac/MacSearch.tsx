import { useEffect, useMemo, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { FocusButton } from '../components/FocusButton';
import { FocusField } from '../components/FocusField';
import { GlassSegmented } from '../components/GlassSegmented';
import { IconSearch } from '../components/Icons';
import { PosterCard } from '../components/PosterCard';
import { Ribbon } from '../components/Ribbon';
import { asTitle, currentProfileId, fetchHome, peekHome, searchLibrary, type MediaItem } from '../data/media';
import { openDetails } from '../data/openDetails';
import { filterItemsByAge } from '../data/parental';
import { effectiveProfileMaxAge, peekActiveProfile } from '../data/profiles';
import { clearRecentSearches, readRecentSearches, saveRecentSearch } from '../data/searchHistory';
import { requestFocus } from '../nav/focusEngine';
import { useFocusScope, useNavigate } from '../nav/ViewStackContext';

interface Found { query: string; items: MediaItem[] }

/** What was typed and found stays while a title is looked at, and is still there on the way back, as on Windows. */
let kept: { profile: string; query: string; found: Found | null; genre: string | null } = { profile: '', query: '', found: null, genre: null };

/** Windows' order: the title typed, then those starting with it, then those with it somewhere, then the rest. */
export function ranked(query: string, items: readonly MediaItem[]): MediaItem[] {
  const wanted = query.trim().toLowerCase();
  const rank = (item: MediaItem): number => {
    const title = item.title.toLowerCase();
    return title === wanted ? 0 : title.startsWith(wanted) ? 1 : title.includes(wanted) ? 2 : 3;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** The best match goes first only when it is the title typed, or starts with it, as on Windows. */
export function topResult(query: string, items: readonly MediaItem[]): MediaItem | undefined {
  const typed = query.trim().toLowerCase();
  if (typed === '') return undefined;
  return items.find((item) => item.title.toLowerCase() === typed) ?? items.find((item) => item.title.toLowerCase().startsWith(typed));
}

/** Home's titles by genre, the fullest first, each once: what Browse shows before anything is typed. */
export function genreShelves(items: readonly MediaItem[]): [string, MediaItem[]][] {
  const shelves = new Map<string, MediaItem[]>();
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id) || item.season !== undefined) continue;
    seen.add(item.id);
    for (const genre of item.genres ?? []) shelves.set(genre, [...(shelves.get(genre) ?? []), item]);
  }
  return [...shelves].filter(([, list]) => list.length >= 3).sort((a, b) => b[1].length - a[1].length);
}

/** The Windows app's search page: one large field, the best match, then films and series apart. */
export function MacSearch(): React.JSX.Element {
  const navigate = useNavigate();
  const scope = useFocusScope();
  const profile = currentProfileId();
  const [query, setQuery] = useState(() => (kept.profile === profile ? kept.query : ''));
  const [found, setFound] = useState<Found | null>(() => (kept.profile === profile ? kept.found : null));
  const [failed, setFailed] = useState(false);
  const [only, setOnly] = useState<'all' | 'movies' | 'series'>('all');
  const [attempt, setAttempt] = useState(0);
  const [genre, setGenre] = useState<string | null>(() => (kept.profile === profile ? kept.genre : null));
  const [recent, setRecent] = useState(() => readRecentSearches(profile));
  const [home, setHome] = useState(peekHome);
  const typed = query.trim();
  const allowed = (items: readonly MediaItem[]): MediaItem[] => filterItemsByAge([...items], effectiveProfileMaxAge(peekActiveProfile()));

  useEffect(() => { kept = { profile, query, found, genre }; }, [found, genre, profile, query]);
  useEffect(() => {
    if (home !== null) return undefined;
    let gone = false;
    void fetchHome().then((next) => { if (!gone) setHome(next); }).catch(() => undefined);
    return () => { gone = true; };
  }, [home]);
  useEffect(() => {
    if (typed.length < 2) { setFound(null); setFailed(false); return undefined; }
    if (found?.query === typed) return undefined;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      void searchLibrary(typed, request.signal).then((items) => {
        if (request.signal.aborted) return;
        setFailed(false);
        setFound({ query: typed, items: ranked(typed, allowed(items)) });
        setOnly('all');
      }).catch(() => { if (!request.signal.aborted) { setFound(null); setFailed(true); } });
    }, 220);
    return () => { window.clearTimeout(timer); request.abort(); };
    // `found` is read only to keep what is already here; it must not start a search again.
  }, [attempt, typed]);

  const shelves = useMemo(() => genreShelves(allowed((home?.rails ?? []).flatMap((rail) => rail.items ?? []))), [home]);
  const popular = useMemo(() => allowed(home?.rails?.find((rail) => rail.id !== 'continue' && (rail.items?.length ?? 0) > 5)?.items ?? []).slice(0, 12), [home]);
  const idle = found === null && !failed && typed.length < 2;
  const browsing = idle && genre !== null ? shelves.find(([name]) => name === genre)?.[1] : undefined;
  const items = (browsing ?? found?.items ?? []).filter((item) => only === 'all' || browsing !== undefined || (only === 'series') === (item.kind !== 'movie'));
  const best = browsing === undefined ? topResult(found?.query ?? '', items) : undefined;
  const groups = [
    ['Movies', items.filter((item) => item !== best && item.kind === 'movie')],
    ['Series', items.filter((item) => item !== best && item.kind !== 'movie')],
  ] as const;
  const open = (item: MediaItem): void => {
    if (typed !== '') saveRecentSearch(profile, typed);
    openDetails(navigate, asTitle(item));
  };
  const change = (value: string): void => { setQuery(value); setGenre(null); };
  const grid = (name: string, list: readonly MediaItem[]): React.JSX.Element => (
    <div className="poster-grid" aria-label={name}>
      {list.map((item, index) => <PosterCard key={item.id} title={asTitle(item)} prefix={`found-${name}`} index={index} onSelect={() => open(item)} />)}
    </div>
  );

  return <main className="page page--docked mac-search">
    <Ribbon active="search" />
    <div className="mac-search__field" onKeyDownCapture={(event) => {
      if (event.key !== 'Escape' || query === '') return;
      // Esc clears what is typed first; with nothing typed it is Back.
      event.preventDefault();
      event.stopPropagation();
      change('');
    }}>
      <IconSearch />
      <FocusField id="query" value={query} onChange={change} placeholder="Search films and series" ariaLabel="Search" />
      {query !== '' && <button type="button" aria-label="Clear" onClick={() => { change(''); requestFocus(`${scope}/query`); }}>×</button>}
    </div>
    {failed && <div className="mac-search__count" role="status"><p>Search is unavailable. Check your connection and try again.</p>
      <FocusButton id="search-again" onSelect={() => { setFailed(false); setAttempt((value) => value + 1); }}>Try again</FocusButton></div>}
    {found !== null && <p className="mac-search__count" role="status">{found.items.length === 0 ? `Nothing matched “${found.query}”. Try another title.` : `${found.items.length} ${found.items.length === 1 ? 'match' : 'matches'}`}</p>}
    {found !== null && found.items.length > 0 && <GlassSegmented idPrefix="search-filter" ariaLabel="Show" value={only} onChange={setOnly}
      options={[{ id: 'all', label: 'All' }, { id: 'movies', label: 'Movies' }, { id: 'series', label: 'Series' }]} />}
    {idle && genre === null && recent.length > 0 && <section>
      <h2 className="rail__title">Recent searches</h2>
      <div className="mac-search__recent" data-wrap="row">
        {recent.map((entry, index) => <FocusButton key={entry} id={`recent-${index}`} onSelect={() => change(entry)}>{entry}</FocusButton>)}
        <FocusButton id="recent-clear" variant="quiet" onSelect={() => { clearRecentSearches(profile); setRecent([]); }}>Clear</FocusButton>
      </div>
    </section>}
    {idle && genre === null && shelves.length > 0 && <section>
      <h2 className="rail__title">Browse</h2>
      <div className="mac-search__genres">
        {shelves.slice(0, 12).map(([name, list]) => <FocusButton key={name} id={`genre-${name}`} className="mac-search__best" ariaLabel={name}
          onSelect={() => { setGenre(name); requestFocus(`${scope}/genre-back`); }}>
          <Artwork title={asTitle(list[0]!)} kind="backdrop" /><span><strong>{name}</strong></span>
        </FocusButton>)}
      </div>
    </section>}
    {browsing !== undefined && <section className="mac-search__browse">
      <FocusButton id="genre-back" onSelect={() => { setGenre(null); requestFocus(`${scope}/genre-${genre}`); }}>‹ Browse</FocusButton>
      <h2 className="rail__title">{genre}</h2>
    </section>}
    {best !== undefined && <section>
      <h2 className="rail__title">Top Result</h2>
      <FocusButton id="top-result" className="mac-search__best" ariaLabel={best.title} onSelect={() => open(best)}>
        <Artwork title={asTitle(best)} kind="backdrop" eager />
        <span><strong>{best.title}</strong><small>{[best.kind === 'movie' ? 'Movie' : 'Series', best.year || ''].filter(Boolean).join(' · ')}</small></span>
      </FocusButton>
    </section>}
    {groups.map(([name, list]) => list.length > 0 && <section key={name}>
      <h2 className="rail__title">{name} · {list.length}</h2>
      {grid(name, list)}
    </section>)}
    {popular.length > 0 && ((idle && shelves.length === 0) || found?.items.length === 0) && <section>
      <h2 className="rail__title">{idle ? 'Popular now' : 'Popular now · try one of these'}</h2>
      {grid('Popular', popular)}
    </section>}
  </main>;
}
