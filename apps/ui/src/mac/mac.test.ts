import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MediaItem } from '../data/media';
import { hoursAndMinutes, inMacApp } from './macApp';
import { macSettingsGroups } from './macPrefs';
import { qualityLabel } from './MacPlayer';
import { genreShelves, ranked, topResult } from './MacSearch';
import { nearestVertical } from './MacShell';

const item = (id: string, title: string, more: Partial<MediaItem> = {}): MediaItem =>
  ({ id, title, kind: 'movie', synopsis: '', poster: '', backdrop: '', genres: [], playable: true, hue: 1, ...more }) as MediaItem;
const box = (left: number, top: number, width = 100, height = 50) => ({ left, top, right: left + width, bottom: top + height });

describe('the Mac app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is only ever on where its own shell says so', () => {
    expect(inMacApp()).toBe(false);
    vi.stubGlobal('window', { tvmMacApp: true });
    expect(inMacApp()).toBe(true);
  });

  it('goes to the row below, nearest sideways first', () => {
    const boxes = [box(0, 100), box(120, 100), box(240, 100), box(120, 300)];
    expect(nearestVertical(box(130, 20), boxes, 'down')).toBe(1);
    expect(nearestVertical(box(400, 20), boxes, 'down')).toBe(2);
    expect(nearestVertical(box(0, 200), boxes, 'up')).toBe(0);
    expect(nearestVertical(box(0, 400), [], 'up')).toBe(-1);
  });

  it('puts a best match first only when it is what was typed', () => {
    const items = [item('tt1', 'El Camino'), item('tt2', 'Breaking Bad: The Movie'), item('tt3', 'Breaking Bad', { kind: 'series' })];
    expect(topResult('breaking bad', items)?.id).toBe('tt3');
    expect(topResult('breaking', items)?.id).toBe('tt2');
    expect(topResult('heisenberg', items)).toBeUndefined();
    expect(topResult(' ', items)).toBeUndefined();
  });

  it('sorts what it found as Windows does, and keeps the rest in order', () => {
    const items = ['Not it', 'The Dune Tapes', 'Dune: Part Two', 'Dune', 'Also not'].map((title, index) => item(`tt${index}`, title));
    expect(ranked(' dune ', items).map(({ title }) => title)).toEqual(['Dune', 'Dune: Part Two', 'The Dune Tapes', 'Not it', 'Also not']);
  });

  it('browses genres with enough in them, each title once', () => {
    const items = ['a', 'b', 'c', 'c'].map((id) => item(id, id, { genres: ['Drama'] })).concat(item('d', 'd', { genres: ['War'] }));
    expect(genreShelves(items).map(([name, list]) => [name, list.length])).toEqual([['Drama', 3]]);
  });

  it('writes lengths and quality as Windows does', () => {
    expect([hoursAndMinutes('155 min'), hoursAndMinutes('45 min'), hoursAndMinutes('S1 E2')]).toEqual(['2h 35m', '45m', 'S1 E2']);
    expect([qualityLabel(2160, 'dv'), qualityLabel(1080, 'hdr10'), qualityLabel(720, null), qualityLabel(0, null)]).toEqual(['4K DV', '1080p HDR', '720p', 'Quality']);
  });

  it('keeps every settings row, whatever the headings name', () => {
    const rows = [{ id: 'theme' }, { id: 'performance' }, { id: 'something-new' }, { id: 'language' }];
    const groups = macSettingsGroups('appearance', rows);
    expect(groups.map(([heading]) => heading)).toEqual(['Picture', 'Look', 'Language']);
    expect(groups.flatMap(([, list]) => list).map(({ id }) => id).sort()).toEqual(rows.map(({ id }) => id).sort());
    expect(macSettingsGroups('downloads', rows)).toEqual([[undefined, rows]]);
  });
});
