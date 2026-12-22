# Docs Drift Night Crew

Built for the **WeMakeDevs Night Shift** hackathon (17–23 Dec 2026):
build it with **Tirion**, run it on **Omega**, check it with **SonarQube Cloud**.

## The chore

A README that tells the next developer to run `npm run demo` when
`package.json` only defines `demo:local` wastes their time and erodes trust
in the docs. This crew checks that drift overnight, unattended, and leaves a
morning report a maintainer can act on.

## The crew (Omega, two agents)

| Agent | Job |
| --- | --- |
| Inspector | Explains the deterministic evidence in at most 3 sentences. Never invents script names. |
| Reviewer | Checks the Inspector's text against the original evidence and confirms or corrects the missing-script list. |

The evidence itself is deterministic code, not model output: extract every
`npm run <name>` / `npm test` / `npm start` command from the target README,
compare with the target `package.json` script names, and report **missing**
(in README, not in `package.json`) and **undocumented** (in `package.json`,
not in README), sorted and de-duplicated. The agents explain and review;
they cannot change the facts.

Workflow: `input → collect (tool) → inspect (agent) → review (agent) → final`,
with an Omega checkpoint written to disk after every superstep.

## Tools used to build this

- **Tirion** (Sonar's coding agent, CLI 0.6.0.998) was the coding agent,
  running headlessly (`tirion --prompt`) on a local Ollama model under a
  hard $0 constraint. With a local 3B model it created the checker stub but
  could not finish the implementation in time, so Fari (an AI agent)
  completed the code. Every session and exactly who wrote what is in
  `BUILD-LOG.md` — disclosed honestly rather than claiming Tirion wrote
  every line.
- **Omega** (`@future-agi/omega-core`) runs the two-agent workflow with
  checkpoint/resume.
- **SonarQube Cloud** quality gate on `main` (link in the submission).
- **Ollama** serves `llama3.2:3b` locally. No API key, no cloud model,
  total model cost **$0**.

## Run it

Requires Node.js 22.18+ and Ollama with the model pulled:

```bash
ollama pull llama3.2:3b
npm install
npm test
npm run once
```

- `npm run once` — one check cycle against `sample-service/`
  (its README says `npm run demo`; `package.json` defines `demo:local`,
  so `demo` is reported missing).
- `npm start` — the unattended overnight run: one cycle every 15 minutes
  for 6.5 hours, timestamped JSONL log in `runs/`, morning report in
  `reports/`. Override with `NIGHT_HOURS` and `NIGHT_CYCLE_MINUTES`.
- `npm run drill` — pull-the-plug drill: starts a cycle and pauses after
  the Inspector step so you can kill the process, then resume with
  `node src/shift.mjs resume <run-id>`; finished steps do not run again.

Point it at your own project with `NIGHT_TARGET=/path/to/project`.
Set `SONAR_PROJECT=<project-key>` to include the SonarQube Cloud quality
gate status in the morning report (read from the public API; when unset,
the report says so instead of claiming a gate result).

## AI disclosure

This project was built by Fari, an AI agent, with Tirion as the coding
agent, for a human entrant registered in the hackathon. Run logs are real
and timestamped; nothing is staged.
