import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertZeroPiiRecord, computeCohortScorecard } from "../src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gridPath = path.resolve(__dirname, "../config/scorecard_grid.json");
const grid = JSON.parse(fs.readFileSync(gridPath, "utf8")).default_cell;

test("computes measured cohort rates and strictly excludes modeled rows", () => {
  const events = [
    { sourceCode: "SRC-A", stage: "visit", count: 10, provenance: "measured" },
    { sourceCode: "SRC-A", stage: "activation", count: 5, provenance: "measured" },
    { sourceCode: "SRC-A", stage: "conversion", count: 2, provenance: "measured" },
    { sourceCode: "SRC-A", stage: "conversion", count: 99, provenance: "modeled" },
    { sourceCode: "", stage: "visit", count: 2, provenance: "measured" },
  ];
  const res = computeCohortScorecard(events, grid);
  assert.equal(res.provenancePolicy, "measured_only_modeled_excluded");
  assert.equal(res.modeledRowsExcluded, 1);
  assert.equal(res.measuredTotalEvents, 19);
  const srcA = res.cohorts.find((c) => c.sourceCode === "SRC-A");
  assert.ok(srcA);
  assert.equal(srcA.stages.visit, 10);
  assert.equal(srcA.stages.activation, 5);
  assert.equal(srcA.stages.conversion, 2);
  assert.equal(srcA.stageRates.visit_to_activation, 0.5);
  assert.equal(srcA.stageRates.activation_to_conversion, 0.4);
  assert.equal(srcA.endToEndRate, 0.2);
  assert.equal(srcA.sampleSufficient, true);
  const unk = res.cohorts.find((c) => c.sourceCode === grid.unknownBucket);
  assert.ok(unk);
  assert.equal(unk.sampleSufficient, false);
  assert.equal(res.unknownShareAlert, false);
});

test("flags high unknown bucket share cleanly via grid threshold", () => {
  const events = [
    { sourceCode: "", stage: "visit", count: 8, provenance: "measured" },
    { sourceCode: "SRC-B", stage: "visit", count: 2, provenance: "measured" },
  ];
  const res = computeCohortScorecard(events, grid);
  assert.equal(res.unknownShare, 0.8);
  assert.equal(res.unknownShareAlert, true);
});

test("fail-closed PII guard rejects blocked keys and embedded email strings", () => {
  assert.throws(() => assertZeroPiiRecord({ sourceCode: "SRC-A", email: "user@example.org" }, grid.piiFieldBlocklist), /PII_FIELD_REJECTED/);
  assert.throws(() => assertZeroPiiRecord({ sourceCode: "SRC-A", note: "reach me at test@example.org" }, grid.piiFieldBlocklist), /PII_VALUE_EMAIL_REJECTED/);
  assert.equal(assertZeroPiiRecord({ sourceCode: "SRC-A", stage: "visit", provenance: "measured" }, grid.piiFieldBlocklist), true);
});

test("zero hardcoded tuning literals outside {0, 1, -1, 0.0, 1.0} in src/scorecard.js", () => {
  const src = fs.readFileSync(path.resolve(__dirname, "../src/scorecard.js"), "utf8");
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .replace(/\/(?:\\.|[^/\\\n])+\/[gimsuy]*/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
  const nums = stripped.match(/\b\d+(?:\.\d+)?\b/g) || [];
  const allowed = new Set(["0", "1", "0.0", "1.0"]);
  const bad = nums.filter((n) => !allowed.has(n));
  assert.deepEqual(bad, []);
});
