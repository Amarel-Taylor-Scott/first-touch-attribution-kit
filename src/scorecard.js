/**
 * Deterministic zero-PII funnel cohort scorecard (strictly separates measured vs modeled rows).
 * Every threshold, rounding factor, stage list, and PII blocklist is injected via gridConfig.
 */
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export function assertZeroPiiRecord(record, piiFieldBlocklist) {
  if (!record || typeof record !== "object") {
    throw new TypeError("Event record must be a non-null object");
  }
  const blocked = new Set((piiFieldBlocklist || []).map((k) => String(k).toLowerCase()));
  for (const [key, value] of Object.entries(record)) {
    const lowerKey = String(key).toLowerCase();
    if (blocked.has(lowerKey)) {
      throw new Error(`PII_FIELD_REJECTED:${lowerKey}`);
    }
    if (typeof value === "string" && EMAIL_PATTERN.test(value)) {
      throw new Error(`PII_VALUE_EMAIL_REJECTED:${lowerKey}`);
    }
  }
  return true;
}

function roundRatio(numerator, denominator, rateRoundFactor) {
  if (denominator <= 0) return 0.0;
  return Math.round((numerator / denominator) * rateRoundFactor) / rateRoundFactor;
}

export function computeCohortScorecard(events, gridConfig) {
  if (!gridConfig || typeof gridConfig !== "object") {
    throw new TypeError("gridConfig object is required");
  }
  const unknownBucket = gridConfig.unknownBucket;
  const minSampleCount = gridConfig.minSampleCount;
  const rateRoundFactor = gridConfig.rateRoundFactor;
  const unknownShareAlertThreshold = gridConfig.unknownShareAlertThreshold;
  const stageOrder = Array.isArray(gridConfig.stageOrder) ? gridConfig.stageOrder : [];
  const piiFieldBlocklist = Array.isArray(gridConfig.piiFieldBlocklist) ? gridConfig.piiFieldBlocklist : [];

  const measuredBySource = new Map();
  let measuredTotal = 0;
  let modeledExcludedCount = 0;
  let unknownMeasuredCount = 0;

  for (const ev of events || []) {
    assertZeroPiiRecord(ev, piiFieldBlocklist);
    const provenance = String(ev.provenance || "measured").toLowerCase();
    if (provenance !== "measured") {
      modeledExcludedCount += 1;
      continue;
    }
    const sourceCode = String(ev.sourceCode || ev.source_code || "").trim() || unknownBucket;
    const stage = String(ev.stage || "").trim();
    const weight = typeof ev.count === "number" && ev.count > 0 ? ev.count : 1;

    measuredTotal += weight;
    if (sourceCode === unknownBucket) {
      unknownMeasuredCount += weight;
    }

    if (!measuredBySource.has(sourceCode)) {
      const stages = {};
      for (const st of stageOrder) stages[st] = 0;
      measuredBySource.set(sourceCode, {
        sourceCode,
        totalEvents: 0,
        stages,
      });
    }
    const bucket = measuredBySource.get(sourceCode);
    bucket.totalEvents += weight;
    if (stage) {
      bucket.stages[stage] = (bucket.stages[stage] || 0) + weight;
    }
  }

  const cohorts = [];
  for (const bucket of measuredBySource.values()) {
    const firstStage = stageOrder.length > 0 ? stageOrder[0] : "";
    const lastStage = stageOrder.length > 0 ? stageOrder[stageOrder.length - 1] : "";
    const entryCount = firstStage ? bucket.stages[firstStage] || 0 : bucket.totalEvents;
    const terminalCount = lastStage ? bucket.stages[lastStage] || 0 : 0;
    const stageRates = {};
    for (let i = 1; i < stageOrder.length; i += 1) {
      const prev = stageOrder[i - 1];
      const curr = stageOrder[i];
      stageRates[`${prev}_to_${curr}`] = roundRatio(
        bucket.stages[curr] || 0,
        bucket.stages[prev] || 0,
        rateRoundFactor
      );
    }
    cohorts.push({
      sourceCode: bucket.sourceCode,
      provenance: "measured",
      totalEvents: bucket.totalEvents,
      stages: bucket.stages,
      stageRates,
      endToEndRate: roundRatio(terminalCount, entryCount, rateRoundFactor),
      sampleSufficient: entryCount >= minSampleCount,
    });
  }

  cohorts.sort((a, b) => b.totalEvents - a.totalEvents || a.sourceCode.localeCompare(b.sourceCode));
  const unknownShare = roundRatio(unknownMeasuredCount, measuredTotal, rateRoundFactor);

  return {
    provenancePolicy: "measured_only_modeled_excluded",
    measuredTotalEvents: measuredTotal,
    modeledRowsExcluded: modeledExcludedCount,
    unknownBucket,
    unknownShare,
    unknownShareAlert: unknownShare > unknownShareAlertThreshold,
    cohorts,
  };
}
