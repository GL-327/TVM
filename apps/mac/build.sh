#!/usr/bin/env bash
# Builds TVM.app and zips it. For Macs with an Apple chip; TVM_MAC_ARCHS="arm64 x86_64" adds Intel ones.
# Needs Xcode's command line tools. Build Core and the page first:
#   pnpm --filter @tvm/core run build && pnpm --filter @tvm/ui run build
set -euo pipefail
cd "$(dirname "$0")"
REPO="$(cd ../.. && pwd)"
OUT=build
APP="$OUT/TVM.app"
CACHE="$OUT/cache"
MINIMUM=12.0
read -r -a ARCHS <<< "${TVM_MAC_ARCHS:-arm64}"
node_name() { [ "$1" = x86_64 ] && echo "node-$NODE_VERSION-darwin-x64" || echo "node-$NODE_VERSION-darwin-$1"; }

# The same VLC as the iPhone app (MobileVLCKit 3.6.0), and Node for Core, both from their makers.
VLC_URL=https://download.videolan.org/pub/cocoapods/prod/VLCKit-3.6.0-c73b779f-dd8bfdba.tar.xz
VLC_SHA=23f8f7bb0f8e0321393f51ad5da65ea37ecbc1e148ac2d97fd9f05073ec01075
NODE_VERSION=v22.24.0

fetch() { # url file sha256
  [ -f "$2" ] || curl -fsSL --retry 3 -o "$2" "$1"
  echo "$3  $2" | shasum -a 256 -c - >/dev/null || { echo "$2 is not the file it should be"; rm -f "$2"; exit 1; }
}

mkdir -p "$CACHE"
fetch "$VLC_URL" "$CACHE/vlckit.tar.xz" "$VLC_SHA"
[ -d "$CACHE/vlckit" ] || { mkdir -p "$CACHE/vlckit"; tar -xf "$CACHE/vlckit.tar.xz" -C "$CACHE/vlckit"; }
VLC="$(find "$CACHE/vlckit" -type d -name VLCKit.framework -path '*macos*' | head -1)"
[ -n "$VLC" ] || { echo "no macOS VLCKit in the download"; exit 1; }

[ -f "$CACHE/node-sums.txt" ] || curl -fsSL --retry 3 -o "$CACHE/node-sums.txt" "https://nodejs.org/dist/$NODE_VERSION/SHASUMS256.txt"
for arch in "${ARCHS[@]}"; do
  name="$(node_name "$arch")"
  fetch "https://nodejs.org/dist/$NODE_VERSION/$name.tar.gz" "$CACHE/$name.tar.gz" "$(awk -v f="$name.tar.gz" '$2==f{print $1}' "$CACHE/node-sums.txt")"
  [ -d "$CACHE/$name" ] || tar -xzf "$CACHE/$name.tar.gz" -C "$CACHE" "$name/bin/node" "$name/LICENSE"
done

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Frameworks" "$APP/Contents/Resources/bin" "$APP/Contents/Resources/licenses"

SHARED=(../ios/TVM/TVMVideoEngine.swift ../ios/TVM/TVMDownloads.swift)
pids=(); apps=(); nodes=()
for arch in "${ARCHS[@]}"; do
  swiftc -O -swift-version 5 -module-name TVM -target "$arch-apple-macos$MINIMUM" \
    -F "$(dirname "$VLC")" -framework VLCKit -framework AppKit -framework WebKit -framework MediaPlayer \
    -Xlinker -rpath -Xlinker @executable_path/../Frameworks \
    Sources/*.swift "${SHARED[@]}" -o "$OUT/TVM-$arch" &
  pids+=($!); apps+=("$OUT/TVM-$arch"); nodes+=("$CACHE/$(node_name "$arch")/bin/node")
done
for pid in "${pids[@]}"; do wait "$pid"; done
lipo -create "${apps[@]}" -output "$APP/Contents/MacOS/TVM"
lipo -create "${nodes[@]}" -output "$APP/Contents/Resources/bin/node"
chmod +x "$APP/Contents/Resources/bin/node"
ditto "$VLC" "$APP/Contents/Frameworks/VLCKit.framework"
rm -rf "$APP/Contents/Frameworks/VLCKit.framework/Versions/A/Headers" "$APP/Contents/Frameworks/VLCKit.framework/Headers"

# VLCKit comes for both kinds of Mac; keep only what this build is for.
if [ "${#ARCHS[@]}" = 1 ]; then
  VLC_BINARY="$APP/Contents/Frameworks/VLCKit.framework/Versions/A/VLCKit"
  lipo "$VLC_BINARY" -thin "${ARCHS[0]}" -output "$OUT/VLCKit.thin" && mv "$OUT/VLCKit.thin" "$VLC_BINARY" && chmod 755 "$VLC_BINARY"
fi

RES="$APP/Contents/Resources"
cp -R "$REPO/apps/core/dist" "$RES/core"
cp "$REPO/apps/core/package.json" "$RES/core/package.json"
cp -R "$REPO/apps/ui/dist" "$RES/ui"
cp shell/tvm-mac.js shell/core-watch.mjs "$RES/"
find "$RES/core" "$RES/ui" -name '*.map' -delete
VERSION="$(node -p "require('$REPO/package.json').version")"
COMMIT="$(git -C "$REPO" rev-parse HEAD)"
printf '{"commit":"%s","builtAt":"%s","version":"%s"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$VERSION" | tee "$RES/build-info.json" > "$RES/core/build-info.json"
cp "$CACHE/$(node_name "${ARCHS[0]}")/LICENSE" "$RES/licenses/Node.txt"
cp "$(find "$CACHE/vlckit" -name 'COPYING*' | head -1)" "$RES/licenses/VLCKit.txt"

swift icon.swift "$REPO/apps/brand/tvm-icon.png" "$OUT/TVM.iconset"
iconutil -c icns "$OUT/TVM.iconset" -o "$RES/TVM.icns"
cp Info.plist "$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $VERSION" -c "Set :CFBundleVersion $(git -C "$REPO" rev-list --count HEAD)" "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"

# No Apple membership: signed with no name ("ad hoc"), which an Apple chip asks for at the least.
codesign --force --sign - "$RES/bin/node"
codesign --force --sign - "$APP/Contents/Frameworks/VLCKit.framework"
codesign --force --sign - "$APP"
codesign --verify --deep --strict "$APP"

rm -f "$OUT/TVM-mac.zip"
ditto -c -k --keepParent "$APP" "$OUT/TVM-mac.zip"
du -sh "$APP" "$OUT/TVM-mac.zip"
for part in "$APP/Contents/MacOS/TVM" "$RES/bin/node" "$APP/Contents/Frameworks/VLCKit.framework/VLCKit"; do echo "$(basename "$part"): $(lipo -archs "$part")"; done
