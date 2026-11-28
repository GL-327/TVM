# Roku App Fix Report — Simulator, Auth/Startup, Focus, Logo, Intros (Items 1–5)

**Scope note:** Per Lead instructions, this report covers the **simulator fix (port 8099)** and **items 1–5** (`AccountScreen`, `QrCode`, `StartScreen`, `BrandLockup`, `FranchiseIntro`, `TVMScene` sign-in/terms/start-up, `localCore.brs`, `qr.brs`, logo/intro art, plus pre-split task-comparison crash fixes in `api.brs`/`TVMExtras.brs`/`TVMReleaseFeatures.brs` and `sync-assets.mjs`). Item 6 (matching browsing screens to `<work>/roku-ref/` on port 8098) is handled separately by the second agent.

---

## 1. Simulator Finding (`<work>/roku-sim/server.mjs`)

### Root Causes
1. **Blocked `/proxy/` HTTP requests (`"Getting code..."` forever):** `server.mjs` listened and logged on `http://127.0.0.1:8099`, served `COOP: same-origin` + `COEP: credentialless`, yet rewrote the accounts URL inside `sim.zip` to `http://localhost:8099/proxy` with no CORS headers, no `Cross-Origin-Resource-Policy: cross-origin` header, and no `OPTIONS` handler. Chrome blocked cross-origin `127.0.0.1 -> localhost` requests with `net::ERR_FAILED`, so the Roku app never received `/proxy/v1/config` or `/proxy/v1/device/start` (`before-signin.png`).
2. **Clipped 720p canvas under `1080p` mode:** `apps/roku/manifest` specifies `ui_resolutions=hd,fhd`. `brs-scenegraph` 0.7.3 reads `ui_resolutions.split(',')[0]` (`hd`), sizing SceneGraph to `1280x720` while `index.html` uses `displayMode: '1080p'`, scaling `0.5x` and clipping panels (`before-signin.png`).

### Fixes Applied (Simulator-Side Only — Real Sign-In Proxy Used)
- Updated `<work>/roku-sim/server.mjs`:
  - Changed `LOCAL` to ``http://127.0.0.1:${port}/proxy``.
  - Added `proxyCorsHeaders` (`access-control-allow-origin: *`, `access-control-allow-methods: GET, POST, PUT, PATCH, DELETE, OPTIONS`, `access-control-allow-headers: *`, `cross-origin-resource-policy: cross-origin`) and an `OPTIONS` `204` preflight handler so both `127.0.0.1` and `localhost` work seamlessly.
  - Updated `buildSimZip()` to rebuild `build/sim.zip` whenever `tvm-roku.zip` OR `server.mjs` is newer, and patch `manifest` inside `sim.zip` (`ui_resolutions=hd,fhd` -> `ui_resolutions=fhd,hd`) for unclipped `1920x1080` simulation.
- No simulator-only bypass or `TVM_SIM_DEMO` flag was needed in `apps/roku/`. Real `/proxy/v1/config` and `/proxy/v1/device/start` calls succeed live.

---

## 2. Fixes (Items 1–5) & Root Causes

### Bug 1 — Sign-In QR Code Changes Repeatedly & Fails Scannability
- **Causes:**
  1. **Duplicate / unguarded code requests:** `TVMScene.brs` had a duplicate `resumeDeviceSignInIfNeeded()` call, `startDeviceSignIn` could fire again while a request was in flight (`state = "loading"` with `deviceCode = ""`), `m.deviceTimer` was not stopped before resetting duration/starting, transient poll errors restarted the flow, and async callbacks (`onAccountDone`, `onAccountTermsDone`, `onEmailCodeDone`, `onDeviceStartDone`, `onDevicePollDone`) lacked `isSameTask()` / poll-code guards.
  2. **Corrupted QR bit matrix in `brs-engine` 2.7.3 (Version 2+ URLs):** `source/qr.brs` (`qrDrawFunctionPatterns`) used nested `for each r in spec.align` / `for each c in spec.align` over the **same `roArray` instance**. `brs@0.45.0` CLI uses per-loop iterators and matched `scripts/qr.mjs` (`0` diffs), whereas `brs-engine` 2.7.3 shares a single enumerator cursor per array instance — exhausting `spec.align` on `r = 6` and never drawing the bottom-right alignment box at `(30, 30)` (`ALIGN28:false 0`, `ALIGN30:false 0`). That shifted subsequent payload bits and selected the wrong mask (`mask = 6` instead of `2` on `VF4Z-2B9Y`).
  3. **Pixel & contrast precision:** `QrCode.xml` / `QrCode.brs` / `AccountScreen.xml` needed high-contrast black (`0x000000FF`) modules on white (`0xFFFFFFFF`), whole-pixel module scaling (`cell` and symmetric `offset` divisible by `6` for both 1080p `0.5x` and 720p `1/3x` scaling from `3840x2160` layout), and at least a 4-module white quiet zone.
