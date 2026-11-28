# Roku UI Alignment Report (`apps/roku` vs Windows Native UI)

## Summary

Aligned the Roku SceneGraph interface (`apps/roku/`) across Home, Details (movie & series), Live TV + Guide, Library + Catalog, Search, Settings, the profile menu (`YouMenu`), and the Player (`PlayerScreen` + `PlayerExtras`) on Roku's `3840x2160` 4K coordinate system (`1 rem` on `1920x1080` Windows = `32` canvas units on `3840x2160` Roku = `2x` pixel coordinates).

All edits stayed strictly within the allowed screen/component/material files. Sign-in, QR pairing, `StartScreen`, `BrandLockup`, franchise intros, and `TVMScene.brs` account/sign-in paths were not modified.

---

## Global Material, Tokens & Shared Components

- **`scripts/make-glass.mjs` + regenerated `images/glass/*.png`**:
  - Reduced native 9-patch heights (`pill`: `192x72r36`, `tab`: `160x72r24`, `chip`: `120x60r30`, `card`: `128x128r24`, `panel`: `256x256r40`) so `84-88px` NavStrip pills and action buttons render cleanly without vertical clamping.
  - Replaced wide blur halos on `*-focus-glow.9.png` and `focus-ring.9.png` (`96x96`, inset `42`) with a crisp `4px` `#F5F5F5` outer focus ring matching Windows focus outlines.
  - Updated corner radii on `mask-wide.png` (`r=27`) and `mask-portrait.png` (`r=40`).
- **`source/tokens.brs`**:
  - Normalized focus scale and glass surface tokens: `tvmFocusScale = 1.04`, `tvmPosterFocusScale = 1.04`, `tvmPillFocusScale = 1.04`, `tvmGlassTint = "0x161922C8"`, `tvmGlassTintFocused = "0x242A38E6"`, `tvmGlassTintPressed = "0x2E3546EE"`, `tvmGlassRimOpacity = 0.72`.
- **`components/GlassPanel.brs`**:
  - Softened `blurArt` (`opacity = 0.22`, `[12, 12]`) and gated unfocused glow (`m.glow.visible = m.top.focused`).
- **`components/FocusButton.xml` & `components/FocusButton.brs`**:
  - Added `pillShape` (default `"tab"`, `r=24`) and resting dark glass background for standalone secondary buttons (`not quiet`), compact sizing (`+92`, min width `168`, font `32`), centered glyph+label alignment, and transparent rest state on `transport` / `transportPlay` (rounded hover plate + white ring only when focused).
- **`components/NavStrip.xml` & `components/NavStrip.brs`**:
  - Positioned wordmark at `x=112`, compact centered glass capsule (`900px` wide at `[1470, 64]`, `88px` tabs cleanly inset), and circular `ProfileOrb` at `[3624, 68]` with `orb-halo.png` ring.
  - Synced `m.global.profileName` in `onProfile()` (fixing missing profile initial on off-Home screens) and cleared stale `backdropUri` when off Home.
- **`components/PosterRail.brs` & `components/PosterCard.brs`**:
  - Removed unfocused sibling opacity dimming (`card.dimmed = false`) and smoky `m.glow`.
  - Muted unfocused card captions (`tvmMuted()` -> `tvmText()` on focus) and hid progress bars on portrait cards (`if m.landscape and ratio > 0`).
- **`components/TVMScene.brs` (minimal non-sign-in change)**:
  - Added a 4-line visibility guard after `updateBackHint()` inside `navigate()` and `renderStack()` to hide `m.backHint` when the visible screen is `"details"`, `"settings"`, or `"guide"` (where those screens render their own back navigation), avoiding duplicate `< Back` pills. No sign-in, device pairing, account, or intro logic was altered.

---

## Screen-by-Screen Comparison & Fixes

### 1. Home (`HomeScreen.xml`, `HomeScreen.brs`)
- **Differences identified**: Hero copy sat too low near `Continue Watching` on event spotlights, motion animations could reset `heroCopy`, and bottom hero vignette faded too high.
- **Fixes applied**: Aligned `heroCopy` at `[112, 700]` (`552` on Event), synchronized `m.heroEnterPos` interpolator and `syncHeroMotion` so animations preserve target coordinates, tuned `bold 104` title / `medium 30` meta / `88px` `tab` buttons (`Watch the saga` / `Play`, `Details`, `Surprise me`), aligned `rails` at `[0, 1132]`, and deepened the bottom hero vignette fade.
- **Verification**:
  - Windows refs: `<work>/roku-ref/home.png`, `<work>/roku-ref/hub.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-home.png`, `<work>/roku-work/shots-screens/s6-home-rails.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-home.png`, `<work>/roku-work/shots-screens/compare-home-rails.png`

