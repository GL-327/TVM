# Roku UI Alignment to Windows Reference & Username Sign-In Report

## Overview

Updated the Roku SceneGraph channel under `C:/Users/Gathe/Desktop/TVM/apps/roku/` to match the Windows native UI (`native/src/ui/` and the 11 reference screenshots in `<work>/roku-ref/`) on Roku's `3840x2160` 4K canvas (`1 rem = 32` canvas units, 2x the 1920x1080 Windows pixel measurements), while preserving full remote D-pad navigation, Back-stack restoration, focus rings, accessibility flags (`reduceMotion`, `reduceTransparency`), and static/runtime budgets.

In addition, implemented the lead requirement supporting username or email on sign-in (`validateSignInInput`).

---

## Screen-by-Screen Changes

### 1. Liquid Glass, Tokens, and Top Navigation
- **`source/tokens.brs` & `source/theme.brs`**:
  - Updated `tvmThemePalette("dark").accentBlue` to `0x2F6BFFFF` matching Windows dark palette accent.
  - Updated safe rail inset (`tvmSafeLeft() = 112`, `tvmSafeRight() = 3728`) to match Windows `kSafeXRem + kRailInsetRem = 3.5 rem` (`56 px` at 1080p).
  - Adjusted glass fills (`tvmGlassTint() = "0x151A24A8"`, `tvmGlassTintFocused() = "0xFFFFFF36"`, opaque fallbacks when `tvmReduceTransparency()` is enabled).
- **`components/GlassPanel.brs`**:
  - Switched default unfocused tint from opaque `bgElevated` (`0x12141AFF`) to translucent `tvmGlassTint()`.
  - Enabled frosted `bodyGradient` (`-body.9.png`) and top highlight `sheen` (`-gloss.9.png`) when transparency is active, with `pill-accent.9.png` / `pill-thumb.9.png` rims and opaque accessibility fallback.
- **`components/BrandLockup.brs`**:
  - Adjusted the `TVM` wordmark to `Geist SemiBold` size `60` (`height = 72`) matching the top-left proportions in `home.png`.
- **`components/NavStrip.xml` & `components/NavStrip.brs`**:
  - Replaced the wide `1692x144` opaque bar (`0x12141AFF`, fixed `300`-unit columns) with a compact centred frosted capsule (`1060x112` at `[1390, 64]`, `tintColor="0x12151CA8"`), per-label tab widths (`160/188/176/190/184/88`), active light plate (`0xF5F7FAFF` with `0x111318FF` dark text), sliding focus highlight, top vignette scrim, backdrop blur sync (`trendingHeroUri`), and `104x104` right-aligned profile orb (`[3656, 68]`).
- **`components/FocusButton.xml` & `components/FocusButton.brs`**:
  - Updated `glassPill` to use capsule `shape="pill"`, default `pillHeight = 112` (overridable via new `pillHeight` field), crisp white active plate support (`active = true`), and Windows `#2F6BFF` blue accent fill (`accentColor="0x2F6BFFF2"`).

### 2. Home, Poster Cards, Poster Rails, and Start/Hub Page
- **`components/HomeScreen.xml` & `components/HomeScreen.brs`**:
  - Placed `#07080BFF` page background and blended hero artwork (`3840x1680`) smoothly into the page with left and bottom vignettes with no hard divider seam.
  - Aligned hero copy (`heroCopy` at `[112, 276]`): blue dot + `SPOTLIGHT` kicker, 128pt bold title, meta line (`Movie · 2024 · Drama · 2h 6m · 4K`), solid blue `Play` pill (`accent = true`) + glass `Details` pill, pagination dots, and moved initial `rails` up to `y = 936` so Continue Watching and Trending Movies both sit onscreen matching `home.png` (scrolling smoothly to `840 - railOffset` when browsing rails).
- **`components/PosterCard.xml`, `components/PosterCard.brs`, `components/PosterRail.xml`, `components/PosterRail.brs`, & `source/focus.brs`**:
  - Resized Continue Watching landscape cards to `840x472` (`pitch = 872`, `loadWidth = 400`, `loadHeight = 225`) with internal bottom gradient scrim (`innerScrim`), embedded bottom-left title (`innerTitle`), progress bar, and no duplicate external label below landscape cards.
  - Resized portrait cards to Windows `336x504` (`pitch = 368`, `loadWidth = 300`, `loadHeight = 450`, `railVisibleCount = 9–10` across screen) and updated `railRowHeight` (`600` landscape, `680` portrait), keeping `railLiveNodeEstimate` max live nodes at `1272` (`< 1500` budget).
  - Added `alwaysCaption` field on `PosterRail`/`PosterCard` for screens showing persistent captions below portrait posters.