- **Fixes:**
  - `components/TVMScene.brs`: Removed the duplicate `resumeDeviceSignInIfNeeded()` call, enforced single-flight guards in `startDeviceSignIn(force)`, stopped `m.deviceTimer` before updating interval/starting, stopped regenerating on transient poll errors, and guarded all sign-in/account callbacks with `isSameTask()` and `m.devicePollCode`.
  - `source/qr.brs`: Replaced the nested `for each` over `spec.align` with indexed loops (`for ri = 0 to align.Count() - 1` / `for ci = 0 to align.Count() - 1`).
  - `components/QrCode.xml`, `components/QrCode.brs`, `components/AccountScreen.xml`: Set `boxSize="684"` at `[540, 618]`, `moduleColor="0x000000FF"`, `cell` snapped to multiples of `6`, and symmetric `offset` enforcing `quietModules >= 4`.
- **Verification:** Live simulator audit (`sim-verify-all.mjs`) against `https://tvm-accounts.tvm-accounts.workers.dev/link?code=PH47-WAUR` measured `mismatches: 0` across all 37×37 modules, `midGray: 0`, `cellPx: 6` (`222x222px` square on `1920x1080`), `quietLeft/Right/Top/Bottom: 60px` (`10` modules), `starts: 1` over 13+ seconds, and `starts: 1` after toggling to email sign-in and pressing `Back`.

### Bug 2 — Freezes on `"Saving..."` (Terms) and `"Starting..."` (Sign-In / Startup)
- **Causes:**
  1. **`"Saving..."` freeze:** `loadAccount(thenHome)` left `m.accountSilentRefresh` set to `true`, so `onAccountDone()` skipped `enterHome()` after Terms acceptance; `onAccountTermsDone()` lacked `isSameTask()` guard, error recovery resetting `m.accountBusy`, and direct `enterHome()` when `usable.ok = true`.
  2. **`"Starting..."` & Home startup crashes / hidden `StartScreen`:**
     - `source/localCore.brs` (`lcAaInt`) named its parameter `val`, shadowing BrightScript's built-in `Val()`, causing a fatal runtime crash (`Function Call Operator ( ) attempted on non-function`) when `lcMetaToItem` -> `lcGetHome` parsed Cinemeta string `"year"` values (such as `"2013"`).
     - `Task` node inequality checks (`task <> m.xxxTask`) crashed `brs-scenegraph` 0.7.3 with `Type Mismatch. Operator "<>" can't be applied to "Object" and "Object"` (`TVMExtras.brs`, `TVMReleaseFeatures.brs`, `TVMScene.brs`).
     - Screen creation helpers (`ensureHome()`..`ensureHub()`) in `TVMScene.brs` left newly created nodes visible (`visible = true` default), so calling `loadHome()` (`ensureHome()`) during `enterHome()` stacked an empty `HomeScreen` (`Loading...`, see `before-full-after-terms.png`) on top of `StartScreen`.
