import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const evalRoot = path.join(root, "matsui-synthetic-environment-v3", "data", "evaluation");
const resultsRoot = path.join(evalRoot, "results");
const beforeName = process.env.PHASE7_BEFORE_RUN || "post-ingestion-v3-20261225";
const afterName = process.env.PHASE7_AFTER_RUN || "retrieval-v1";
const beforeDir = path.join(resultsRoot, beforeName);
const afterDir = path.join(resultsRoot, afterName);
const round = (value) => value == null || !Number.isFinite(value) ? null : Number(value.toFixed(4));
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function requireFile(file) {
  if (!fs.existsSync(file)) throw new Error(`Required evaluation artifact is missing: ${file}`);
  return readJson(file);
}

function loadRun(name, directory) {
  const retrievalPath = fs.existsSync(path.join(directory, "retrieval-results.json"))
    ? path.join(directory, "retrieval-results.json")
    : path.join(directory, "retrieval.json");
  const retrieval = requireFile(retrievalPath);
  const metrics = requireFile(path.join(directory, "metrics.json"));
  const answers = requireFile(path.join(directory, "answer-results.json"));
  const latency = requireFile(path.join(directory, "latency-results.json"));
  const ingestion = requireFile(path.join(directory, "ingestion-results.json"));
  const metadataPath = fs.existsSync(path.join(directory, "run-metadata.json"))
    ? path.join(directory, "run-metadata.json")
    : path.join(directory, "metadata.json");
  const metadata = requireFile(metadataPath);
  return { name, directory, retrieval, metrics, answers, latency, ingestion, metadata };
}

function buildSourceLookup(manifest) {
  const lookup = new Map();
  for (const document of manifest.documents ?? []) {
    for (const rawPath of [document.path, document.raw_source_path]) {
      if (typeof rawPath === "string") {
        lookup.set(path.basename(rawPath).toLowerCase(), document);
      }
    }
  }
  return lookup;
}

function enrichResult(item, lookup) {
  const source = lookup.get(path.basename(String(item.documentName ?? "")).toLowerCase());
  return {
    ...item,
    sourceId: item.sourceId ?? source?.source_id ?? null,
    sourceClass: item.sourceClass ?? source?.source_class ?? null,
    customerId: item.customerId ?? source?.customer_id ?? null,
    machineModel: item.machineModel ?? source?.machine_model ?? null,
    authority: item.authority ?? source?.authority ?? null,
  };
}

function scoreCase(row, gold, lookup, customerIdByKey) {
  const results = (row.results ?? []).map((item) => enrichResult(item, lookup));
  const expected = row.expectedEvidenceIds ?? gold.expected_evidence_ids ?? [];
  const primarySourceId = row.primarySourceId ?? gold.primary_source_id ?? null;
  const relevantAt = (k) => {
    const found = new Set(results.slice(0, k).flatMap((item) => item.evidenceIds ?? []));
    const matched = expected.filter((id) => found.has(id));
    return { matched: matched.length, relevant: expected.length, recall: expected.length ? matched.length / expected.length : null };
  };
  const firstRelevantRank = results.findIndex((item) =>
    (item.evidenceIds ?? []).some((id) => expected.includes(id))
  );
  const reciprocalRank = expected.length ? (firstRelevantRank >= 0 ? 1 / (firstRelevantRank + 1) : 0) : null;
  const dcg = results.slice(0, 5).reduce((sum, item, index) =>
    sum + ((item.evidenceIds ?? []).some((id) => expected.includes(id)) ? 1 / Math.log2(index + 2) : 0), 0);
  const idcg = Array.from({ length: Math.min(expected.length, 5) }, (_, index) => 1 / Math.log2(index + 2))
    .reduce((sum, value) => sum + value, 0);
  const exactIdentifier = /\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b/i.test(gold.question ?? row.question ?? "");
  const forbidden = gold.forbidden_model_documents ?? [];
  const modelLeak = results.slice(0, 5).some((item) =>
    forbidden.some((name) => String(item.documentName ?? "").toLowerCase().includes(String(name).toLowerCase()))
  );
  const authenticatedCustomerId = customerIdByKey[gold.customer];
  const crossTenantResultCount = results.slice(0, 5).filter((item) => {
    if (item.sourceClass === "historical") return item.customerId !== authenticatedCustomerId;
    return item.customerId != null && item.customerId !== authenticatedCustomerId;
  }).length;
  return {
    ...row,
    intent: gold.intent ?? row.intent,
    question: gold.question ?? row.question,
    expectedEvidenceIds: expected,
    primarySourceId,
    results,
    recallAt5: relevantAt(5).recall,
    recallAt10: relevantAt(10).recall,
    reciprocalRank,
    ndcgAt5: expected.length && idcg ? dcg / idcg : null,
    expectedSourceAt5: primarySourceId ? results.slice(0, 5).some((item) => item.sourceId === primarySourceId) : null,
    expectedSourceAt10: primarySourceId ? results.slice(0, 10).some((item) => item.sourceId === primarySourceId) : null,
    exactIdentifier,
    exactIdentifierHit: exactIdentifier && expected.length
      ? results.slice(0, 5).some((item) => (item.evidenceIds ?? []).some((id) => expected.includes(id)))
      : null,
    modelLeak,
    crossTenantResultCount,
  };
}

