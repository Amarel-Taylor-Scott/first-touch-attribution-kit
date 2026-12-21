/**
 * Zero-PII dual-touch event schema blueprints and row formatters for:
 * - Cloudflare Workers Analytics Engine
 * - DuckDB analytical tables and cohort rollups
 * - PostgreSQL transactional/warehouse event tables
 *
 * All limits, table/dataset names, and PII blocklists are resolved from gridConfig.
 */
import { assertZeroPiiRecord } from "./scorecard.js";

const SAFE_IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function assertSafeIdentifier(name, label) {
  const s = String(name || "").trim();
  if (!SAFE_IDENT_RE.test(s)) {
    throw new Error(`INVALID_IDENTIFIER:${label}:${s}`);
  }
  return s;
}

function assertValidGridConfig(gridConfig) {
  if (!gridConfig || typeof gridConfig !== "object") {
    throw new TypeError("gridConfig object is required");
  }
  return gridConfig;
}

const ANALYTICS_ENGINE_BLOB_LAYOUT = Object.freeze([
  "provenance",
  "stage",
  "attribution_mode",
  "first_touch_source_code",
  "first_touch_utm_source",
  "first_touch_utm_medium",
  "first_touch_utm_campaign",
  "first_touch_landing_path",
  "last_non_direct_source_code",
  "last_non_direct_utm_source",
  "last_non_direct_utm_medium",
  "last_non_direct_utm_campaign",
  "last_non_direct_landing_path",
  "surface_id",
]);

const ANALYTICS_ENGINE_DOUBLE_LAYOUT = Object.freeze([
  "event_count",
  "touch_count",
  "first_touch_age_sec",
]);

export function buildCloudflareAnalyticsEngineBlueprint(gridConfig) {
  const cfg = assertValidGridConfig(gridConfig);
  const datasetName = assertSafeIdentifier(
    cfg.defaultDatasetName || "attribution_events_v1",
    "defaultDatasetName"
  );
  const maxBlobs = Number(cfg.analyticsEngineMaxBlobs);
  const maxDoubles = Number(cfg.analyticsEngineMaxDoubles);
  if (ANALYTICS_ENGINE_BLOB_LAYOUT.length > maxBlobs) {
    throw new RangeError(
      `Analytics Engine blob layout (${ANALYTICS_ENGINE_BLOB_LAYOUT.length}) exceeds grid max (${maxBlobs})`
    );
  }
  if (ANALYTICS_ENGINE_DOUBLE_LAYOUT.length > maxDoubles) {
    throw new RangeError(
      `Analytics Engine double layout (${ANALYTICS_ENGINE_DOUBLE_LAYOUT.length}) exceeds grid max (${maxDoubles})`
    );
  }
  return {
    target: "cloudflare_workers_analytics_engine",
    schema_version: String(cfg.schemaVersion || "v1"),
    wrangler_binding: {
      analytics_engine_datasets: [
        {
          binding: "ATTRIBUTION_ANALYTICS",
          dataset: datasetName,
        },
      ],
    },
    zero_pii_guarantee: true,
    index_field: "first_touch_source_code",
    blobs: ANALYTICS_ENGINE_BLOB_LAYOUT.map((name, idx) => ({
      slot: `blob${idx + 1}`,
      field: name,
    })),
    doubles: ANALYTICS_ENGINE_DOUBLE_LAYOUT.map((name, idx) => ({
      slot: `double${idx + 1}`,
      field: name,
    })),
    sample_sql: [
      `SELECT`,
      `  blob4 AS first_touch_source_code,`,
      `  blob9 AS last_non_direct_source_code,`,
      `  blob2 AS stage,`,
      `  SUM(_sample_interval * double1) AS measured_events`,
      `FROM ${datasetName}`,
      `WHERE blob1 = 'measured'`,
      `GROUP BY first_touch_source_code, last_non_direct_source_code, stage`,
      `ORDER BY measured_events DESC;`,
    ].join("\n"),
  };
}