- **Fixes:**
  - `components/TVMScene.brs`: Reset `m.accountSilentRefresh = false` when `thenHome = true`, added `isSameTask()` and error reset in `onAccountTermsDone()`, transitioned directly when `usable.ok = true`, initialized all `ensure*()` screen nodes with `node.visible = false`, and updated `m.startNode.profileName` in `onProfilesDone()`.
  - `source/localCore.brs`: Renamed `lcAaInt(aa, key, fallback)` local variable `val` -> `rawVal`.
  - `source/api.brs`, `components/TVMExtras.brs`, `components/TVMReleaseFeatures.brs` *(pre-split)*: Added and used `isSameTask(a, b)` for safe `roSGNode` Task identity comparison.
- **Verification:** End-to-end Playwright flow (`sim-verify-all.mjs`) approved device poll -> accepted Terms -> landed on `StartScreen` (`after-terms-p1.png` -> `after-terms-focus-agree.png` -> `after-start-screen.png`), and `page.reload()` showed `"Starting..."` briefly (`after-reboot-starting.png`) before landing cleanly on `StartScreen` (`after-reboot-start.png`) with `ERRORS: 0`.

### Bug 3 — Unfocused/Disabled Buttons Looking Selected & Multiple Focused Controls
- **Causes:**
  - `AccountScreen.brs` left disabled `btnPrevPage` / `btnNextPage` in the Terms/Privacy `focusGrid()` and `applyFocusStyle()` did not clear `btn.hasFocusStyle = false` across unfocused buttons (caught in `w3-terms-focus-agree.png`, where `Next page` stayed highlighted when moving Down to `I agree and continue`).
  - `btnUseForm` and `btnPrimary` kept `accent = true` styling even when unfocused on `AccountScreen`.
  - `TVMReleaseFeatures.brs` (`updateBackHint`) showed `< Back` on root account screens (`before-live-127.png`).
- **Fixes:**
  - `components/AccountScreen.brs`: Excluded disabled pagination buttons from `focusGrid()`, added `reconcileFocusId()`, cleared `btn.hasFocusStyle = false` on all buttons at the start of `applyFocusStyle()`, and enabled `accent` only on the focused button.
  - `components/TVMReleaseFeatures.brs` *(pre-split)*: Hid `< Back` pill on root account gates (`phone`, `terms`, etc.).
- **Verification:** `after-phone-qr.png` -> `after-phone-focus-newcode.png` shows `Use email and password instead` losing its blue accent fill when focus moves Down to `Get a new code`; `after-terms-p1.png` -> `after-terms-focus-agree.png` shows `Next page` clearing its focus ring when focus moves Down to `I agree and continue`; `after-start-screen.png` shows `Browse Home` uniquely focused.

### Bug 4 — Replace `"tvm stream"` Square with Official TVM Orbital Logo
- **Cause:** `AccountScreen` (`BrandLockup` `kind="stream"`) rendered `"tvm stream"` text next to a `22x22` cyan rectangle (`before-live-127.png`, `before-signin.png`, `before-full-saving.png`), while changing `BrandLockup.init()` to hide `m.word` by default accidentally hid the `"TVM"` wordmark when `StartScreen` set `kind="wordmark"` (`w3-start.png`).
- **Fixes:**
  - Generated `128x128` anti-aliased rounded (`radius=30`) `apps/roku/images/chrome/lockup-mark.png` from `apps/ui/public/tvm-icon.png` (`28,067` bytes).
  - Updated `components/BrandLockup.brs`: `kind="stream"` renders the `112x112` rounded orbital TVM mark (`m.word.visible = false`); `kind="wordmark"` explicitly sets `m.word.visible = true`.
  - Updated `scripts/sync-assets.mjs` *(pre-split)* not to overwrite `lockup-mark.png`.
- **Verification:** Visually verified in `after-phone-qr.png`, `after-signin-email.png`, `after-terms-p1.png`, `after-start-screen.png`, and `after-reboot-start.png`.

