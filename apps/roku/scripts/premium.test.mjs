import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => readFileSync(join(root, name), 'utf8');
const functions = (file, names) => names.map(name => {
  const match = read(file).match(new RegExp(`^(?:function|sub) ${name}\\([^]*?^end (?:function|sub)`, 'm'));
  assert.ok(match, `${file}: ${name}`);
  return match[0];
}).join('\n');

test('PremiumScreen is status-only with no own-key UI and no Real-Debrid copy', () => {
  assert.ok(existsSync(join(root, 'components/PremiumScreen.xml')));
  assert.ok(existsSync(join(root, 'components/PremiumScreen.brs')));
  assert.ok(!existsSync(join(root, 'components/RealDebridScreen.xml')));
  assert.ok(!existsSync(join(root, 'components/RealDebridScreen.brs')));

  const screenBrs = read('components/PremiumScreen.brs');
  const screenXml = read('components/PremiumScreen.xml');
  const sceneBrs = read('components/TVMScene.brs');
  const profileBrs = read('components/ProfileScreen.brs');

  assert.match(screenXml, /component name="PremiumScreen"/);
  assert.match(screenXml, /text="TVM Premium"/);
  assert.match(screenBrs, /TVM Premium is on/);
  assert.match(screenBrs, /TVM Premium is off for this account\./);
  assert.match(screenBrs, /Your TVM Premium key isn't working\./);
  assert.match(screenBrs, /TVM Premium has run out\./);
  assert.match(screenBrs, /TVM Premium is busy\. Try again in a minute\./);
  assert.match(screenBrs, /Can't reach TVM to set up TVM Premium\./);

  // No own-key entry, save, disconnect, or expiry date/plan anywhere
  assert.doesNotMatch(screenXml, /id="paste"|id="overrideBtn"|id="removeBtn"/);
  assert.doesNotMatch(screenBrs, /active until|Paste token|Enter key|Use my own key|Remove my key|Disconnect/i);
  assert.doesNotMatch(profileBrs, /active until/i);
  assert.doesNotMatch(sceneBrs, /savePremiumKey|showPremiumKeyboard|premiumOwnKey/);

  for (const file of [
    'components/PlansScreen.brs',
    'components/PlansScreen.xml',
    'components/ProfileScreen.brs',
    'components/ProfileScreen.xml',
    'components/SettingsScreen.brs',
    'components/YouMenu.brs',
    'components/TVMScene.brs',
    'source/media.brs',
    'source/data/access.json',
  ]) {
    assert.doesNotMatch(read(file), /real-?debrid/i, `${file} must not mention Real-Debrid`);
  }
});

test('TVM Premium status-only on/off/error, 410 write routes, config cache, and library calls run in brs', { timeout: 120000 }, () => {
  const parent = realpathSync(join(root, 'scripts'));
  const directory = mkdtempSync(join(parent, '.premium-test-'));
  try {
    const driver = `
sub Main()
  m.reg = {}
  m.tmp = {}
  m.httpLog = []
  m.nowIso = "2026-11-29T20:00:00Z"
  m.mockAccounts = {}
  m.mockHttp = {}

  ' 1. Write routes return 410 Gone
  expect(lcRoute({ path: "/api/premium/key", method: "POST", query: {}, body: {} }).status = 410, "POST /api/premium/key returns 410")
  expect(lcRoute({ path: "/api/premium/key", method: "PUT", query: {}, body: {} }).status = 410, "PUT /api/premium/key returns 410")
  expect(lcRoute({ path: "/api/premium/token", method: "POST", query: {}, body: {} }).status = 410, "POST /api/premium/token returns 410")
  expect(lcRoute({ path: "/api/premium/token", method: "PUT", query: {}, body: {} }).status = 410, "PUT /api/premium/token returns 410")

  ' 2. Never-fetched config -> config-unavailable
  m.mockAccounts["GET /v1/config"] = { ok: false, status: 503, json: invalid }
  m.mockAccounts["GET /v1/me/premium-key"] = { ok: true, status: 200, json: { token: "key-123" } }
  ctx = { accountToken: "sess-1", body: {} }
  expect(lcPremiumConfig(ctx) = invalid, "no config when /v1/config fails and registry empty")
  st0 = lcGetPremiumStatus(ctx)
  expect(st0.error = "config-unavailable", "status reports config-unavailable")
  expect(premiumStatusMessage(st0) = "Can't reach TVM to set up TVM Premium.", "screen message for config-unavailable")
  expect(playbackNotice("config-unavailable") = "Can't reach TVM to set up TVM Premium.", "config-unavailable notice")

  ' 3. /v1/config caches premium block in registry and survives tmp wipe + offline
  m.mockAccounts["GET /v1/config"] = {
    ok: true, status: 200, json: {
      premium: {
        api: "https://api.premium.test/v1/api/"
        torrentio: "testprov"
        linkHosts: ["premium.test", "cdn.premium.test"]
      }
    }
  }
  cfg = lcPremiumConfig(ctx)
  expect(cfg <> invalid and cfg.api = "https://api.premium.test/v1/api", "api normalized without trailing slash")
  expect(cfg.torrentio = "testprov", "torrentio config key loaded")
  expect(m.reg.DoesExist("premiumConfig"), "premium config persisted to registry")
  m.tmp = {}
  m.mockAccounts["GET /v1/config"] = { ok: false, status: 503, json: invalid }
  cfgCached = lcPremiumConfig(ctx)
  expect(cfgCached <> invalid and cfgCached.api = "https://api.premium.test/v1/api", "falls back to registry cache when offline")

  ' 4. Resolved link host suffix checks
  expect(lcIsResolvedPremiumLink("https://cdn.premium.test/dl/file.mkv", cfg.linkHosts), "exact linkHost matches")
  expect(lcIsResolvedPremiumLink("https://eu1.cdn.premium.test/dl/file.mp4?x=1", cfg.linkHosts), "subdomain linkHost matches")
  expect(not lcIsResolvedPremiumLink("https://evil-cdn.premium.test.other/a.mp4", cfg.linkHosts), "non-suffix host rejected")
  expect(not lcIsResolvedPremiumLink("https://notcdn.example.test/a.mp4", cfg.linkHosts), "unrelated host rejected")

  ' 5. Status ON (key returned + valid /user/me), never exposes date/plan/expiry
  m.mockHttp["GET https://api.premium.test/v1/api/user/me"] = {
    ok: true, status: 200, json: {
      success: true, data: { email: "u@example.test", plan: 2, premium_expires_at: "2027-01-12T00:00:00Z", is_subscribed: true }
    }
  }
  stOn = lcGetPremiumStatus(ctx)
  expect(stOn.configured and stOn.active and stOn.error = "", "valid key is active")
  expect(not stOn.DoesExist("expiresAt") and not stOn.DoesExist("plan"), "status omits plan and expiry")
  expect(premiumStatusMessage(stOn) = "TVM Premium is on", "on status renders TVM Premium is on")

  ' 6. Status OFF (service returns null token)
  m.mockAccounts["GET /v1/me/premium-key"] = { ok: true, status: 200, json: { token: invalid } }
  stOff = lcGetPremiumStatus(ctx)
  expect(not stOff.configured and not stOff.active and stOff.error = "", "null token is off without error")
  expect(premiumStatusMessage(stOff) = "TVM Premium is off for this account.", "off status renders TVM Premium is off for this account.")
  expect(playbackNotice("not-configured") = "TVM Premium is off for this account.", "not-configured notice")

  ' 7. Status ERROR states
  m.mockAccounts["GET /v1/me/premium-key"] = { ok: true, status: 200, json: { token: "key-123" } }
  m.mockHttp["GET https://api.premium.test/v1/api/user/me"] = {
    ok: true, status: 200, json: {
      success: true, data: { email: "u@example.test", plan: 0, premium_expires_at: "2027-01-12T00:00:00Z", is_subscribed: false }
    }
  }
  stPlan0 = lcGetPremiumStatus(ctx)
  expect(stPlan0.error = "expired" and premiumStatusMessage(stPlan0) = "TVM Premium has run out.", "plan 0 maps to expired")

  m.mockHttp["GET https://api.premium.test/v1/api/user/me"] = {
    ok: true, status: 200, json: {
      success: true, data: { email: "u@example.test", plan: 1, premium_expires_at: "2025-01-12T00:00:00Z", is_subscribed: false }
    }
  }
  stExp = lcGetPremiumStatus(ctx)
  expect(stExp.error = "expired" and premiumStatusMessage(stExp) = "TVM Premium has run out.", "past expiry maps to expired")

  m.mockHttp["GET https://api.premium.test/v1/api/user/me"] = {
    ok: false, status: 401, json: { success: false, error: "BAD_TOKEN" }
  }
  stAuth = lcGetPremiumStatus(ctx)
  expect(stAuth.error = "needs-auth" and premiumStatusMessage(stAuth) = "Your TVM Premium key isn't working.", "401/BAD_TOKEN maps to needs-auth")

  m.mockHttp["GET https://api.premium.test/v1/api/user/me"] = {
    ok: false, status: 429, retryAfter: "60", json: { success: false, error: "RATE_LIMIT" }
  }
  stRate = lcGetPremiumStatus(ctx)
  expect(stRate.error = "rate-limited" and premiumStatusMessage(stRate) = "TVM Premium is busy. Try again in a minute.", "429 maps to rate-limited")

  m.mockHttp["GET https://api.premium.test/v1/api/user/me"] = {
    ok: false, status: 0, json: invalid
  }
  stNet = lcGetPremiumStatus(ctx)
  expect(stNet.error = "unreachable" and premiumStatusMessage(stNet) = "Could not reach TVM Premium right now.", "network failure maps to unreachable")

  ' 8. Library list + resolve existing torrent without createtorrent
  h1 = "0123456789abcdef0123456789abcdef01234567"
  m.mockHttp["GET https://api.premium.test/v1/api/torrents/mylist?limit=1000"] = {
    ok: true, status: 200, json: {
      success: true, data: [{
        id: 42, hash: h1, name: "Movie", size: 2000000, download_finished: true, progress: 1,
        files: [
          { id: 7, name: "Movie/sample.txt", short_name: "sample.txt", size: 100 }
          { id: 8, name: "Movie/movie.mkv", short_name: "movie.mkv", size: 1999900 }
        ]
      }]
    }
  }
  m.mockHttp["GET https://api.premium.test/v1/api/torrents/requestdl?token=key-123&torrent_id=42&file_id=8"] = {
    ok: true, status: 200, json: { success: true, data: "https://cdn.premium.test/stream/42/8/movie.mkv" }
  }
  lib = lcPremiumListLibrary(cfg, "key-123")
  expect(lib.Count() = 1, "mylist returns library torrents")
  dl1 = lcResolveMagnetViaPremium(cfg, "key-123", h1, invalid, lib)
  expect(dl1 <> invalid and dl1.download = "https://cdn.premium.test/stream/42/8/movie.mkv" and dl1.mimeType = "video/x-matroska", "existing library torrent resolves via requestdl")

  ' 9. New magnet -> createtorrent -> mylist?id -> requestdl
  h2 = "fedcba9876543210fedcba9876543210fedcba98"
  m.mockHttp["POST https://api.premium.test/v1/api/torrents/createtorrent"] = {
    ok: true, status: 200, json: { success: true, data: { torrent_id: 99 } }
  }
  m.mockHttp["GET https://api.premium.test/v1/api/torrents/mylist?bypass_cache=true&id=99"] = {
    ok: true, status: 200, json: {
      success: true, data: {
        id: 99, hash: h2, download_finished: true, progress: 1,
        files: [{ id: 3, name: "Show/ep1.mp4", short_name: "ep1.mp4", size: 500000 }]
      }
    }
  }
  m.mockHttp["GET https://api.premium.test/v1/api/torrents/requestdl?token=key-123&torrent_id=99&file_id=3"] = {
    ok: true, status: 200, json: { success: true, data: "https://cdn.premium.test/stream/99/3/ep1.mp4" }
  }
  dl2 = lcResolveMagnetViaPremium(cfg, "key-123", h2, 0, lib)
  expect(dl2 <> invalid and dl2.download = "https://cdn.premium.test/stream/99/3/ep1.mp4" and dl2.mimeType = "video/mp4", "new magnet resolves via createtorrent + mylist?id + requestdl")

  ' 10. Error notices match Contract 2/3
  expect(playbackNotice("needs-auth") = "Your TVM Premium key isn't working.", "needs-auth notice")
  expect(playbackNotice("expired") = "TVM Premium has run out.", "expired notice")
  expect(playbackNotice("rate-limited") = "TVM Premium is busy. Try again in a minute.", "rate-limited notice")

  print "PREMIUM_RUNTIME_OK"
end sub

sub expect(ok as Boolean, message as String)
  if not ok then print "FAIL: " + message : stop
end sub

function lcNowIso() as String
  return m.nowIso
end function

function lcUrlEncode(text as String) as String
  return text
end function

function lcReadRegJson(key as String, fallback as Dynamic) as Dynamic
  if m.reg.DoesExist(key) then return m.reg[key]
  return fallback
end function

sub lcWriteRegJson(key as String, val as Object)
  m.reg[key] = val
end sub

function lcReadTmpJson(name as String, maxAgeSeconds = 0 as Integer) as Dynamic
  if m.tmp.DoesExist(name) then return m.tmp[name]
  return invalid
end function

sub lcWriteTmpJson(name as String, obj as Object)
  m.tmp[name] = obj
end sub

function lcAccountsHttp(ctx as Object, path as String, method = "GET" as String, body = invalid as Dynamic, sendAuth = true as Boolean, timeoutMs = 6000 as Integer) as Object
  key = UCase(method) + " " + path
  if m.mockAccounts.DoesExist(key) then return m.mockAccounts[key]
  return { ok: false, status: 404, json: invalid }
end function

function lcHttp(url as String, method = "GET" as String, body = "" as String, headers = {} as Object, timeoutMs = 15000 as Integer) as Object
  m.httpLog.Push({ url: url, method: method, body: body, headers: headers })
  key = UCase(method) + " " + url
  if m.mockHttp.DoesExist(key) then return m.mockHttp[key]
  return { ok: false, status: 404, json: invalid, retryAfter: "" }
end function
`;

    const source = [
      read('source/media.brs'),
      functions('source/accountsCore.brs', ['lcGetPublicConfig']),
      functions('source/localCore.brs', [
        'lcRoute',
        'lcAaGet', 'lcAaText', 'lcAaInt', 'lcAaBool',
        'lcNormalizePremiumConfig', 'lcLoadPremiumConfig', 'lcSavePremiumConfig', 'lcPremiumConfig',
        'lcUrlHost', 'lcIsResolvedPremiumLink', 'lcMimeFromPath', 'lcIsExpiredIso',
        'lcPremiumKeyInfo', 'lcPremiumKey', 'lcPremiumRequest',
        'lcGetPremiumStatus', 'lcValidatePremiumKey',
        'lcPremiumListLibrary', 'lcPremiumTorrentInfo', 'lcPremiumRequestDl',
        'lcPremiumCreateTorrent', 'lcPickTorrentFile', 'lcResolveMagnetViaPremium',
      ]),
      functions('components/PremiumScreen.brs', ['premiumStatusMessage']),
      driver,
    ].join('\n');

    writeFileSync(join(directory, 'main.brs'), source, 'utf8');
    const command = 'npx --yes brs@0.45.0 main.brs';
    const result = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command], { encoding: 'utf8', timeout: 110000, cwd: directory })
      : spawnSync('npx', ['--yes', 'brs@0.45.0', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: directory });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /FAIL:|error|cannot|not supported/i);
    assert.match(result.stdout, /PREMIUM_RUNTIME_OK/);
  } finally {
    assert.ok(realpathSync(directory).startsWith(parent + sep));
    rmSync(directory, { recursive: true, force: true });
  }
});
