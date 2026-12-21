# @teleion/first-touch-attribution-kit

Zero-dependency, zero-PII first-touch and dual-mode (`first_touch` + `last_non_direct_touch`) UTM & referral source-code capture kit, grid-governed measured-only funnel cohort scorecard, and zero-PII event schema blueprints for Cloudflare Workers Analytics Engine, DuckDB, and PostgreSQL.

- Never overwrites an existing valid first-touch record before expiry.
- Dual-mode `captureDualTouch()` preserves immutable `first_touch` while updating `last_non_direct_touch` only on attributed visits (subsequent direct visits never clobber prior attribution).
- Validates codes against an allowlist and routes missing/unrecognized codes to an explicit unknown bucket.
- Computes stage-to-stage cohort conversion ratios via `config/scorecard_grid.json`, strictly excluding modeled rows from measured totals and failing closed on PII fields or embedded email strings.
- Emits zero personally identifiable information across hidden form bindings, Cloudflare Workers Analytics Engine data points (`formatAnalyticsEngineDataPoint`), and DuckDB/PostgreSQL event schemas (`schemas/`).

```bash
npm test
```