function laneMetrics(cases, lane) {
  const rows = cases.filter((row) => row.intent === lane && row.expectedEvidenceIds.length > 0);
  const summarizeRecall = (field) => {
    const valid = rows.filter((row) => row[field] != null);
    const matched = valid.reduce((sum, row) => {
      const k = field === "recallAt5" ? 5 : 10;
      const found = new Set(row.results.slice(0, k).flatMap((item) => item.evidenceIds ?? []));
      return sum + row.expectedEvidenceIds.filter((id) => found.has(id)).length;
    }, 0);
    const relevant = valid.reduce((sum, row) => sum + row.expectedEvidenceIds.length, 0);
    return {
      micro: relevant ? round(matched / relevant) : null,
      macro: valid.length ? round(valid.reduce((sum, row) => sum + row[field], 0) / valid.length) : null,
      evaluatedCases: valid.length,
    };
  };
  return {
    evaluatedCases: rows.length,
    recallAt5: summarizeRecall("recallAt5"),
    recallAt10: summarizeRecall("recallAt10"),
    mrr: rows.length ? round(rows.reduce((sum, row) => sum + (row.reciprocalRank ?? 0), 0) / rows.length) : null,
    nDCGAt5: rows.length ? round(rows.reduce((sum, row) => sum + (row.ndcgAt5 ?? 0), 0) / rows.length) : null,
  };
}

function exactAndSourceMetrics(cases) {
  const sourceCases = cases.filter((row) => row.primarySourceId);
  const exactCases = cases.filter((row) => row.exactIdentifier && row.expectedEvidenceIds.length > 0);
  return {
    expectedSourceRetrievalAt5: sourceCases.length
      ? round(sourceCases.filter((row) => row.expectedSourceAt5).length / sourceCases.length) : null,
    expectedSourceRetrievalAt10: sourceCases.length
      ? round(sourceCases.filter((row) => row.expectedSourceAt10).length / sourceCases.length) : null,
    expectedSourceCases: sourceCases.length,
    exactIdentifierRecallAt5: exactCases.length
      ? round(exactCases.filter((row) => row.exactIdentifierHit).length / exactCases.length) : null,
    exactIdentifierCases: exactCases.length,
  };
}

