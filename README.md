# @teleion/first-touch-attribution-kit

Zero-dependency, zero-PII first-touch UTM & referral source-code capture kit plus a grid-governed, measured-only funnel cohort scorecard.

- Never overwrites an existing valid first-touch record before expiry.
- Validates codes against an allowlist and routes missing/unrecognized codes to an explicit unknown bucket.
- Computes stage-to-stage cohort conversion ratios via `config/scorecard_grid.json`, strictly excluding modeled rows from measured totals and failing closed on PII fields or embedded email strings.
- Emits zero personally identifiable information.

```bash
npm test
```
