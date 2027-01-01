#!/usr/bin/env bash
# CI: what a Mac does to a copy that came through a browser. Marks the app as downloaded, says what Gatekeeper
# thinks, marks it as let through by its owner ("Open Anyway"), opens it, and looks whether the Core inside it
# (still marked) may run too. Tells, and never fails: GitHub's Macs are not set up quite like a person's.
cd "$(dirname "$0")/.."
WORK="$PWD/build/quarantine"
rm -rf "$WORK"; mkdir -p "$WORK/home"
ditto -x -k build/TVM-mac.zip "$WORK"
APP="$WORK/TVM.app"
echo "Gatekeeper: $(spctl --status 2>&1)"
mark() { echo "$1;$(printf %x "$(date +%s)");Safari;$(uuidgen)"; }
xattr -r -w com.apple.quarantine "$(mark 0083)" "$APP"
spctl --assess --type execute -vv "$APP" 2>&1 | sed 's/^/before: /'
xattr -w com.apple.quarantine "$(mark 01c3)" "$APP"
open -n "$APP" --env TVM_DATA_DIR="$WORK/home" &
OPENED=$!
for i in $(seq 1 25); do
  sleep 1
  if curl -fs -m 1 http://127.0.0.1:7345/api/health >/dev/null; then echo "Core answers after $i s"; break; fi
done
ps -axo pid,command | grep -E 'TVM.app/Contents/(MacOS|Resources/bin)' | grep -v grep
screencapture -x build/tour/pictures/90-downloaded-copy.png
log show --last 1m --predicate 'process == "syspolicyd"' 2>/dev/null | grep -iE "tvm|node" | tail -8 | cut -c1-260
kill "$OPENED" 2>/dev/null
pkill -f 'quarantine/TVM.app/Contents/MacOS/TVM|AppTranslocation/.*/TVM.app/Contents/MacOS/TVM'
sleep 5
echo "left running after a forced end (should be nothing): $(pgrep -fl 'TVM.app/Contents/Resources/bin/node')"
exit 0
