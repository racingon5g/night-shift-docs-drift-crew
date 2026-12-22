// Morning report formatter: honest summary of the overnight cycles,
// including failures. Written by Fari; see BUILD-LOG.md.

function listOrNone(values) {
  return values?.length ? values.map((v) => `\`${v}\``).join(", ") : "none";
}

export function formatMorningReport({ startedAt, endedAt, cycles, sonar }) {
  const succeeded = cycles.filter((c) => c.status === "succeeded");
  const failed = cycles.filter((c) => c.status !== "succeeded");
  const last = cycles.at(-1);
  const hours = (
    (Date.parse(endedAt) - Date.parse(startedAt)) /
    3_600_000
  ).toFixed(2);

  const lines = [
    "# Morning report — Docs Drift Night Crew",
    "",
    `Shift: ${startedAt} → ${endedAt} (${hours} hours, unattended)`,
    `Cycles: ${cycles.length} (${succeeded.length} succeeded, ${failed.length} failed)`,
    "",
    "## What needs attention",
    "",
  ];

  if (last?.missing?.length) {
    lines.push(
      `README commands with no matching package.json script: ${listOrNone(last.missing)}. ` +
        "Fix the README or restore the script — the next developer will hit this first.",
    );
  } else if (last) {
    lines.push("No missing README commands in the last cycle. Docs and scripts agree.");
  } else {
    lines.push("No cycle completed; see failures below.");
  }
  if (last?.undocumented?.length) {
    lines.push(
      `Scripts not mentioned in the README: ${listOrNone(last.undocumented)}.`,
    );
  }

  lines.push("", "## SonarQube Cloud", "");
  if (!sonar?.configured) {
    lines.push("Not configured for this run (SONAR_PROJECT unset); no gate claim made.");
  } else if (sonar.error) {
    lines.push(`Gate check for \`${sonar.project}\` failed: ${sonar.error}.`);
  } else {
    lines.push(`Quality gate for \`${sonar.project}\`: **${sonar.status}**.`);
  }

  lines.push("", "## Cycles", "");
  for (const cycle of cycles) {
    lines.push(
      `- ${cycle.at} \`${cycle.runId}\` — ${cycle.status}` +
        (cycle.resumed ? " (resumed from checkpoint)" : "") +
        `; missing: ${listOrNone(cycle.missing)}` +
        `; undocumented: ${listOrNone(cycle.undocumented)}`,
    );
    if (cycle.inspector) lines.push(`  - Inspector: ${cycle.inspector}`);
    if (cycle.reviewer) lines.push(`  - Reviewer: ${cycle.reviewer}`);
    if (cycle.error) lines.push(`  - Error: ${cycle.error}`);
  }

  lines.push(
    "",
    "Model cost: $0 (local Ollama). Evidence is deterministic; agents only explain and review it.",
    "",
  );
  return lines.join("\n");
}