- **`components/StartScreen.xml` & `components/StartScreen.brs`**:
  - Adjusted hero layout (`[112, 320]`), compact `Browse Home` (blue accent) and `Search` pills, `y = 936` initial rows, and `512` pitch (`[1.0, 1.0]` scale) for the new `ChannelTile` dimensions.

### 3. Details (Film Collection & Series Season Dropdown / Episode List)
- **`components/DetailsPanel.xml`, `components/DetailsPanel.brs`, & `components/DetailsExtras.brs`**:
  - Replaced the bottom `"Back"` action button with the bare top-left back arrow (`[80, 64]`, `backArrow` + drop shadow + focus ring).
  - Added `358x538` rounded poster card on the left (`[112, 232]`) and aligned right-column copy (`[536, 232]`): `FILM`/`SERIES` badge pill, bold 96pt title, meta + inline quality chip, action pill row (`Play`, `Add to My List`/`In My List`, `Versions`, `Watch on`, and `IMDb [score /10]` pill containing the yellow `#F5C518` IMDb chip), and synopsis directly underneath.
  - Added frosted `Season N ▾` pill button (`seasonDropBtn`) with navigable glass dropdown overlay (`seasonMenu`) showing episode counts and active checkmark, plus vertical windowed episode rows (`2048x158`, `224x126` masked still thumbnail with slate fallback and progress bar, blue `S01E01` code, title, runtime, and synopsis).

### 4. Live TV & TV Guide
- **`components/ChannelTile.xml` & `components/ChannelTile.brs`**:
  - Removed the dark `#161616` card box and `cornerRadius`; sized channel tiles to `480x270` (`MaskGroup` + rounded glass rim) with channel name cleanly beneath (`y = 284`) and optional `UK` chip.
  - Added deterministic `channelHue(name)` (`hash * 33 + charCode mod 360`) and `channelHslHex` gradients (`hsl(h, 42%, 30%)` to `hsl(h, 30%, 12%)`), plus up to 3 uppercase wordmark initials (`channelWordmark`) when no logo is loaded.
- **`components/LiveScreen.xml`, `components/LiveScreen.brs`, & `components/TVMScene.brs`**:
  - Changed `LiveScreen` default `m.listMode = true` so opening Live TV shows the channel browser matching `live.png`.
  - Replaced scattered bottom buttons with one glass capsule bar (`Choose channels | Login | Playlist | Guide`), wired `Login` (`xtreamServer`) in `TVMScene.brs`, and laid out `7` channels per row (`pitch = 512`, row pitch `440`). Back inside `GuideGrid` returns to the channel browser; Back on the channel browser returns to the previous screen.
- **`components/GuideGrid.xml` & `components/GuideGrid.brs`**:
  - Updated margins (`112` safe left), capsule toolbar pills, red `NOW` badge (`0xE5484DFF`) atop the current-time vertical marker, frosted bottom info card, and white `Watch` pill.

### 5. Library, Catalog, and Search
- **`components/LibraryScreen.xml`, `components/LibraryScreen.brs`, & `components/TVMScene.brs`**:
  - Replaced legacy Netflix-style chrome ribbon and hero with `NavStrip` (`activeId="library"`), counts kicker (`N SAVED · X FILMS · Y SERIES`), `Library` title, segmented filter glass capsule (`All | Movies | Series`) alongside `Sort` capsule (`Recently saved`, `Title A-Z`, `Newest year`), and `Movies` / `Series` portrait rails (`alwaysCaption="true"`). Wired `handleNavAction` in `onLibraryAction`.
- **`components/CatalogScreen.xml` & `components/CatalogScreen.brs`**:
  - Aligned safe margins (`112`), heading spacing (`y = 248`), `#07080BFF` backdrop, and persistent captions for portrait `Movies`/`Series` views.
- **`components/SearchPanel.xml`, `components/SearchPanel.brs`, & `components/TVMScene.brs`**:
  - Migrated Search to `NavStrip` (`activeId="search"`), flat full-width search bar (`#07080BF2` wash) with magnifying glass icon, query text, `Keyboard`/`Clear`/`Close` glass pills, hairline underline, `960x540` landscape `Top Result` feature card with scrim + metadata overlay, and `Matches · N` portrait rail underneath (keeping on-screen remote keys when query has no results yet). Wired NavStrip navigation out of Search in `TVMScene.brs`.