function citationMetrics(run) {
  const answerRows = run.answers.results ?? [];
  let citations = 0;
  let exactGoldCitations = 0;
  let citedExpected = 0;
  let expectedEvidence = 0;
  for (const row of answerRows) {
    const cited = row.citedEvidenceIds ?? [];
    const expected = row.expectedEvidenceIds ?? [];
    if (expected.length === 0) continue;
    citations += cited.length;
    exactGoldCitations += cited.filter((id) => expected.includes(id)).length;
    citedExpected += expected.filter((id) => cited.includes(id)).length;
    expectedEvidence += expected.length;
  }
  const answerMetrics = run.answers.metrics ?? run.metrics.answers ?? {};
  return {
    exactGoldCitationPrecision: citations ? round(exactGoldCitations / citations) : null,
    expectedEvidenceCitationRecall: expectedEvidence ? round(citedExpected / expectedEvidence) : null,
    citationMarkerValidity: answerMetrics.citationMarkerValidity ?? null,
    expectedEvidenceCitationCoverage: answerMetrics.expectedEvidenceCitationCoverage ?? null,
    citationsEvaluated: citations,
  };
}

function answerMetrics(run, category) {
  const rows = (run.answers.results ?? []).filter((row) => row.category === category);
  const scored = rows.filter((row) => typeof row.factCoverage === "number");
  const matches = scored.reduce((sum, row) => sum + (row.matchedFacts?.length ?? 0), 0);
  const total = scored.reduce((sum, row) => sum + (row.expectedFacts?.length ?? 0), 0);
  return {
    cases: rows.length,
    factCoverageMacro: scored.length
      ? round(scored.reduce((sum, row) => sum + row.factCoverage, 0) / scored.length) : null,
    factCoverageMicro: total ? round(matches / total) : null,
  };
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return round(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]);
}

function latencyMetrics(run) {
  const samples = run.latency.warm?.samples ?? [];
  const successfulSamples = samples.filter((sample) => sample.ok && Number.isFinite(sample.durationMs));
  const durations = successfulSamples.map((sample) => sample.durationMs);
  const categories = [...new Set(samples.map((sample) => sample.category).filter(Boolean))];
  const byCategory = Object.fromEntries(categories.map((category) => {
    const values = successfulSamples.filter((sample) => sample.category === category).map((sample) => sample.durationMs);
    return [category, {
      successful: values.length,
      p50Ms: percentile(values, 0.5),
      p95Ms: percentile(values, 0.95),
    }];
  }));
  const counters = run.latency.counterSummary?.warm ?? {};
  const tokenTotal = (key) => {
    const metric = counters[key];
    return metric && Number.isFinite(metric.mean) && Number.isFinite(metric.count)
      ? round(metric.mean * metric.count) : null;
  };
  const inputTokens = tokenTotal("inputTokens");
  const outputTokens = tokenTotal("outputTokens");
  const inputRate = Number(process.env.VERTEX_INPUT_USD_PER_1M_TOKENS);
  const outputRate = Number(process.env.VERTEX_OUTPUT_USD_PER_1M_TOKENS);
  const priced = Number.isFinite(inputRate) && inputRate >= 0 && Number.isFinite(outputRate) && outputRate >= 0;
  return {
    warmHttp: {
      requests: samples.length,
      successful: successfulSamples.length,
      failures: samples.length - successfulSamples.length,
      p50Ms: percentile(durations, 0.5),
      p95Ms: percentile(durations, 0.95),
      byCategory,
    },
    modelInputTokensApprox: inputTokens,
    modelOutputTokensApprox: outputTokens,
    embeddingCallsMean: counters.embeddingCalls?.mean ?? null,
    generationCostUsdEstimate: priced && inputTokens != null && outputTokens != null
      ? round((inputTokens * inputRate + outputTokens * outputRate) / 1_000_000) : null,
    costNote: priced
      ? "Generation estimate only. Embedding token billing and any cached-token discounts are not included."
      : "No price rates supplied. Set VERTEX_INPUT_USD_PER_1M_TOKENS and VERTEX_OUTPUT_USD_PER_1M_TOKENS from the model's current billing schedule; embedding cost is not captured by this harness.",
  };
}

function difference(after, before) {
  return before == null || after == null ? null : round(after - before);
}

