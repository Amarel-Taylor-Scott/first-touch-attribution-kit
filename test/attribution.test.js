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

test("upgrades unattributed direct landing on first attributed click and keeps utm_content/utm_term", () => {
  const cap = createAttributionCapture({
    storageKey: "ft_v1",
    refParamName: "ref",
    unknownBucket: "unknown_source",
    ttlMs: 100000,
    validCodes: ["CODE-ALPHA-01"],
  });
  const s = memoryStorage();
  const direct = cap.captureFirstTouch("https://example.org/", s, 100);
  assert.equal(direct.sourceCode, "unknown_source");
  const attributed = cap.captureFirstTouch(
    "https://example.org/lp?ref=CODE-ALPHA-01&utm_source=s1&utm_medium=m1&utm_campaign=c1&utm_content=btn&utm_term=t1",
    s,
    200
  );
  assert.equal(attributed.sourceCode, "CODE-ALPHA-01");
  const payload = cap.toHiddenFormPayload(attributed);
  assert.equal(payload.raw_ref_present, "true");
  assert.equal(payload.utm_content, "btn");
  assert.equal(payload.utm_term, "t1");
  const later = cap.captureFirstTouch("https://example.org/?ref=BOGUS", s, 300);
  assert.equal(later.sourceCode, "CODE-ALPHA-01");
});

test("bindHiddenFormInputs populates DOM-like form element", () => {
  const cap = createAttributionCapture({
    storageKey: "ft_v1",
    refParamName: "ref",
    unknownBucket: "unknown_source",
    ttlMs: 10000,
    validCodes: ["CODE-ALPHA-01"],
  });
  const nodes = new Map();
  const fakeDoc = { createElement: () => ({ type: "", name: "", value: "" }) };
  const fakeForm = {
    ownerDocument: fakeDoc,
    querySelector: (sel) => {
      const m = sel.match(/name="([^"]+)"/);
      return m ? nodes.get(m[1]) || null : null;
    },
    appendChild: (el) => nodes.set(el.name, el),
  };
  const rec = cap.captureFirstTouch("https://example.org/?ref=CODE-ALPHA-01", memoryStorage(), 100);
  cap.bindHiddenFormInputs(fakeForm, rec);
  assert.equal(nodes.get("source_code").value, "CODE-ALPHA-01");
  assert.equal(nodes.get("raw_ref_present").value, "true");
});
