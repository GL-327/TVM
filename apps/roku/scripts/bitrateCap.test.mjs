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

test('Roku ranking caps bitrate, puts cached first and falls back on a 20 s stall', () => {
  const names = ['lcRokuBitrateCap', 'lcTooHeavy', 'lcVersionBefore'];
  const driver = `
function row(rate as Dynamic, h as Integer, cached as Boolean, grade as Integer) as Object
  return { languageMatch: true, look: 0, grade: grade, heavy: lcTooHeavy({ bitrateMbps: rate, height: h }), version: { bitrateMbps: rate, height: h, cached: cached, sizeBytes: 1 } }
end function
sub main()
  if lcRokuBitrateCap(2160) <> 80 or lcRokuBitrateCap(1080) <> 40 then print "FAIL cap" : return
  remux = row(110.0, 2160, true, 5)
  sane = row(25.0, 2160, true, 3)
  if not lcVersionBefore(sane, remux, false) then print "FAIL remux first" : return
  if lcVersionBefore(remux, sane, false) then print "FAIL remux wins" : return
  hd = row(12.0, 1080, true, 4)
  if lcTooHeavy({ bitrateMbps: 12.0, height: 1080 }) then print "FAIL heavy" : return
  if not lcTooHeavy({ bitrateMbps: 50.0, height: 1080 }) then print "FAIL light" : return
  cold = row(25.0, 2160, false, 3)
  if not lcVersionBefore(hd, cold, false) then print "FAIL cached" : return
  print "CAP_OK"
end sub
`;
  const dir = mkdtempSync(join(tmpdir(), 'roku-cap-'));
  try {
    writeFileSync(join(dir, 'main.brs'), names.map(n => fn('source/playbackCore.brs', n)).join('\n') + driver, 'utf8');
    const command = 'npx --yes brs@0.45.0 main.brs';
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command], { encoding: 'utf8', timeout: 110000, cwd: dir })
      : spawnSync('npx', ['--yes', 'brs@0.45.0', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir });
    assert.ifError(r.error);
    assert.match(r.stdout, /CAP_OK/, r.stdout + r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }

  const rank = read('source/playbackCore.brs');
  assert.match(rank, /row\.heavy = lcTooHeavy\(v\)/);
  assert.match(rank, /if not row\.heavy then light\.Push\(row\)/);
  const player = read('components/PlayerScreen.brs');
  assert.match(player, /bufferTimer\.duration = 20/);
  assert.match(fn('components/PlayerScreen.brs', 'onBufferTimeout'), /emit\("versionFailed"/);
  assert.match(read('components/PlayerQuality.brs'), /percent > m\.lastBufferPercent/);
});