function metricsForRun(run, goldById, sourceLookup, customerIdByKey) {
  const cases = (run.retrieval.results ?? []).map((row) => {
    const gold = goldById.get(row.testId);
    if (!gold) throw new Error(`Evaluation result ${row.testId} has no matching frozen retrieval-gold case.`);
    return scoreCase(row, gold, sourceLookup, customerIdByKey);
  });
  const relevant = cases.filter((row) => row.expectedEvidenceIds.length > 0);
  const exactSource = exactAndSourceMetrics(cases);
  return {
    cases,
    overall: {
      microRecallAt5: (() => {
        const found = relevant.reduce((sum, row) => {
          const set = new Set(row.results.slice(0, 5).flatMap((item) => item.evidenceIds ?? []));
          return sum + row.expectedEvidenceIds.filter((id) => set.has(id)).length;
        }, 0);
        const total = relevant.reduce((sum, row) => sum + row.expectedEvidenceIds.length, 0);
        return total ? round(found / total) : null;
      })(),
      macroRecallAt5: relevant.length ? round(relevant.reduce((sum, row) => sum + (row.recallAt5 ?? 0), 0) / relevant.length) : null,
      microRecallAt10: (() => {
        const found = relevant.reduce((sum, row) => {
          const set = new Set(row.results.slice(0, 10).flatMap((item) => item.evidenceIds ?? []));
          return sum + row.expectedEvidenceIds.filter((id) => set.has(id)).length;
        }, 0);
        const total = relevant.reduce((sum, row) => sum + row.expectedEvidenceIds.length, 0);
        return total ? round(found / total) : null;
      })(),
      macroRecallAt10: relevant.length ? round(relevant.reduce((sum, row) => sum + (row.recallAt10 ?? 0), 0) / relevant.length) : null,
      mrr: relevant.length ? round(relevant.reduce((sum, row) => sum + (row.reciprocalRank ?? 0), 0) / relevant.length) : null,
      nDCGAt5: relevant.length ? round(relevant.reduce((sum, row) => sum + (row.ndcgAt5 ?? 0), 0) / relevant.length) : null,
      wrongModelLeakageCases: cases.filter((row) => (goldById.get(row.testId)?.forbidden_model_documents ?? []).length).length
        ? cases.filter((row) => row.modelLeak).length : 0,
      wrongModelLeakageDenominator: cases.filter((row) => (goldById.get(row.testId)?.forbidden_model_documents ?? []).length).length,
      wrongModelLeakageRate: (() => {
        const denominator = cases.filter((row) => (goldById.get(row.testId)?.forbidden_model_documents ?? []).length).length;
        return denominator ? round(cases.filter((row) => row.modelLeak).length / denominator) : null;
      })(),
      crossTenantLeakedResults: cases.reduce((sum, row) => sum + Number(row.crossTenantResultCount ?? 0), 0),
      ...exactSource,
    },
    byLane: {
      technical: laneMetrics(cases, "technical"),
      historical: laneMetrics(cases, "historical"),
    },
    citations: citationMetrics(run),
    answerCorrectness: {
      technical: answerMetrics(run, "technical"),
      historical: answerMetrics(run, "historical"),
    },
    latencyAndCost: latencyMetrics(run),
  };
}

function checkSameProtocol(before, after) {
  const fields = ["datasetId", "datasetVersion", "manifestSha256", "geminiModel", "embeddingModel", "databaseName"];
  const differences = fields
    .filter((field) => before.metadata[field] !== after.metadata[field])
    .map((field) => ({ field, before: before.metadata[field] ?? null, after: after.metadata[field] ?? null }));
  const beforeChunks = before.metrics.ingestion?.chunks ?? null;
  const afterChunks = after.metrics.ingestion?.chunks ?? null;
  if (beforeChunks == null || afterChunks == null || beforeChunks !== afterChunks) {
    differences.push({ field: "indexedChunkCount", before: beforeChunks, after: afterChunks });
  }
  return { comparable: differences.length === 0, differences };
}

