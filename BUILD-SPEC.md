# Build spec (given to Tirion)

Chore: docs drift. A README that tells developers to run `npm run demo`
when package.json only defines `demo:local` wastes the next person's time.

Crew (Omega, two agents):
1. Inspector — explains the deterministic evidence (README scripts vs
   package.json scripts) in at most 3 sentences. Never invents script names.
2. Reviewer — checks the Inspector text against the original evidence,
   confirms or corrects the missing-script list, at most 3 sentences.

Deterministic core (no model): extract `npm run <name>` and `npm test/start`
commands from README text, compare with package.json script names, report
missing (in README, not in package.json) and undocumented (in package.json,
not in README), sorted, de-duplicated.

Durability: Omega workflow input -> collect (tool) -> inspect (agent) ->
review (agent) -> final, checkpoint saved to disk after every superstep.
Pull-the-plug: kill during the pause after `inspect`, resume from the
checkpoint; `collect` and `inspect` must not run again.

Overnight: one cycle every 15 minutes for 6.5 hours, timestamped JSONL log
in runs/, morning report in reports/. Local Ollama model only, $0.
