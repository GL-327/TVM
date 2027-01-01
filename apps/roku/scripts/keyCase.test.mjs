import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { keyCaseProblems, unquotedKeys } from './key-case-check.mjs';

// TVM_ROKU_SOURCE points the test at another copy of the app (used to prove it fails on older code).
const root = process.env.TVM_ROKU_SOURCE ?? fileURLToPath(new URL('../', import.meta.url));
const fns = (file, names) => names.map((name) => {
  const m = readFileSync(join(root, file), 'utf8').match(new RegExp(`^(?:function|sub) ${name}\\([^]*?^end (?:function|sub)`, 'm'));
  assert.ok(m, `${file}: ${name}`);
  return m[0];
}).join('\n');

test('no saved or sent key relies on letter case the Roku drops', () => {
  assert.deepEqual(keyCaseProblems(), []);
  assert.equal(unquotedKeys('  body.versionId = x').length, 1);
  assert.equal(unquotedKeys('  a = { maxAge: 7, "minAge": 1 }').length, 1);
  assert.equal(unquotedKeys('  if a.maxAge = 7 then b["maxAge"] = 1').length, 0);
  assert.equal(unquotedKeys('  m.back.pillShape = "tab"').length, 0);
});

// brs-engine keeps the Roku rule (ParseJson is case sensitive); brs 0.45, used by the other tests, does not.
test('versions, settings, age limits and PIN tries survive being saved and read back', { timeout: 120000 }, () => {
  const driver = `
sub lcPurgeLegacyAccounts()
end sub
function lcExtrasRoute(ctx as Object) as Dynamic
  return { status: 200, json: { got: lcAaText(ctx.body, "versionId"), height: lcAaInt(lcAaGet(ctx.body, "client", {}), "maxHeight") } }
end function
function lcV11Route(ctx as Object) as Dynamic
  return invalid
end function
function lcRoute(ctx as Object) as Object
  return {}
end function
function lcFilterResponse(res as Object, ctx as Object) as Object
  return res
end function
function rokuPlaybackClient() as Object
  return { "maxHeight": 2160, "screenHeight": 2160 }
end function
function syncReadPrefs() as Object
  return {}
end function
function syncPrefKeys() as Object
  return []
end function
sub syncWritePrefs(v as Object)
end sub
function syncIsBool(v as Dynamic) as Boolean
  return false
end function
function syncPbkdf2Sha256(a as String, b as String, c as Integer) as String
  return ""
end function
function lcActiveProfileId(ctx as Object) as String
  return "main"
end function
sub check(ok as Boolean, name as String)
  if not ok then print "LOST: "; name
end sub
sub main()
  res = lcHandleRequest("local:/api/playback", "POST", playbackBody({ id: "tt1", title: "Film", "versionId": "abc:3" }), "", "", "")
  check(res.json.got = "abc:3", "chosen version")
  check(res.json.height = 2160, "screen height")

  data = lcProfilesStore()
  lcSetProfileFields(data.profiles[0], { kind: "standard", "maxAge": 12 })
  lcWriteRegJson("localProfiles", data)
  check(lcAaInt(lcProfilesStore().profiles[0], "maxAge", 18) = 12, "age limit")
  data = lcProfilesStore()
  lcSetProfileFields(data.profiles[0], { "maxAge": 7 })
  lcWriteRegJson("localProfiles", data)
  check(lcAaInt(lcProfilesStore().profiles[0], "maxAge", 18) = 7, "changed age limit")

  data = lcProfilesStore()
  lcSetProfileFields(data.profiles[0], { pin: "1234" })
  lcWriteRegJson("localProfiles", data)
  for i = 1 to 5
    data = lcProfilesStore()
    err = lcPinError(data, data.profiles[0], "0000")
  end for
  check(err.json.error = "pin-cooldown", "PIN lockout after five tries")

  ctx = { body: { "subtitleMode": "always", "sleepDefault": "30", "skipSegments": "auto", extras: { "qualityBadges": false } } }
  lcSaveExtrasPrefs(ctx)
  prefs = lcExtrasPrefs(ctx)
  check(prefs.subtitleMode = "always", "subtitle setting")
  check(prefs.sleepDefault = "30", "sleep timer setting")
  check(prefs.skipSegments = "auto", "skip intro setting")
  check(prefs.extras.qualityBadges = false, "extras switch")

  ' Settings an older version saved in lower case are picked up again.
  lcReg().Write("old", "{" + Chr(34) + "maxAge" + Chr(34) + ":18," + Chr(34) + "maxage" + Chr(34) + ":7}")
  check(lcAaInt(lcReadRegJson("old", {}), "maxAge", 0) = 7, "value saved by an older version")
  print "KEYCASE_DONE"
end sub
`;
  const code = [
    fns('source/media.brs', ['asText', 'aaGet', 'isHttpUrl', 'playbackBody']),
    fns('source/localCore.brs', ['lcHandleRequest', 'lcAaGet', 'lcAaText', 'lcAaInt', 'lcAaBool', 'lcParseQuery', 'lcNowSeconds', 'lcNowIso', 'lcUuid', 'lcNewToken', 'lcSha256Hex', 'lcConstantTimeEquals', 'lcReg', 'lcReadRegJson', 'lcWriteRegJson']),
    fns('source/contentCore.brs', ['lcProfilesStore', 'lcPinValid', 'lcPinError', 'lcSetProfileFields', 'lcIncludes']),
    fns('source/extrasCore.brs', ['lcExtraDefaults', 'lcExtrasPrefs', 'lcSaveExtrasPrefs']),
    fns('source/syncCore.brs', ['syncCanonicalJson']).replace(/^[^]*$/, 'function syncCanonicalJson(v as Dynamic) as String\n  return FormatJson(v)\nend function'),
    driver,
  ].join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'roku-case-'));
  try {
    writeFileSync(join(dir, 'main.brs'), code);
    const r = process.platform === 'win32'
      ? spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npx --yes brs-node@2.7.3 main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir })
      : spawnSync('npx', ['--yes', 'brs-node@2.7.3', 'main.brs'], { encoding: 'utf8', timeout: 110000, cwd: dir });
    assert.ifError(r.error);
    assert.deepEqual(r.stdout.match(/LOST:.*/g) ?? [], [], r.stdout);
    assert.match(r.stdout, /KEYCASE_DONE/, r.stdout + r.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
