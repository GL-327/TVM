Job: ROKU LOOKS LIKE WINDOWS (Gemini). Make the Roku app (`apps/roku`, BrightScript/SceneGraph) look and behave like the Windows app, screen by screen. The owner tried 1.5.1 on a real Roku and said it "needs a lot of work": make it identical to the PC version.

Read first: `CLAUDE.md`, `apps/roku/README.md`, `docs/LIQUID_GLASS.md`. The target is the Windows app as it renders today. Its screenshots (1920x1080) are in `C:/Users/Gathe/TVM-work/roku-ref/`: home, hub, details-extras, details-series-open, live, library, search, settings-language, player-extras, guide, profile-menu. Open and study every one before you change anything. The Windows code is in `native/src/ui/` (scene.cpp, widget.cpp, details_screen.cpp, settings_screen.cpp, player_screen.cpp) if you need exact sizes, colours or spacing: convert its rem values (16 px at 1920 wide) to the Roku's 3840x2160 canvas by multiplying by 2.

## Do, in this order (Home first: it is what the owner sees)
1. **Top navigation:** the centred glass pill (Home · Movies · Series · Live TV · Library · search icon), the selected tab on a light plate with dark text, the TVM wordmark top left and the profile orb top right. Same order, sizes and spacing as `home.png`.
2. **Home:** full-bleed hero with the small kicker, big title, meta line (Movie · Drama · 2h 6m · 4K), a blue Play button and a glass Details button, the hero fading into the page with no hard line. Then Continue Watching (landscape cards with progress bars, titles on the art) and poster rails, with the same card sizes, gaps and headings.
3. **Details:** match `details-extras.png` / `details-series-open.png`: backdrop, poster, title, meta, blue Play plus glass buttons, IMDb chip, synopsis, collection and episode rows.
4. **Live TV:** match `live.png`: each channel tile coloured from its name (hue = hash*33 + char code over the name, mod 360; gradient hsl(h,42%,30%) to hsl(h,30%,12%)), logo or up to three initials, name under the tile; the actions in one glass bar.
5. **Library:** match `library.png`: kicker with counts, heading, All / Movies / Series in one glass capsule, Sort beside it, then Movies and Series grids.
6. **Search, Settings, profile menu, guide and the player's controls:** match their screenshots.

## Rules
- It must still work with a TV remote only: every screen reachable, focus always visible (the white focus ring as on Windows), Back always goes back, no dead ends. Keep the existing behaviour and data (sign-in, sync, profiles, intros, start page); this job changes the look and layout, not what the screens do.
- Roku can't refract glass. Fake it with the existing pre-rendered glass art (`apps/roku/scripts/make-glass.mjs` makes 9-slice PNGs): a translucent frosted fill, a soft bright rim, a subtle top highlight. Never a flat grey box with an outline.
- Geist is the font if `apps/roku` already ships it; otherwise keep the current font.
- Keep it fast on a cheap Roku: no per-frame work on rails, reuse nodes, keep images at display size.
- Touch only `apps/roku/`. No git commands that change state. Don't bump versions or edit the changelog: the lead does the release.
- Scratch files go in `C:/Users/Gathe/TVM-work/roku-work/`, never in the repo.

## Check before you stop
- `npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json` has no errors.
- `node --test apps/roku/scripts/` passes. Update tests only where they pinned the old layout, and say which.
- `node apps/roku/scripts/check.mjs` and `node apps/roku/scripts/package.mjs` succeed.
- If there is a way to render Roku screens to PNG without a device (look in `apps/roku/scripts/`), render Home, Details, Live TV and Library and compare them side by side with the Windows screenshots. Fix what differs.

## Report
Write `C:/Users/Gathe/TVM-work/roku-work/REPORT.md`: what changed per screen, the files touched, the check results, anything that couldn't match Windows and why, and what to test on the real Roku. Then stop.
