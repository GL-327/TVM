# TVM on Roku

The product UI is `apps/ui` (the same React app as desktop browser). On this PC,
`TVM-roku.cmd` opens **that UI** in a 1920×1080 TV frame.

A Roku box cannot run Chromium or React. The sideloaded `tvm-roku.zip` is a
SceneGraph client that runs standalone directly on the Roku (no PC server
required). If you want to connect to a desktop TVM Core on your LAN instead,
you can configure a Core URL and `TVM_LAN_TOKEN` in Settings.

Windows desktop uses the C++ renderer. The shared browser UI remains in `apps/ui`.

## What this channel does

1. Launches with TVM branding.
2. Moves with the Roku remote (Up / Down / Left / Right). OK activates the
   focused item. Back closes overlays and returns. Back on Home does not exit.
3. Shows a white focus ring on the current item.
4. Loads Home from `GET /api/home` when Core is reachable. The hero matches the
   desktop watchline: **WATCH NOW** | source, Learn More underneath, and dots
   when Core returned more than one featured title. Both WATCH NOW and Learn
   More open details, as on desktop.
5. Opens Library, Watchlist, Search, Live TV, Household, Profiles, Apps, and
   Settings against the same Core APIs the React app uses.   Home uses a navigation strip
   (Home, Movies, Series, Live TV, Library, Search) and a profile orb that opens
   the You menu; other screens keep the older ribbon for now.
6. Plays a stream Core returns from `POST /api/playback` on the Roku `Video`
   node, with custom overlay chrome (±10s, auto-hide). Progress is posted to
   `POST /api/progress`. Without TVM Premium enabled on your account, Core still answers `unavailable`
   — check status on the TVM Premium screen.
7. Saves titles with `PUT /api/watchlist`. Details is a full-bleed backdrop
   with poster, IMDb score, seasons/episodes for series, Play / My List / Back.
8. Apps tiles open **TVM mock studio hubs**, not the licensed Netflix/etc.
   channels. `GET /api/apps/:id` returns originals (TVMaze network match +
   curated films). Playback is still TVM Stream / TVM Premium.

Layout for the **sideloaded channel** is a 3840×2160 SceneGraph canvas, scaled
on the box with `min(uiWidth/3840, uiHeight/2160)`. That is not the PC preview.
The PC preview is `apps/ui` at 1920×1080.

The Roku Home button always leaves the channel. That is a platform rule; TVM
cannot catch it.

This channel does **not** embed Netflix-style official apps, switch HDMI inputs,
or apply Core updates. Those stay in the existing TVM app. Studio tiles are
TVM catalogs of originals, labeled as such.

## Configure the Core URL

Roku cannot use `http://127.0.0.1:7345`. That address is the Roku itself.

1. On the computer that runs Core, find its LAN IPv4 address (`ipconfig` on
   Windows, look for the Wi-Fi or Ethernet adapter, not `127.0.0.1`).
2. Copy [`config.example.json`](config.example.json) to `config.json` in this
   folder.
3. Replace `YOUR-PC-LAN-IP` with that address. Keep the port unless you changed
   `TVM_CORE_PORT`:

```json
{
  "coreBaseUrl": "http://192.168.1.20:7345"
}
```

`config.json` is gitignored. Do not commit a machine-specific address. Never put
`TVM_LAN_TOKEN` in `config.json` or in the sideload zip.

You can also enter the URL on the device: the first launch opens a setup screen
if no URL is stored. After the URL, enter the same `TVM_LAN_TOKEN` used to start
Core (32 to 512 characters). Settings can edit the URL and the token later. Both
values live in the Roku registry and override `config.json`. The registry is not
an encrypted vault.

## Test on this PC (no Roku required)

Double-click `TVM-roku.cmd` in the repo root, or:

```powershell
.\TVM-roku.cmd
```

That starts Core on loopback (`127.0.0.1`, no Wi-Fi required), starts the Vite UI if
needed, rebuilds `apps/roku/tvm-roku.zip`, and opens the **desktop interface** at:

```
http://127.0.0.1:5173/?tv=1
```

Same React/CSS as `TVM.cmd`. The `?tv=1` flag only letterboxes a 1920×1080
stage, maps the usual remote keys (arrows / Enter / Esc), and hides OS
scrollbars. It is not a second visual language.

`http://127.0.0.1:7345/roku-preview/` is a thin loader that iframes that same
UI. Bookmark the Vite URL.

If the UI 404s, Vite is not running. Run `TVM-roku.cmd` again (it starts it).
If a Roku cannot reach Core, a desktop launcher probably started Core on
loopback. Close that Core/TVM window and start again with LAN bind and
`TVM_LAN_TOKEN`.

To start Core on the LAN and sideload onto a TV in developer mode:

