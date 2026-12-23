// Docs Drift Night Crew — orchestration.
//
// Two Omega agents (Inspector, Reviewer) explain and review deterministic
// evidence collected by a tool step. Every Omega checkpoint is written to
// disk as it is taken, so a killed process resumes from the last finished
// step instead of starting over (the pull-the-plug test).
//
// Modes:
//   node src/shift.mjs once              one check cycle
//   node src/shift.mjs overnight         cycles for NIGHT_HOURS (default 6.5)
//   node src/shift.mjs drill             one cycle, pausing after `inspect`
//                                        so the process can be killed
//   node src/shift.mjs resume <run-id>   resume a killed cycle from checkpoint
//
// Model: local Ollama only (NIGHT_MODEL, default ollama:llama3.2:3b).
// No API key and no cloud model, so the model cost is $0.

import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  AgentWorkflowRunner,
  agent,
  agentStep,
  createOmega,
  createProviderFromModel,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
} from "@future-agi/omega-core";

import { collectEvidence } from "./checker.mjs";
import { formatMorningReport } from "./report.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RUNS_DIR = path.join(ROOT, "runs");
const REPORTS_DIR = path.join(ROOT, "reports");
const MODEL = process.env.NIGHT_MODEL ?? "ollama:llama3.2:3b";
const TARGET = process.env.NIGHT_TARGET ?? path.join(ROOT, "sample-service");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nowIso = () => new Date().toISOString();

let logFile = null;

async function log(event, fields = {}) {
  const line = JSON.stringify({ ts: nowIso(), event, ...fields });
  console.log(line);
  if (logFile) await appendFile(logFile, `${line}\n`);
}

// --- deterministic evidence, exposed to Omega as a tool step ---------------

const collectTool = tool({
  name: "collect_evidence",
  description:
    "Compare README npm commands with package.json scripts in the target project.",
  inputSchema: { target: "string" },
  execute: ({ target }) => collectEvidence(target),
});

// --- the crew ---------------------------------------------------------------

const inspector = agent({
  id: "inspector",
  name: "Inspector",
  instructions:
    "You explain documentation drift evidence for a maintainer. Use only the " +
    "script names given to you; never invent names. Answer in at most 3 " +
    "short sentences. If the missing list is empty, say the README commands " +
    "all exist.",
  model: MODEL,
  tools: [],
});

const reviewer = agent({
  id: "reviewer",
  name: "Reviewer",
  instructions:
    "You review another agent's explanation against the original evidence. " +
    "Confirm whether its missing-script list matches the evidence exactly, " +
    "or correct it. Use only script names from the evidence. Answer in at " +
    "most 3 short sentences.",
  model: MODEL,
  tools: [],
});

const workflow = defineWorkflow({
  name: "Docs drift night crew",
  steps: [
    inputStep(),
    toolStep("collect", collectTool, {
      arguments: { target: "{{input.target}}" },
    }),
    agentStep("inspect", inspector, {
      input:
        "Evidence from {{nodes.collect.content.target}}: README commands " +
        "{{nodes.collect.content.readmeScripts}}, package.json scripts " +
        "{{nodes.collect.content.packageScripts}}, missing " +
        "{{nodes.collect.content.missing}}, undocumented " +
        "{{nodes.collect.content.undocumented}}. Explain what a maintainer " +
        "should fix first.",
    }),
    agentStep("review", reviewer, {
      input:
        "Original evidence: missing {{nodes.collect.content.missing}}, " +
        "undocumented {{nodes.collect.content.undocumented}}. Inspector " +
        "said: {{nodes.inspect.content}} Confirm or correct it.",
    }),
    outputStep("final", { inputFrom: "nodes.review.content" }),
  ],
});

// --- runner with checkpoint persistence -------------------------------------

function makeRunner(runId, { drillPause = false } = {}) {
  const checkpointFile = path.join(RUNS_DIR, `${runId}.checkpoint.json`);
  let paused = false;

  const app = createOmega({
    providers: [createProviderFromModel(MODEL)],
    tools: [collectTool],
  });

  return new AgentWorkflowRunner({
    runtime: app.runtime,
    agents: [inspector.spec, reviewer.spec],
    onEvent: async (event) => {
      if (event.kind === "workflow.step.finished") {
        await log("step_finished", { runId, node: event.nodeId });
      }
      if (event.kind !== "workflow.checkpointed" || !event.checkpoint) return;
      const tmp = `${checkpointFile}.tmp`;
      await writeFile(tmp, JSON.stringify(event.checkpoint));
      await rename(tmp, checkpointFile);
      await log("checkpoint", {
        runId,
        completed: event.checkpoint.completedNodeIds,
        next: event.checkpoint.nextNodeIds,
      });
      // Pull-the-plug drill: hold still after `inspect` so a human (or the
      // demo) can kill this process; `resume` then continues at `review`.
      if (
        drillPause &&
        !paused &&
        event.checkpoint.nextNodeIds.includes("review")
      ) {
        paused = true;
        await log("drill_pause", {
          runId,
          hint: `kill this process, then: node src/shift.mjs resume ${runId}`,
        });
        await sleep(120_000);
      }
    },
  });
}

