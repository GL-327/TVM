#!/usr/bin/env bash
# CI: unzips the finished app, opens it as the Finder would, and photographs it while
# TVMMacTour works through steps.mjs. Needs ffmpeg for the check film.
set -uo pipefail
cd "$(dirname "$0")/.."
TOUR="$PWD/build/tour"
rm -rf "$TOUR"; mkdir -p "$TOUR/home" "$TOUR/pictures"
ditto -x -k build/TVM-mac.zip "$TOUR/app"
APP="$TOUR/app/TVM.app"
swift smoke/screen.swift
clang -dynamiclib -Wno-deprecated-declarations -framework OpenGL smoke/software-gl.c -o "$TOUR/software-gl.dylib"

for lang in en fr; do
  for i in $(seq 0 5 145); do
    printf '%d\n00:%02d:%02d,000 --> 00:%02d:%02d,500\n%s subtitle at %d seconds\n\n' $((i/5+1)) $((i/60)) $((i%60)) $(((i+4)/60)) $(((i+4)%60)) "$lang" "$i"
  done > "$TOUR/$lang.srt"
done
printf ';FFMETADATA1\n' > "$TOUR/chapters.txt"
for i in 0 50 100; do printf '[CHAPTER]\nTIMEBASE=1/1\nSTART=%d\nEND=%d\ntitle=Part %d\n' "$i" $((i+50)) $((i/50+1)) >> "$TOUR/chapters.txt"; done
ffmpeg -v error -y -f lavfi -i testsrc2=size=1920x1080:rate=24 -f lavfi -i sine=frequency=330 -f lavfi -i sine=frequency=550 \
  -i "$TOUR/en.srt" -i "$TOUR/fr.srt" -i "$TOUR/chapters.txt" -map_chapters 5 -map 0 -map 1 -map 2 -map 3 -map 4 -t 150 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a ac3 -c:s srt \
  -metadata:s:a:0 language=jpn -metadata:s:a:1 language=eng -metadata:s:s:0 language=eng -metadata:s:s:1 language=fra "$TOUR/sample.mkv" || exit 1

node smoke/stand-in.mjs 7399 "$TOUR" "$APP/Contents/Resources/core/providers/terms.js" & STANDIN=$!
node smoke/steps.mjs > "$TOUR/steps.json"
open -n "$APP" --env DYLD_INSERT_LIBRARIES="$TOUR/software-gl.dylib" --env TVM_MAC_TOUR="$TOUR/steps.json" --env TVM_DATA_DIR="$TOUR/home" --env TVM_ACCOUNTS_URL=http://127.0.0.1:7399
for _ in $(seq 1 2100); do
  for wish in "$TOUR"/*.want; do
    [ -f "$wish" ] || continue
    screencapture -x "$TOUR/pictures/$(basename "$wish" .want).png"
    rm -f "$wish"
  done
  grep -q '^done$' "$TOUR/tour.log" 2>/dev/null && break
  sleep 0.2
done
screencapture -x "$TOUR/pictures/99-last.png"
kill "$STANDIN" 2>/dev/null
sleep 3
echo "--- what happened"; cat "$TOUR/tour.log" 2>/dev/null || echo "the app never got to its first page"
echo "--- Core"; tail -n 40 "$TOUR/home/mac-core.log" 2>/dev/null
echo "--- still running after Quit (should be nothing)"; pgrep -fl 'TVM.app/Contents/(MacOS|Resources/bin)' || true
cp "$TOUR/vlc.log" "$TOUR/tour.log" "$TOUR/home/mac-core.log" "$TOUR/pictures/" 2>/dev/null
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i tvm && cp ~/Library/Logs/DiagnosticReports/*TVM* "$TOUR/pictures/" 2>/dev/null
grep -q '^done$' "$TOUR/tour.log" 2>/dev/null && grep -q '^ok .*the film runs' "$TOUR/tour.log"
