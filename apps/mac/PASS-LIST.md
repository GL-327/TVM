# Mac against Windows: the pass list

Every line is something the Windows app does, read from its code in `native/` and its own screenshots, with what the Mac
does beside it. It is done when no line says missing.

- **seen**: somebody looked at it in a Mac build. The picture or log line is named, from run 53100226019 unless it says otherwise.
  That build is commit ff57e7a. The player, title page, chooser and bar were laid out again after it, so those need a second look.
- **built**: written, and not yet seen in a Mac build.
- **missing**: Windows has it and the Mac doesn't.
- **can't**: not possible on a Mac, with the reason.

## Opening and the window

| # | Windows | Mac |
|---|---|---|
| 1 | One download, nothing to install first | seen: log, "the sign-in page" |
| 2 | Icon, and a window that resizes | seen: 03-first-page |
| 3 | Full screen with F, and a button in the player | seen: 12-full-screen |
| 4 | Core runs hidden behind the window | seen: log, "Core answers" |
| 5 | Nothing of the window's is left running after closing (Windows keeps Core for the Roku; the Mac stops it on purpose) | seen: log, "left running" is empty |
| 6 | TVM's logo plays as it opens, and a key skips it | built |
| 7 | "Who's watching?" comes up when it opens | built |
| 8 | Setting to turn that off ("Choose profile on launch") | built |
| 9 | Esc on the first page asks "Quit TVM?" | built |
| 10 | A film pauses when the window is minimised, and goes on when it's back | built |
| 11 | The screen stays on while a film plays | built |
| 12 | The window updates itself | missing: it needs a published release to update from, which is for the owner to decide |
| 13 | Core and the screens update themselves | built |
| 14 | Opens a second time without asking anything | seen: log, a copy marked as let through opens |

## Getting around

| # | Windows | Mac |
|---|---|---|
| 15 | Bar at the top: Hub, Home, Movies, Series, Live TV, Library, search | built: the gear is gone, as on Windows |
| 16 | The round picture opens a list of profiles, Manage profiles and Settings | built |
| 17 | TVM's name at the top left goes to the Hub | built |
| 18 | Arrow keys move, Enter chooses, Esc or Backspace goes back | built |
| 19 | / or Ctrl K opens search (Cmd K on a Mac) | built |
| 20 | F5 or Ctrl R loads everything again and stays on the page (Cmd R on a Mac) | built |
| 21 | The mouse's side button goes back | built |
| 22 | The wheel scrolls pages, and sideways scrolls rows | built |
| 23 | The pointer hides when keys are used | built |
| 24 | Soft clicks when moving, if Menu sounds is on | built |
| 25 | TVM's own lettering (Geist), or Inter or the system's | seen: log, "fonts" |

## Screens

| # | Windows | Mac |
|---|---|---|
| 26 | Sign in, create an account, invite code, email code, terms | seen: 01-sign-in, for signing in only |
| 27 | Hub: greeting, big picture, apps, free channels | seen: 03-first-page |
| 28 | Home: big picture with Play and Details, Continue watching, rows | seen: 04-home |
| 29 | Movies and Series: big picture, wide cards, rows by genre | built |
| 30 | Library: All, Movies, Series, and Sort | built |
| 31 | Search as you type, with the best match first and All, Movies, Series; genres to browse before that; what was found is still there on the way back | built |
| 32 | Title page: poster low on the left, Play blue, one line of facts | built |
| 33 | Title page: add to My List, Download, Trailer, Versions, IMDb score, collection | seen: 06-title, except Versions |
| 34 | Series page: a season drop-down, on the first season, over its episodes | built |
| 35 | Live TV page: channels by group, Choose channels, Login, Playlist | seen: 14-live-tv, as the guide, with those at the bottom |
| 36 | TV guide with a line for now, days, groups, favourites, search | seen: 14-live-tv |
| 37 | Who's watching, add, edit, kids, age limit, PIN, avatars | built |
| 38 | Account, plans, donate, legal and data export | built |
| 39 | Downloads: what, season, audio, quality, folder, list with progress | built |
| 40 | Show file, for a finished download | built |
| 41 | Your stats | built |
| 42 | Apps and streaming services, opened in the browser | built |
| 43 | Roku set-up and updates | built |
| 44 | Diagnostics, network, display | built |
| 45 | What's new, shown after an update | built |
| 46 | Developer tools, for admins | built |
| 47 | Glass that bends what's behind it | can't: the page is drawn by WebKit, which blurs what's behind but can't bend it |

## Settings

