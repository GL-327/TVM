Job: MAKE THE ROKU APP RIGHT, tested in a simulator (Gemini). The owner tried 1.5.3 on a real Roku Streaming Stick 4K
(Roku OS 16.0.4) and found it rough. 1.5.5 fixed one crash. Read `CLAUDE.md`, `apps/roku/README.md`,
`docs/LIQUID_GLASS.md` and `docs/1.4/report-roku-windows.md` (your last Roku job) first.

## The simulator (use it for everything; the TV is busy)
- `node C:/Users/Gathe/TVM-work/roku-sim/server.mjs` serves http://localhost:8099. It runs brs-engine 2.7.3 with the
  brs-scenegraph 0.7.3 extension (beta) on `apps/roku/tvm-roku.zip`. Rebuild the zip with
  `node apps/roku/scripts/package.mjs`; the server repacks it on the next page load and points the accounts service at
  `/proxy` (the service has no CORS).
- In the page, `window.press('Down')` sends a remote key (Roku key names: Up, Down, Left, Right, Select, Back, Home,
  Play, Info) and `window.tvmLog` holds the BrightScript console. Drive it headless with playwright-core
  (installed in `apps/ui`, `chromium.launch({ channel: 'chrome' })`), take screenshots, read `tvmLog`.
- Known problem: on the sign-in screen the app never makes its first HTTP request in the simulator ("Getting code..."
  forever, no request reaches /proxy). Find out why (a simulator gap such as a device or network check, or our bug)
  and fix it on our side if it's our bug. If it's a simulator gap, add a simulator-only way in: when
  `CreateObject("roDeviceInfo").GetModel()` (or another reliable signal) says it's the simulator, use the proxy as
  usual; as a last resort a `TVM_SIM_DEMO` flag in `apps/roku/config.json` that skips sign-in with fixture data,
  never enabled in the shipped zip. Say in the report which you did.

## Fix, then check each in the simulator with screenshots
1. Sign-in QR code: it changes every few seconds and the owner's phone can't scan it. Find why a new code is
   requested (`startDeviceSignIn` callers in `components/TVMScene.brs`, `resumeDeviceSignInIfNeeded` restarts while
   `deviceCode` is still "" during loading; check `paintAccountGate` callers) and fix it so one code stays until it
   really expires. Make the QR scannable: whole-pixel modules, a white quiet zone of at least 4 modules, high
   contrast, big enough on a TV.
2. After "Accept the terms" the app freezes on "Saving...", and after sign-in on "Starting...". Find and fix both.
3. Buttons: unfocused buttons must not look selected; exactly one focused thing at a time on every screen.
4. The logo: use the same TVM logo as Windows and the web (find the asset the other apps use), not the old
   "tvm stream" lockup with the square.
5. The franchise intro animations must play (on 4K TVs at 4K where Roku allows it).
6. Then make every screen match the Windows renders in `C:/Users/Gathe/TVM-work/roku-ref/` as closely as Roku
   allows: Home, Details, Live TV, Library, Search, Settings, profile menu, player, sign-in, sign-up.

## Rules
- Works with a TV remote only. Keep behaviour and data the same unless fixing a bug above.
- Touch only `apps/roku/` (and `C:/Users/Gathe/TVM-work/roku-sim/` if the simulator itself needs a fix). No git
  commands that change state; no version bump or changelog: the lead releases.
- Run before you stop: `npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json`,
  `node --test apps/roku/scripts/`, `node apps/roku/scripts/check.mjs`, `node apps/roku/scripts/package.mjs`.

## Report
`C:/Users/Gathe/TVM-work/roku-work/REPORT2.md`: each fix with its cause, before/after screenshots
(`C:/Users/Gathe/TVM-work/roku-work/shots/`), the simulator finding, the files touched, the checks, and what still
needs the real TV. Then stop.