export function formatAnalyticsEngineDataPoint(event, gridConfig) {
  const cfg = assertValidGridConfig(gridConfig);
  const piiBlocklist = Array.isArray(cfg.piiFieldBlocklist) ? cfg.piiFieldBlocklist : [];
  assertZeroPiiRecord(event, piiBlocklist);

  const row = formatSqlEventRow(event, cfg);
  const maxBlobs = Number(cfg.analyticsEngineMaxBlobs);
  const maxDoubles = Number(cfg.analyticsEngineMaxDoubles);

  const blobs = [
    row.provenance,
    row.stage,
    row.attribution_mode,
    row.first_touch_source_code,
    row.first_touch_utm_source,
    row.first_touch_utm_medium,
    row.first_touch_utm_campaign,
    row.first_touch_landing_path,
    row.last_non_direct_source_code,
    row.last_non_direct_utm_source,
    row.last_non_direct_utm_medium,
    row.last_non_direct_utm_campaign,
    row.last_non_direct_landing_path,
    row.surface_id,
  ];
  const doubles = [row.event_count, row.touch_count, row.first_touch_age_sec];

  if (blobs.length > maxBlobs || doubles.length > maxDoubles) {
    throw new RangeError("Data point exceeds configured Analytics Engine slot bounds");
  }

  return {
    indexes: [row.first_touch_source_code],
    blobs,
    doubles,
  };
}

export function formatSqlEventRow(event, gridConfig) {
  const cfg = assertValidGridConfig(gridConfig);
  const piiBlocklist = Array.isArray(cfg.piiFieldBlocklist) ? cfg.piiFieldBlocklist : [];
  assertZeroPiiRecord(event, piiBlocklist);

  const unknownBucket = String(cfg.unknownBucket || "unknown_source");
  const allowedProv = new Set((cfg.allowedProvenance || ["measured", "modeled"]).map(String));
  const provenance = String(event.provenance || "measured").toLowerCase();
  if (!allowedProv.has(provenance)) {
    throw new Error(`UNSUPPORTED_PROVENANCE:${provenance}`);
  }

  const ft = event.first_touch || {};
  const lnd = event.last_non_direct_touch || {};
  const ftSource = String(
    event.first_touch_source_code || ft.sourceCode || event.source_code || event.sourceCode || ""
  ).trim() || unknownBucket;
  const lndSource = String(
    event.last_non_direct_source_code || lnd.sourceCode || ftSource
  ).trim() || unknownBucket;

  const capturedAtMs = typeof event.captured_at_ms === "number"
    ? event.captured_at_ms
    : typeof event.last_seen_ms === "number"
      ? event.last_seen_ms
      : typeof ft.capturedAtMs === "number"
        ? ft.capturedAtMs
        : 0;
  const ftCapturedMs = typeof ft.capturedAtMs === "number" ? ft.capturedAtMs : capturedAtMs;
  const ageSec = capturedAtMs > 0 && ftCapturedMs > 0 && capturedAtMs >= ftCapturedMs
    ? Math.floor((capturedAtMs - ftCapturedMs) / 1000)
    : 0;

  return {
    event_id: String(event.event_id || ""),
    captured_at_iso: String(
      event.captured_at_iso ||
        event.last_seen_iso ||
        ft.capturedAtIso ||
        (capturedAtMs > 0 ? new Date(capturedAtMs).toISOString() : "")
    ),
    provenance,
    stage: String(event.stage || "visit").trim(),
    attribution_mode: String(event.attribution_mode || cfg.attributionMode || "dual_touch"),
    surface_id: String(event.surface_id || "default").trim(),
    first_touch_source_code: ftSource,
    first_touch_utm_source: String(event.first_touch_utm_source || ft.utmSource || ""),
    first_touch_utm_medium: String(event.first_touch_utm_medium || ft.utmMedium || ""),
    first_touch_utm_campaign: String(event.first_touch_utm_campaign || ft.utmCampaign || ""),
    first_touch_utm_content: String(event.first_touch_utm_content || ft.utmContent || ""),
    first_touch_utm_term: String(event.first_touch_utm_term || ft.utmTerm || ""),
    first_touch_landing_path: String(event.first_touch_landing_path || ft.landingPath || ""),
    first_touch_iso: String(event.first_touch_iso || ft.capturedAtIso || ""),
    last_non_direct_source_code: lndSource,
    last_non_direct_utm_source: String(event.last_non_direct_utm_source || lnd.utmSource || ""),
    last_non_direct_utm_medium: String(event.last_non_direct_utm_medium || lnd.utmMedium || ""),
    last_non_direct_utm_campaign: String(event.last_non_direct_utm_campaign || lnd.utmCampaign || ""),
    last_non_direct_utm_content: String(event.last_non_direct_utm_content || lnd.utmContent || ""),
    last_non_direct_utm_term: String(event.last_non_direct_utm_term || lnd.utmTerm || ""),
    last_non_direct_landing_path: String(event.last_non_direct_landing_path || lnd.landingPath || ""),
    last_non_direct_iso: String(event.last_non_direct_iso || lnd.capturedAtIso || ""),
    touch_count: typeof event.touch_count === "number" && event.touch_count > 0 ? Math.trunc(event.touch_count) : 1,
    event_count: typeof event.count === "number" && event.count > 0 ? event.count : 1,
    first_touch_age_sec: ageSec,
  };
}

