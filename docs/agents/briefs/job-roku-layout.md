Job: ROKU LAYOUT = WINDOWS LAYOUT. The owner: "TVM Roku NEEDS to match TVM Windows, but with Roku features." Two
agents do this in parallel on separate files (A and B below). Read `CLAUDE.md`, `apps/roku/README.md`,
`docs/LIQUID_GLASS.md`, and `docs/1.4/report-roku-device.md` (1.5.8, what was just fixed) first.

## The target
The Windows app (`native/`) is the source of truth. Renders at 1920x1080 are in `C:/Users/Gathe/TVM-work/roku-ref/`
(home, hub, details-extras, details-series-open, live, library, search, settings-language, player-extras, guide,
profile-menu). Make more with `native/build/Release/tvm.exe --snapshot <out.png> --size 1920x1080 --screen <name>`
(names: `grep -o 'screen == L"[a-z0-9-]*"' native/src/main.cpp`; no --screen gives Home). Read the Windows code for
exact numbers: `native/src/ui/scene.cpp` (nav pill, hero, rails, page headers), `widget.cpp` (cards, tiles,
buttons), `details_screen.cpp`, `settings_screen.cpp`, `player_screen.cpp`, `pages.cpp`, `glass_styles.h`,
`theme.h`. Windows' rem is 16 px at 1920 wide; the Roku canvas is 3840x2160, so multiply by 2. Match positions,
sizes, font sizes and weights, colours, radii, spacing, focus (white ring, x1.04 poster lift), what each screen shows,
and how focus moves. Keep Roku features: the remote (Up/Down/Left/Right/OK/Back/Options), Roku's keyboard dialogs,
Roku search. Roku can't refract glass: use the existing glass 9-patch images, never flat grey boxes with outlines.

## Checking your work
The simulator: `node C:/Users/Gathe/TVM-work/roku-sim/server.mjs` (agent A uses the default port 8099; agent B sets
`PORT=8098`). It runs `apps/roku/tvm-roku.zip` (rebuild: `node apps/roku/scripts/package.mjs`) with brs-engine +
brs-scenegraph. `window.press('Down')` sends keys, `window.tvmLog` is the console. Drive it with playwright-core from
`apps/ui` (`chromium.launch({ channel: 'chrome' })`), screenshot each screen next to its Windows render, and iterate.
The simulator does NOT enforce Roku's thread rules: `node --test apps/roku/scripts/` includes thread-check.mjs,
which does. Never create roUrlTransfer or other MAIN|TASK-only objects in component code, and declare every field you
set on a node.

## Agent A owns
HomeScreen.*, StartScreen.*, HubScreen.*, NavStrip.*, PosterCard.*, PosterRail.*, AppTile.*, ProfileOrb.*,
SearchPanel.*, FocusButton.*, GlassPanel.*, RoundRect.*, BrandLockup.*, source/tokens.brs, source/theme.brs,
source/themeGlass.brs, source/focus.brs, source/fonts.brs, and glass/app images. Order: nav pill, Home hero, rails and
cards, start page/Hub, Search.

## Agent B owns
DetailsPanel.*, DetailsExtras.brs, LiveScreen.*, ChannelTile.*, GuideGrid.*, LibraryScreen.*, CatalogScreen.*,
SettingsScreen.*, YouMenu.*, PlayerScreen.*, PlayerExtras.brs, PlayerQuality.brs. Order: Details (movie and series),
Live TV and guide, Library, Settings, profile menu, player. Use FocusButton/GlassPanel/tokens as they are; if you need
a change in an A-owned file, describe it in your reply instead of editing.

## Both
Touch only your files (TVMScene.brs only for small wiring, and say so). No git commands that change state, no version
bump or changelog, no TV password. Before you stop, run: `npx --yes brighterscript@0.73.5 --project
apps/roku/bsconfig.json`, `node --test apps/roku/scripts/`, `node apps/roku/scripts/check.mjs`,
`node apps/roku/scripts/package.mjs`. Save side-by-side screenshots to `C:/Users/Gathe/TVM-work/roku-work/layout-a/` or
`layout-b/`. Reply with: per screen, the differences fixed, what still differs and why, files touched, check results.
