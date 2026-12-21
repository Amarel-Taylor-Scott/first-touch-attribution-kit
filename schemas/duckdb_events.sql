CREATE TABLE IF NOT EXISTS attribution_events_v1 (
  event_id VARCHAR NOT NULL,
  captured_at TIMESTAMP NOT NULL,
  provenance VARCHAR NOT NULL CHECK (provenance IN ('measured', 'modeled')),
  stage VARCHAR NOT NULL,
  attribution_mode VARCHAR NOT NULL CHECK (attribution_mode IN ('first_touch', 'last_non_direct_touch', 'dual_touch')),
  surface_id VARCHAR NOT NULL,
  first_touch_source_code VARCHAR NOT NULL,
  first_touch_utm_source VARCHAR NOT NULL DEFAULT '',
  first_touch_utm_medium VARCHAR NOT NULL DEFAULT '',
  first_touch_utm_campaign VARCHAR NOT NULL DEFAULT '',
  first_touch_utm_content VARCHAR NOT NULL DEFAULT '',
  first_touch_utm_term VARCHAR NOT NULL DEFAULT '',
  first_touch_landing_path VARCHAR NOT NULL DEFAULT '',
  first_touch_at TIMESTAMP,
  last_non_direct_source_code VARCHAR NOT NULL,
  last_non_direct_utm_source VARCHAR NOT NULL DEFAULT '',
  last_non_direct_utm_medium VARCHAR NOT NULL DEFAULT '',
  last_non_direct_utm_campaign VARCHAR NOT NULL DEFAULT '',
  last_non_direct_utm_content VARCHAR NOT NULL DEFAULT '',
  last_non_direct_utm_term VARCHAR NOT NULL DEFAULT '',
  last_non_direct_landing_path VARCHAR NOT NULL DEFAULT '',
  last_non_direct_at TIMESTAMP,
  touch_count INTEGER NOT NULL DEFAULT 1,
  event_count DOUBLE NOT NULL DEFAULT 1.0,
  first_touch_age_sec BIGINT NOT NULL DEFAULT 0
);

CREATE OR REPLACE VIEW attribution_events_v1_measured_cohort_summary AS
SELECT
  first_touch_source_code,
  last_non_direct_source_code,
  stage,
  SUM(event_count) AS measured_events,
  AVG(touch_count) AS avg_touch_count
FROM attribution_events_v1
WHERE provenance = 'measured'
GROUP BY first_touch_source_code, last_non_direct_source_code, stage;