| # | Windows | Mac |
|---|---|---|
| 48 | The same 14 groups, a search box and the version | seen: 16-settings |
| 49 | Small headings inside a group ("Sign in and access", "Services") | built |
| 50 | Quality, skip upscaled, audio language | built |
| 51 | Autoplay next, skip intro and credits, sleep timer to start with | built |
| 52 | Volume boost to 300% | built: above 200% through VLC's equaliser, never heard |
| 53 | Subtitle mode, languages in order, size, colour, background, preview | built |
| 54 | Night mode | built |
| 55 | Theme, font, accent, reduce transparency, reduce motion, performance mode, poster titles, language | built |
| 56 | Hero previews, menu sounds, spotlight, order of Home's rows | built |
| 57 | The 23 extras, with Seek previews among them | built |
| 58 | Live TV login and playlist, TVM Premium status | built |
| 59 | Update now, Updates, check when it opens, What's new | built |
| 60 | Clear cache, Fully reset, Restart, TVM's trailer | built |

## The player

| # | Windows | Mac |
|---|---|---|
| 61 | Controls: sound on the left, play and skip in the middle, CC, Audio, quality, speed and Menu as words on the right | built |
| 62 | At the top: Now playing, the title, the episode and time left | built |
| 63 | Space, or a click on the picture, plays and pauses | seen: log, "after Space" |
| 64 | Left and right skip 10 seconds, and 30 or 60 when held | seen: log, for 10 seconds |
| 65 | Up and down, or the wheel anywhere over the picture, change the sound | seen: log, for the key |
| 66 | M mutes | seen: log, "after M" |
| 67 | Esc leaves full screen first, then the film | seen: log, "after Escape" |
| 68 | I shows stats | seen: 11-stats |
| 69 | ? lists the keys | seen: run 53097241146, 09 |
| 70 | [ and ] go to the last or next chapter | seen: 12-next-chapter, for ] |
| 71 | Double-click for full screen | built |
| 72 | The keyboard's play key, and the Mac's own | built |
| 73 | Sound tracks, starting on the film's own language | seen: log, "sound choices" |
| 74 | Subtitles in the film | seen: 11-stats |
| 75 | Subtitles found online | built: listed in 08-subtitles-menu, never seen drawn |
| 76 | Which subtitles it starts with follows Settings | seen: log, off for an English film |
| 77 | Subtitle names as words with a tick, no codes | built |
| 78 | Size, colour and background from Settings | built |
| 79 | Styled subtitles (anime) take those too | can't: VLC draws styled subtitles itself and has no setting to restyle them |
| 80 | Quality menu for a film: Auto, then each height | built |
| 81 | Quality menu for a live channel | built |
| 82 | Versions in the menu | built |
| 83 | Speed from 0.5 to 2 | built |
| 84 | Sound above 100% | built |
| 85 | Night mode in the menu | built |
| 86 | Sleep timer, which fades out and asks | built |
| 87 | Timeline with intro, recap, credits and chapters marked | seen: 12-next-chapter |
| 88 | A small picture over the timeline | built: taken in the log, never seen on the bar |
| 89 | Skip intro and recap | seen: 07-playing |
| 90 | Next episode for the whole episode | built |
| 91 | Up next, with a countdown | built |
| 92 | Carries on where you stopped, on every device | built |
| 93 | Franchise intros before a film | built |
| 94 | A clear message and Retry when a source fails | built |
| 95 | Go live, when a channel falls behind | built |

## Kinds of stream

| # | Windows | Mac |
|---|---|---|
| 96 | MKV, H.264, AC-3 | seen: 11-stats |
| 97 | MP4 and WebM | built |
| 98 | HEVC, 10-bit, 4K | built |
| 99 | HDR10 and Dolby Vision, shown right on a normal screen | built |
| 100 | DTS, TrueHD, E-AC-3, AAC | built |
| 101 | Live channels over HLS | seen: 15-live |
| 102 | Live channels from an Xtream login or playlist (MPEG-TS) | built |
| 103 | Films from TVM Premium | built |
| 104 | Trailers | built: in YouTube's own player, where Windows uses TVM's |
| 105 | TVM's own trailer | built |

## Found by the second pair of eyes

| # | Windows | Mac |
|---|---|---|
| 106 | The tabs are not a trail: Esc on any of them asks to quit | built |
| 107 | Leaving the player leaves full screen | built |
| 108 | Choosing another sound asks the subtitle rule again | built |
| 109 | Previous and Next chapter in the player's menu | built |
| 110 | In the guide: C for channels, G for the next group, Home for today, / or F3 to search | built |
