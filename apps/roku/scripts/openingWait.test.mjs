// The one film file known to play on the owner's Roku Streaming Stick 4K (29 Nov 2026) sat at "Buffering 13%" for
// 37 to 47 seconds before it started. 1.6.3 to 1.6.8 stopped the player after 20 seconds, so no film could ever open.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = process.env.TVM_ROKU_SOURCE ?? fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(join(root, name), 'utf8');
const fn = (file, name, optional) => {
  const m = read(file).match(new RegExp(`^(?:function|sub) ${name}\\([^]*?^end (?:function|sub)`, 'm'));
  if (!m && optional) return '';
  assert.ok(m, name);
  return m[0];
};

test('a film gets two minutes to open, and a stream that has played gets forty seconds', { timeout: 120000 }, () => {
  const driver = `
sub emit(kind as String, extra as Object)
  m.gaveUp = true
end sub
sub saveProgress(force as Boolean)
end sub
sub showChrome()
end sub
function secondsUntilGivingUp(format as String, opened as Boolean, id as String) as Integer
  m.closing = false : m.gaveUp = false : m.opened = opened : m.bufferWaits = 0 : m.position = 0
  m.top = { mediaId: id, streamFormat: format, versionId: "a", versions: [{ id: "a" }, { id: "b" }], message: "" }
  m.video = { control: "play" } : m.buffer = { visible: true } : m.orbit = { status: "" }
  m.bufferTimer = { control: "start", duration: 20 }
  seconds = 0
  while m.video.control = "play" and seconds < 600
    seconds = seconds + m.bufferTimer.duration
    m.bufferTimer.control = "none"
    onBufferTimeout()
    if m.video.control = "play" and m.bufferTimer.control <> "start" then return -1
  end while
  return seconds
end function
sub main()
  print "WAITS"; secondsUntilGivingUp("mkv", false, "tt1"); secondsUntilGivingUp("mp4", false, "tt1"); secondsUntilGivingUp("mkv", true, "tt1"); secondsUntilGivingUp("hls", false, "live:bbc")
end sub
`;
  const dir = mkdtempSync(join(tmpdir(), 'roku-wait-'));
  try {
    const code = [fn('source/media.brs', 'asText'), fn('source/media.brs', 'aaGet'), fn('source/media.brs', 'playerMaxWaits', true),
      fn('components/PlayerScreen.brs', 'playerCanTryVersion'), fn('components/PlayerScreen.brs', 'playerTryFallback'), fn('components/PlayerScreen.brs', 'onBufferTimeout')].join('\n') + driver;
    writeFileSync(join(dir, 'main.brs'), code, 'utf8');
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx --yes brs@0.45.0 main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir })
      : spawnSync('npx', ['--yes', 'brs@0.45.0', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir });
    assert.ifError(r.error);
    const waits = (r.stdout.match(/WAITS([\s\d-]*)/)?.[1] ?? r.stdout + r.stderr).trim().split(/\s+/).map(Number);
    assert.deepEqual(waits, [140, 140, 40, 40], r.stdout + r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }

  assert.match(fn('components/PlayerScreen.brs', 'init'), /bufferTimer\.duration = 20/);
  assert.match(fn('components/PlayerScreen.brs', 'beginStream'), /m\.opened = false\s+m\.bufferWaits = 0/);
  assert.match(fn('components/PlayerScreen.brs', 'onState'), /state = "playing"[^]*?m\.opened = true/);
  assert.match(fn('components/PlayerQuality.brs', 'onBufferingStatus'), /percent > m\.lastBufferPercent[^]*?m\.bufferWaits = 0/);
});
