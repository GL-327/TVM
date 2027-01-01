import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = process.env.TVM_ROKU_SOURCE ?? fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFileSync(join(root, file), 'utf8').replaceAll('\r', '');
const fn = (file, name) => {
  const m = read(file).match(new RegExp(`^(?:function|sub) ${name}\\([^]*?^end (?:function|sub)`, 'm'));
  assert.ok(m, `${file}: ${name}`);
  return m[0];
};

test('OK during an episode never lands on Next episode once the controls fade', () => {
  assert.doesNotMatch(fn('components/PlayerScreen.brs', 'hideChrome'), /m\.zone = "next"/);
});

test('the next episode starts fresh and keeps only the sleep timer', () => {
  const next = fn('components/TVMScene.brs', 'playNextFromPlayer');
  for (const reset of ['m.qualityResume = invalid', 'm.selectedQuality = 0', 'm.failedVersionIds = {}', 'm.versionRetryCount = 0']) assert.ok(next.includes(reset), reset);
  assert.match(fn('components/PlayerScreen.brs', 'emit'), /action\.sleep = \{ mode: m\.sleepMode, left: m\.sleepRemaining \}/);
  assert.match(fn('components/PlayerExtras.brs', 'startPlayerExtras'), /m\.top\.sleepCarry/);
  assert.match(fn('components/PlayerExtras.brs', 'showUpNextCard'), /if m\.sleepMode = "end" or/);
});

test('search keys stay up while typing and Back returns to the results', () => {
  assert.doesNotMatch(fn('components/SearchPanel.brs', 'onResults'), /m\.zone = "keys" then m\.zone = "top"/);
  assert.match(fn('components/SearchPanel.brs', 'layoutResults'), /m\.keys\.visible = typing or not hasResults/);
  assert.match(fn('components/TVMScene.brs', 'navigate'), /fromSearch[^]*navigate\("modal", "search", \{\}\)/);
});

test('a second show never keeps the first show\'s episodes, and Xtream sign-in reads its own reply', () => {
  assert.match(fn('components/DetailsPanel.brs', 'resetForItem'), /m\.top\.children = \[\]/);
  assert.doesNotMatch(read('components/TVMScene.brs'), /m\.liveSaveTask/);
});

test('episodes, Continue Watching, channels and Premium state on a Roku-like engine', { timeout: 120000 }, () => {
  const driver = `
sub check(ok as Boolean, name as String)
  if not ok then print "WRONG: "; name
end sub
function lcActiveProfileId(ctx as Object) as String
  return "main"
end function
function lcProgressMap(pid as String) as Object
  return { "tt1:1:3": { position: 300, duration: 3000, "updatedAt": 50 }, "tt1:1:2": { position: 200, duration: 3000, "updatedAt": 40 }, tt2: { position: 60, duration: 6000, "updatedAt": 90 }, tt3: { position: 60, duration: 6000, "updatedAt": 10 } }
end function
function lcGetWatchlist(pid as String) as Object
  return []
end function
function lcCatalogBundle() as Object
  return { all: [{ id: "tt1", title: "Show", kind: "series" }, { id: "tt3", title: "Old film", kind: "movie" }], rails: [] }
end function
function lcFetchMetaRaw(id as String, hint = "" as String) as Object
  return { id: id, name: "Found in search", type: "movie" }
end function
function lcLoadLiveState() as Object
  return { picks: ["c1", "c2"] }
end function
function lcLoadLiveChannels() as Object
  out = []
  for i = 1 to 20 : out.Push({ id: "c" + i.ToStr(), title: "Channel " + i.ToStr(), group: "News", logo: "" }) : end for
  return out
end function
function lcFreeChannels(ctx as Object) as Object
  return []
end function
function lcFilterItems(items as Object, ctx as Object) as Object
  return items
end function
function lcAccountsHttp(ctx as Object, path as String) as Object
  return { ok: false, status: m.httpStatus, json: invalid }
end function
sub main()
  many = [] : for i = 1 to 60 : many.Push({ id: "e" + i.ToStr() }) : end for
  check(itemsFromJson({ items: many }).Count() = 60, "all 60 episodes")

  cw = lcGetHome({}).continueWatching
  check(cw.Count() = 3, "one card per show")
  check(cw[0].id = "tt2" and cw[0].title = "Found in search", "newest first, found through Search")
  check(cw[1].id = "tt1", "episode card opens its show")
  check(Abs(cw[1].progress - 0.1) < 0.01, "progress of the latest episode")
  check(cw[2].id = "tt3", "oldest last")

  page = lcGetLiveCatalog({ query: { limit: "8", offset: "0" } })
  check(page.matched = 20 and page.total = 20, "every channel counted")
  check(page.picked = 2 and page.pickLimit = 48, "picked count")
  check(page.groups[0].name = "News", "group names")

  m.httpStatus = 0
  check(lcPremiumKeyInfo({ "accountToken": "x" }).source = "unreachable", "no answer is not off")
  m.httpStatus = 404
  check(lcPremiumKeyInfo({ "accountToken": "x" }).source = "none", "off is off")

  m.top = { children: [{ id: "a", season: 1, watched: true }, { id: "b", season: 1, watched: false }, { id: "c", season: 2, progress: 0.4, watched: false }] }
  m.episodes = [m.top.children[0]]
  check(detailsPlayEpisode().id = "c", "Resume plays the episode in progress")
  m.top.children[2].progress = 0
  check(detailsPlayEpisode().id = "b", "Play starts the first unwatched episode")
  print "VIEWER_DONE"
end sub
`;
  const code = [
    ...['asText', 'aaGet', 'aaArray', 'itemsFromJson'].map((n) => fn('source/media.brs', n)),
    ...['lcAaGet', 'lcAaText', 'lcAaInt', 'lcAaBool', 'lcMetaToItem', 'lcProgressRatio', 'lcAttachProgress', 'lcGetHome', 'lcGetLiveCatalog', 'lcPremiumKeyInfo'].map((n) => fn('source/localCore.brs', n)),
    ...['cardProgressFromItem', 'detailsPlayEpisode'].map((n) => fn('components/DetailsPanel.brs', n)),
    driver,
  ].join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'roku-view-'));
  try {
    writeFileSync(join(dir, 'main.brs'), code);
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx --yes brs-node@2.7.3 main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir })
      : spawnSync('npx', ['--yes', 'brs-node@2.7.3', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir });
    assert.ifError(r.error);
    assert.deepEqual(r.stdout.match(/WRONG:.*/g) ?? [], [], r.stdout);
    assert.match(r.stdout, /VIEWER_DONE/, r.stdout + r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
