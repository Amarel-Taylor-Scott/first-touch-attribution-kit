import test from "node:test";
import assert from "node:assert/strict";
import { createAttributionCapture } from "../src/index.js";

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test("preserves first touch and rejects unknown override", () => {
  const cap = createAttributionCapture({
    storageKey: "ft_v1",
    refParamName: "ref",
    unknownBucket: "unknown_source",
    ttlMs: 30 * 86400 * 1000,
    validCodes: ["CODE-ALPHA-01"],
  });
  const s = memoryStorage();
  const a = cap.captureFirstTouch("https://example.org/lp?ref=CODE-ALPHA-01&utm_source=social", s, 1000);
  const b = cap.captureFirstTouch("https://example.org/other?ref=OTHER", s, 2000);
  assert.equal(a.sourceCode, "CODE-ALPHA-01");
  assert.equal(b.sourceCode, "CODE-ALPHA-01");
  assert.equal(cap.toHiddenFormPayload(a).source_code, "CODE-ALPHA-01");
});

test("routes unrecognized or absent code into explicit unknown bucket", () => {
  const cap = createAttributionCapture({
    storageKey: "ft_v1",
    refParamName: "ref",
    unknownBucket: "unknown_source",
    ttlMs: 10000,
    validCodes: ["CODE-ALPHA-01"],
  });
  const s1 = memoryStorage();
  assert.equal(cap.captureFirstTouch("https://example.org/?ref=BOGUS", s1, 100).sourceCode, "unknown_source");
  const s2 = memoryStorage();
  assert.equal(cap.captureFirstTouch("https://example.org/home", s2, 100).sourceCode, "unknown_source");
});