### 6. Settings, Profile Menu (`YouMenu`), and Player Controls
- **`components/SettingsScreen.xml` & `components/SettingsScreen.brs`**:
  - Aligned safe insets (`[112, 100]` nav, `[1140, 136]` content), `#07080BFF` background, pill search bar and pill active category plate (`0xF5F7FAFF`), and glass chevron pills (`▾`) for dropdown preference rows.
- **`components/YouMenu.xml` & `components/YouMenu.brs`**:
  - Converted the oversized panel to a compact frosted glass popover (`[2760, 196]`, `width="960"`) anchored beneath the top-right profile orb over a dimmed scrim, with bright `0xF5F7FAFF` row focus highlight matching `profile-menu.png`.
- **`components/PlayerScreen.xml`, `components/PlayerScreen.brs`, & `components/PlayerExtras.brs`**:
  - Replaced tiny icon-only back control with `< Back to browse` glass pill, centered `NOW PLAYING` + Title header, removed chunky rectangular `transportShelf` panel in favor of gradient vignette scrim, refined the `3200`-unit seek bar (`barTrack`, blue `#5B92FF` `barFill`, white `barThumb`), separated elapsed left and duration right labels, updated `Skip credits` / `Skip intro` and `UP NEXT` card pills (`Play now` light plate + `Cancel` glass pill), and added `syncSkipRecapPosition` so Skip credits sits cleanly above the `UP NEXT` card (`y = 1212`) whenever both appear.

### 7. Username or Email Sign-In (`validateSignInInput`)
- **`source/accountCopy.brs`**:
  - Added `validateSignInInput(value)` and `tvmAccountValidateSignIn(value)`:
    - Empty/blank returns `"Enter your email address or username."`.
    - Non-`@` values of 2–32 characters starting with an ASCII letter or digit and containing only letters, digits, `.`, `_`, or `-` (`acIsLetterOrDigit`) return `""`.
    - Anything else falls through to `validateEmailInput(trimmed)`.
- **`components/AccountScreen.brs` & `components/TVMScene.brs`**:
  - Updated sign-in flow (`phase = "signin_email"`, `editEmail` / `advanceAccountStep` / `submitAccount` when not registering) to validate with `validateSignInInput`, set keyboard domain `"default"`, and label/prompt the field `"Email or username"`.
  - Kept sign-up (`register_email`, `isReg = true`) strictly email-only (`tvmAccountValidateEmail`).
- **`scripts/accountCopy.mjs` & `scripts/accountCopy.test.mjs`**:
  - Mirrored `validateSignInInput` in JS and added JS + `brs@0.45.0` runtime unit assertions covering empty input, valid usernames (2–32 chars, dot/underscore/dash), invalid usernames falling through to email check (1 char, 33 chars, leading dot, spaces), valid emails, and invalid emails.

---

## Side-by-Side Visual Verification

`apps/roku/scripts/` had no standalone headless SceneGraph PNG renderer, so created `<work>/roku-work/render.mjs`, which parses active dimensions/colors from the edited `.xml`/`.brs` files and renders 9 views (`1920x1080` at 0.5x of 4K) via Chrome headless using the shipped `fonts/Geist-*.ttf`, `images/glass/*.png`, `images/chrome/*.png`, and `images/icons/*.png` assets, then inspected them side-by-side against `<work>/roku-ref/`:
- `roku-home.png` vs `home.png`
- `roku-details.png` vs `details-series-open.png`
- `roku-live.png` vs `live.png`
- `roku-library.png` vs `library.png`
- `roku-search.png` vs `search.png`
- `roku-settings.png` vs `settings-language.png`
- `roku-profile-menu.png` vs `profile-menu.png`
- `roku-guide.png` vs `guide.png`
- `roku-player.png` vs `player-extras.png`

During visual comparison, caught and fixed:
1. Search `Top Result` initially built as a portrait-left card instead of Windows' `960x540` landscape hero card (`SearchPanel.xml`/`.brs`).
2. Player `Skip credits` button colliding with `upCard` when both were visible simultaneously (added `syncSkipRecapPosition` in `PlayerScreen.brs` / `PlayerExtras.brs`).
3. Episode thumbnail container missing a dark slate fallback backing behind masked stills (`DetailsPanel.brs`).

---

## Tests Updated (and Why)

