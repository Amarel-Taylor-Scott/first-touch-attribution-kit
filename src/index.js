/**
 * Universal first-touch and dual-mode (first_touch + last_non_direct_touch)
 * attribution capture and hidden-field binder (zero PII).
 * Parameterized via injected config object (no hardcoded expiry/keys).
 */
export function createAttributionCapture(config) {
  const storageKey = config.storageKey;
  const dualStorageKey = config.dualStorageKey || `${storageKey}_dual`;
  const unknownBucket = config.unknownBucket;
  const ttlMs = config.ttlMs;
  const lastTouchTtlMs = config.lastTouchTtlMs === undefined ? ttlMs : config.lastTouchTtlMs;
  const validCodes = new Set(config.validCodes || []);

  function readPersisted(storage, nowMs) {
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.capturedAtMs !== "number") return null;
      if (nowMs - parsed.capturedAtMs > ttlMs) return null;
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function readPersistedDual(storage, nowMs) {
    try {
      const raw = storage.getItem(dualStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.first_touch) return null;
      const ftMs = parsed.first_touch.capturedAtMs;
      if (typeof ftMs !== "number" || nowMs - ftMs > ttlMs) return null;
      if (
        parsed.last_non_direct_touch &&
        typeof parsed.last_non_direct_touch.capturedAtMs === "number" &&
        nowMs - parsed.last_non_direct_touch.capturedAtMs > lastTouchTtlMs
      ) {
        parsed.last_non_direct_touch = null;
      }
      return parsed;
    } catch (_err) {
      return null;
    }
  }

  function extractFromUrl(urlString, nowMs) {
    const u = new URL(urlString);
    const p = u.searchParams;
    const rawCode = (p.get(config.refParamName) || "").trim();
    const utmSource = (p.get("utm_source") || "").trim();
    const utmMedium = (p.get("utm_medium") || "").trim();
    const utmCampaign = (p.get("utm_campaign") || "").trim();
    const utmContent = (p.get("utm_content") || "").trim();
    const utmTerm = (p.get("utm_term") || "").trim();
    const hasSignal = Boolean(rawCode || utmSource || utmMedium || utmCampaign || utmContent || utmTerm);
    if (!hasSignal) return null;
    const sourceCode = rawCode && (validCodes.size === 0 || validCodes.has(rawCode))
      ? rawCode
      : unknownBucket;
    return {
      sourceCode,
      rawRefPresent: Boolean(rawCode),
      hasAttributionSignal: true,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      utmTerm,
      landingPath: u.pathname,
      capturedAtMs: nowMs,
      capturedAtIso: new Date(nowMs).toISOString(),
    };
  }

  function isAttributed(record) {
    if (!record) return false;
    return Boolean(
      record.hasAttributionSignal ||
        record.rawRefPresent ||
        record.utmSource ||
        record.utmMedium ||
        record.utmCampaign ||
        record.utmContent ||
        record.utmTerm ||
        (record.sourceCode && record.sourceCode !== unknownBucket)
    );
  }

  function buildDirectRecord(urlString, nowMs) {
    return {
      sourceCode: unknownBucket,
      rawRefPresent: false,
      hasAttributionSignal: false,
      utmSource: "",
      utmMedium: "",
      utmCampaign: "",
      utmContent: "",
      utmTerm: "",
      landingPath: new URL(urlString).pathname,
      capturedAtMs: nowMs,
      capturedAtIso: new Date(nowMs).toISOString(),
    };
  }

  function captureFirstTouch(urlString, storage, nowMs) {
    const existing = readPersisted(storage, nowMs);
    const candidate = extractFromUrl(urlString, nowMs);
    if (existing && (isAttributed(existing) || !candidate)) {
      return existing;
    }
    const fresh = candidate || buildDirectRecord(urlString, nowMs);
    storage.setItem(storageKey, JSON.stringify(fresh));
    return fresh;
  }

  function captureDualTouch(urlString, storage, nowMs) {
    const existingEnvelope = readPersistedDual(storage, nowMs);
    const candidate = extractFromUrl(urlString, nowMs);
    const nowIso = new Date(nowMs).toISOString();

    let firstTouch;
    if (existingEnvelope && existingEnvelope.first_touch) {
      firstTouch = isAttributed(existingEnvelope.first_touch) || !candidate
        ? existingEnvelope.first_touch
        : candidate;
    } else {
      const legacyFirst = readPersisted(storage, nowMs);
      if (legacyFirst && (isAttributed(legacyFirst) || !candidate)) {
        firstTouch = legacyFirst;
      } else {
        firstTouch = candidate || buildDirectRecord(urlString, nowMs);
      }
    }

    let lastNonDirectTouch = existingEnvelope ? existingEnvelope.last_non_direct_touch || null : null;
    if (candidate) {
      lastNonDirectTouch = candidate;
    } else if (!lastNonDirectTouch && isAttributed(firstTouch)) {
      lastNonDirectTouch = firstTouch;
    }

    const touchCount = (existingEnvelope && typeof existingEnvelope.touch_count === "number"
      ? existingEnvelope.touch_count
      : 0) + 1;

    const envelope = {
      schema_version: "dual_touch_envelope.v1",
      attribution_mode: "dual_touch",
      first_touch: firstTouch,
      last_non_direct_touch: lastNonDirectTouch,
      direct_touch_fallback: !lastNonDirectTouch,
      touch_count: touchCount,
      last_seen_path: new URL(urlString).pathname,
      last_seen_ms: nowMs,
      last_seen_iso: nowIso,
    };

    storage.setItem(storageKey, JSON.stringify(firstTouch));
    storage.setItem(dualStorageKey, JSON.stringify(envelope));
    return envelope;
  }

  function toHiddenFormPayload(record) {
    return {
      source_code: record.sourceCode || unknownBucket,
      raw_ref_present: record.rawRefPresent ? "true" : "false",
      utm_source: record.utmSource || "",
      utm_medium: record.utmMedium || "",
      utm_campaign: record.utmCampaign || "",
      utm_content: record.utmContent || "",
      utm_term: record.utmTerm || "",
      landing_path: record.landingPath || "",
      first_touch_iso: record.capturedAtIso || "",
    };
  }

  function toDualTouchHiddenFormPayload(envelope) {
    const ft = (envelope && envelope.first_touch) || {};
    const lnd = (envelope && envelope.last_non_direct_touch) || {};
    return {
      ...toHiddenFormPayload(ft),
      attribution_mode: (envelope && envelope.attribution_mode) || "dual_touch",
      touch_count: String((envelope && envelope.touch_count) || 1),
      last_non_direct_source_code: lnd.sourceCode || unknownBucket,
      last_non_direct_utm_source: lnd.utmSource || "",
      last_non_direct_utm_medium: lnd.utmMedium || "",
      last_non_direct_utm_campaign: lnd.utmCampaign || "",
      last_non_direct_utm_content: lnd.utmContent || "",
      last_non_direct_utm_term: lnd.utmTerm || "",
      last_non_direct_landing_path: lnd.landingPath || "",
      last_non_direct_iso: lnd.capturedAtIso || "",
    };
  }

  function bindHiddenFormInputs(formEl, recordOrEnvelope, docRef) {
    const payload =
      recordOrEnvelope && recordOrEnvelope.first_touch
        ? toDualTouchHiddenFormPayload(recordOrEnvelope)
        : toHiddenFormPayload(recordOrEnvelope);
    const d = docRef || (formEl && formEl.ownerDocument);
    if (!formEl || !d || typeof d.createElement !== "function") return payload;
    for (const [name, value] of Object.entries(payload)) {
      let input = formEl.querySelector(`input[name="${name}"]`);
      if (!input) {
        input = d.createElement("input");
        input.type = "hidden";
        input.name = name;
        formEl.appendChild(input);
      }
      input.value = String(value);
    }
    return payload;
  }

  return {
    captureFirstTouch,
    captureDualTouch,
    readPersisted,
    readPersistedDual,
    toHiddenFormPayload,
    toDualTouchHiddenFormPayload,
    bindHiddenFormInputs,
  };
}

export { assertZeroPiiRecord, computeCohortScorecard } from "./scorecard.js";
export {
  buildCloudflareAnalyticsEngineBlueprint,
  buildDuckDbSchemaBlueprint,
  buildPostgresSchemaBlueprint,
  formatAnalyticsEngineDataPoint,
  formatSqlEventRow,
  renderAllSchemaBlueprints,
} from "./blueprints.js";