### Bug 5 — Franchise Intro Animations (`Mockingjay` & `Doom`)
- **Causes & Fixes:**
  - Replaced generic placeholder circles/bars with compact procedural geometric sprites generated by `apps/roku/scripts/make-intro-art.mjs`: `ring.png`, `beam.png`, `ember.png`, `spokes.png`, `bird.png`, `mask-half.png`, `mask-left.png`, `eyes.png`, `runes.png`, `arc.png`.
  - Authored `components/FranchiseIntro.xml` and `components/FranchiseIntro.brs` in native `3840x2160` (4K) layout coordinates matching `apps/ui/src/intros/scenes/{mockingjay,doom}.ts`:
    - **Mockingjay (`The Hunger Games: Catching Fire`):** Inward swirling embers, carved golden pin reveal inside tick ring, rotating starburst spokes, double shockwave flash, and `THE HUNGER GAMES` / diamond rule / `CATCHING FIRE` title lockup between cinema letterbox bars.
    - **Doom (`Avengers: Doomsday`):** Brushed riveted metallic panel backdrop, counter-rotating emerald rune rings, crackling inward lightning arcs, left/right steel hood+faceplate halves closing onto a bright vertical weld seam, igniting emerald eyes, triple shockwaves + anamorphic beam flare, and `AVENGERS / DOOMSDAY` metallic slam between cinema letterbox bars.