### 2. Details — Movie & Series (`DetailsPanel.xml`, `DetailsPanel.brs`, `DetailsExtras.brs`)
- **Differences identified**: Duplicate `< Back` chrome from `TVMScene`, oversized action buttons, missing resting dark glass on secondary actions, and translucent `seasonMenu` letting underlying `S01E01` text bleed through.
- **Fixes applied**: Rendered bare `<` back chevron at `[84, 60]` with circular `orb-halo.png` ring; added bottom solid `#07080B` backdrop fill under rails/episodes; positioned `posterCard` `[112, 736]` and `copyGroup` `[516, 736]` with `86px` `tab` buttons (`pill` for IMDb rating badge); set resting dark glass on `In My List` / `Versions` / `IMDb`; placed `picker` & `collectionHost` at `y=1320` (`visibleMax = 4` episode rows, `alwaysCaption = true` on collection rail); darkened `seasonMenu` panel (`0x131722FA`) and active row highlight (`0x242A38F2`) with crisp focus ring.
- **Verification**:
  - Windows refs: `<work>/roku-ref/details-extras.png`, `<work>/roku-ref/details-series-open.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-details.png`, `<work>/roku-work/shots-screens/s6-details-series.png`, `<work>/roku-work/shots-screens/s6-details-series-open.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-details-movie.png`, `<work>/roku-work/shots-screens/compare-details-series.png`

### 3. Live TV & Guide (`LiveScreen.*`, `ChannelTile.brs`, `GuideGrid.*`)
- **Differences identified**: `"Choose channels"` clipped inside action capsule, channel row heading sat too close to focused tile top focus ring, Guide channel numbers fell back to `0` and channel names like `"BBC Parliament"` truncated, and Guide bottom info card smeared background art without NOW / Watch contrast.
- **Fixes applied**: Widened `actionSpec` (`Choose channels` w=316), aligned header/capsule (`y=212/244/344/452/520`, `72px` highlight inside `88px` capsule), increased `LiveScreen` channel row spacing (`ry = (rowIndex - firstRow) * 440`, `tile` at `ry + 72`) so the top focus ring clears group headings cleanly, restored `1.04` focus scale & muted unfocused captions in `ChannelTile.brs`, updated `GuideGrid` toolbar to `tab` pills with resting glass, fixed `1`-based channel numbering (`i + 1` fallback), widened channel names so `"BBC Parliament"` renders untruncated, added red `#E5484D` NOW dot + line + airing bar, and cleaned `drawGuideInfo` bottom card (removed smeared `backdropUri`, added red `NOW` badge and light `#F5F7FA` `Watch` button).
- **Verification**:
  - Windows refs: `<work>/roku-ref/live.png`, `<work>/roku-ref/guide.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-live.png`, `<work>/roku-work/shots-screens/s6-guide.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-live.png`, `<work>/roku-work/shots-screens/compare-guide.png`

### 4. Library & Catalog (`LibraryScreen.*`, `CatalogScreen.*`)
- **Differences identified**: `"Sort: Recently saved  ▾"` truncated inside `sortGlass`, Sort pill lacked resting dark glass, and `CatalogScreen` lacked the matching `"CATALOGUE"` kicker.
- **Fixes applied**: Widened `sortGlass` to `500` (`28px` font) with resting dark glass (`tvmGlassTintFocused` + white focus ring when focused), added `"CATALOGUE"` kicker and matched layout margins on `CatalogScreen`.
- **Verification**:
  - Windows ref: `<work>/roku-ref/library.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-library.png`, `<work>/roku-work/shots-screens/s6-catalog.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-library.png`

### 5. Search (`SearchPanel.xml`, `SearchPanel.brs`)
- **Differences identified**: The bottom-right `"Search"` key used `variant="primary"` (`480x144`, left-aligned text), making it taller, wider, and misaligned relative to `384x112` `"keywide"` buttons (`Keyboard`, `Space`, `Delete`, `Clear`); search input focus state was visually faint (`pillRing` hidden).
- **Fixes applied**: Styled the `"Search"` key using `variant="glassPill"` (`pillShape="tab"`, `pillWidth=384`, `pillHeight=112`, `accent=true`, `accentColor="0x2F6BFFFF"`, `[x + 8, r * 140 + 8]`) so row 4 matches uniformly; enabled subtle focused input container (`pillRing` width `2860`) + stronger hairline (`height=3`) when `"pill"` is focused; aligned `lede` match count (`"N matches"`) and `topSectionLbl` / `topCard` (`[112, 438]` / `[112, 502]`) for search results (`Top Result` 16:9 card + `"All results"` portrait rail).
- **Verification**:
  - Windows ref: `<work>/roku-ref/search.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-search.png`, `<work>/roku-work/shots-screens/s6-search-results.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-search.png`