1. **`apps/roku/scripts/roku143.test.mjs` (line 59)**:
   - Updated regex `id="pillGlass"[^>]+tintColor="0x12141AFF"` -> `tintColor="0x12151CA8"` because `NavStrip.xml` switched from an opaque dark fill to a translucent smoked glass capsule.
2. **`apps/roku/scripts/focus.test.mjs` (lines 15–21, 179–182, 312–313)**:
   - Updated JS reference constants to match `source/tokens.brs`, `source/focus.brs`, `PosterCard.brs`, and `PosterRail.brs`: `tvmSafeLeft = 112`, `tvmSafeRight = 3728`, `railRowHeight("landscape") = 600`, `railRowHeight("portrait") = 680`, `PORTRAIT = { pitch: 368, width: 336 }`, `LANDSCAPE = { pitch: 872, width: 840 }`.
3. **`apps/roku/scripts/fixtures/focus-cases.json`**:
   - Updated `railVisibleCount` test cases (`pitch 368/width 336 -> 9`, `pitch 872/width 840 -> 4`) and `railRowHeight` expected values (`landscape -> 600`, `portrait -> 680`) pinned to the previous card and margin layout.
4. **`apps/roku/scripts/accountCopy.mjs` & `apps/roku/scripts/accountCopy.test.mjs`**:
   - Added `validateSignInInput` JS mirror and new JS + BrightScript runtime test assertions (did not relax any existing test).

---

## Verification Results (Run After Final Edit)

All commands executed against `C:/Users/Gathe/Desktop/TVM/apps/roku/`:
- `npx --yes brighterscript@0.73.5 --project C:/Users/Gathe/Desktop/TVM/apps/roku/bsconfig.json`: **0 errors** (`BS_EXIT=0`)
- `node --test C:/Users/Gathe/Desktop/TVM/apps/roku/scripts/`: **458 passed, 0 failed, 0 skipped** (`TEST_EXIT=0`, `node budget: max live nodes = 1272`)
- `node C:/Users/Gathe/Desktop/TVM/apps/roku/scripts/check.mjs`: **passed** (`CHECK_EXIT=0`; hardware installation and playback still required on a physical Roku)
- `node C:/Users/Gathe/Desktop/TVM/apps/roku/scripts/package.mjs`: **passed** (`Wrote C:\Users\Gathe\Desktop\TVM\apps\roku\tvm-roku.zip (281 files)`, `PKG_EXIT=0`)

## Modified & Scratch Paths

### Modified (`C:/Users/Gathe/Desktop/TVM/apps/roku/` only)
- `source/accountCopy.brs`, `source/focus.brs`, `source/theme.brs`, `source/tokens.brs`
- `components/AccountScreen.brs`, `components/BrandLockup.brs`, `components/CatalogScreen.brs`, `components/CatalogScreen.xml`, `components/ChannelTile.brs`, `components/ChannelTile.xml`, `components/DetailsExtras.brs`, `components/DetailsPanel.brs`, `components/DetailsPanel.xml`, `components/FocusButton.brs`, `components/FocusButton.xml`, `components/GlassPanel.brs`, `components/GuideGrid.brs`, `components/GuideGrid.xml`, `components/HomeScreen.brs`, `components/HomeScreen.xml`, `components/LibraryScreen.brs`, `components/LibraryScreen.xml`, `components/LiveScreen.brs`, `components/LiveScreen.xml`, `components/NavStrip.brs`, `components/NavStrip.xml`, `components/PlayerExtras.brs`, `components/PlayerScreen.brs`, `components/PlayerScreen.xml`, `components/PosterCard.brs`, `components/PosterCard.xml`, `components/PosterRail.brs`, `components/PosterRail.xml`, `components/SearchPanel.brs`, `components/SearchPanel.xml`, `components/SettingsScreen.brs`, `components/SettingsScreen.xml`, `components/StartScreen.brs`, `components/StartScreen.xml`, `components/TVMScene.brs`, `components/YouMenu.brs`, `components/YouMenu.xml`
- `scripts/accountCopy.mjs`, `scripts/accountCopy.test.mjs`, `scripts/fixtures/focus-cases.json`, `scripts/focus.test.mjs`, `scripts/roku143.test.mjs`

### Scratch & Report (`<work>/roku-work/`)
- `render.mjs`, `roku-*.html`, `roku-{home,details,live,library,search,settings,profile-menu,guide,player}.png`, `REPORT.md`
