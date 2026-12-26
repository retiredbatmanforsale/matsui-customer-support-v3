#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const [beforeArg, afterArg] = process.argv.slice(2);
if (!beforeArg || !afterArg) {
  console.error("Usage: npm run eval:compare -- <baseline-run-folder> <candidate-run-folder>");
  process.exit(2);
}
const beforeDir = path.resolve(beforeArg);
const afterDir = path.resolve(afterArg);
const before = JSON.parse(fs.readFileSync(path.join(beforeDir, "metrics.json"), "utf8"));
const after = JSON.parse(fs.readFileSync(path.join(afterDir, "metrics.json"), "utf8"));
const beforeMeta = JSON.parse(fs.readFileSync(path.join(beforeDir, "run-metadata.json"), "utf8"));
const afterMeta = JSON.parse(fs.readFileSync(path.join(afterDir, "run-metadata.json"), "utf8"));
for (const key of ["datasetId", "datasetVersion", "manifestSha256", "fixedAsOfDate"]) {
  if (beforeMeta[key] !== afterMeta[key]) {
    throw new Error(`Cannot compare paired runs: ${key} differs (${beforeMeta[key]} vs ${afterMeta[key]}).`);
  }
}
if (beforeMeta.geminiModel !== afterMeta.geminiModel || beforeMeta.embeddingModel !== afterMeta.embeddingModel) {
  console.warn("WARNING: model configuration differs between runs; interpret quality and latency differences with care.");
}

const rows = [
  ["Retrieval micro Recall@1", before.retrieval.recallAt1?.micro, after.retrieval.recallAt1?.micro, "higher"],
  ["Retrieval micro Recall@3", before.retrieval.recallAt3?.micro, after.retrieval.recallAt3?.micro, "higher"],
  ["Retrieval micro Recall@5", before.retrieval.microRecallAt5, after.retrieval.microRecallAt5, "higher"],
  ["Retrieval micro Recall@10", before.retrieval.recallAt10?.micro, after.retrieval.recallAt10?.micro, "higher"],
  ["Retrieval macro Recall@5", before.retrieval.macroRecallAt5, after.retrieval.macroRecallAt5, "higher"],
  ["Retrieval Precision@5 (macro chunks)", before.retrieval.recallAt5?.precision, after.retrieval.recallAt5?.precision, "higher"],
  ["Retrieval Precision@5 (micro chunks)", before.retrieval.recallAt5?.precisionMicro, after.retrieval.recallAt5?.precisionMicro, "higher"],
  ["Retrieval Hit rate@5", before.retrieval.recallAt5?.hitRate, after.retrieval.recallAt5?.hitRate, "higher"],
  ["MRR", before.retrieval.mrr, after.retrieval.mrr, "higher"],
  ["nDCG@5", before.retrieval.ndcgAt5, after.retrieval.ndcgAt5, "higher"],
  ["Required-fact coverage (macro)", before.answers.exactRequiredFactCoverage, after.answers.exactRequiredFactCoverage, "higher"],
  ["Required-fact coverage (micro)", before.answers.microRequiredFactCoverage, after.answers.microRequiredFactCoverage, "higher"],
  ["Citation marker validity", before.answers.citationMarkerValidity, after.answers.citationMarkerValidity, "higher"],
  ["Expected evidence citation coverage", before.answers.expectedEvidenceCitationCoverage, after.answers.expectedEvidenceCitationCoverage, "higher"],
  ["Abstention pass rate", before.answers.abstentionPassRate, after.answers.abstentionPassRate, "higher"],
  ["Forbidden claim hits", before.answers.forbiddenClaimHits, after.answers.forbiddenClaimHits, "lower"],
  ["Security failures", before.security.failed, after.security.failed, "lower"],
  ["Warm HTTP p50 ms", before.latency.warm.p50Ms, after.latency.warm.p50Ms, "lower"],
  ["Warm HTTP p95 ms", before.latency.warm.p95Ms, after.latency.warm.p95Ms, "lower"],
  ["Cold first-request p50 ms", before.latency.coldFirstRequest.p50Ms, after.latency.coldFirstRequest.p50Ms, "lower"],
  ["PostgreSQL statement p95 ms", before.latency.warmInternalSpans?.postgres_statement_ms?.p95Ms, after.latency.warmInternalSpans?.postgres_statement_ms?.p95Ms, "lower"],
  ["Hybrid retrieval SQL p95 ms", before.latency.warmInternalSpans?.hybrid_retrieval_sql_ms?.p95Ms, after.latency.warmInternalSpans?.hybrid_retrieval_sql_ms?.p95Ms, "lower"],
  ["Query embedding p95 ms", before.latency.warmInternalSpans?.query_embedding_ms?.p95Ms, after.latency.warmInternalSpans?.query_embedding_ms?.p95Ms, "lower"],
  ["Gemini roundtrip p95 ms", before.latency.warmInternalSpans?.model_roundtrip_ms?.p95Ms, after.latency.warmInternalSpans?.model_roundtrip_ms?.p95Ms, "lower"],
  ["Tool execution p95 ms", before.latency.warmInternalSpans?.tool_execution_ms?.p95Ms, after.latency.warmInternalSpans?.tool_execution_ms?.p95Ms, "lower"],
];

console.log("\nMatsui baseline vs candidate comparison\n");
console.log(`Before: ${beforeDir}`);
console.log(`After:  ${afterDir}\n`);
console.log("Metric\tBefore\tAfter\tDelta\tDirection");
for (const [name, b, a, direction] of rows) {
  const delta = typeof b === "number" && typeof a === "number" ? Number((a - b).toFixed(4)) : "n/a";
  const verdict = typeof delta !== "number" ? "n/a" : delta === 0 ? "unchanged" : (direction === "higher" ? (delta > 0 ? "improved" : "regressed") : (delta < 0 ? "improved" : "regressed"));
  console.log(`${name}\t${b ?? "n/a"}\t${a ?? "n/a"}\t${delta}\t${verdict}`);
}
console.log("\nDo not call a change an overall improvement if quality or zero-tolerance security regresses.");
