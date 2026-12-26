# Benchmark Protocol — matsui-synthetic-environment-v3

## The answer to "how do we get before results?"

We do **not** wait until the end. The before result is created by running the existing implementation (the current code before performance or retrieval changes) against this new, frozen dataset.

### Correct sequence

1. Freeze dataset version `3.0.0` and its SHA-256 manifest.
2. Apply the clean database migrations and load `004_seed_synthetic_environment_v3.sql`.
3. Point the existing ingestion scripts at the new active corpus without changing their algorithms.
4. Run the current chunker, embeddings, retrieval and agent on that corpus. This run becomes `baseline-v3`.
5. Save raw responses, retrieved evidence IDs, SQL references, latency spans, token usage and environment metadata under `data/evaluation/results/baseline-v3/`.
6. Make one targeted code change.
7. Rerun the exact same cases against the exact same dataset, model, embedding configuration and scoring logic. Save the result as `candidate-v3-<change>`.
8. Compare the two result folders. Never overwrite the baseline.

The old benchmark results from your previous dataset remain useful as historical evidence, but they are **not** the baseline for this new dataset. The new data has different entities, source content and questions, so its before result must be freshly measured.

## Freeze rules

- No changes to the corpus or evaluation questions between paired baseline/candidate runs.
- Store `dataset_id`, manifest hash, Git commit SHA, DB seed version, model IDs, embedding model/task type/dimensions, prompt version and run timestamp in every run.
- Use a fixed `as_of_date` of `2026-12-24` for date-sensitive labels.
- Do not use live Gemini output to decide the expected facts. Expected facts come from the seed and the source documents.
- When the dataset itself changes, increment its version and create a new benchmark. Do not compare results across different corpus versions as if they were paired.
- Run latency tests separately for cold start and warm steady state; do not mix them into one number.
- Reuse the same evaluator implementation before and after.

## Test gates: test at every stage

| Gate | Run when | What it catches | Required evidence |
|---|---|---|---|
| G0 — Data integrity | After migrations/seeding | Broken FKs, tenant mix-ups, inconsistent entity links | SQL FK checks, expected row counts, seed manifest |
| G1 — Source integrity | Before/after parser changes | Missing, malformed or duplicated source ingestion | Per-file parse report, SHA-256, page/section/table checks |
| G2 — Chunk/evidence mapping | After chunker changes | Lost headings, split error-code blocks, missing provenance | Stable evidence-unit coverage, source spans, page/heading metadata |
| G3 — Retrieval | After embedding/retrieval changes | Wrong source lane, low Recall@5, model leakage, tenant leakage | `retrieval-gold.json`, ranked results and metric report |
| G4 — SQL/tools | After repository/tool changes | Wrong filters, counts, join semantics, date calculations | `sql-gold.json`, exact returned rows and query IDs |
| G5 — Answer quality | After prompt/orchestration/model changes | Unsupported facts, bad citations, hallucinations, missed abstentions | Expected facts, claim-evidence links, forbidden claims |
| G6 — Conversation/security | After memory/auth changes | Lost context, spoofed tenant, cross-tenant data exposure | Multi-turn scripts and adversarial tenant tests |
| G7 — Latency/cost | Every performance-affecting change | Regressions, excess model calls, expensive tools | Per-span timings, token/call counts, p50/p95, cost |
| G8 — Demo regression | Before recording | Broken flows across actual UI | End-to-end scripts and screen-recording checklist |

**A stage is not complete because the application returns HTTP 200.** It is complete when its relevant ground-truth checks pass and the failures are recorded.

## Retrieval scoring

Use `retrieval-gold.json` with `top_k=5` as the primary retrieval gate.

For a test with relevant evidence set `R` and top-5 retrieved evidence `T5`:

`Recall@5 = |R ∩ T5| / |R|`

Also report:
- MRR: reciprocal rank of the first relevant evidence item.
- nDCG@5: graded ranking quality if multiple evidence items have different relevance levels.
- Primary-lane accuracy: whether the first authoritative result belongs to the expected lane.
- Model leakage: a result for the wrong model when a machine-specific code is asked.
- Tenant leakage: any customer-scoped historical record returned outside the authenticated tenant.

