CREATE TABLE IF NOT EXISTS attribution_events_v1 (
  event_id TEXT PRIMARY KEY,
  captured_at TIMESTAMPTZ NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('measured', 'modeled')),
  stage TEXT NOT NULL,
  attribution_mode TEXT NOT NULL CHECK (attribution_mode IN ('first_touch', 'last_non_direct_touch', 'dual_touch')),
  surface_id TEXT NOT NULL,
  first_touch_source_code TEXT NOT NULL,
  first_touch_utm_source TEXT NOT NULL DEFAULT '',
  first_touch_utm_medium TEXT NOT NULL DEFAULT '',
  first_touch_utm_campaign TEXT NOT NULL DEFAULT '',
  first_touch_utm_content TEXT NOT NULL DEFAULT '',
  first_touch_utm_term TEXT NOT NULL DEFAULT '',
  first_touch_landing_path TEXT NOT NULL DEFAULT '',
  first_touch_at TIMESTAMPTZ,
  last_non_direct_source_code TEXT NOT NULL,
  last_non_direct_utm_source TEXT NOT NULL DEFAULT '',
  last_non_direct_utm_medium TEXT NOT NULL DEFAULT '',
  last_non_direct_utm_campaign TEXT NOT NULL DEFAULT '',
  last_non_direct_utm_content TEXT NOT NULL DEFAULT '',
  last_non_direct_utm_term TEXT NOT NULL DEFAULT '',
  last_non_direct_landing_path TEXT NOT NULL DEFAULT '',
  last_non_direct_at TIMESTAMPTZ,
  touch_count INTEGER NOT NULL DEFAULT 1 CHECK (touch_count >= 1),
  event_count DOUBLE PRECISION NOT NULL DEFAULT 1.0 CHECK (event_count > 0.0),
  first_touch_age_sec BIGINT NOT NULL DEFAULT 0 CHECK (first_touch_age_sec >= 0)
);

CREATE INDEX IF NOT EXISTS idx_attribution_events_v1_first_touch
  ON attribution_events_v1 (provenance, first_touch_source_code, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_attribution_events_v1_last_non_direct
  ON attribution_events_v1 (provenance, last_non_direct_source_code, captured_at DESC);
