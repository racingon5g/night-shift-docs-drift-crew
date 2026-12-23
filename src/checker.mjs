// Deterministic docs-drift evidence: README npm commands vs package.json
// scripts. No model involved, so the agents explain facts they cannot change.
//
// Tirion (llama3.2:3b, session sess_88e919142a8e23fa) created the first
// version of this file as a stub; the implementation below was completed by
// Fari after the local 3B models could not finish it. See BUILD-LOG.md.

import { readFile } from "node:fs/promises";
import path from "node:path";

const SCRIPT_NAME = "[A-Za-z0-9][A-Za-z0-9:_.-]*";
const COMMAND_PATTERN = new RegExp(
  `\\bnpm\\s+(?:run\\s+(${SCRIPT_NAME})|(test|start))\\b`,
  "g",
);

function sortedUnique(values) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

export function extractReadmeScripts(text) {
  const names = [];
  for (const match of text.matchAll(COMMAND_PATTERN)) {
    names.push(match[1] ?? match[2]);
  }
  return sortedUnique(names);
}

export function compareScripts(readmeScripts, packageScripts) {
  const inPackage = new Set(packageScripts);
  const inReadme = new Set(readmeScripts);
  return {
    missing: sortedUnique(readmeScripts.filter((s) => !inPackage.has(s))),
    undocumented: sortedUnique(packageScripts.filter((s) => !inReadme.has(s))),
  };
}

export async function collectEvidence(targetDir) {
  const [readme, manifest] = await Promise.all([
    readFile(path.join(targetDir, "README.md"), "utf8"),
    readFile(path.join(targetDir, "package.json"), "utf8"),
  ]);
  const readmeScripts = extractReadmeScripts(readme);
  const packageScripts = sortedUnique(
    Object.keys(JSON.parse(manifest).scripts ?? {}),
  );
  const { missing, undocumented } = compareScripts(
    readmeScripts,
    packageScripts,
  );
  return { target: targetDir, readmeScripts, packageScripts, missing, undocumented };
}
