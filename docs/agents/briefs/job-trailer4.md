Job: TVM TRAILER v4, ANIMATED (Gemini). Make the finished trailer video. The owner chose the voice and recorded the
exact timing; you animate to it. Work only in `C:/Users/Gathe/TVM-work/trailer4/` (make `video/` there). Never touch
the repo and never upload anything.

## Inputs
- Voice: `C:/Users/Gathe/TVM-work/trailer4/final/voice-nicole.wav` (American woman, Kokoro af_nicole, about 37 s).
  Another agent is still making it: build everything else first, then wait for this file (check every minute).
- Word timings for captions: `final/words.json` ([{word, start, end}]) and `guide-timing.json` (13 phrases, start/end).
- The script (phrase: what's on screen):
  1 "Lights off... newbie." Dark room, a light-switch click (SFX) at 0.0 s, the screen goes black, two eyes or a
    TV glow appear. Playful and teasing, tasteful.
  2 "Every film. Every show. One app." Posters fly in, then collapse into the TVM logo.
  3 "This is TVM." The logo lands with a hit on the music.
  4 "Two friends built it with an army of AI agents." Code and agent chat bubbles stream past.
  5 "Windows, web, iPhone, Android, even your Roku." Devices pop in one per word, on the word.
  6 "Four K, original audio, Liquid Glass everywhere." 4K badge, audio waveform, the glass nav pill.
  7 "Free live TV, with a real guide." The Live TV channel grid.
  8-9 "The first review? It looks like a database." A spreadsheet-looking UI with a record scratch, beat.
  10-11 "So they rebuilt it. Five times." Five quick wipes between versions, ending on today's Home.
  12 "Psst. It never asks if you're still watching." Music drops, close and quiet, a sofa or a cosy screen.
  13 "TVM. Hit play." Logo, Play button pressed, end card.
- App visuals: real TVM screens at 1920x1080 in `C:/Users/Gathe/TVM-work/roku-ref/` (home, hub, details, live,
  library, search, settings, player, guide) and `C:/Users/Gathe/AppData/Local/Temp/claude/2a87d3438d861033/8f9981ad-7821-4347-8e69-aba87845df27/scratchpad/after/`.
  The TVM logo is in the repo: search `C:/Users/Gathe/Desktop/TVM/apps/ui/public` and `native/assets` for tvm logo
  files (read only; copy into your folder).

## Make
- 1080x1920 (vertical), 30 fps, H.264 + AAC, at most 15 MB, as long as the voice plus about 1 s of end card.
- Every cut, pop and caption lands on the voice: use the word timings. Captions word by word, big, bottom third,
  current word highlighted in TVM blue (#2F6BFF), never covering faces or the logo.
- Music: an original score you synthesise in code (no copyrighted music): punchy, modern, ducked under the voice,
  dropping out for line 12. SFX: light click, whooshes, logo hit, record scratch, all synthesised or CC0.
- Look: TVM's dark navy with blue and violet glows, Liquid Glass panels, Geist font if you can get it under the SIL
  OFL (else Inter).
- Tools: use what makes this best, and install what you need from official sources (npm, pip): for example
  Remotion (`npx create-video@latest`, render with `npx remotion render`), or three.js + @pixiv/three-vrm for a 3D
  anime narrator if you find a VRM model whose licence allows modification and use in a video (record the source
  and licence). ffmpeg is on PATH, Node and Python are installed, the GPU is an RTX 5070.

## Before you stop
- Render `video/TVM-trailer-v4.mp4`, then a contact sheet with one frame per second (`video/contact.png`) and look at
  it: fix anything off-beat, cut off, unreadable or ugly, and render again.
- Report to `video/REPORT.md`: tools used, the length, size and resolution, sources and licences for every asset,
  and anything not finished. Then stop: the owner approves before it goes live.
