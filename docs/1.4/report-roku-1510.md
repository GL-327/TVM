# TVM Roku 1.5.10 Report

## 1. Freeze / Hang Fixes
- **Causes found**:
  1. **Leaked 30 fps `OrbitLoader` timer on the render thread**: `TVMScene.showLoadingOrbit()` activated `OrbitLoader` (with a `0.0333s` repeating `Timer`), and `clearOverlays()` removed the overlay without setting `orbit.active = false`. `PlayerScreen.doNext()` and `PlayerScreen.leaveToHub()` also left `m.orbit`, `m.stallTimer`, `m.recoverTimer`, and `m.msgTimer` running.
  2. **Unretained `ApiTask` nodes in `HubScreen`**: `sendCommand()` and `onCommandPoll()` assigned `ApiTask` to a local variable `task` without storing a reference on `m.` or in `m.sendCtx`/`m.pollCtx`, allowing Roku GC to collect the task before `done` fired and leaving `commandPoll` spinning indefinitely.
  3. **Unbounded 401 re-registration loop in `HubAgent`**: `onPresenceDone()` called `forget()` and immediately `register()` on every `401` with no retry guard or backoff.
  4. **Non-optional repeating animations in `HomeScreen`**: `heroMotion` and `glowMotion` declared `repeat="true"` without `optional="true"`.
  5. **Synchronous file read on the render thread**: `TVMScene.applyCurrentTheme()` called `ReadAsciiFile("pkg:/source/themeGlass.brs")` even though `themeGlass.brs` is already loaded via `<script>`.
- **Fixes**:
  - Updated `OrbitLoader.xml` (`duration="0.05"`) and `OrbitLoader.brs` (cached `m.tick`, stop timer when `visible` or `active` becomes `false`).
  - Tracked `m.loadingOrbit` in `TVMScene.brs` and deactivated it in `clearOverlays()`; removed the redundant `ReadAsciiFile` call in `applyCurrentTheme()`.
  - Stopped `m.orbit`, `m.stallTimer`, `m.recoverTimer`, and `m.msgTimer` in `PlayerScreen.brs` (`closePlayer`, `doNext`, `leaveToHub`).
  - Retained `task` references in `m.sendCtx` and `m.pollCtx` in `HubScreen.brs`.
  - Guarded 401 re-registration in `HubAgent.brs` with `m.authRetried` and 60s `m.retry` backoff.
  - Added `optional="true"` to `heroMotion` and `glowMotion` in `HomeScreen.xml`.
  - Extended `apps/roku/scripts/thread-check.mjs` to catch sub-50ms repeating render-thread timers, non-optional repeating animations, self-assigning field observers, and unretained `startApiGet`/`startApiRequest` calls.

## 2. 4K Start-Up Animation
- **Cause**: `TVMScene.xml` only rendered a static `"Starting..."` `bootLabel`; no start-up animation existed on Roku.
- **Fix**:
  - Added `apps/roku/scripts/make-brand-art.mjs` to render native **3840x2160** start-up layers (`images/intro/boot-bg-4k.png`, `images/intro/boot-ring-4k.png`, `images/intro/boot-logo-4k.png`) directly from `native/assets/tvm-icon.png` with zero upscaling from small images.
  - Created `components/TvmIntro.xml` and `components/TvmIntro.brs` using GPU-accelerated, non-repeating `optional="true"` SceneGraph animations (ambient bloom fade-in, expanding luminous ring, TVM logo entrance, `W A T C H` tagline, OK-to-skip hint, smooth fade-out, plus `reduceMotion` support and a 5s max-hold safety timer).
  - Wired `<TvmIntro id="bootIntro" />` into `TVMScene.xml` and `TVMScene.brs` so it plays immediately on launch while boot requests run in parallel, then hands focus cleanly to the ready screen.