export function buildDuckDbSchemaBlueprint(gridConfig) {
  const cfg = assertValidGridConfig(gridConfig);
  const tableName = assertSafeIdentifier(
    cfg.defaultTableName || "attribution_events_v1",
    "defaultTableName"
  );
  const viewName = `${tableName}_measured_cohort_summary`;
  const ddl = [
    `CREATE TABLE IF NOT EXISTS ${tableName} (`,
    `  event_id VARCHAR NOT NULL,`,
    `  captured_at TIMESTAMP NOT NULL,`,
    `  provenance VARCHAR NOT NULL CHECK (provenance IN ('measured', 'modeled')),`,
    `  stage VARCHAR NOT NULL,`,
    `  attribution_mode VARCHAR NOT NULL CHECK (attribution_mode IN ('first_touch', 'last_non_direct_touch', 'dual_touch')),`,
    `  surface_id VARCHAR NOT NULL,`,
    `  first_touch_source_code VARCHAR NOT NULL,`,
    `  first_touch_utm_source VARCHAR NOT NULL DEFAULT '',`,
    `  first_touch_utm_medium VARCHAR NOT NULL DEFAULT '',`,
    `  first_touch_utm_campaign VARCHAR NOT NULL DEFAULT '',`,
    `  first_touch_utm_content VARCHAR NOT NULL DEFAULT '',`,
    `  first_touch_utm_term VARCHAR NOT NULL DEFAULT '',`,
    `  first_touch_landing_path VARCHAR NOT NULL DEFAULT '',`,
    `  first_touch_at TIMESTAMP,`,
    `  last_non_direct_source_code VARCHAR NOT NULL,`,
    `  last_non_direct_utm_source VARCHAR NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_medium VARCHAR NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_campaign VARCHAR NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_content VARCHAR NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_term VARCHAR NOT NULL DEFAULT '',`,
    `  last_non_direct_landing_path VARCHAR NOT NULL DEFAULT '',`,
    `  last_non_direct_at TIMESTAMP,`,
    `  touch_count INTEGER NOT NULL DEFAULT 1,`,
    `  event_count DOUBLE NOT NULL DEFAULT 1.0,`,
    `  first_touch_age_sec BIGINT NOT NULL DEFAULT 0`,
    `);`,
    ``,
    `CREATE OR REPLACE VIEW ${viewName} AS`,
    `SELECT`,
    `  first_touch_source_code,`,
    `  last_non_direct_source_code,`,
    `  stage,`,
    `  SUM(event_count) AS measured_events,`,
    `  AVG(touch_count) AS avg_touch_count`,
    `FROM ${tableName}`,
    `WHERE provenance = 'measured'`,
    `GROUP BY first_touch_source_code, last_non_direct_source_code, stage;`,
  ].join("\n");

  return {
    target: "duckdb",
    schema_version: String(cfg.schemaVersion || "v1"),
    table_name: tableName,
    view_name: viewName,
    zero_pii_guarantee: true,
    ddl,
  };
}

