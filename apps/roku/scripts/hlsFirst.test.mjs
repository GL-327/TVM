// A Roku sits at "Buffering 13%" while it opens a big MKV. The provider can send the same film as HLS, which this Roku
// opens in seconds, so an MKV starts as HLS and the original file is what the player falls back to.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = process.env.TVM_ROKU_SOURCE ?? fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(join(root, name), 'utf8');
const fn = (file, name) => {
  const m = read(file).match(new RegExp(`^(?:function|sub) ${name}\\([^]*?^end (?:function|sub)`, 'm'));
  assert.ok(m, `${file}: ${name}`);
  return m[0];
};
const run = code => {
  const dir = mkdtempSync(join(tmpdir(), 'roku-hls-'));
  try {
    writeFileSync(join(dir, 'main.brs'), code, 'utf8');
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx --yes brs@0.45.0 main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir })
      : spawnSync('npx', ['--yes', 'brs@0.45.0', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir });
    assert.ifError(r.error);
    return r.stdout + r.stderr;
  } finally { rmSync(dir, { recursive: true, force: true }); }
};

test('an MKV is offered as HLS only when the provider has the whole film, in the wanted language', { timeout: 120000 }, () => {
  const out = run([
    ...['lcAaGet', 'lcAaText', 'lcAaInt', 'lcAaBool', 'lcPremiumHls', 'lcHlsIsWhole'].map(n => fn('source/localCore.brs', n)),
    // The simulator has no Tokenize; Split gives the same parts for these addresses.
    ...['lcLanguage', 'lcResolveUrl'].map(n => fn('source/playbackCore.brs', n).replaceAll('.Tokenize(', '.Split(')),
    fn('source/media.brs', 'asText'),
    `
function lcUrlEncode(text as String) as String
  return text
end function
function lcPremiumRequest(cfg as Object, token as String, path as String, method = "GET" as String, body = "" as String, contentType = "" as String) as Object
  m.calls.Push(path)
  if m.api.DoesExist(path) then return m.api[path]
  return { ok: false, status: 403, json: { success: false, error: "PLAN_RESTRICTED_FEATURE", data: invalid } }
end function
function lcHttp(url as String, method = "GET" as String, body = "" as String, headers = {} as Object, timeoutMs = 15000 as Integer) as Object
  if m.web.DoesExist(url) then return { ok: true, status: 200, body: m.web[url], json: invalid }
  return { ok: false, status: 404, body: "", json: invalid }
end function
function reply(url as String, languages as Object) as Object
  audios = []
  for each l in languages
    audios.Push({ language: l, title: "" })
  end for
  return { ok: true, status: 200, json: { success: true, data: { hls_url: url, metadata: { audios: audios } } } }
end function
sub main()
  nl = Chr(10) : base = "/stream/createstream?type=torrent&id=42&file_id=8"
  m.calls = [] : m.api = {} : m.web = {} : cfg = { api: "https://api.test" }
  got = lcPremiumHls(cfg, "k", "42", "8", "eng") : print "RESTRICTED="; got; ";"
  m.api[base] = reply("https://hls.test/a/master.m3u8", ["eng"])
  m.web["https://hls.test/a/master.m3u8"] = "#EXTM3U" + nl + "#EXT-X-STREAM-INF:BANDWIDTH=9000000" + nl + "v/index.m3u8" + nl
  m.web["https://hls.test/a/v/index.m3u8"] = "#EXTM3U" + nl + "#EXTINF:6," + nl + "0.ts" + nl + "#EXT-X-ENDLIST" + nl
  got = lcPremiumHls(cfg, "k", "42", "8", "eng") : print "WHOLE="; got; ";"
  m.web["https://hls.test/a/v/index.m3u8"] = "#EXTM3U" + nl + "#EXTINF:6," + nl + "0.ts" + nl
  got = lcPremiumHls(cfg, "k", "42", "8", "eng") : print "GROWING="; got; ";"
  m.web.Delete("https://hls.test/a/v/index.m3u8")
  got = lcPremiumHls(cfg, "k", "42", "8", "eng") : print "MISSING="; got; ";"
  m.web["https://hls.test/en.m3u8"] = "#EXTM3U" + nl + "#EXT-X-PLAYLIST-TYPE:VOD" + nl + "#EXTINF:6," + nl + "0.ts" + nl
  m.web["https://hls.test/it.m3u8"] = m.web["https://hls.test/en.m3u8"]
  m.api[base] = reply("https://hls.test/it.m3u8", ["ita", "eng"])
  m.api[base + "&chosen_audio_index=1"] = reply("https://hls.test/en.m3u8", ["ita", "eng"])
  got = lcPremiumHls(cfg, "k", "42", "8", "eng") : print "ENGLISH="; got; ";"
  m.api.Delete(base + "&chosen_audio_index=1")
  got = lcPremiumHls(cfg, "k", "42", "8", "eng") : print "WRONGDUB="; got; ";"
  got = lcPremiumHls(cfg, "k", "42", "8", "") : print "ANY="; got; ";"
end sub
`].join('\n'));
  const got = Object.fromEntries([...out.matchAll(/([A-Z]+)=\s*([^;]*);/g)].map(m => [m[1], m[2].trim()]));
  assert.deepEqual(got, {
    RESTRICTED: '',
    WHOLE: 'https://hls.test/a/master.m3u8',
    GROWING: '',
    MISSING: '',
    ENGLISH: 'https://hls.test/en.m3u8',
    WRONGDUB: '',
    ANY: 'https://hls.test/it.m3u8',
  }, out);
});

