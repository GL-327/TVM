# TVM for the Mac

`TVM.app` opens in its own window and needs nothing installed first. It runs on macOS 12 or newer, on Apple chips and Intel.

It is made of parts TVM already had:

| Part | Where it comes from |
|---|---|
| Catalogue, sources, accounts, sync, live TV | `apps/core`, the same Core the Windows app runs, started hidden with its own copy of Node and stopped when TVM quits |
| The screens | `apps/ui`, the desktop ones |
| The player | `apps/ios/TVM/TVMVideoEngine.swift`, shared with the iPhone, with VLCKit 3.6.0 in place of MobileVLCKit 3.6.0 |
| Downloads | `apps/ios/TVM/TVMDownloads.swift`, shared with the iPhone |
| Window, menus, play keys, full screen | `Sources/`, only for the Mac |
| What the page needs to feel at home on a Mac | `shell/tvm-mac.js`, loaded before the page |

The shared Swift files keep what differs between the two inside `#if os(macOS)`.

## Build

On a Mac with Xcode's command line tools, Node 22 and pnpm:

```bash
pnpm install
pnpm --filter @tvm/core run build && pnpm --filter @tvm/ui run build
bash apps/mac/build.sh
```

`apps/mac/build/TVM-mac.zip` is the result. Without a Mac, the **Mac app** workflow on GitHub does the same on every
change, then opens the app, uses it and photographs it (`smoke/`). The zip and the pictures stay with the run. The zip is
not on TVM Downloads yet.

The app is signed with no name, because TVM has no Apple membership. A Mac asks before it opens it the first time:
System Settings, Privacy & Security, Open Anyway.

Data is in `~/Library/Application Support/TVM`. Core and the screens update themselves from the same feed as on Windows.
The app around them (window, player) changes only with a new zip.

## Against the Windows app

**Seen** means somebody looked at it working on GitHub's Mac. **Same code** means it is the part Windows or the web already
uses, and nobody has tried it on a Mac yet.

| | On the Mac | How sure |
|---|---|---|
| Opens by itself, icon, window, full screen, quits leaving nothing running | Matches | Seen |
| Sign in, profiles, sync between devices | Matches | Sign-in page seen with a test account, the rest same code |
| Hub, Home, Movies, Series, Library, Search | Matches. Drawn by the page, so small things sit a little differently | Home, Hub and Search seen |
| Title pages, versions, collections, My List | Matches | Seen, except My List |
| Films and episodes from TVM Premium | Matches: the same Core picks the same file | Not tried: needs a real account |
| MKV, MP4, HEVC, H.264, AC-3, DTS, 4K | Plays the same kinds of file. Windows uses mpv, the Mac VLC, so HDR may look a little different | H.264 in MKV seen. 4K and how smoothly it runs not tried: GitHub's Mac has no graphics card |
| Quality and version choice | Matches | Same code |
| Sound tracks | Matches, and starts on the same language | Seen |
| Subtitles in the film, and ones found online | Matches, and starts with the same choice from Settings | Seen |
| Subtitle size, colour and background | Matches. Subtitles with a style of their own (often anime) keep it, where Windows restyles them | Not seen |
| Volume to 200%, mute, night mode, speed | Matches | Not heard: GitHub's Mac has no speakers |
| Space, arrows, M, F, Esc, I, [ and ] | Matches | Seen |
| The keyboard's play and skip keys, headphone buttons | Matches, and shows in Control Centre | Not tried |
| Pictures over the timeline, chapters, skip intro and recap | Matches | Chapters and the skip button seen, a picture taken |
| Next episode through the whole episode, Up next | Matches | Same code |
| Sleep timer, stats, shortcuts list | Matches | Stats and the list seen, the timer not tried |
| Live TV, guide, free channels, your own playlist | Matches | The guide and a free channel seen |
| Downloads to a folder you pick | Matches, one file at a time | Not tried |
| Trailers, theme songs, trailer backdrops | Same, but trailers play in YouTube's own player | Not tried |
| Settings, stats page, Roku set-up, services | Matches | Settings seen |
| Core and the screens update themselves | Matches | Same code |

Not yet:

| | Windows | Mac |
|---|---|---|
| The app itself updating | Replaces itself | Needs a new zip |
| Quality menu on live channels | Lists each quality | VLC picks the best by itself |
| Liquid Glass that bends what is behind it | Yes | Frosted glass instead |

Can't, without paying Apple: open the first time without the Mac asking its owner.
