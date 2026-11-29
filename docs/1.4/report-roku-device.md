# Roku fixes from the owner's real-TV test (1.5.8)

Claude Sonnet subagent, from `docs/agents/briefs/job-roku-device.md` (Gemini ran out of credits before starting).
Nothing here was tried on the real TV: it was showing another app, so no keys were pressed.

## Fixes and causes
- **Crash opening Details, Search or an app:** `encodeQuery` (source/api.brs) and `playerExtrasEncode` created
  roUrlTransfer on the render thread, where Roku returns invalid (lead fix: pure-BrightScript percent-encoding). No
  other render-thread use remains; the rest are in localCore/guideCore, which only ApiTask loads.
- **811 field warnings:** PosterCard, PosterRail, AppTile, QrCode, ChannelTile, HubNode, ProfileOrb and RibbonBar set
  width/height without declaring them; both fields are declared now.
- **About 184 `Rectangle.cornerRadius` warnings:** Roku Rectangles have no such field. New `RoundRect` (tinted
  9-patch plate) used in AppTile, ConfirmPanel, HubRemote, ProfileOrb and HubPair.
- **AmbientBackdrop `uri` type mismatch:** trendingHeroUri is type-checked before use.
- **ReadAsciiFile / ParseJSON spam:** lcReadFile checks the file exists; readPkgConfig caches a missing config.json;
  `source/files.brs` caches parsed JSON (ProfileOrb no longer re-reads avatars.json per orb).
- **Small, blurry app icons:** tiles were Rectangles and Labels at 284x155 scaled 2-2.8x. `scripts/make-app-tiles.mjs`
  renders the React app's SVG/CSS tiles to 568x310 PNGs; AppTile shows those.
- **Laggy keyboard (our code):** a looping spinner and hero animation ran behind the dialog (a global `typing` flag
  now turns motion off while a keyboard is open); fonts and the posterTitles flag read the registry on every set
  (now `m.global`); Search made a new Timer per key and rebuilt results each response (one reused Timer, 400 ms
  debounce, no rebuild when results are unchanged). The keyboard itself was already StandardKeyboardDialog.
- **No sign-in code or QR on the TV:** no static bug found; device start/poll now wait 12 s with one silent retry
  (a cold stick may have hit the 6 s timeout).
- **Usernames:** the client already sent them; `keyboardDomain "default"` (invalid) is now `"generic"`.
- **Buttons:** FocusButton's press Timer is parented to the node.
- **Intros:** the path looks right; the Details crash probably stopped play before it started.
- **Layout parity with Windows:** not changed beyond the tile art.

## New check
`scripts/thread-check.mjs` (+ test, run by `node --test apps/roku/scripts/`) flags MAIN|TASK-only objects,
Escape/Unescape and Wait/Sleep in non-Task components, and fields set on nodes that don't declare them.

## Checks
brighterscript 0.73.5: no errors. `node --test apps/roku/scripts/`: 459 pass. check.mjs and package.mjs pass
(291 files, 3.70 MB).

## Needs the real TV
Details/Search/app tiles open without a crash; the sign-in code and QR appear; username sign-in; typing speed;
sharp tiles and one focus highlight; an intro plays; a clean console; layout against the Windows renders.
