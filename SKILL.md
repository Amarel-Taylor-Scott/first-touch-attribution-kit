---
name: first-touch-attribution-kit
description: Zero-dependency, zero-PII ESM helper for capturing first-touch UTM and referral source codes and computing grid-governed measured-only funnel cohort scorecards.
---

# first-touch-attribution-kit

Capture initial UTM parameters and referral source codes into injected storage without overwriting an existing attributed record before expiry, bind them to hidden form inputs without emitting PII, and compute measured-only funnel cohort scorecards.

## Guardrails
- Never overwrite an existing valid attributed first-touch record before `ttlMs` expires.
- Validate `refParamName` codes against `validCodes` when non-empty and route missing or unrecognized codes to the explicit `unknownBucket`.
- Pass all capture and scorecard thresholds via config (`config/scorecard_grid.json`); do not hardcode expiry windows, sample minimums, or rounding scales.
- Emit zero personally identifiable information in stored records, form payloads, or cohort rollups; fail closed on blocked PII keys or email values.
- Never blend `modeled` rows into `measured` scorecard totals.

## Workflow
1. Import `createAttributionCapture`, `assertZeroPiiRecord`, and `computeCohortScorecard` from `./src/index.js`.
2. Instantiate capture with `{ storageKey, unknownBucket, ttlMs, refParamName, validCodes }` and call `captureFirstTouch(urlString, storage, nowMs)` on landing.
3. Read an unexpired record with `readPersisted(storage, nowMs)` and bind hidden fields via `toHiddenFormPayload(record)` or `bindHiddenFormInputs(formEl, record, docRef)`.
4. Load `config/scorecard_grid.json` (`default_cell`) and call `computeCohortScorecard(events, gridConfig)` to roll up measured per-source stage conversion rates and unknown-share alerts.
5. Run the test suite: `npm test` (executes `node --test test/*.test.js`).