function stepText(run, nodeId) {
  const step = run.steps?.find((s) => s.nodeId === nodeId);
  const out = step?.output;
  if (typeof out === "string") return out;
  if (out && typeof out === "object" && typeof out.content === "string") {
    return out.content;
  }
  return out === undefined ? "" : JSON.stringify(out);
}

function stepContent(run, nodeId) {
  const step = run.steps?.find((s) => s.nodeId === nodeId);
  const out = step?.output;
  if (out && typeof out === "object" && "content" in out) return out.content;
  return out ?? null;
}

async function runCycle(runId, { drillPause = false } = {}) {
  await log("cycle_start", { runId, target: TARGET, model: MODEL });
  const runner = makeRunner(runId, { drillPause });
  const run = await runner.run(workflow.workflow, {
    input: { target: TARGET },
  });
  const evidence = stepContent(run, "collect") ?? {};
  const cycle = {
    at: nowIso(),
    runId,
    status: run.status,
    missing: evidence.missing ?? [],
    undocumented: evidence.undocumented ?? [],
    inspector: stepText(run, "inspect"),
    reviewer: stepText(run, "review"),
  };
  await log("cycle_end", cycle);
  return cycle;
}

async function resumeCycle(runId) {
  const checkpointFile = path.join(RUNS_DIR, `${runId}.checkpoint.json`);
  const checkpoint = JSON.parse(await readFile(checkpointFile, "utf8"));
  await log("resume_start", {
    runId,
    completed: checkpoint.completedNodeIds,
    next: checkpoint.nextNodeIds,
  });
  const runner = makeRunner(runId);
  const input = { input: checkpoint.state.input };
  const run = await runner.resume(workflow.workflow, input, { checkpoint });
  const evidence = stepContent(run, "collect") ?? {};
  const cycle = {
    at: nowIso(),
    runId,
    status: run.status,
    resumed: true,
    missing: evidence.missing ?? [],
    undocumented: evidence.undocumented ?? [],
    inspector: stepText(run, "inspect"),
    reviewer: stepText(run, "review"),
  };
  await log("cycle_end", cycle);
  return cycle;
}

// --- optional SonarQube Cloud gate status (public API, no token) ------------

async function sonarGate() {
  const project = process.env.SONAR_PROJECT;
  if (!project) return { configured: false };
  try {
    const url =
      "https://sonarcloud.io/api/qualitygates/project_status" +
      `?projectKey=${encodeURIComponent(project)}`;
    const res = await fetch(url);
    if (!res.ok) return { configured: true, project, error: `HTTP ${res.status}` };
    const body = await res.json();
    return { configured: true, project, status: body.projectStatus?.status };
  } catch (err) {
    return { configured: true, project, error: String(err?.message ?? err) };
  }
}

// --- modes ------------------------------------------------------------------