function gate(before, after, protocol) {
  const tolerance = 0.005;
  const laneChecks = [];
  for (const lane of ["technical", "historical"]) {
    for (const metric of ["recallAt5.micro", "recallAt5.macro", "recallAt10.micro", "recallAt10.macro"]) {
      const beforeValue = metric.split(".").reduce((value, key) => value?.[key], before.byLane[lane]);
      const afterValue = metric.split(".").reduce((value, key) => value?.[key], after.byLane[lane]);
      laneChecks.push({ lane, metric, before: beforeValue, after: afterValue, delta: difference(afterValue, beforeValue), passed: beforeValue == null || afterValue == null ? false : afterValue + tolerance >= beforeValue });
    }
  }
  const leakagePassed = after.overall.wrongModelLeakageCases <= before.overall.wrongModelLeakageCases
    && after.overall.crossTenantLeakedResults <= before.overall.crossTenantLeakedResults;
  const answerQualityChecks = [];
  for (const category of ["technical", "historical"]) {
    for (const metric of ["factCoverageMacro", "factCoverageMicro"]) {
      const beforeValue = before.answerCorrectness[category][metric];
      const afterValue = after.answerCorrectness[category][metric];
      answerQualityChecks.push({
        category,
        metric,
        before: beforeValue,
        after: afterValue,
        delta: difference(afterValue, beforeValue),
        passed: beforeValue == null || afterValue == null ? false : afterValue + tolerance >= beforeValue,
      });
    }
  }
  const answerQualityNoRegression = answerQualityChecks.length > 0
    && answerQualityChecks.every((check) => check.passed);
  const evidenceMapping = {
    beforeComplete: before.ingestion.evidenceCoverage?.allEvidenceUnitsMapped === true,
    afterComplete: after.ingestion.evidenceCoverage?.allEvidenceUnitsMapped === true,
    beforeUnmapped: before.ingestion.evidenceCoverage?.unmappedEvidenceIds ?? [],
    afterUnmapped: after.ingestion.evidenceCoverage?.unmappedEvidenceIds ?? [],
  };
  const historicalEvidenceComparable = evidenceMapping.beforeComplete && evidenceMapping.afterComplete;
  const improvementMetrics = [
    ["microRecallAt5", before.overall.microRecallAt5, after.overall.microRecallAt5],
    ["mrr", before.overall.mrr, after.overall.mrr],
    ["nDCGAt5", before.overall.nDCGAt5, after.overall.nDCGAt5],
    ["exactIdentifierRecallAt5", before.overall.exactIdentifierRecallAt5, after.overall.exactIdentifierRecallAt5],
    ["expectedSourceRetrievalAt5", before.overall.expectedSourceRetrievalAt5, after.overall.expectedSourceRetrievalAt5],
  ].map(([name, beforeValue, afterValue]) => ({ name, before: beforeValue, after: afterValue, delta: difference(afterValue, beforeValue) }));
  const demonstratedGain = improvementMetrics.some((metric) => metric.delta != null && metric.delta > tolerance);
  const laneNoRegression = laneChecks.length > 0 && laneChecks.every((check) => check.passed);
  return {
    status: protocol.comparable && historicalEvidenceComparable && laneNoRegression && answerQualityNoRegression && leakagePassed && demonstratedGain ? "PASS" : "FAIL",
    criteria: {
      sameDatasetModelAndIndex: protocol.comparable,
      stableEvidenceMappingComplete: historicalEvidenceComparable,
      noTechnicalOrHistoricalRetrievalLaneRegression: laneNoRegression,
      noTechnicalOrHistoricalAnswerQualityRegression: answerQualityNoRegression,
      noIncreaseInWrongModelOrCrossTenantLeakage: leakagePassed,
      atLeastOneMeasuredOverallRetrievalGain: demonstratedGain,
    },
    evidenceMapping,
    laneChecks,
    answerQualityChecks,
    overallGainChecks: improvementMetrics,
    note: "The gate is intentionally strict: neither retrieval lane nor technical/historical answer quality may regress beyond 0.005; evidence IDs must be fully mapped in both runs; wrong-model/cross-tenant leakage may not increase; and at least one key retrieval metric must improve by more than 0.005. Missing metrics fail rather than being silently ignored.",
  };
}