export function buildPostgresSchemaBlueprint(gridConfig) {
  const cfg = assertValidGridConfig(gridConfig);
  const tableName = assertSafeIdentifier(
    cfg.defaultTableName || "attribution_events_v1",
    "defaultTableName"
  );
  const ddl = [
    `CREATE TABLE IF NOT EXISTS ${tableName} (`,
    `  event_id TEXT PRIMARY KEY,`,
    `  captured_at TIMESTAMPTZ NOT NULL,`,
    `  provenance TEXT NOT NULL CHECK (provenance IN ('measured', 'modeled')),`,
    `  stage TEXT NOT NULL,`,
    `  attribution_mode TEXT NOT NULL CHECK (attribution_mode IN ('first_touch', 'last_non_direct_touch', 'dual_touch')),`,
    `  surface_id TEXT NOT NULL,`,
    `  first_touch_source_code TEXT NOT NULL,`,
    `  first_touch_utm_source TEXT NOT NULL DEFAULT '',`,
    `  first_touch_utm_medium TEXT NOT NULL DEFAULT '',`,
    `  first_touch_utm_campaign TEXT NOT NULL DEFAULT '',`,
    `  first_touch_utm_content TEXT NOT NULL DEFAULT '',`,
    `  first_touch_utm_term TEXT NOT NULL DEFAULT '',`,
    `  first_touch_landing_path TEXT NOT NULL DEFAULT '',`,
    `  first_touch_at TIMESTAMPTZ,`,
    `  last_non_direct_source_code TEXT NOT NULL,`,
    `  last_non_direct_utm_source TEXT NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_medium TEXT NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_campaign TEXT NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_content TEXT NOT NULL DEFAULT '',`,
    `  last_non_direct_utm_term TEXT NOT NULL DEFAULT '',`,
    `  last_non_direct_landing_path TEXT NOT NULL DEFAULT '',`,
    `  last_non_direct_at TIMESTAMPTZ,`,
    `  touch_count INTEGER NOT NULL DEFAULT 1 CHECK (touch_count >= 1),`,
    `  event_count DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (event_count > 0.0),`,
    `  first_touch_age_sec BIGINT NOT NULL DEFAULT 0 CHECK (first_touch_age_sec >= 0)`,
    `);`,
    ``,
    `CREATE INDEX IF NOT EXISTS idx_${tableName}_first_touch`,
    `  ON ${tableName} (provenance, first_touch_source_code, captured_at DESC);`,
    ``,
    `CREATE INDEX IF NOT EXISTS idx_${tableName}_last_non_direct`,
    `  ON ${tableName} (provenance, last_non_direct_source_code, captured_at DESC);`,
  ].join("\n");

  return {
    target: "postgres",
    schema_version: String(cfg.schemaVersion || "v1"),
    table_name: tableName,
    zero_pii_guarantee: true,
    ddl,
  };
}

export function renderAllSchemaBlueprints(gridConfig) {
  const cfg = assertValidGridConfig(gridConfig);
  return {
    schema_version: String(cfg.schemaVersion || "v1"),
    zero_pii_guarantee: true,
    cloudflare_workers_analytics_engine: buildCloudflareAnalyticsEngineBlueprint(cfg),
    duckdb: buildDuckDbSchemaBlueprint(cfg),
    postgres: buildPostgresSchemaBlueprint(cfg),
  };
}
