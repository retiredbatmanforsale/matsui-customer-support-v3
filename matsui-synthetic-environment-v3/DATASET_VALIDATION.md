# Dataset Pack Validation Report

**Dataset:** `matsui-synthetic-environment-v3`  
**Version:** `3.0.0`  
**Validated:** 2026-12-24

## Checks completed

The dependency-free validator `python tools/validate_dataset.py` completed successfully.

| Check | Result |
|---|---:|
| Relationship edges resolved to known entities | 258 / 258 |
| Active normalized source documents | 19 |
| Source SHA-256 checksums | 19 / 19 |
| Stable evidence units | 44 |
| Evidence anchors found in their source files | 44 / 44 |
| Answer evaluation cases | 39 |
| Retrieval gold cases | 16 |
| SQL / multi-hop gold cases | 13 |
| Historical extraction gold cases | 7 |
| Security gold cases | 7 |

The validator also checks that seed SQL row counts match the expected relational entity counts, that primary entity UUIDs in the relationship graph appear in the seed SQL, and that all five PDF parser fixtures exist.

`node --check tools/latency-profiler.mjs` also completed successfully.

## What has not been run

This is a static artifact/data validation, not an end-to-end application test.

The following have **not** been executed in this environment:

- PostgreSQL migrations against a live clean database.
- The seed SQL against PostgreSQL with foreign-key enforcement.
- Vertex AI embedding or Gemini generation.
- The existing application's ingestion against the new corpus.
- Retrieval Recall@5 or answer evaluation against a running app.
- End-to-end latency profiling against a running server.

Therefore this pack contains no invented baseline quality or latency results. Those values must be produced by the first `baseline-v3` run after the database, Vertex configuration, ingestion adapter and app are running.

## Reproducibility

- The dataset manifest carries a SHA-256 for each active source document.
- `DATASET_SHA256SUMS.txt` carries file-level checksums for the complete pack.
- Evaluation labels use stable evidence IDs and business keys, not generated chunk UUIDs.
- The fixed evaluation as-of date is 2026-12-24.


## Canonical rebuild additions

The consolidated `database/schema.sql` was assembled in order from the three schema sources. The canonical `database/seed-v3.sql` matches `database/004_seed_synthetic_environment_v3.sql`. Clear city/state errors in the seed and the matching OP-001 Vadodara gold fields were corrected together. The PowerShell rebuild script runs `database/verify-v3.sql` after loading. The live PostgreSQL rebuild still needs to be run on the user's Windows machine; this package does not claim that live run has already passed.
