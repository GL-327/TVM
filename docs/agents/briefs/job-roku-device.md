Job: ROKU FIXES FROM THE OWNER'S REAL-TV TEST (Gemini). The owner installed 1.5.7 on their Roku Streaming Stick 4K
(Roku OS 16.0.4, at 192.168.1.30) and wrote:

- App icons too small. Icons look really, really bad.
- No animation (the franchise intros don't play).
- Buttons are still dodgy.
- No code or QR code on the sign-in screen.
- Usernames still don't work at sign-in (the service accepts usernames such as FF5; sign-up stays email-only).
- Crashes when you click on an app or anything to watch, and when searching.
- The layout doesn't match the Windows app (`native/`) yet.

Read `CLAUDE.md`, `apps/roku/README.md`, `docs/1.4/report-roku-signin.md` and `docs/1.4/report-roku-screens.md`.

## Evidence
`C:/Users/Gathe/TVM-work/roku-work/console-157.log` is the TV's debug console during that test. Key lines:
- `roUrlTransfer: creating MAIN|TASK-only component failed on RENDER thread: pkg:/source/api.brs(8)`, then a crash
  opening Details. The lead already fixed `encodeQuery` (source/api.brs) and `playerExtrasEncode`
  (components/PlayerExtras.brs) with a pure-BrightScript encoder. Find EVERY other render-thread use of
  roUrlTransfer, roAppManager, roRegistry writes in loops or other MAIN|TASK-only objects (anything called from a
  component's init/onKeyEvent/observer rather than from a Task) and move it to a Task or replace it.
- 811 x `Warning occurred while setting a field of an RoSGNode`: find each field set on a node that doesn't declare
  it (the log's next lines give file and line) and fix them all.
- `roSGNode.AddReplace: "uri": Type mismatch` at components/AmbientBackdrop.brs(24).
- 56 x ReadAsciiFile failing at source/contentCore.brs(62) and 108 x at source/localCore.brs(289): stop re-reading
  missing files on every call (cache "missing").
The Roku simulator (`C:/Users/Gathe/TVM-work/roku-sim/`, see job-roku-screens.md) does NOT enforce render-thread
rules, so it missed these: don't trust it for threading.

## Do
1. Fix every crash and threading problem above, then the owner's list: icons and app tiles at the Windows sizes and
   sharp (use correctly sized artwork, never upscale small PNGs), intros that play, buttons with one clear focus and
   no leftover highlight, a sign-in code and QR that appear on a real TV (trace /api/account/device/start through
   ApiTask on the device), usernames at sign-in, and the layout matching the Windows renders in
   `C:/Users/Gathe/TVM-work/roku-ref/`.
2. Add `apps/roku/scripts/thread-check.mjs` (and wire it into `node --test apps/roku/scripts/`): statically flag
   MAIN|TASK-only objects created in component code that runs on the render thread, and fields set on nodes whose
   XML doesn't declare them. Make it pass.
3. On-device checks without a password: `$env:TVM_ROKU_HOST="192.168.1.30"; node apps/roku/scripts/device.mjs log 60`
   reads the console, `device.mjs keys Down Select` presses remote keys, `device.mjs info` shows what's open. Only
   use the TV if `device.mjs info` shows TVM is open (not another app someone is watching). Installing and
   screenshots need TVM_ROKU_PASSWORD, which you don't have: never ask for it or try to get it. If it's set in your
   environment, you may use `device.mjs install` and `device.mjs shot`.

## Rules
Touch only `apps/roku/`. No git commands that change state; no version bump or changelog. Run before you stop:
`npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json`, `node --test apps/roku/scripts/`,
`node apps/roku/scripts/check.mjs`, `node apps/roku/scripts/package.mjs`.

## Report
`C:/Users/Gathe/TVM-work/roku-work/REPORT-device.md`: each owner note and console error, its cause and fix, files
touched, check results, and what needs the TV. Then stop.
