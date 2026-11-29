Job: ROKU 1.5.10, FAST (Gemini 4 Neon). The owner tested Roku 1.5.9 on their Roku Streaming Stick 4K (Roku OS 16.0.4)
at 2:30 am and needs this before work. Read `CLAUDE.md` and `apps/roku/README.md`, then fix, in this order:

1. **It froze.** Find what can hang. Look for anything blocking the render thread (Wait, Sleep, sync HTTP, big loops in
   init/onKeyEvent/observers), observers that loop by re-setting their own field, endless timers, and Task results
   nobody consumes. `node --test apps/roku/scripts/` includes thread-check.mjs: extend it if you find a new hang pattern.
2. **No animation on start-up.** The TVM loading/start animation doesn't play. Make it play, and make it high
   resolution: render its frames/images at 3840x2160 (the Roku canvas), never upscaled from small images.
3. **The channel icon doesn't look right** on the Roku home screen (the TVM tile looked off-centre with bars at the
   sides). Make correct manifest artwork from the TVM logo (search `apps/ui/public` and `native/assets` for it):
   `mm_icon_focus_fhd` 540x405, `mm_icon_focus_hd` 290x218, `splash_screen_fhd` 1920x1080 and `splash_screen_uhd`
   3840x2160 if the manifest supports it, centred, no letterbox bars, the TVM blue/violet background. Check the
   manifest keys against Roku's docs.
4. **No cut-off:** every screen must sit inside Roku's title-safe area (about 5% in from each edge: 192 px left/right
   and 108 px top/bottom on the 3840x2160 canvas). The 1.5.9 layout moved some pages to a 40 px (1080p) margin; move
   everything back inside the safe area, keeping the Windows proportions.
5. **Bigger:** icons, app tiles and text a bit bigger (about 1.2x) so they read from the sofa. Keep the layout's
   proportions.
6. **4K by default:** playback must pick the highest resolution the TV can play, 2160p when it exists, unless the TV
   or the stream truly can't (check with roDeviceInfo: CanDecodeVideo for HEVC/AV1/VP9, GetVideoMode/GetDisplayMode).
   If the first source isn't 4K, or a 4K source fails to start, keep trying the next best 4K source before falling
   back. Keep the Versions button so the viewer can reroll to another version at any time. Mirror how Core ranks
   versions (`apps/core`, original-language audio first).

## Rules
Touch only `apps/roku/`. No git commands that change state; no version bump or changelog. Don't use the TV unless
`node apps/roku/scripts/device.mjs info` shows TVM open (someone may be watching). Before you stop run:
`npx --yes brighterscript@0.73.5 --project apps/roku/bsconfig.json`, `node --test apps/roku/scripts/`,
`node apps/roku/scripts/check.mjs`, `node apps/roku/scripts/package.mjs`. Work fast: aim to finish within an hour.

## Report
Write `C:/Users/Gathe/TVM-work/roku-work/REPORT-1510.md`: each item, its cause and fix, files touched, check results.
Then stop.