Do not count the same document repeated in multiple chunks as multiple distinct relevant documents. Report both evidence-unit recall and distinct-source recall if one evidence unit spans multiple chunks.

## Answer scoring

Use `evaluation-dataset.json`:
- Required facts: each fact is scored independently as correct / partial / missing.
- Citations: every factual claim requiring evidence must map to a valid returned source and support the claim.
- Forbidden claims: any asserted forbidden claim is a severe failure.
- Abstention: unanswerable cases must identify the evidence gap without inventing likely causes or dates.
- Multi-hop: all required sources and SQL facts must be present; a plausible answer without its evidence does not pass.
- Tenant isolation: zero cross-tenant rows or source snippets is mandatory, not a soft quality metric.

An LLM judge may assist with semantic grading, but do not use it as the sole judge. Keep deterministic checks for IDs, dates, status, quantities, codes, citations and forbidden phrases. Human-review a sample of semantic grades.

## Latency protocol — first priority after baseline capture

The very first action is measurement, not speculative optimisation.

### Baseline sample plan
- 5 scenario groups: greeting/simple, direct SQL, technical retrieval, historical retrieval and multi-hop.
- Start with 10 measured warm requests per group (50 total) using `node tools/latency-profiler.mjs --runs 10 --warmups 1`.
- Then expand to 30–50 measured warm requests per group for a more stable comparison if Meridian budget allows.
- At least 10 genuine cold-start requests, reported separately. A normal sequential HTTP run does not guarantee Cloud Run cold starts; restart/redeploy or scale-to-zero and mark these samples explicitly.
- Concurrency 1 first; then a smaller concurrency-5 run to identify queueing.
- Record every request's trace spans; calculate p50 and p95 from raw samples.
- Repeat the same plan after each latency change.

The included profiler records HTTP end-to-end timings, status codes and raw samples. It does not attribute time to internal model/tool/SQL spans; add the trace instrumentation described in `LATENCY_FIRST.md` for that. A 10-sample p95 is a preliminary diagnostic, not a stable production estimate.

### Required spans
`request_total`, `auth`, `conversation_load`, `context_resolution`, `initial_model_call`, each `model_roundtrip`, each `tool_execution`, `query_embedding`, `vector_query`, `keyword_query`, `reranking`, `citation_validation`, `response_serialization`.

Also record `model_call_count`, `tool_call_count`, `tool_iterations`, input/output tokens, embedding calls, cache hits and whether the request is cold or warm.

### What to optimise, in order
1. Measure sequential model roundtrips. Your existing agent loops around Gemini tool calls; each dependency round can add a full model latency. Do not assume this is the bottleneck until spans prove it.
2. For an explicit serial number, resolve the machine using a tenant-scoped SQL query before the LLM, then pass only the verified machine context forward. Do not trust a model-invented serial or customer ID.
3. Route obvious requests deterministically (greeting, clear status/contract lookup, known error-code definition) and reserve Gemini tool planning for ambiguous or multi-hop questions.
4. Batch independent reads in the backend when their inputs are already known. Your code already executes tools within a single tool-call batch using `Promise.all`; the aim is to reduce sequential batches, not to replace existing parallelism.
5. Cache query embeddings by normalized query + model/task type. Do not cache dynamic operational answers such as stock or ticket status.
6. Reuse warm database/Meridian clients, limit retrieved context to what is useful, and avoid repeated embedding of the same question within one request.
7. After each change, run G3–G7. Faster but less accurate is not an improvement.

## Baseline result files

Never hand-edit metric results. The benchmark runner should write machine-readable JSON, plus a readable Markdown summary:

```text
data/evaluation/results/
  baseline-v3/
    run-metadata.json
    latency-samples.jsonl
    retrieval-results.json
    answer-results.json
    sql-results.json
    summary.md
  candidate-v3-<change>/
    ...same files...
```

Every result must carry `dataset_id`, `dataset_version`, `manifest_sha256`, `git_commit`, model IDs and evaluator version.
