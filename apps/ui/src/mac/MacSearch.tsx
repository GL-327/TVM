import { useEffect, useMemo, useRef, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { FocusButton } from '../components/FocusButton';
import { IconSearch } from '../components/Icons';
import { PosterCard } from '../components/PosterCard';
import { Ribbon } from '../components/Ribbon';
import { asTitle, searchLibrary, type MediaItem } from '../data/media';
import { openDetails } from '../data/openDetails';
import { filterItemsByAge } from '../data/parental';
import { effectiveProfileMaxAge, peekActiveProfile } from '../data/profiles';
import { clearRecentSearches, readRecentSearches, saveRecentSearch } from '../data/searchHistory';
import { currentProfileId } from '../data/media';
import { useNavigate } from '../nav/ViewStackContext';

/** The best match goes first only when it is the title typed, or starts with it, as on Windows. */
export function topResult(query: string, items: readonly MediaItem[]): MediaItem | undefined {
  const typed = query.trim().toLowerCase();
  const first = items.find((item) => item.title.toLowerCase() === typed) ?? items[0];
  return typed !== '' && first?.title.toLowerCase().startsWith(typed) ? first : undefined;
}

/** The Windows app's search page: one large field, the best match, then films and series apart. */
export function MacSearch(): React.JSX.Element {
  const navigate = useNavigate();
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; items: MediaItem[] } | null>(null);
  const [recent, setRecent] = useState(() => readRecentSearches(currentProfileId()));
  const typed = query.trim();

  useEffect(() => { field.current?.focus(); }, []);
  useEffect(() => {
    if (typed.length < 2) { setFound(null); return undefined; }
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      void searchLibrary(typed, request.signal).then((items) => {
        if (request.signal.aborted) return;
        setFound({ query: typed, items: filterItemsByAge(items, effectiveProfileMaxAge(peekActiveProfile())) });
      }).catch(() => undefined);
    }, 220);
    return () => { window.clearTimeout(timer); request.abort(); };
  }, [typed]);

  const items = found?.items ?? [];
  const best = topResult(found?.query ?? '', items);
  const shelves = useMemo(() => [
    ['Movies', items.filter((item) => item !== best && item.kind === 'movie')],
    ['Series', items.filter((item) => item !== best && item.kind !== 'movie')],
  ] as const, [best, items]);
  const open = (item: MediaItem): void => {
    saveRecentSearch(currentProfileId(), typed);
    openDetails(navigate, asTitle(item));
  };

  return <main className="page page--docked mac-search">
    <Ribbon active="search" />
    <label className="mac-search__field">
      <IconSearch />
      <input ref={field} value={query} placeholder="Search films and series" aria-label="Search" spellCheck={false} autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.stopPropagation();
          if (query === '') navigate.pop(); else setQuery('');
        }} />
      {query !== '' && <button type="button" aria-label="Clear" onClick={() => { setQuery(''); field.current?.focus(); }}>×</button>}
    </label>
    {found !== null && <p className="mac-search__count" role="status">{items.length === 0 ? `Nothing found for “${found.query}”.` : `${items.length} ${items.length === 1 ? 'match' : 'matches'}`}</p>}
    {found === null && recent.length > 0 && <section>
      <h2 className="rail__title">Recent searches</h2>
      <div className="mac-search__recent" data-wrap="row">
        {recent.map((entry, index) => <FocusButton key={entry} id={`recent-${index}`} onSelect={() => setQuery(entry)}>{entry}</FocusButton>)}
        <FocusButton id="recent-clear" variant="quiet" onSelect={() => { clearRecentSearches(currentProfileId()); setRecent([]); }}>Clear</FocusButton>
      </div>
    </section>}
    {best !== undefined && <section>
      <h2 className="rail__title">Top Result</h2>
      <FocusButton id="top-result" className="mac-search__best" ariaLabel={best.title} onSelect={() => open(best)}>
        <Artwork title={asTitle(best)} kind="backdrop" eager />
        <span><strong>{best.title}</strong><small>{[best.kind === 'movie' ? 'Movie' : 'Series', best.year || ''].filter(Boolean).join(' · ')}</small></span>
      </FocusButton>
    </section>}
    {shelves.map(([name, list]) => list.length > 0 && <section key={name}>
      <h2 className="rail__title">{name} · {list.length}</h2>
      <div className="poster-grid" data-wrap="grid" aria-label={name}>
        {list.map((item, index) => <PosterCard key={item.id} title={asTitle(item)} prefix={`found-${name}`} index={index} onSelect={() => open(item)} />)}
      </div>
    </section>)}
  </main>;
}
