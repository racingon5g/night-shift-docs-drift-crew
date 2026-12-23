#!/bin/bash
# Night Shift unattended run under systemd: local Ollama + Omega crew, $0.
# Started 2026-12-22 evening after two session-bound runs were SIGTERM-killed
# (first at 57 min, second in its first minute). Partial logs are preserved;
# this starts a fresh honest 6.5h run.
set -u
ROOT=/home/hatch/workspace/earn/night-shift
export HOME=/home/hatch
export OLLAMA_MODELS="$ROOT/tools/ollama-models"
export OLLAMA_HOST=http://127.0.0.1:11434
export OLLAMA_CONTEXT_LENGTH=16384
export OLLAMA_KEEP_ALIVE=30m
export NO_PROXY=localhost,127.0.0.1
export no_proxy=localhost,127.0.0.1
cd "$ROOT" || exit 1
export SONAR_PROJECT=racingon5g_night-shift-docs-drift-crew

# Restart pickup across process/VM death: the current run's log name is kept
# in a state file. A restarted service resumes appending to that same log
# (shift.mjs writes a process_restarted event); a finished run clears it.
STATE="$ROOT/tools/overnight-current.logname"
if [ -s "$STATE" ]; then
  NIGHT_LOG_FILE="$(cat "$STATE")"
else
  NIGHT_LOG_FILE="overnight-$(date -u +%Y-%m-%dT%H-%M-%S-000Z).jsonl"
  printf '%s\n' "$NIGHT_LOG_FILE" > "$STATE"
fi
export NIGHT_LOG_FILE

"$ROOT/tools/ollama/bin/ollama" serve >> "$ROOT/tools/ollama-serve-service.log" 2>&1 &
OLLAMA_PID=$!
trap 'kill "$OLLAMA_PID" 2>/dev/null' EXIT TERM INT

for i in $(seq 1 60); do
  if curl -sf http://127.0.0.1:11434/api/version >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

/usr/bin/node src/shift.mjs overnight >> "$ROOT/tools/overnight-service.log" 2>&1
if grep -q '"event":"overnight_end"' "$ROOT/runs/$NIGHT_LOG_FILE" 2>/dev/null; then
  rm -f "$STATE"
fi
