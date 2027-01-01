# TVM for the Mac

`TVM.app` opens in its own window and needs nothing installed first. It is made for macOS 12 or newer, on Macs with an
Apple chip. `TVM_MAC_ARCHS="arm64 x86_64"` builds it for Intel as well.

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

`apps/mac/build/TVM-mac.zip` is the result. Without a Mac, the **Mac app** workflow on GitHub does the same for every
push to a branch called `mac-app` (never for `main`), then opens the app, uses it and photographs it (`smoke/`). The zip and the pictures stay with the run. The zip is
not on TVM Downloads yet.

The app is signed with no name, because TVM has no Apple membership. A Mac asks before it opens it the first time:
System Settings, Privacy & Security, Open Anyway.

Data is in `~/Library/Application Support/TVM`. Core and the screens update themselves from the same feed as on Windows.
The app around them (window, player) changes only with a new zip.

## Against the Windows app

[PASS-LIST.md](PASS-LIST.md) has every screen, setting, key and kind of stream the Windows app has, with what the Mac does
beside each. What is only for the Mac in the shared page is in `apps/ui/src/mac/`, and asks `inMacApp()` first.