## 3. Channel Icon & Splash Artwork
- **Cause**: `apps/roku/manifest` omitted `mm_icon_focus_fhd` (540x405), pointed `splash_screen_uhd` at `splash_fhd.png`, and `icon_focus_hd.png` had flat blue letterbox bars on the left and right sides around a square logo.
- **Fix**:
  - Extracted the white TVM logo + swoosh + star alpha mask from `native/assets/tvm-icon.png` in `apps/roku/scripts/make-brand-art.mjs` and composited it centred over a seamless edge-to-edge TVM violet-to-blue-to-cyan gradient (no letterbox bars) at exact Roku manifest dimensions:
    - `images/icon_focus_fhd.png` (540x405)
    - `images/icon_focus_hd.png` (290x218)
    - `images/icon_focus_sd.png` (246x140)
    - `images/splash_uhd.png` (3840x2160)
    - `images/splash_fhd.png` (1920x1080)
    - `images/splash_hd.png` (1280x720)
    - `images/splash_sd.png` (720x480)
  - Updated `apps/roku/manifest` to add `mm_icon_focus_fhd=pkg:/images/icon_focus_fhd.png`, point `splash_screen_uhd=pkg:/images/splash_uhd.png`, and set `splash_min_time=1000` (no version bump).

## 4. Safe Area (No Cut-Off)
- **Cause**: 1.5.9 used 80 px (`40 px` at 1080p) and 112 px (`56 px` at 1080p) horizontal margins and 48–74 px top/bottom offsets, pushing UI outside Roku's 5% title-safe area (`192 px` left/right, `108 px` top/bottom on the 3840x2160 canvas).
- **Fix**:
  - Updated `tvmSafeLeft()` = `192`, `tvmSafeRight()` = `3648`, `tvmSafeTop()` = `108`, `tvmSafeBottom()` = `2052` in `source/tokens.brs` (and kept `scripts/focus.test.mjs` in sync).
  - Moved UI content inside `192..3648` X and `108..2052` Y across `NavStrip`, `RibbonBar`, `TVMScene`, `HomeScreen`, `PosterRail`, `StartScreen`, `AppsScreen`, `DetailsPanel`, `DetailsExtras`, `SettingsScreen`, `LibraryScreen`, `CatalogScreen`, `SearchPanel`, `ServiceScreen`, `LiveScreen`, `SetupScreen`, `EmptyState`, `ErrorState`, `FocusButton`, and `PlayerScreen` (including progress bar width `3410 -> 3088` in `PlayerScreen.xml` and `PlayerScreen.brs`).

## 5. ~1.2x Bigger Text, Icons, and App Tiles
- **Cause**: Text, navigation chrome, icons, and app tiles were sized closer to desktop proportions than 10-foot sofa viewing.
- **Fix**:
  - Scaled typography tokens ~1.18–1.2x in `source/tokens.brs`, `source/fonts.brs`, and `source/screenFonts.brs` (`tvmExactSize` scales by `1.18` with a 13 device-px floor).
  - Scaled `BrandLockup`, `NavStrip` (tabs, search icon `64 -> 76`, profile orb `104 -> 124`), `FocusButton` (`icon` glyph `72 -> 86`, text `36 -> 42`), `HomeScreen` hero titles/buttons, `StartScreen` greeting/shortcuts, `PosterRail` headings (`48 -> 56`), and `AppsScreen` app tiles (`tileScale` `800/284 -> 1040/284` in a 3-column safe-area grid).

## 6. 4K by Default Playback & Fallback
- **Cause**:
  1. `lcScreenHeight()` only checked `GetVideoMode()`, missing `GetDisplayMode()` and `GetDisplaySize()`.
  2. `lcCodecSupported()` hardcoded `return false` for AV1 and VP9 instead of querying `roDeviceInfo.CanDecodeVideo`.
  3. `lcRankVersions()` penalized untagged English 4K releases below explicitly `ENG`-tagged 1080p releases.
  4. `localCore.brs` stopped after 4 RD candidates, and `PlayerScreen` did not auto-reroll to the next best 4K source when a stream failed to start.
