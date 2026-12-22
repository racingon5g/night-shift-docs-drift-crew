import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  collectEvidence,
  compareScripts,
  extractReadmeScripts,
} from "../src/checker.mjs";

const SAMPLE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "sample-service",
);

test("extractReadmeScripts finds run/test/start, sorted and unique", () => {
  const text = [
    "npm run demo",
    "npm test",
    "npm run demo",
    "npm start",
    "npm run build:prod -- --watch",
    "npm install",
  ].join("\n");
  assert.deepEqual(extractReadmeScripts(text), [
    "build:prod",
    "demo",
    "start",
    "test",
  ]);
});

test("compareScripts splits missing and undocumented", () => {
  assert.deepEqual(compareScripts(["demo", "test"], ["demo:local", "test"]), {
    missing: ["demo"],
    undocumented: ["demo:local"],
  });
});

test("collectEvidence reads the sample service", async () => {
  const evidence = await collectEvidence(SAMPLE);
  assert.deepEqual(evidence.readmeScripts, ["demo", "test"]);
  assert.deepEqual(evidence.packageScripts, ["demo:local", "test"]);
  assert.deepEqual(evidence.missing, ["demo"]);
  assert.deepEqual(evidence.undocumented, ["demo:local"]);
});
