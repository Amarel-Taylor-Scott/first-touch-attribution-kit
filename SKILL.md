---
name: first-touch-attribution-kit
description: Zero-dependency, zero-PII ESM helper for capturing and persisting first-touch UTM and referral source codes with allowlist validation and unknown-bucket routing.
---

# first-touch-attribution-kit

Capture initial UTM parameters and referral source codes into injected storage without overwriting an existing attributed record before expiry, and bind them to hidden form inputs without emitting PII.

## Guardrails
- Never overwrite an existing valid attributed first-touch record before `ttlMs` expires.
- Validate `refParamName` codes against `validCodes` when non-empty and route missing or unrecognized codes to the explicit `unknownBucket`.
- Pass `storageKey`, `unknownBucket`, `ttlMs`, `refParamName`, and `validCodes` via config; do not hardcode expiry windows or identifiers.
- Emit zero personally identifiable information in stored records or hidden form payloads.

## Workflow
1. Import `createAttributionCapture` from `./src/index.js` and instantiate it with `{ storageKey, unknownBucket, ttlMs, refParamName, validCodes }`.
2. Call `captureFirstTouch(urlString, storage, nowMs)` on landing to persist or return the active first-touch record.
3. Read an unexpired record later with `readPersisted(storage, nowMs)`.
4. Serialize or attach form fields via `toHiddenFormPayload(record)` or `bindHiddenFormInputs(formEl, record, docRef)`.
5. Run the test suite: `npm test` (executes `node --test test/*.test.js`).