- **Fix**:
  - Updated `lcScreenHeight()` in `source/playbackCore.brs` to check `GetVideoMode()`, `GetDisplayMode()`, and `GetDisplaySize()` (safely guarded for test stubs) so 4K TVs resolve `2160`.
  - Updated `lcCodecSupported()` in `source/playbackCore.brs` to check `roDeviceInfo.CanDecodeVideo` for HEVC, AV1, and VP9.
  - Updated `lcRankVersions()` in `source/playbackCore.brs` so untagged releases match English original-language preference (mirroring Core: original-language audio first, then highest resolution 2160p -> source grade -> bitrate/size -> cached).
  - Increased RD candidate resolution attempts from 4 to 6 in `source/localCore.brs`.
  - Added `versionId` to `PlayerScreen.xml` and `versionFailed` emission on early VOD error/buffer timeout in `PlayerScreen.brs`; wired `pickNextFallbackVersion()` in `TVMScene.brs` to try the next untried 2160p (4K) source first before falling back to lower resolutions (up to 4 retries), while keeping the Versions button in Control Centre and Details intact.

## Files Touched (all within `apps/roku/`)
- `apps/roku/manifest`
- `apps/roku/components/TvmIntro.xml` (new)
- `apps/roku/components/TvmIntro.brs` (new)
- `apps/roku/components/TVMScene.xml`
- `apps/roku/components/TVMScene.brs`
- `apps/roku/components/OrbitLoader.xml`
- `apps/roku/components/OrbitLoader.brs`
- `apps/roku/components/PlayerScreen.xml`
- `apps/roku/components/PlayerScreen.brs`
- `apps/roku/components/HomeScreen.xml`
- `apps/roku/components/HomeScreen.brs`
- `apps/roku/components/NavStrip.xml`
- `apps/roku/components/NavStrip.brs`
- `apps/roku/components/RibbonBar.xml`
- `apps/roku/components/RibbonBar.brs`
- `apps/roku/components/BrandLockup.brs`
- `apps/roku/components/FocusButton.brs`
- `apps/roku/components/PosterRail.xml`
- `apps/roku/components/PosterRail.brs`
- `apps/roku/components/StartScreen.xml`
- `apps/roku/components/StartScreen.brs`
- `apps/roku/components/AppsScreen.xml`
- `apps/roku/components/AppsScreen.brs`
- `apps/roku/components/DetailsPanel.xml`
- `apps/roku/components/DetailsPanel.brs`
- `apps/roku/components/DetailsExtras.brs`
- `apps/roku/components/SettingsScreen.xml`
- `apps/roku/components/LibraryScreen.xml`
- `apps/roku/components/CatalogScreen.xml`
- `apps/roku/components/SearchPanel.xml`
- `apps/roku/components/ServiceScreen.xml`
- `apps/roku/components/LiveScreen.xml`
- `apps/roku/components/SetupScreen.xml`
- `apps/roku/components/EmptyState.xml`
- `apps/roku/components/ErrorState.xml`
- `apps/roku/components/HubScreen.brs`
- `apps/roku/components/HubAgent.brs`
- `apps/roku/source/tokens.brs`
- `apps/roku/source/fonts.brs`
- `apps/roku/source/screenFonts.brs`
- `apps/roku/source/playbackCore.brs`
- `apps/roku/source/localCore.brs`
- `apps/roku/scripts/make-brand-art.mjs` (new)
- `apps/roku/scripts/thread-check.mjs`
- `apps/roku/scripts/focus.test.mjs`
- `apps/roku/images/icon_focus_fhd.png` (new), `icon_focus_hd.png`, `icon_focus_sd.png`, `splash_uhd.png` (new), `splash_fhd.png`, `splash_hd.png`, `splash_sd.png`
- `apps/roku/images/intro/boot-bg-4k.png` (new), `boot-ring-4k.png` (new), `boot-logo-4k.png` (new)
- `apps/roku/tvm-roku.zip` (rebuilt, 3,142,987 bytes / 303 files)

## Verification Results
- `npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json`: **PASS** (0 errors, 0 warnings)
- `node --test apps/roku/scripts/`: **PASS** (459/459 tests passed, including extended `thread-check.mjs`, `focus.test.mjs`, and `roku143.test.mjs`)
- `node apps/roku/scripts/package.mjs`: **PASS** (`tvm-roku.zip`, 303 files, 3.14 MB < 4 MB limit)
- `node apps/roku/scripts/check.mjs`: **PASS** (`Roku static/package checks passed.`)
- Physical TV was not touched.
