#!/usr/bin/env bash
# Watch every GitHub Actions run for a commit. Re-runs failed jobs once when the only Android failure is the known
# Robolectric MavenArtifactFetcher download flake. Prints one line per workflow plus the first error lines.
# Usage: ci-watch.sh <sha-prefix>
sha="$1"; cd "$(git rev-parse --show-toplevel)" || exit 1
export GH_TOKEN=$(printf "protocol=https\nhost=github.com\n\n" | git credential fill | grep ^password= | cut -d= -f2-)
list() { gh run list --limit 30 --json databaseId,headSha,workflowName,status,conclusion --jq ".[] | select(.headSha|startswith(\"$sha\")) | \"\(.databaseId) \(.workflowName)|\(.status)|\(.conclusion)\""; }
wait_all() {
  local start=$(date +%s)
  sleep 60
  while true; do
    out=$(list); n=$(echo "$out" | grep -c .); pending=$(echo "$out" | grep -vc "|completed|")
    [ "$n" -ge 5 ] && [ "$pending" -eq 0 ] && return 0
    [ $(( $(date +%s) - start )) -gt 3600 ] && { echo "TIMEOUT"; return 1; }
    sleep 45
  done
}
wait_all
retried=""
for line in $(list | grep "|failure" | grep "Mobile packages" | cut -d' ' -f1); do
  for job in $(gh run view "$line" --json jobs --jq '.jobs[] | select(.conclusion=="failure") | .databaseId'); do
    log=$(gh api "repos/GL-327/TVM/actions/jobs/$job/logs" 2>/dev/null)
    if echo "$log" | grep -qE "MavenArtifactFetcher|Received status code (429|5[0-9][0-9])|Could not (GET|download) .*(maven|robolectric)" && ! echo "$log" | grep -E "FAILED" | grep -vq "TvmIntroViewTest\|MavenArtifactFetcher\|testDebugUnitTest\|BUILD FAILED"; then
      gh run rerun "$line" --failed >/dev/null 2>&1 && retried="$line"
    fi
  done
done
[ -n "$retried" ] && { echo "RERAN flaky mobile run $retried"; sleep 30; wait_all; }
list | sed 's/|/ /g'
for run in $(list | grep "|failure" | cut -d' ' -f1); do
  for job in $(gh run view "$run" --json jobs --jq '.jobs[] | select(.conclusion=="failure") | .databaseId'); do
    echo "--- failed job $job"
    gh api "repos/GL-327/TVM/actions/jobs/$job/logs" 2>/dev/null | grep -E "e: file|\.swift:[0-9]+:.*error|error TS|FAILED|AssertionError|What went wrong|::error" \
      | grep -v "grep -E" | sed 's/^[0-9T:.-]*Z //;s#/home/runner/work/TVM/TVM/##;s#/Users/runner/work/TVM/TVM/##' | sort -u | head -15
  done
done
