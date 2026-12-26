# Matsui v3 baseline report

- Run: retrieval-v2
- Dataset: matsui-synthetic-environment-v3 3.0.0
- Created: 2026-12-25T20:20:35.309Z
- Baseline code: current implementation plus non-behavioural timing instrumentation

## Gate summary

| Area | Result |
|---|---:|
| Ingestion source integrity | PASS (19 docs / 78 chunks) |
| SQL gold rows | 23/23 |
| Ingestion evidence units mapped | 44/44 |
| PDF parser fixtures passed | 5/5 |
| Retrieval Recall@5 (micro) | 0.833 |
| Retrieval Recall@5 (macro) | 0.857 |
| Retrieval Precision@5 (macro chunks) | 0.286 |
| Retrieval Precision@5 (micro chunks) | 0.286 |
| Retrieval Hit rate@5 | 0.929 |
| Retrieval MRR | 0.751 |
| Retrieval nDCG@5 | 0.721 |
| Answer exact fact coverage | 0.173 |
| Expected SQL reference coverage | 0.913 |
| Expected source-type coverage | 0.528 |
| Forbidden claim hits | 0 |
| Citation marker validity | 0.982 |
| Abstention pass rate | 0.375 |
| Security tests passed | 5/7 |

## Latency

- Cold process startup-to-health: p50 1598.833 ms; p95 1858.86 ms
- Cold first HTTP request: p50 10080.503 ms; p95 14204.223 ms
- Warm HTTP requests: p50 12896.264 ms; p95 14591.199 ms

### Warm internal spans (nested; do not add them together)

| Span | Samples | p50 ms | p95 ms | Mean ms |
|---|---:|---:|---:|---:|


## Important interpretation notes

- Groundedness is reported as a deterministic proxy using expected-fact coverage, forbidden-claim hits and expected evidence citation coverage. Claim-by-claim entailment still needs human review; use human-review-template.csv for that review.
- Conversational-memory cases use the ordered turn sequences supplied in the evaluation gold and reuse the same conversation ID between turns.
- Raw .eml/.txt extraction is not implemented in the current ingestion path; the suite records this as not implemented rather than fabricating a score.
- Vector and keyword retrieval run in one combined PostgreSQL query in the current implementation. The report includes separate EXPLAIN plans, but not fictional per-CTE request timings.
- PostgreSQL statement spans are nested inside tool/retrieval spans; do not sum nested spans as if they were disjoint request-time buckets.
- The current code has no application cache layer; cacheHits remains zero in this baseline.
- Header-based tenant identity and missing ticket-request permission enforcement are expected security failures in the current code.
