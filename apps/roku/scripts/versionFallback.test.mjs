import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(join(root, name), 'utf8');
const fn = (file, name) => {
  const m = read(file).match(new RegExp(`^(?:function|sub) ${name}\\([^]*?^end (?:function|sub)`, 'm'));
  assert.ok(m, name);
  return m[0];
};

test('a stall or early finish tries another version and never the next episode', () => {
  const driver = `
sub main()
  if playerFinishIsReal(3, 2700) then print "FAIL early finish" : return
  if playerFinishIsReal(0, 0) then print "FAIL no position" : return
  if not playerFinishIsReal(2650, 2700) then print "FAIL real end" : return
  versions = [{ id: "a", height: 2160 }, { id: "b", height: 1080 }]
  failed = { a: true }
  if pickNextFallbackVersion(versions, failed) <> "b" then print "FAIL next version" : return
  failed.b = true
  if pickNextFallbackVersion(versions, failed) <> "" then print "FAIL exhausted" : return
  mixed = [{ id: "mkv4k", height: 2160, container: "mkv" }, { id: "mp4k", height: 2160, container: "mp4" }, { id: "hot", height: 1080, container: "mkv", cached: true }]
  if pickNextFallbackVersion(mixed, {}) <> "hot" then print "FAIL cached first" : return
  if pickNextFallbackVersion(mixed, { hot: true }) <> "mp4k" then print "FAIL mp4 before mkv" : return
  if pickNextFallbackVersion(mixed, { hot: true, mp4k: true }) <> "mkv4k" then print "FAIL last one" : return
  same = [{ id: "aa:3", height: 2160 }, { id: "bb:auto", height: 2160 }]
  if pickNextFallbackVersion(same, { "aa:3": true }) <> "bb:auto" then print "FAIL never the same id" : return
  print "FALLBACK_OK"
end sub
`;
  const dir = mkdtempSync(join(tmpdir(), 'roku-fb-'));
  try {
    const code = [fn('source/media.brs', 'asText'), fn('source/media.brs', 'aaGet'), fn('source/media.brs', 'playerFinishIsReal'), fn('components/TVMScene.brs', 'pickNextFallbackVersion')].join('\n') + driver;
    writeFileSync(join(dir, 'main.brs'), code, 'utf8');
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx --yes brs@0.45.0 main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir })
      : spawnSync('npx', ['--yes', 'brs@0.45.0', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir });
    assert.ifError(r.error);
    assert.match(r.stdout, /FALLBACK_OK/, r.stdout + r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }

  const player = read('components/PlayerScreen.brs');
  const state = fn('components/PlayerScreen.brs', 'onState');
  assert.match(state, /if not playerFinishIsReal\(m\.position, m\.duration\)[^]*?emit\("versionFailed"[^]*?return\s+end if\s+if m\.sleepMode/);
  assert.doesNotMatch(fn('components/PlayerScreen.brs', 'onBufferTimeout'), /doNext|"next"/);
  assert.match(player, /function playerCanTryVersion/);
  const scene = fn('components/TVMScene.brs', 'onPlayerAction');
  assert.match(scene, /Every version failed[^]*?navigate\("modal", "notice"[^]*?return\s+end if\s+if kind = "version"/);
});

test('a chosen version is requested by id and a different one is never played in its place', () => {
  const core = read('source/localCore.brs');
  assert.match(core, /requested <> ""[^]*?reason: "version-unavailable"/);
  assert.match(core, /"requestedVersionId": requested/);
  const post = fn('components/TVMScene.brs', 'postPlayback');
  assert.match(post, /reqItem\.versionId = m\.selectedVersionId\s+m\.requestedVersionId = m\.selectedVersionId/);
  const done = fn('components/TVMScene.brs', 'onPlayDone');
  assert.match(done, /gotId <> asked[^]*?tryNextVersion\(asked/);
  assert.match(done, /version-unavailable/);
  const next = fn('components/TVMScene.brs', 'tryNextVersion');
  assert.match(next, /m\.failedVersionIds\[failedId\] = true[^]*?pickNextFallbackVersion[^]*?postPlayback\(m\.playItem\)/);
  assert.match(fn('components/TVMScene.brs', 'onPlayerAction'), /tryNextVersion\(failedId/);
  assert.match(read('source/playbackCore.brs'), /function lcContainerRank/);
});