- **Verification:** Both intros triggered live in simulator (`sim-verify-all.mjs`) and inspected frame-by-frame (`after-intro-mockingjay-{gather,burst,title}.png` and `after-intro-doom-{close,burst,title}.png`), keeping total `tvm-roku.zip` size below the 4 MB Roku package limit (`3,886,861` bytes on disk after the second agent's glass updates; `3,992,085` bytes after our initial intro-art build).

---

## 3. Before / After Screenshots (`<work>/roku-work/shots/`)

- **Simulator / QR / Logo (`before` vs `after`):**
  - Before: [before-signin.png](file:///<work>/roku-work/shots/before-signin.png) (stuck `"Getting code..."`, clipped 720p canvas, `< Back`, `"tvm stream"`), [before-live-127.png](file:///<work>/roku-work/shots/before-live-127.png) (`< Back` + `"tvm stream"` on root gate)
  - After: [after-phone-qr.png](file:///<work>/roku-work/shots/after-phone-qr.png), [after-phone-focus-newcode.png](file:///<work>/roku-work/shots/after-phone-focus-newcode.png), [after-signin-email.png](file:///<work>/roku-work/shots/after-signin-email.png)
- **Terms Saving, StartScreen & Reboot `"Starting..."` (`before` vs `after`):**
  - Before: [before-full-saving.png](file:///<work>/roku-work/shots/before-full-saving.png) (frozen on `"Saving..."`), [before-full-after-terms.png](file:///<work>/roku-work/shots/before-full-after-terms.png) (frozen black `Loading...`), [w3-terms-focus-agree.png](file:///<work>/roku-work/shots/w3-terms-focus-agree.png) (mid-fix dual highlight), [w3-start.png](file:///<work>/roku-work/shots/w3-start.png) (mid-fix missing `TVM` wordmark)
  - After: [after-terms-p1.png](file:///<work>/roku-work/shots/after-terms-p1.png), [after-terms-focus-agree.png](file:///<work>/roku-work/shots/after-terms-focus-agree.png), [after-start-screen.png](file:///<work>/roku-work/shots/after-start-screen.png), [after-reboot-starting.png](file:///<work>/roku-work/shots/after-reboot-starting.png), [after-reboot-start.png](file:///<work>/roku-work/shots/after-reboot-start.png)
- **Franchise Intros:**
  - Mockingjay: [after-intro-mockingjay-gather.png](file:///<work>/roku-work/shots/after-intro-mockingjay-gather.png), [after-intro-mockingjay-burst.png](file:///<work>/roku-work/shots/after-intro-mockingjay-burst.png), [after-intro-mockingjay-title.png](file:///<work>/roku-work/shots/after-intro-mockingjay-title.png)
  - Doom: [after-details-doomsday.png](file:///<work>/roku-work/shots/after-details-doomsday.png), [after-intro-doom-close.png](file:///<work>/roku-work/shots/after-intro-doom-close.png), [after-intro-doom-burst.png](file:///<work>/roku-work/shots/after-intro-doom-burst.png), [after-intro-doom-title.png](file:///<work>/roku-work/shots/after-intro-doom-title.png)

---

## 4. Files Touched

**Simulator:**
- `<work>/roku-sim/server.mjs`

**Roku App (`apps/roku/`) — Items 1–5:**
- `components/AccountScreen.xml`, `components/AccountScreen.brs`
- `components/BrandLockup.brs`
- `components/QrCode.xml`, `components/QrCode.brs`
- `components/FranchiseIntro.xml`, `components/FranchiseIntro.brs`
- `components/TVMScene.brs`
- `source/localCore.brs`, `source/qr.brs`
- `images/chrome/lockup-mark.png`
- `scripts/make-intro-art.mjs` and `images/intro/{ring,beam,ember,spokes,bird,mask-half,mask-left,eyes,runes,arc}.png`

**Pre-Lead-Split Crash / Asset Fixes (`apps/roku/`):**
- `source/api.brs` (`isSameTask()`)
- `components/TVMExtras.brs` (`isSameTask()`)
- `components/TVMReleaseFeatures.brs` (`isSameTask()`, hiding `< Back` on root account screens)
- `scripts/sync-assets.mjs` (preserving `lockup-mark.png`)

---

## 5. Checks Run After Final Edit (`source/qr.brs`)

1. **Static type/parse check (`brighterscript@0.73.5`):**
   - `npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json` -> exit code `0` (`Parsing files finished`, `Validating project finished`).
2. **Unit test suite:**
   - `node --test apps/roku/scripts/` -> `458` tests, `458` passed, `0` failed, `0` cancelled, `0` skipped (`node budget: max live nodes = 1272`, `node budget: legacy estimate = 5160`).
3. **Package & static checks:**
   - `node apps/roku/scripts/package.mjs` -> `Wrote C:\Users\Gathe\Desktop\TVM\apps\roku\tvm-roku.zip (288 files)` (`statSync` size: `3,886,861` bytes < 4,000,000-byte limit).
   - `node apps/roku/scripts/check.mjs` -> exit code `0`, `Roku static/package checks passed. Hardware installation and playback are still required.`
4. **End-to-end Simulator Playwright Suite (`<work>/roku-work/sim-verify-all.mjs`):**
   - Live `/proxy/` test: `starts === 1`, `polls >= 1`, `mismatches: 0`, `midGray: 0`, `minQuietModules: 10`, `cellPx: 6`, `ERRORS: 0`.
   - Stubbed E2E test (`poll_approve` -> `terms` -> `StartScreen` -> `Catching Fire` Mockingjay intro -> `Avengers: Doomsday` Doom intro -> `page.reload()` `"Starting..."` -> `StartScreen`): `TEST2 POLLS: 2 TERMS: 1 ME: 3 ERRORS: 0`.

---

## 6. What Still Needs the Real Roku TV

- **Real phone camera scan & network latency:** Scan the displayed QR code on a physical TV with an iOS/Android camera against the live production `tvm-accounts` worker (verifying auto-focus/glare/distance and full `/v1/device/poll` -> `/v1/me/terms` -> `/v1/me/data` timing on TV Wi-Fi).
- **Real 4K HDR/UHD hardware rendering & frame rate (`FranchiseIntro`):** Verify animation smoothness, compositor memory, and 4K TV upscaling/resolution behavior (`manifest` keeps `ui_resolutions=hd,fhd`) on a Roku Streaming Stick 4K (Roku OS 16.0.4). Note `Can't play yet` banner text on Real-Debrid-unlinked accounts overlays normally after the intro finishes in the simulator; full video stream playback handoff after Real-Debrid resolution requires a linked RD token and real Roku `Video` node playback.
- **Physical remote IR/ECP input:** Confirm D-pad repeat rate, `Back` unwind, "Press any key to skip" mid-intro interruption, and soft keyboard dialogs (`Email`/`Password`) on actual Roku firmware.
