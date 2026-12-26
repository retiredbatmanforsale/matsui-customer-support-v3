#!/usr/bin/env node
/**
 * End-to-end latency profiler for the current Matsui API.
 * Uses only Node built-ins (Node 20+ for global fetch).
 *
 * Example:
 *   node tools/latency-profiler.mjs --base-url http://localhost:3000 --runs 10 --warmups 1
 *
 * This measures HTTP end-to-end time only. Add in-process spans as described
 * in LATENCY_FIRST.md to attribute time to model/tool/DB/embedding operations.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function arg(name, fallback) {
  const prefix = `--${name}=`;
  const item = process.argv.find((x) => x.startsWith(prefix));
  if (item) return item.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(0, Math.ceil(p * sorted.length) - 1);
  return Number(sorted[rank].toFixed(2));
}

const baseUrl = String(arg("base-url", "http://localhost:3000")).replace(/\/+$/, "");
const runs = Math.max(1, Number(arg("runs", "10")));
const warmups = Math.max(0, Number(arg("warmups", "1")));
const customerFilter = arg("customer", null);
const categoryFilter = arg("category", null);
const timeoutMs = Math.max(1000, Number(arg("timeout-ms", "90000")));
const outputArg = arg("output", null);

const scenarios = JSON.parse(
  await fs.readFile(path.join(ROOT, "data/evaluation/latency-scenarios.json"), "utf8")
);
const relationships = JSON.parse(
  await fs.readFile(path.join(ROOT, "data/relationships.json"), "utf8")
);
const customerIds = Object.fromEntries(
  relationships.entities.customers.map((c) => [c.key, c.id])
);

const selected = scenarios.scenarios.filter(
  (s) =>
    (!customerFilter || s.customer === customerFilter) &&
    (!categoryFilter || s.category === categoryFilter)
);
if (!selected.length) {
  throw new Error(`No latency scenarios selected for customer=${customerFilter}`);
}

async function callApi(scenario, runIndex, phase) {
  const customerId = customerIds[scenario.customer];
  if (!customerId) throw new Error(`Unknown customer key: ${scenario.customer}`);

  const started = performance.now();
  let status = 0;
  let ok = false;
  let error = null;
  let conversationId = null;

  try {
    const response = await fetch(`${baseUrl}/api/agent/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-customer-id": customerId
      },
      body: JSON.stringify({
        message: scenario.question,
        conversationId: null
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });
    status = response.status;
    ok = response.ok;
    const body = await response.json().catch(() => ({}));
    conversationId = body.conversationId ?? null;
    if (!response.ok) {
      error = typeof body.error === "string" ? body.error : `HTTP ${status}`;
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return {
    scenarioId: scenario.id,
    category: scenario.category,
    customer: scenario.customer,
    phase,
    runIndex,
    durationMs: Number((performance.now() - started).toFixed(2)),
    status,
    ok,
    conversationId,
    error
  };
}

const samples = [];
for (const scenario of selected) {
  for (let i = 1; i <= warmups; i++) {
    const sample = await callApi(scenario, i, "warmup");
    if (!sample.ok) {
      console.warn(`Warmup failed ${scenario.id}: ${sample.error}`);
    }
  }
  for (let i = 1; i <= runs; i++) {
    const sample = await callApi(scenario, i, "measured");
    samples.push(sample);
    console.log(
      `${scenario.id} ${scenario.category} run=${i}/${runs} ` +
      `${sample.durationMs}ms status=${sample.status}` +
      (sample.error ? ` error=${sample.error}` : "")
    );
  }
}

const byScenario = selected.map((scenario) => {
  const values = samples
    .filter((s) => s.scenarioId === scenario.id && s.ok)
    .map((s) => s.durationMs);
  return {
    scenarioId: scenario.id,
    category: scenario.category,
    successfulSamples: values.length,
    failedSamples: samples.filter((s) => s.scenarioId === scenario.id && !s.ok).length,
    p50Ms: percentile(values, 0.50),
    p95Ms: percentile(values, 0.95),
    minMs: values.length ? Math.min(...values) : null,
    maxMs: values.length ? Math.max(...values) : null
  };
});
const allSuccessful = samples.filter((s) => s.ok).map((s) => s.durationMs);

const manifest = JSON.parse(
  await fs.readFile(path.join(ROOT, "data/ingestion-manifest.json"), "utf8")
);
const crypto = await import("node:crypto");
const manifestDigest = crypto.createHash("sha256")
  .update(JSON.stringify(manifest))
  .digest("hex");

const result = {
  datasetId: scenarios.dataset_id,
  datasetVersion: scenarios.version,
  manifestSha256OfCanonicalJson: manifestDigest,
  baseUrl,
  runsPerScenario: runs,
  warmupsPerScenario: warmups,
  createdAt: new Date().toISOString(),
  note: "HTTP end-to-end timings only; not internal trace attribution. This profiler uses the current demo x-customer-id header, which is not secure authentication.",
  summary: {
    totalSamples: samples.length,
    successfulSamples: allSuccessful.length,
    failedSamples: samples.length - allSuccessful.length,
    overallP50Ms: percentile(allSuccessful, 0.50),
    overallP95Ms: percentile(allSuccessful, 0.95)
  },
  byScenario,
  samples
};

const defaultOutput = path.join(
  ROOT,
  "data/evaluation/results",
  `latency-http-${new Date().toISOString().replace(/[:.]/g, "-")}.json`
);
const outputPath = outputArg ? path.resolve(outputArg) : defaultOutput;
await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, JSON.stringify(result, null, 2), "utf8");
console.log("\nLatency summary:");
console.table(byScenario);
console.log(`Saved raw samples: ${outputPath}`);
