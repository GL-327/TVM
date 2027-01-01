const CHOOSE = 'tvm.mac.chooseProfile';

/** Kept on this Mac only, as Windows keeps it on the PC. On until somebody turns it off. */
export function chooseProfileOnLaunch(): boolean {
  try { return localStorage.getItem(CHOOSE) !== 'off'; } catch { return true; }
}

export function saveChooseProfileOnLaunch(on: boolean): void {
  try { localStorage.setItem(CHOOSE, on ? 'on' : 'off'); } catch { /* It asks again next time. */ }
}

/** The headings inside each of the Windows app's settings pages, and the rows under them in its order. */
const GROUPS: Readonly<Record<string, readonly (readonly [string, readonly string[]])[]>> = {
  account: [['Sign in and access', ['account', 'privacy', 'plan']], ['Services', ['streaming-services']]],
  playback: [['Quality', ['quality', 'skip-upscaled', 'audio-language']], ['Watching', []]],
  audio: [['Subtitles', ['subtitle-mode', 'subtitle-languages', 'subtitle-size', 'subtitle-color', 'subtitle-back', 'subtitle-preview']], ['Sound', []]],
  appearance: [['Picture', ['performance']], ['Look', ['theme', 'font', 'reduce-transparency', 'motion', 'accent', 'poster-titles']], ['Language', []]],
  home: [['Home', ['hero-previews', 'menu-sounds', 'spotlight-events']], ['Home rows', []]],
  extras: [
    ['Playback', ['extra-onlineSubtitles', 'extra-chapters', 'extra-seekPreviews', 'extra-versionPicker', 'extra-sleepTimer', 'extra-nightMode',
      'extra-pauseOnMinimize', 'extra-shortcutsOverlay', 'extra-franchiseIntros']],
    ['Details pages', ['extra-trailers', 'extra-trailerBackdrops', 'extra-collections', 'extra-ratings', 'extra-qualityBadges', 'extra-animeTitles',
      'extra-themeSongs', 'extra-spoilerBlur']],
    ['Home and activity', []],
  ],
  about: [['Version', ['about-version', 'whats-new', 'trailer']], ['This device', ['network', 'display', 'diagnostics']], ['Maintenance', []]],
};

/** A page's rows under those headings. Rows nobody listed go under the last one; a page without headings stays whole. */
export function macSettingsGroups<Row extends { id: string }>(category: string, rows: readonly Row[]): [string | undefined, Row[]][] {
  const groups = GROUPS[category];
  if (groups === undefined) return [[undefined, [...rows]]];
  const listed = new Set(groups.flatMap(([, ids]) => ids));
  return groups.map(([heading, ids], index): [string, Row[]] => [heading, [
    ...ids.flatMap((id) => rows.filter((row) => row.id === id)),
    ...(index === groups.length - 1 ? rows.filter((row) => !listed.has(row.id)) : []),
  ]]).filter(([, items]) => items.length > 0);
}