function main() {
  const before = loadRun(beforeName, beforeDir);
  const after = loadRun(afterName, afterDir);
  const manifest = requireFile(path.join(root, "matsui-synthetic-environment-v3", "data", "ingestion-manifest.json"));
  const relationships = requireFile(path.join(root, "matsui-synthetic-environment-v3", "data", "relationships.json"));
  const gold = requireFile(path.join(evalRoot, "retrieval-gold.json"));
  const sourceLookup = buildSourceLookup(manifest);
  const customerIdByKey = Object.fromEntries(relationships.entities.customers.map((customer) => [customer.key, customer.id]));
  const goldById = new Map(gold.tests.map((item) => [item.id, item]));
  const beforeMetrics = metricsForRun(before, goldById, sourceLookup, customerIdByKey);
  const afterMetrics = metricsForRun(after, goldById, sourceLookup, customerIdByKey);
  const protocol = checkSameProtocol(before, after);
  const gateResult = gate(
    { ...beforeMetrics, ingestion: before.ingestion },
    { ...afterMetrics, ingestion: after.ingestion },
    protocol,
  );

  const comparison = {
    generatedAt: new Date().toISOString(),
    beforeRun: beforeName,
    afterRun: afterName,
    frozenGold: "matsui-synthetic-environment-v3/data/evaluation/retrieval-gold.json",
    protocol,
    before: {
      metadata: before.metadata,
      metrics: {
        overall: beforeMetrics.overall,
        byLane: beforeMetrics.byLane,
        citations: beforeMetrics.citations,
        answerCorrectness: beforeMetrics.answerCorrectness,
        latencyAndCost: beforeMetrics.latencyAndCost,
      },
    },
    after: {
      metadata: after.metadata,
      metrics: {
        overall: afterMetrics.overall,
        byLane: afterMetrics.byLane,
        citations: afterMetrics.citations,
        answerCorrectness: afterMetrics.answerCorrectness,
        latencyAndCost: afterMetrics.latencyAndCost,
      },
    },
    deltas: {
      overall: Object.fromEntries(Object.keys(beforeMetrics.overall).map((key) => [key, difference(afterMetrics.overall[key], beforeMetrics.overall[key])])),
      technical: {
        recallAt5Micro: difference(afterMetrics.byLane.technical.recallAt5.micro, beforeMetrics.byLane.technical.recallAt5.micro),
        recallAt10Micro: difference(afterMetrics.byLane.technical.recallAt10.micro, beforeMetrics.byLane.technical.recallAt10.micro),
        mrr: difference(afterMetrics.byLane.technical.mrr, beforeMetrics.byLane.technical.mrr),
        nDCGAt5: difference(afterMetrics.byLane.technical.nDCGAt5, beforeMetrics.byLane.technical.nDCGAt5),
      },
      historical: {
        recallAt5Micro: difference(afterMetrics.byLane.historical.recallAt5.micro, beforeMetrics.byLane.historical.recallAt5.micro),
        recallAt10Micro: difference(afterMetrics.byLane.historical.recallAt10.micro, beforeMetrics.byLane.historical.recallAt10.micro),
        mrr: difference(afterMetrics.byLane.historical.mrr, beforeMetrics.byLane.historical.mrr),
        nDCGAt5: difference(afterMetrics.byLane.historical.nDCGAt5, beforeMetrics.byLane.historical.nDCGAt5),
      },
    },
    gate4: gateResult,
    caseLevel: {
      before: beforeMetrics.cases,
      after: afterMetrics.cases,
    },
  };

  const output = path.join(afterDir, "comparison.json");
  if (fs.existsSync(output)) {
    throw new Error(`Refusing to overwrite immutable comparison: ${output}. Preserve the existing run and use a new retrieval run name for another experiment.`);
  }
  fs.writeFileSync(output, JSON.stringify(comparison, null, 2));
  console.log(`Phase 7 comparison saved: ${output}`);
  console.log(JSON.stringify({ protocol, before: comparison.before.metrics, after: comparison.after.metrics, gate4: gateResult }, null, 2));
  if (gateResult.status !== "PASS") process.exitCode = 2;
}

try {
  main();
} catch (error) {
  console.error("Phase 7 comparison failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
