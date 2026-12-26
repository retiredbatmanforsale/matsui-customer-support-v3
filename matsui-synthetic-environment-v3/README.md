# Matsui Synthetic Customer Environment v3

**Dataset:** `matsui-synthetic-environment-v3`  
**Version:** `3.0.0`  
**As-of date:** `2026-12-24`  
**Purpose:** reproducible testing of the Matsui AI Customer Support Agent assignment.

> All companies, contacts, plants, machine serials, manuals, error codes, parts, service records, email addresses, and reports in this pack are synthetic. Equipment models and technical details are fictional demonstration content, not real Matsui documentation. Do not use any procedure here to operate or repair real equipment.

## Dataset contents

- `database/schema.sql` — consolidated schema for the v3 demonstration environment.
- `database/seed-v3.sql` — canonical v3 seed data.
- `database/rebuild-database.ps1` — PowerShell reset/apply/verify script; run from the project root.
- `database/verify-v3.sql` — row-count, extension, and geography checks.
- `database/003_full_demo_environment.sql` and `database/004_seed_synthetic_environment_v3.sql` — retained component scripts for provenance and static validation.
- `documents/technical/` — synthetic model-specific manuals, a service bulletin, policy, and parts catalogue.
- `documents/historical/` — synthetic historical emails and engineer reports in normalised form.
- `data/raw/emails/` — source email threads in `.eml` format.
- `data/raw/service_reports/` — source engineer reports in `.txt` format.
- `data/reference_pdf_fixtures/` and `data/raw/manuals/` — PDF parser fixtures; do not ingest them alongside equivalent Markdown baseline sources.
- `data/ingestion-manifest.json` — source IDs, paths, formats, scopes, versions, hashes, and authority labels.
- `data/relationships.json` — canonical entity/source relationships, duplicate groups, uncertainties, and evidence units.
- `data/evaluation/` — frozen answer, retrieval, SQL, ingestion, historical-extraction, security, and latency gold data.
- `RELATIONSHIPS_AND_GROUND_TRUTH.md` — relationship and evaluation explanation.
- `BENCHMARK_PROTOCOL.md` — baseline and comparison protocol.
- `LATENCY_FIRST.md` — latency profiling plan.
- `DATASET_VALIDATION.md` — static validation results and checks not performed.
- `DATASET_SHA256SUMS.txt` — file integrity hashes.

## Dataset scale

| Entity | Count |
|---|---:|
| Customers | 3 |
| Plants | 6 |
| Machines | 15 |
| Contacts | 9 |
| Service contracts | 22 |
| Tickets | 19 |
| Service visits | 18 |
| Spare parts | 15 |
| Compatibility rows | 15 |
| Service locations | 3 |
| Inventory rows | 45 |
| Parts orders | 12 |
| Parts-order items | 12 |
| Support interactions | 11 |
| Logical source documents | 19 |
| Canonical evidence units | 44 |

The v3 schema also supplies stable human-readable ticket numbers such as `MTS-4017` and numbers newly created tickets.

## Canonical local database setup

The consolidated schema is applied from `database/schema.sql`, and the canonical seed is `database/seed-v3.sql`.

From the `matsui-support-agent` project root in Windows PowerShell 5.1:

```powershell
.\matsui-synthetic-environment-v3\database\rebuild-database.ps1
```

The script verifies the existing backup `backups\matsui_support_before_v3.dump`, requires the exact confirmation `RESET matsui_support`, recreates only the `matsui_support` database, applies the consolidated schema and v3 seed, validates the expected tables and row counts, then copies `schema.sql` and `seed-v3.sql` into `src\database`.

**Warning:** this is a destructive local rebuild of `matsui_support`. Back up any data that matters, review the script before running it, and do not run it against another database. The script expects PostgreSQL 18 and the local Windows service/settings documented in the script.

The clean v3 snapshot intentionally starts with empty `conversations`, `conversation_messages`, `service_ticket_requests`, and `document_chunks` tables. The application creates conversation/action records during use; ingestion populates `document_chunks`.

## Baseline source-selection rules

The active normalised corpus is the set of paths marked active in `data/ingestion-manifest.json` (the manifest's historical source paths are under `data/historical/`).

- `documents/technical/` and `documents/historical/` are browse-friendly mirrors, not extra sources to ingest.
- Do not ingest a raw `.eml` or `.txt` source in addition to its normalised Markdown counterpart in the same baseline.
- PDF fixtures are parser tests and should not be added beside Markdown manuals that represent the same source.
- Use the stable `source_id` and `evidence_id` values in the manifest and `relationships.json` as evaluation identities. Database chunk UUIDs can change when chunking changes.

The `retrieval-v2` benchmark snapshot recorded 19 logical documents, 78 chunks, 78 embedded chunks, and 44/44 evidence units mapped. Five PDF parser fixtures passed. This is the recorded benchmark snapshot, not a claim that all raw source representations were included in the indexed corpus.

## Evaluation runs

Evaluation outputs are stored in `data/evaluation/results/`. The current report is at the project root: [`../../EVALUATION_REPORT.md`](../../EVALUATION_REPORT.md).

The comparable `retrieval-v1` to `retrieval-v2` comparison used the same v3 dataset and frozen gold. Overall micro Recall@5 increased from 0.7500 to 0.8333; technical micro Recall@5 increased from 0.8235 to 0.9412; historical micro Recall@5 remained 0.5714. The strict answer-quality non-regression gate failed because technical answer fact coverage decreased under the deterministic fact matcher. See the evaluation report before interpreting any one metric.

An `answer-prompt-v1` answers-only follow-up ran 39 answer cases on 26 December 2026. It did not rerun retrieval, SQL, security, ingestion, or latency, so it is not a replacement for the full-system run.

## Important limitations

- This is a moderate-sized synthetic benchmark, not production-scale data.
- Technical content tests source selection, model scoping, citations, and abstention; it is not validated engineering guidance.
- The reference evaluation cases are derived from the synthetic seed and source documents. Do not edit gold data simply to make an implementation pass.
- Exact phrase/identifier scoring can undercount semantically correct paraphrases. It does not replace human claim-level review.
- Any reported result should include its run name, dataset version, evaluator version, and relevant code/model configuration.
