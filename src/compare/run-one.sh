#!/usr/bin/env bash
# Run one client version against the mock API, with no network but loopback.
# usage: run-one.sh <path to claude binary> <suite> <output dir>
set -euo pipefail
binary=$(realpath "$1"); suite=$2; mkdir -p "$3"; out=$(realpath "$3")
here=$(cd "$(dirname "$0")" && pwd)
for path in "$binary" "$out" "$here"; do
  case $path in /tmp/*) echo "$path is hidden during the run, keep it outside /tmp" >&2; exit 2 ;; esac
done

# A private network namespace has no route out. A private /tmp gives every run
# the same paths, so paths cannot cause a difference.
exec unshare --net --mount --pid --fork --kill-child bash -euo pipefail -c '
  binary=$1 suite=$2 out=$3 here=$4 bun=$5
  ip link set lo up
  mount -t tmpfs tmpfs /tmp
  mkdir -p /tmp/cc-compare/home/.claude /tmp/cc-compare/project
  "$bun" -e "import{FIXTURES}from\"$here/plan.ts\";for(const[name,text]of Object.entries(FIXTURES))await Bun.write(\"/tmp/cc-compare/project/\"+name,text)"
  touch /tmp/cc-compare/hooks.log
  "$bun" -e "
    const events = [\"SessionStart\",\"UserPromptSubmit\",\"PreToolUse\",\"PostToolUse\",\"PostToolUseFailure\",\"Stop\",\"SessionEnd\"];
    const hook = e => [{ hooks: [{ type: \"command\", command: \"cat >> /tmp/cc-compare/hooks.log; echo >> /tmp/cc-compare/hooks.log\" }] }];
    await Bun.write(\"/tmp/cc-compare/home/.claude/settings.json\", JSON.stringify({ hooks: Object.fromEntries(events.map(e => [e, hook(e)])) }));
  "
  "$bun" "$here/mock-server.ts" 8123 "$suite" "$out/requests.jsonl" & mock=$!
  for _ in $(seq 50); do (exec 3<>/dev/tcp/127.0.0.1/8123) 2>/dev/null && break; sleep 0.1; done
  mapfile -t allowed < <("$bun" -e "import{SUITES,allowedTools}from\"$here/plan.ts\";console.log(allowedTools(SUITES[\"$suite\"]).join(\"\n\"))")
  cd /tmp/cc-compare/project
  code=0
  # A clean environment: no account, no real key, no settings of the person who runs this.
  timeout 240 env -i PATH=/usr/bin:/bin HOME=/tmp/cc-compare/home LANG=C.UTF-8 TERM=dumb \
    ANTHROPIC_BASE_URL=http://127.0.0.1:8123 ANTHROPIC_API_KEY=not-a-real-key DISABLE_AUTOUPDATER=1 \
    "$binary" -p "Run the fixed checks." --model claude-opus-5-5 --allowedTools "${allowed[@]}" \
    < /dev/null > "$out/stdout.txt" 2> "$out/stderr.txt" || code=$?
  echo "$code" > "$out/exit-code.txt"
  cp /tmp/cc-compare/hooks.log "$out/hooks.jsonl"
  find /tmp/cc-compare/home/.claude/projects -name "*.jsonl" -exec cat {} + > "$out/session.jsonl" 2>/dev/null || true
  kill "$mock"
' _ "$binary" "$suite" "$out" "$here" "$(command -v bun)"
