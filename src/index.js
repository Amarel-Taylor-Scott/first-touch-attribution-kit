/**
 * Universal first-touch attribution capture & hidden-field binder (zero PII).
 * Parameterized via injected config object (no hardcoded expiry/keys).
 */
export function createAttributionCapture(config) {
  const storageKey = config.storageKey;
  const unknownBucket = config.unknownBucket;
  const ttlMs = config.ttlMs;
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

  function extractFromUrl(urlString, nowMs) {
    const u = new URL(urlString);
    const p = u.searchParams;
    const rawCode = (p.get(config.refParamName) || "").trim();
    const utmSource = (p.get("utm_source") || "").trim();
    const utmMedium = (p.get("utm_medium") || "").trim();
    const utmCampaign = (p.get("utm_campaign") || "").trim();
    const hasSignal = Boolean(rawCode || utmSource || utmMedium || utmCampaign);
    if (!hasSignal) return null;
    const sourceCode = rawCode && (validCodes.size === 0 || validCodes.has(rawCode))
      ? rawCode
      : unknownBucket;
    return {
      sourceCode,
      rawRefPresent: Boolean(rawCode),
      utmSource,
      utmMedium,
      utmCampaign,
      landingPath: u.pathname,
      capturedAtMs: nowMs,
      capturedAtIso: new Date(nowMs).toISOString(),
    };
  }

  function captureFirstTouch(urlString, storage, nowMs) {
    const existing = readPersisted(storage, nowMs);
    if (existing) return existing;
    const fresh = extractFromUrl(urlString, nowMs) || {
      sourceCode: unknownBucket,
      rawRefPresent: false,
      utmSource: "",
      utmMedium: "",
      utmCampaign: "",
      landingPath: new URL(urlString).pathname,
      capturedAtMs: nowMs,
      capturedAtIso: new Date(nowMs).toISOString(),
    };
    storage.setItem(storageKey, JSON.stringify(fresh));
    return fresh;
  }

  function toHiddenFormPayload(record) {
    return {
      source_code: record.sourceCode || unknownBucket,
      utm_source: record.utmSource || "",
      utm_medium: record.utmMedium || "",
      utm_campaign: record.utmCampaign || "",
      landing_path: record.landingPath || "",
      first_touch_iso: record.capturedAtIso || "",
    };
  }

  return { captureFirstTouch, readPersisted, toHiddenFormPayload };
}