test('when HLS will not play, the player opens the original file at the same place, once', { timeout: 120000 }, () => {
  const out = run([
    fn('source/media.brs', 'asText'), fn('source/media.brs', 'aaGet'), fn('source/media.brs', 'playerMaxWaits'),
    ...['playerTryFallback', 'playerCanTryVersion', 'onBufferTimeout'].map(n => fn('components/PlayerScreen.brs', n)),
    `
sub emit(kind as String, extra as Object)
  m.sent = kind
end sub
sub saveProgress(force as Boolean)
end sub
sub showChrome()
end sub
sub main()
  m.closing = false : m.opened = false : m.sent = "" : m.position = 0 : m.bufferWaits = 1
  m.video = { control: "play" } : m.buffer = { visible: true } : m.orbit = { status: "" } : m.bufferTimer = { control: "none" }
  m.top = { mediaId: "tt1", streamFormat: "hls", streamUrl: "https://hls.test/a.m3u8", fallbackUrl: "https://cdn.test/a.mkv", fallbackFormat: "mkv", startAt: 900.0, versionId: "a", versions: [{ id: "a" }, { id: "b" }], message: "" }
  onBufferTimeout()
  print "FIRST="; m.top.streamUrl; " "; m.top.streamFormat; " "; m.top.startAt; " sent:"; m.sent; ";"
  m.position = 1200.0
  m.top.fallbackUrl = "https://cdn.test/a.mkv" : playerTryFallback()
  print "PLACE="; m.top.startAt; ";"
  m.position = 0 : m.bufferWaits = 6
  onBufferTimeout()
  print "THEN="; m.sent; ";"
end sub
`].join('\n'));
  const got = Object.fromEntries([...out.matchAll(/([A-Z]+)=\s*([^;]*);/g)].map(m => [m[1], m[2].trim().replace(/\s+/g, ' ')]));
  assert.deepEqual(got, { FIRST: 'https://cdn.test/a.mkv mkv 900 sent:', PLACE: '1200', THEN: 'versionFailed' }, out);

  assert.match(fn('components/PlayerScreen.brs', 'onState'), /state = "error"[^]*?if playerTryFallback\(\) then return\s+if playerCanTryVersion\(\)/);
  assert.match(fn('components/PlayerScreen.brs', 'onState'), /not playerFinishIsReal[^]*?if playerTryFallback\(\) then return\s+if playerCanTryVersion\(\)/);
});

test('the original file reaches the player before the stream address starts it', () => {
  const xml = read('components/PlayerScreen.xml');
  assert.match(xml, /id="fallbackUrl" type="string"/);
  assert.match(xml, /id="fallbackFormat" type="string"/);
  assert.match(fn('components/TVMScene.brs', 'showPlayer'), /panel\.fallbackUrl = [^]*?panel\.streamUrl = /);
  assert.match(fn('components/TVMScene.brs', 'onPlayDone'), /"fallbackUrl": /);
  assert.match(fn('source/localCore.brs', 'lcPlayback'), /lcPremiumHls\([^]*?"fallbackUrl": /);
});
