Job: ROKU SCREENS COPY WINDOWS (Gemini, agent 2). The owner wants the Roku app to mimic the Windows app's UI, because
Windows is well optimised. Read `CLAUDE.md`, `apps/roku/README.md`, `docs/LIQUID_GLASS.md` and
`docs/1.4/report-roku-windows.md` first.

The target is the Windows app. Its renders (1920x1080) are in `C:/Users/Gathe/TVM-work/roku-ref/`: home, hub,
details-extras, details-series-open, live, library, search, settings-language, player-extras, guide, profile-menu.
The Windows code is the source of truth for sizes, spacing, colours, focus and motion: `native/src/ui/scene.cpp`
(Home, rails, nav pill, page headers), `widget.cpp` (cards, channel tiles, buttons), `details_screen.cpp`,
`settings_screen.cpp`, `player_screen.cpp`, `glass_styles.h`, `theme.h`. Its rem is 16 px at 1920 wide; on the Roku's
3840x2160 canvas multiply by 2. Copy Windows' approach to performance too: draw once and reuse, no per-frame work.

## Your screens (only edit these)
components/HomeScreen.*, DetailsPanel.*, DetailsExtras.brs, PosterCard.*, PosterRail.*, NavStrip.*, LiveScreen.*,
ChannelTile.*, GuideGrid.*, LibraryScreen.*, CatalogScreen.*, SearchPanel.*, SettingsScreen.*, YouMenu.*,
PlayerScreen.*, PlayerExtras.brs, FocusButton.*, GlassPanel.*, source/tokens.brs, source/theme.brs, source/focus.brs,
and glass images. Another Gemini agent owns sign-in, the QR code, StartScreen, BrandLockup, intros and TVMScene's
sign-in code: don't touch those. If you need a change in TVMScene.brs outside sign-in, keep it small and say so.

## Do
For each screen, in this order: Home, Details, Live TV, Library, Search, Settings, profile menu, player.
1. Compare the Roku screen with the Windows render and the Windows code, and list every difference (position, size,
   font size and weight, colour, corner radius, spacing, focus look, what is shown).
2. Fix them. Focus: exactly one focused item, Windows' white focus ring and ×1.04 poster lift; unfocused buttons are
   plain text or resting glass, never looking selected.
3. Check it in the Roku simulator (below) with a screenshot, next to the Windows render. Repeat until they match as
   closely as Roku allows.

## The simulator
`$env:PORT=8098; node C:/Users/Gathe/TVM-work/roku-sim/server.mjs` serves http://localhost:8098 (the other agent uses
8099). It runs brs-engine 2.7.3 + brs-scenegraph 0.7.3 on `apps/roku/tvm-roku.zip`; rebuild the zip with
`node apps/roku/scripts/package.mjs` and reload. `window.press('Down')` sends remote keys (Up, Down, Left, Right,
Select, Back, Home, Info), `window.tvmLog` has the console. Drive it with playwright-core from `apps/ui`
(`chromium.launch({ channel: 'chrome' })`). Sign-in may not work in the simulator yet (the other agent is on it): if
you can't reach your screens, you may temporarily set the start screen to Home in a scratch copy, never in the repo.

## Rules
Works with a TV remote only; Back always goes back. Keep behaviour and data the same. No git commands that change
state; no version bump or changelog. Before you stop run: `npx --yes brighterscript@0.73.5 --project
apps/roku/bsconfig.json`, `node --test apps/roku/scripts/`, `node apps/roku/scripts/check.mjs`,
`node apps/roku/scripts/package.mjs`.

## Report
`C:/Users/Gathe/TVM-work/roku-work/REPORT-screens.md`: per screen, the differences found and fixed, side-by-side
screenshots (`C:/Users/Gathe/TVM-work/roku-work/shots-screens/`), files touched, checks, what still differs and why.
Then stop.