### 6. Profile Menu (`YouMenu.xml`, `YouMenu.brs`)
- **Differences identified**: Width `640` (`rowW=600`) truncated `"Choose where to go or Back to c..."` and `"Greeting, continue watching, ap..."`, and focused row lacked Windows' accent fill + outer white focus outline.
- **Fixes applied**: Widened menu panel to `696` (`[3032, 172]`, `rowW=656`, text `width=624`), enabled blue accent focus fill (`0x2F6BFFDD`) + crisp outer `focus-ring.9.png` (`[-14, -14]`, `+28`) on focused rows, and adjusted bottom panel padding (`152 + count * 98 + 28`).
- **Verification**:
  - Windows ref: `<work>/roku-ref/profile-menu.png`
  - Roku shot: `<work>/roku-work/shots-screens/s6-profile-menu.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-profile-menu.png`

### 7. Settings (`SettingsScreen.xml`, `SettingsScreen.brs`)
- **Differences identified**: Focus ring inset (`[x - 8, y - 8]`, `w + 16, h + 16`) sat slightly inside border rims, and toggle switch tracks (`138x76`, `58x58` dot) looked oversized compared to Windows `44x24` CSS switches.
- **Fixes applied**: Adjusted `focus-ring.9.png` offset in `settingPlate()` to `[x - 14, y - 14]`, `w + 28, h + 28` so white focus rings wrap cleanly around category tabs and focused setting rows; refined toggle switches to `100x54` track + `42x42` dot matching Windows segmented/pill balance.
- **Verification**:
  - Windows ref: `<work>/roku-ref/settings-language.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-settings.png`, `<work>/roku-work/shots-screens/s6-settings-appearance.png`, `<work>/roku-work/shots-screens/s6-settings-appearance-focus.png`
  - Side-by-side: `<work>/roku-work/shots-screens/compare-settings.png`

### 8. Player (`PlayerScreen.xml`, `PlayerScreen.brs`, `PlayerExtras.brs`)
- **Differences identified**:
  1. Focusing the seekbar turned the entire `3232x36` bar into a solid white rectangle because `barRing` was an opaque `<Rectangle>` assigned `tvmFocus()` (`0xF5F5F5FF`).
  2. Top scrim `<Rectangle>` nodes (`[0, 320]`, `[280, 480]`, `[440, 600]`) overlapped vertically, causing two visible dark horizontal seam stripes over bright video frames.
- **Fixes applied**:
  - Replaced `barRing` solid `<Rectangle>` with a hollow 4-edge outline `<Group id="barRing">` (`[304, 1814]`, `3232x44`, faint `0xFFFFFF14` backdrop + `3px` `#F5F5F5FF` border) toggled via `m.barRing.visible = onProgress`, and brightened `barTrack` (`0xFFFFFF66` focused / `0xFFFFFF38` unfocused) so the blue fill and `30px`/`38px` white thumb stay unobscured.
  - Replaced the overlapping top scrim rectangles with four non-overlapping graduated dark bands (`160px`, `100px`, `90px`, `80px`).
- **Verification**:
  - Windows ref: `<work>/roku-ref/player-extras.png`
  - Roku shots: `<work>/roku-work/shots-screens/s6-player.png` (post-fix seekbar focus & top scrim while connecting `BBC One`), `<work>/roku-work/shots-screens/diag-series-open.png` (live playback capture on `BBC News` at `1:59:52 / 2:00:04` showing seek fill before the top-scrim seam cleanup)
  - Side-by-side: `<work>/roku-work/shots-screens/compare-player-connecting.png`, `<work>/roku-work/shots-screens/compare-player.png`

---

## Touched Repo Files (`apps/roku/`)