async function overnight() {
  const cycleMinutes = Number(process.env.NIGHT_CYCLE_MINUTES ?? "15");
  const cycles = [];
  let hours = Number(process.env.NIGHT_HOURS ?? "6.5");
  let startedAt = nowIso();
  let stamp = startedAt.replace(/[:.]/g, "-");
  let index = 0;

  // Restart pickup: when NIGHT_LOG_FILE names an existing unfinished log,
  // append to that same log instead of starting a new one. The original
  // overnight_start (start time and planned hours) stays authoritative, a
  // process_restarted event marks the gap honestly, and cycles already in
  // the log are counted so numbering continues where it left off.
  const resumeFile = process.env.NIGHT_LOG_FILE;
  let resumed = false;
  if (resumeFile) {
    logFile = path.isAbsolute(resumeFile)
      ? resumeFile
      : path.join(RUNS_DIR, resumeFile);
    try {
      const prior = (await readFile(logFile, "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      const start = prior.find((e) => e.event === "overnight_start");
      const ended = prior.some((e) => e.event === "overnight_end");
      if (start && !ended) {
        resumed = true;
        startedAt = start.startedAt;
        hours = Number(start.plannedHours ?? hours);
        stamp = path
          .basename(logFile)
          .replace(/^overnight-/, "")
          .replace(/\.jsonl$/, "");
        index = prior.filter(
          (e) => e.event === "cycle_end" || e.event === "cycle_failed",
        ).length;
        for (const e of prior) {
          if (e.event === "cycle_end" || e.event === "cycle_failed") {
            cycles.push(e);
          }
        }
      }
    } catch {
      // No readable prior log: fall through to a fresh run below.
      resumed = false;
    }
  }
  if (!resumed) {
    startedAt = nowIso();
    stamp = startedAt.replace(/[:.]/g, "-");
    logFile = resumeFile
      ? path.isAbsolute(resumeFile)
        ? resumeFile
        : path.join(RUNS_DIR, resumeFile)
      : path.join(RUNS_DIR, `overnight-${stamp}.jsonl`);
    await log("overnight_start", {
      startedAt,
      plannedHours: hours,
      cycleMinutes,
      target: TARGET,
      model: MODEL,
      logFile: path.basename(logFile),
    });
  } else {
    await log("process_restarted", {
      startedAt,
      plannedHours: hours,
      cyclesDone: index,
      logFile: path.basename(logFile),
    });
  }
  const deadline = Date.parse(startedAt) + hours * 3_600_000;
  while (Date.now() < deadline) {
    index += 1;
    const runId = `cycle-${stamp}-${index}`;
    try {
      cycles.push(await runCycle(runId));
    } catch (err) {
      const failed = {
        at: nowIso(),
        runId,
        status: "failed",
        missing: [],
        undocumented: [],
        inspector: "",
        reviewer: "",
        error: String(err?.message ?? err),
      };
      cycles.push(failed);
      await log("cycle_failed", failed);
    }

    // Persist the morning report after every cycle, so even a crash leaves
    // an honest partial report behind.
    const report = formatMorningReport({
      startedAt,
      endedAt: nowIso(),
      cycles,
      sonar: await sonarGate(),
    });
    await writeFile(path.join(REPORTS_DIR, `morning-${stamp}.md`), report);

    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const waitMs = Math.min(cycleMinutes * 60_000, remaining);
    const waitUntil = Date.now() + waitMs;
    while (Date.now() < waitUntil) {
      await sleep(Math.min(60_000, waitUntil - Date.now()));
      if (Date.now() < waitUntil) {
        await log("heartbeat", {
          elapsedMinutes: Math.round((Date.now() - Date.parse(startedAt)) / 60_000),
          cyclesDone: cycles.length,
        });
      }
    }
  }

  const endedAt = nowIso();
  const report = formatMorningReport({
    startedAt,
    endedAt,
    cycles,
    sonar: await sonarGate(),
  });
  await writeFile(path.join(REPORTS_DIR, `morning-${stamp}.md`), report);
  await log("overnight_end", {
    startedAt,
    endedAt,
    durationHours: (Date.parse(endedAt) - Date.parse(startedAt)) / 3_600_000,
    cycles: cycles.length,
    report: `reports/morning-${stamp}.md`,
  });
}

async function main() {
  await mkdir(RUNS_DIR, { recursive: true });
  await mkdir(REPORTS_DIR, { recursive: true });
  const [mode = "once", arg] = process.argv.slice(2);
  const stamp = nowIso().replace(/[:.]/g, "-");

  if (mode === "overnight") {
    await overnight();
  } else if (mode === "once" || mode === "drill") {
    logFile = path.join(RUNS_DIR, `${mode}-${stamp}.jsonl`);
    const runId = `${mode}-${stamp}`;
    await log(`${mode}_start`, { runId, target: TARGET, model: MODEL });
    const cycle = await runCycle(runId, { drillPause: mode === "drill" });
    console.log(JSON.stringify(cycle, null, 2));
  } else if (mode === "resume") {
    if (!arg) throw new Error("usage: node src/shift.mjs resume <run-id>");
    logFile = path.join(RUNS_DIR, `resume-${stamp}.jsonl`);
    const cycle = await resumeCycle(arg);
    console.log(JSON.stringify(cycle, null, 2));
  } else {
    throw new Error(`unknown mode: ${mode}`);
  }
}

main().catch(async (err) => {
  await log("fatal", { error: String(err?.stack ?? err) });
  process.exitCode = 1;
});
