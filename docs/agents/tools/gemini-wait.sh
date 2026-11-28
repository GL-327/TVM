#!/usr/bin/env bash
# Wait for a headless Antigravity/Gemini agent. Usage: gemini-wait.sh <conversation-id> <done-file> [grep-pattern] [stall-seconds]
# Exits printing DONE, QUOTA (with the reset text), or STALLED.
id="$1"; file="$2"; pattern="${3:-.}"; stall="${4:-1200}"
db="$HOME/.gemini/antigravity/conversations/$id.db"
sleep 60
while true; do
  if [ -f "$file" ] && grep -q -- "$pattern" "$file"; then sleep 60; echo "DONE ${id:0:8}: $file"; exit 0; fi
  last=$(python -I -c "
import sqlite3,sys,re
c=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True)
p=c.execute('select step_payload from steps order by idx desc limit 1').fetchone()[0]
s=' '.join(x.decode() for x in re.findall(rb'[ -~]{8,}',bytes(p or b'')))
m=re.search(r'quota reached[^|]*',s,re.I)
print('QUOTA '+m.group(0) if m else '')
" "$db" 2>/dev/null)
  if [ -n "$last" ]; then echo "${last} (${id:0:8})"; exit 0; fi
  newest=$(stat -c %Y "$db" "$db-wal" 2>/dev/null | sort -n | tail -1)
  age=$(( $(date +%s) - newest ))
  if [ "$age" -gt "$stall" ]; then echo "STALLED ${id:0:8} ${age}s"; exit 0; fi
  sleep 60
done