Shared assets / tokens / components:
- `scripts/make-glass.mjs`
- `images/glass/*.png` (regenerated card, chip, panel, pill, tab, `focus-glow.9.png`, `focus-ring.9.png`, `highlight.png`, `mask-portrait.png`, `mask-wide.png`)
- `source/tokens.brs`
- `components/GlassPanel.brs`
- `components/FocusButton.xml`, `components/FocusButton.brs`
- `components/NavStrip.xml`, `components/NavStrip.brs`
- `components/PosterCard.brs`, `components/PosterRail.brs`
- `components/HomeScreen.xml`, `components/HomeScreen.brs`
- `components/DetailsPanel.xml`, `components/DetailsPanel.brs`, `components/DetailsExtras.brs`
- `components/LiveScreen.xml`, `components/LiveScreen.brs`, `components/ChannelTile.brs`, `components/GuideGrid.xml`, `components/GuideGrid.brs`
- `components/LibraryScreen.xml`, `components/LibraryScreen.brs`, `components/CatalogScreen.xml`, `components/CatalogScreen.brs`
- `components/SearchPanel.xml`, `components/SearchPanel.brs`
- `components/YouMenu.xml`, `components/YouMenu.brs`
- `components/SettingsScreen.xml`, `components/SettingsScreen.brs`
- `components/PlayerScreen.xml`, `components/PlayerScreen.brs`, `components/PlayerExtras.brs`
- `components/TVMScene.brs` (only the `m.backHint` visibility guard on `details`/`settings`/`guide` in `navigate()` and `renderStack()`)

Note: Pre-existing uncommitted modifications from parallel work (`AccountScreen.*`, `QrCode.*`, `BrandLockup.brs`, `FranchiseIntro.*`, `TVMExtras.brs`, `TVMReleaseFeatures.brs`, `api.brs`, `localCore.brs`, `qr.brs`, `sync-assets.mjs`, `make-intro-art.mjs`, `images/chrome/lockup-mark.png`, `images/intro/*`, and `TVMScene.brs` account/device-code hunks) remain in the repository working tree untouched by this task.

---

## Check Outputs (Run After Final Edit)

1. **`npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json`**
   - Result: Exit code `0` (`Parsing files finished. (430.889ms)`, `Validating project finished. (198.832ms)`, 0 errors).
2. **`node --test apps/roku/scripts/`**
   - Result: Exit code `0` (`tests 458`, `pass 458`, `fail 0`, `cancelled 0`, `skipped 0`, `todo 0`, `duration_ms 22972.4401`).
3. **`node apps/roku/scripts/check.mjs`**
   - Result: Exit code `0` (`node budget: max live nodes = 1272`, `node budget: legacy estimate = 5160`, `Roku static/package checks passed. Hardware installation and playback are still required.`).
4. **`node apps/roku/scripts/package.mjs`**
   - Result: Exit code `0` (`Wrote C:\Users\Gathe\Desktop\TVM\apps\roku\tvm-roku.zip (288 files)`).

---

## Remaining Differences & Platform Notes

1. **Real-time backdrop blur & specular refraction**: Windows Electron (`backdrop-filter: blur(...)`) blurs live poster art behind `NavStrip`, `YouMenu`, `Settings`, and dropdowns in real time. Roku SceneGraph cannot apply live gaussian backdrop blur to dynamic children behind panels, so Roku approximates liquid glass using pre-rendered `.9.png` translucent fills, subtle `blurArt` overlays (`opacity = 0.22`), rims, and specular gloss layers.
2. **Search input paradigm**: Windows uses a frameless text field directly typed by keyboard; Roku preserves both direct `Lit_*` typing and its TV-remote 5-row on-screen QWERTY grid + `Keyboard` (`StandardKeyboardDialog`) trigger for physical remotes.
3. **Top-left `TVMScene` `< Back` hint on modals**: When opening `YouMenu` after navigating stacks where `canGoBack(m.stack)` is true (`s6-profile-menu.png`), `TVMScene.updateBackHint()` displays its global top-left `< Back` pill over `TVM` wordmark (global `TVMScene` chrome left as-is outside `details`/`settings`/`guide`).
4. **Metadata / simulator environment differences**:
   - In `Dune collection` (`s6-details.png`), upstream Wikidata/Cinemeta returned entity Q-IDs (`Q60834962`, `Q124714245`) as item titles; on the series details check in the simulator proxy (`sim-screens.mjs`), `/meta/movie/tt4574334.json` was stubbed `404` so standalone `localCore.brs` fell through cleanly to `/meta/series/tt4574334.json` for testing Season 1 episodes.
   - Windows `player-extras.png` includes mouse-hover/desktop controls (inline volume slider, playback speed `1x`, fullscreen toggle, download badge), whereas Roku intentionally instructs `"Use the TV volume buttons · OK for controls"`, keeps audio/subtitles inside `ControlCentre`, and needs physical Roku hardware verification for adaptive HLS/DRM/VOD streams beyond simulator MSE (`BBC News` / `BBC One` in Chromium).