```powershell
$env:TVM_LAN_TOKEN = "<random 32+ characters>"   # type this on the Roku
$env:TVM_ROKU_HOST = "192.168.x.x"              # the Roku, not this PC
$env:TVM_ROKU_PASSWORD = "your-rokudev-password"
.\TVM-roku.cmd -Sideload -Lan -CoreAddress 192.168.x.x   # this PC's LAN IPv4
```

Do not commit those values. Sideload is opt-in (`-Sideload`); the helper does
not probe Wi-Fi adapters just to open the PC preview. `-Lan` binds Core to
`0.0.0.0` and checks the bearer against this PC's LAN IP.

## Run Core so the Roku can reach it

Core binds `127.0.0.1` by default so TVM opens on a laptop with no Wi-Fi and
Windows does not ask to allow Node on public networks. A Roku cannot use
`127.0.0.1` (that is the Roku itself). For a box on the same private LAN:

```powershell
$env:TVM_CORE_BIND = "0.0.0.0"
$env:TVM_LAN_TOKEN = "<random 32+ characters>"
$env:TVM_ENV = "development"
corepack pnpm --filter @tvm/core dev
```

LAN clients must send `Authorization: Bearer <TVM_LAN_TOKEN>`. The channel
stores that token in the Roku registry and adds the header on every Core API
call and on Core-hosted streams. Phone/browser pairing uses
`POST /api/lan/session` to mint an HttpOnly `tvm_lan_session` cookie from the
same bearer; the Roku does not use that cookie path. Admin, billing, privacy,
update and maintenance routes stay loopback-only. `/api/health` is the only
unauthenticated LAN GET.

Use this PC's IPv4 address as the Core URL (`http://192.168.1.20:7345`), not a
DNS name and not `0.0.0.0`. The Host header must match Core's listen interface.
Allow the Node process on the Windows **private** network. Do not forward port
7345 on the router.

A Core that prints `listening on http://127.0.0.1:7345` is unreachable from
the Roku even with the correct token. Close that process and start with
`TVM_CORE_BIND=0.0.0.0`. After a LAN bind you should see `0.0.0.0` (or the NIC
address) and the `TVM_LAN_TOKEN` reminder.

Leave `pnpm dev` as it is for the existing UI. You can run Core with
`TVM_CORE_BIND` and `TVM_LAN_TOKEN` in one terminal and the rest of TVM as usual
in another.

The product for this version is the sideloaded `tvm-roku.zip` over private-LAN
HTTP. This is not a Channel Store or HTTPS release.

## Accounts and TVM Extras

Sign-in, registration, session checks, accepted terms and the TVM Premium key
use `https://tvm-accounts.tvm-accounts.workers.dev` directly from ApiTask over
HTTPS. Only the session token is kept in the Roku registry. The channel deletes
the previous local account ledger, local sessions and legacy device key when it
first runs an on-device request. Old local accounts must register with the
private service and wait for the owner to activate them. There is no developer
access code or local activation route. Email verification is managed by the
owner; this service does not provide email-code endpoints.

The optional PC Core connection still uses its separate LAN device credential.
Code pairing requires that Core's Hub; email/password sign-in works standalone.

Settings has Skip intro, recap and credits (Off / Button / Auto), Autoplay next
episode, Subtitle languages (ISO three-letter codes, comma separated; English
by default), and Your stats. During a sourced segment the skip pill has remote
focus and OK skips to its end. It expires after eight seconds or at the segment
end. Unknown segments never cause an assumed skip. Up next appears at credits,
or in the last 30 seconds, with Play now and Cancel; Back on the card cancels
autoplay for this playback. Its ten-second timer pauses while playback is paused
or a playback panel is open. Only an already-aired next episode is offered.

OpenSubtitles tracks load from the Stremio addon directly, one per language,
with preferred languages first. Its UTF-8 SRT download URLs become Roku
ContentNode `subtitleTracks` entries, with the URL in `TrackName`. Choose a
language or Off in Control Centre > Audio; the choice is remembered per profile.
Roku's system caption mode still controls whether the selected captions show.

Details can show an ordered film collection, the next episode's local airdate,
and an English anime title. Home adds New episodes this week for series in
Continue Watching and the watchlist. Trailers and desktop hero previews are
hidden on Roku. Sources are TheIntroDB v2, Wikidata SPARQL, AniList/AniSkip,
TVmaze and Cinemeta, fetched on Tasks with six-second network timeouts. A Task
has a 22-second overall source budget. Public metadata uses in-memory/tmp caches
and a bounded registry cache; missing data hides the optional feature.

Your stats uses this Roku's measured playback seconds, excluding seeks and
pauses. It shows the last seven/30 UTC days, all time, titles finished, a daily
streak, top genres and the 24 most recent titles. Clear history requires remote
confirmation and clears that profile's statistics. Stats are never uploaded.
Existing progress is not presented as watched hours because it includes seeks.

Run `node --test apps/roku/scripts/` to include the pinned `brs@0.45.0`
production-function fixture tests (npx downloads it on first use).

## Enable Roku developer mode

On the Roku, from the home screen, press:

