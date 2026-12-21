import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildCloudflareAnalyticsEngineBlueprint,
  buildDuckDbSchemaBlueprint,
  buildPostgresSchemaBlueprint,
  createAttributionCapture,
  formatAnalyticsEngineDataPoint,
  formatSqlEventRow,
  renderAllSchemaBlueprints,
} from "../src/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GRID = JSON.parse(
  fs.readFileSync(path.resolve(HERE, "..", "config", "scorecard_grid.json"), "utf8")
).default_cell;

function makeMemoryStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
  };
}

test("captureDualTouch keeps first_touch immutable while updating last_non_direct_touch without direct clobber", () => {
  const storage = makeMemoryStorage();
  const cap = createAttributionCapture({
    storageKey: "attr_v1",
    dualStorageKey: "attr_dual_v1",
    refParamName: "ref",
    unknownBucket: GRID.unknownBucket,
    ttlMs: 86400000,
    lastTouchTtlMs: 43200000,
    validCodes: ["partner_alpha", "partner_beta"],
  });

  const t0 = 1700000000000;
  // 1. Direct landing first -> direct fallback
  const e1 = cap.captureDualTouch("https://example.org/", storage, t0);
  assert.equal(e1.first_touch.sourceCode, GRID.unknownBucket);
  assert.equal(e1.last_non_direct_touch, null);
  assert.equal(e1.direct_touch_fallback, true);
  assert.equal(e1.touch_count, 1);

  // 2. Attributed partner_alpha arrives -> upgrades first_touch and sets last_non_direct_touch
  const e2 = cap.captureDualTouch(
    "https://example.org/docs?ref=partner_alpha&utm_source=newsletter&utm_medium=email&utm_campaign=launch",
    storage,
    t0 + 10000
  );
  assert.equal(e2.first_touch.sourceCode, "partner_alpha");
  assert.equal(e2.last_non_direct_touch.sourceCode, "partner_alpha");
  assert.equal(e2.direct_touch_fallback, false);
  assert.equal(e2.touch_count, 2);

  // 3. Direct return visit -> MUST NOT clobber first_touch or last_non_direct_touch
  const e3 = cap.captureDualTouch("https://example.org/app", storage, t0 + 20000);
  assert.equal(e3.first_touch.sourceCode, "partner_alpha");
  assert.equal(e3.last_non_direct_touch.sourceCode, "partner_alpha");
  assert.equal(e3.touch_count, 3);
  assert.equal(e3.last_seen_path, "/app");

  // 4. Second attributed touch partner_beta -> first_touch stays partner_alpha, last_non_direct_touch becomes partner_beta
  const e4 = cap.captureDualTouch(
    "https://example.org/start?ref=partner_beta&utm_source=github&utm_medium=readme&utm_campaign=v3",
    storage,
    t0 + 60000
  );
  assert.equal(e4.first_touch.sourceCode, "partner_alpha");
  assert.equal(e4.last_non_direct_touch.sourceCode, "partner_beta");
  assert.equal(e4.last_non_direct_touch.utmSource, "github");
  assert.equal(e4.touch_count, 4);

  // 5. Subsequent direct return -> preserves partner_alpha (first) and partner_beta (last non-direct)
  const e5 = cap.captureDualTouch("https://example.org/done", storage, t0 + 90000);
  assert.equal(e5.first_touch.sourceCode, "partner_alpha");
  assert.equal(e5.last_non_direct_touch.sourceCode, "partner_beta");
  assert.equal(e5.touch_count, 5);

  const payload = cap.toDualTouchHiddenFormPayload(e5);
  assert.equal(payload.source_code, "partner_alpha");
  assert.equal(payload.last_non_direct_source_code, "partner_beta");
  assert.equal(payload.last_non_direct_utm_source, "github");
  assert.equal(payload.touch_count, "5");
});

test("Cloudflare Workers Analytics Engine, DuckDB, and Postgres blueprints stay zero-PII and within grid bounds", () => {
  const all = renderAllSchemaBlueprints(GRID);
  assert.equal(all.zero_pii_guarantee, true);

  const cf = buildCloudflareAnalyticsEngineBlueprint(GRID);
  assert.equal(cf.target, "cloudflare_workers_analytics_engine");
  assert.ok(cf.blobs.length <= GRID.analyticsEngineMaxBlobs);
  assert.ok(cf.doubles.length <= GRID.analyticsEngineMaxDoubles);
  assert.match(cf.sample_sql, /WHERE blob1 = 'measured'/);

  const duck = buildDuckDbSchemaBlueprint(GRID);
  assert.match(duck.ddl, /CREATE TABLE IF NOT EXISTS attribution_events_v1/);
  assert.match(duck.ddl, /CREATE OR REPLACE VIEW attribution_events_v1_measured_cohort_summary/);
  assert.doesNotMatch(duck.ddl.toLowerCase(), /\b(email|ip_address|phone|ssn|cookie)\b/);

  const pg = buildPostgresSchemaBlueprint(GRID);
  assert.match(pg.ddl, /CREATE TABLE IF NOT EXISTS attribution_events_v1/);
  assert.match(pg.ddl, /TIMESTAMPTZ NOT NULL/);
  assert.match(pg.ddl, /CREATE INDEX IF NOT EXISTS idx_attribution_events_v1_first_touch/);
  assert.match(pg.ddl, /CREATE INDEX IF NOT EXISTS idx_attribution_events_v1_last_non_direct/);
  assert.doesNotMatch(pg.ddl.toLowerCase(), /\b(email|ip_address|phone|ssn|cookie)\b/);
});

test("formatAnalyticsEngineDataPoint and formatSqlEventRow format dual-touch events and reject PII", () => {
  const event = {
    event_id: "evt_001",
    provenance: "measured",
    stage: "activation",
    surface_id: "docs_portal",
    touch_count: 3,
    count: 1,
    captured_at_ms: 1700000120000,
    first_touch: {
      sourceCode: "partner_alpha",
      utmSource: "newsletter",
      utmMedium: "email",
      utmCampaign: "launch",
      landingPath: "/docs",
      capturedAtMs: 1700000000000,
      capturedAtIso: new Date(1700000000000).toISOString(),
    },
    last_non_direct_touch: {
      sourceCode: "partner_beta",
      utmSource: "github",
      utmMedium: "readme",
      utmCampaign: "v3",
      landingPath: "/start",
      capturedAtMs: 1700000060000,
      capturedAtIso: new Date(1700000060000).toISOString(),
    },
  };

  const row = formatSqlEventRow(event, GRID);
  assert.equal(row.first_touch_source_code, "partner_alpha");
  assert.equal(row.last_non_direct_source_code, "partner_beta");
  assert.equal(row.first_touch_age_sec, 120);

  const dp = formatAnalyticsEngineDataPoint(event, GRID);
  assert.deepEqual(dp.indexes, ["partner_alpha"]);
  assert.equal(dp.blobs[0], "measured");
  assert.equal(dp.blobs[3], "partner_alpha");
  assert.equal(dp.blobs[8], "partner_beta");
  assert.deepEqual(dp.doubles, [1, 3, 120]);

  assert.throws(
    () => formatAnalyticsEngineDataPoint({ ...event, email: "user@example.com" }, GRID),
    /PII_FIELD_REJECTED:email/
  );
  assert.throws(
    () => formatSqlEventRow({ ...event, surface_id: "contact@example.org" }, GRID),
    /PII_VALUE_EMAIL_REJECTED:surface_id/
  );
});
