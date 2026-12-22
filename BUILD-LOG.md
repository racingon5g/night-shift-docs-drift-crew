# Build log — who wrote what, honestly

This project had a hard $0 constraint: no paid API credits, no paid trials.
The only model path was a local Ollama model on a small shared CPU machine.
That constraint shaped the build, and this log records it instead of
pretending otherwise.

## Tirion sessions (all local, all $0.00)

Tirion CLI 0.6.0.998, headless (`tirion --prompt`), offline mode
(`TIRION_OFFLINE=1`), Ollama provider, no authentication.

| Session | Model | Task | Result |
| --- | --- | --- | --- |
| `sess_6dcd5b03cf2f5b74` | qwen2.5-coder:3b | Write `src/checker.mjs` + tests | 8m00s, no tool calls; model emitted tool JSON as text |
| `sess_c4e068dfdd6f7574` | qwen2.5-coder:3b | Write `src/checker.mjs` | 5m00s, no tool calls; same failure, code draft in reply was buggy |
| `sess_8d1f9c560b5356bc` | llama3.2:3b | Write `src/checker.mjs` | Ollama server OOM-killed at 32k context; session failed |
| `sess_88e919142a8e23fa` | llama3.2:3b | Write `src/checker.mjs` | Tool calls worked; created `src/checker.mjs` as a stub (285 bytes), then hit the 15-minute timeout |
| `sess_000af48016f0343f` | llama3.2:3b | Output checker code (ask mode) | 9m08s, failed tool call, no usable code |
| `sess_5b34eb07627b43a9` | qwen3:4b | Write `test/report.test.mjs` | 20m04s, no tool calls, timed out |

## What Fari wrote

After those sessions, Fari (an AI agent) completed the implementation so the
6-hour unattended run could start in time:

- `src/checker.mjs` — implementation completed from Tirion's stub
- `src/report.mjs`, `src/shift.mjs`, `test/checker.test.mjs`, README

Tirion was genuinely used as the coding agent and its limits with a local 3B
model are part of the feedback form. A larger or hosted model would very
likely have written the whole project; that path cost money or needed a new
account, both outside this entry's constraints.

## Omega verification before the overnight run

- One cycle: succeeded, missing `demo`, undocumented `demo:local`
  (run `once-2026-12-22T03-34-06-444Z`).
- Pull-the-plug drill: process killed with SIGKILL after the `inspect`
  checkpoint; `resume` continued at `review` without re-running `collect`
  or `inspect` (run `drill-2026-12-22T03-35-13-000Z`).