**Home** three times, **Up** twice, **Right**, **Left**, **Right**, **Left**, **Right**.

Follow the on-screen steps. Set a developer password. Note the Roku's IP
address shown on that screen.

## Package and sideload

From this folder:

```powershell
.\scripts\package.ps1
```

That writes `tvm-roku.zip`. On a PC browser open `http://<roku-ip>` (developer
username `rokudev`, plus the password you set). Upload the zip under **Install
and restart**.

If you created `config.json` before packaging, it is included in the zip.
Otherwise the channel boots straight into standalone mode on the Roku.

Check the project without a Roku:

```bash
node apps/roku/scripts/check.mjs
```

## Test remote navigation

After sideload:

1. The splash and then either Setup or Home should appear. Setup asks for the
   Core LAN URL, then the same `TVM_LAN_TOKEN` running on the PC. A wrong token
   is rejected; a matching token loads Home and is remembered across restarts.
2. Home opens on the Play pill over a full-bleed hero. Up reaches the top
   navigation strip: Home, Movies, Series, Live TV, Library, Search, and the
   profile orb on the right. Left / Right move one highlight along the pill
   (hard stops at both ends, no wrap). OK on a tab opens that screen.
3. Down from the hero reaches the rails. Continue Watching is first and
   landscape, with a progress bar. Left / Right stop at the ends; rails do
   not loop. Up returns to the hero, then the strip.
4. OK on Play starts playback straight away (series open their episode list).
   OK on Details or on a poster opens the details screen (Play or Resume,
   IMDb, My List, Back).
5. The orb opens the You menu: TVM Hub (devices on the account: Network, Devices and Activity tabs,
   an inspector, a remote for other devices and Add device; Settings has a
   demo-data switch for use without Core),
   Switch profile, Settings, Account & Plan and Sources. Sources holds studio
   hubs and apps, TVM Premium, Live picks, the Live TV playlist and Inputs.
   Movies and Series are the library filtered by kind. Search opens the
   keyboard. Back closes the menu (Back inside Sources returns to You).
6. Back order: overlay, then screen. From the player, Back returns to
   details with the same button focused; a second Back returns to Home on
   the same tile, even if Continue Watching reordered in the meantime.
7. Settings has Reduce Motion and Reduce Transparency rows (stored on the
   device, applied everywhere). Settings can sign out of the TVM account (with a confirm step), edit the Core
   URL and device access token, open the TVM Premium
   screen, set a live playlist, open Profiles, and show network status. Display
   reports the 4K canvas scale. Billing, updates, cache wipe and factory reset
   stay on the computer.

## Limitations

- The PC TV preview is `apps/ui`. A Roku cannot load that stack. Hardware remains
  a separate SceneGraph client and will drift visually from desktop.
- A physical Roku has not been accepted. Building `tvm-roku.zip` is not device
  verification. There is no Channel Store package.
- LAN clients without a valid bearer are rejected (except `/api/health`).
  Admin, billing and privacy routes stay on the computer. HTTP on the LAN is
  not encrypted. Do not expose Core to the internet.
- The token is stored in the Roku channel registry. Do not embed it in
  `config.json` or the zip.
- `packages/nav` is TypeScript. This channel reimplements the same intent and
  view-stack rules in BrightScript; it does not import that package.
- Roku plays HLS / DASH / MP4 when Core returns a direct URL. Many other
  containers need ffmpeg on the Core host; without it, Core only serves
  MP4/WebM and some H.264 MKV. mpv is the desktop player, not the Roku path.

## Roku 1.4 remote checks

From the repository root, run `node --test apps/roku/scripts/`, then
`node apps/roku/scripts/package.mjs` and `node apps/roku/scripts/check.mjs`.
Compile from `apps/roku` with
`npx --yes brighterscript@0.73.5 --project bsconfig.json`.
There is no Roku-local package.json. The fixture tests also need the pinned
`brs@0.45.0` npm package in the npm cache or network access to fetch it.

Settings starts in the category list. Up reaches Search settings; OK opens the
Roku keyboard. Right or OK enters a panel. Up/Down selects a row; OK toggles a
switch or opens a value list, and Left/Right changes a segmented choice. Back
returns to categories; another Back leaves Settings. In Home screen settings,
Left/Right moves the selected row up/down and OK changes its visibility.

The guide uses Rewind/FastForward for eight-channel jumps. Options focuses the
bottom Watch button; Up returns to the programme grid. Left at the first visible
programme moves back half an hour and fetches more history when needed.
Channels opens the old list; Back from that list returns to Guide.

Profile pictures have a horizontal set row and circular characters below it.
Down or OK enters the characters, Up/Back returns to sets, and OK chooses a
character. Back from the sets returns to the editor. PIN entry uses four boxes
and a remote keypad. Release-note sheets use Up/Down to page and OK/Back to close.
The in-player version list uses Up/Down and OK; Back returns to the player menu
while the current video keeps playing.
