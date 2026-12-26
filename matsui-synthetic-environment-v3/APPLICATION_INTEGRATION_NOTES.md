# Application Integration Notes — synthetic environment v3

This file records the small compatibility changes needed to run the *existing* application against the new corpus. It distinguishes data/fixture setup from algorithmic changes so we can still get a fair current-code baseline.

## 1. Clean database rebuild

Use the clean `matsui_support` database snapshot only after verifying the existing backup. From the `matsui-support-agent` project root in Windows PowerShell 5.1, run:

```powershell
.\matsui-synthetic-environment-v3\database\rebuild-database.ps1
```

The script validates `backups\matsui_support_before_v3.dump`, prompts for `RESET matsui_support`, recreates that database, applies `database/schema.sql` and `database/seed-v3.sql`, and runs `database/verify-v3.sql`. It then copies the final reconstruction scripts to `src\database\schema.sql` and `src\database\seed-v3.sql`.

`schema.sql` is a flattened, single-transaction consolidation of repository migration 001, repository migration 002, and v3 schema 003, in that order. This is important because the checked-in 002 file ends after the ticket-request staging comment and opens a transaction without a matching `COMMIT`; schema 003 starts its own transaction wrapper. The consolidated schema removes those outer wrappers and supplies one transaction around the complete schema. `service_ticket_requests` is created by schema 003.

The rebuild script intentionally leaves the old `src\database\migrations` folder in place until the user confirms the application starts against the rebuilt database. It is safe to remove the superseded folder after that check; the canonical schema and seed are copied into `src\database`.

The v3 seed is deterministic (stable UUIDs and human business keys). Do not apply it to a database containing the previous synthetic dataset. `document_chunks` is expected to be empty before ingestion. The seed and the OP-001 SQL gold record include matching corrected city/state values.

## 2. Load the new documents without changing the old algorithms

The existing `src/ingestion/ingest-historical.ts` hardcodes a six-document list and three old customer UUIDs. It must not be run unchanged against this v3 corpus.

For a fair baseline:
- Change only the *document input list and metadata* to read `data/ingestion-manifest.json`.
- Resolve each manifest `path` under the repository root.
- Pass the manifest `customer_id`, `document_type` and `machine_model` to the existing `persistDocumentChunks` call.
- Keep the existing `chunkBySections`, embedding call, embedding model and `persistDocumentChunks` behaviour unchanged for the first baseline run.
- Include all 19 documents in `data/ingestion-manifest.json` exactly once.
- Do not also ingest the categorized mirrors under `documents/`, the raw `.eml` / `.txt` files, or the PDF parser fixtures during this Markdown baseline. They are alternate representations / fixtures, not additional independent records.

Current file path compatibility: `ingest-historical.ts` already reads `data/historical/`, and that folder contains the normalized Markdown corpus. The manifest has all source paths.

The current PDF ingester looks in `data/raw/manuals/`. The included PDF files are parser-only fixtures. They duplicate technical manuals already present in the Markdown baseline. Run PDF parser tests in an isolated staging database or remove the Markdown copy from that specific run; never index both representations simultaneously in the quality baseline.

## 3. Preserve stable provenance in every chunk

The current `persistDocumentChunks` already accepts JSONB metadata. Add these fields to that metadata object without changing the chunking algorithm for `baseline-v3`:

```typescript
metadata: {
  sourceId: manifestEntry.source_id,
  sourceVersion: manifestEntry.version,
  sourceClass: manifestEntry.source_class,
  authority: manifestEntry.authority,
  machineModel: manifestEntry.machine_model,
  customerId: manifestEntry.customer_id,
  headingPath: chunk.headingPath ?? [chunk.sectionTitle],
  pageNumber: chunk.pageNumber ?? null,
  chunkIndex,
  sourceSpanStart: chunk.startChar ?? null,
  sourceSpanEnd: chunk.endChar ?? null,
  originalFormat: manifestEntry.format
}
```

This is the trace bridge from a retrieved chunk to `data/relationships.json` and its stable `evidence_id`. For the initial baseline, `headingPath` / source spans may be null if the existing chunker does not provide them; record that limitation. Do not fabricate them. The next chunker improvement should populate them.

The migration adds JSONB GIN and `sourceId` / `sourceClass` expression indexes for this metadata.

## 4. Ticket numbers are queryable database fields

The existing `tickets` table has UUID `id` but no human-readable ticket number. The v3 migration adds `ticket_number`, a tenant-scoped unique index and a trigger that assigns `MTS-5000+` for new tickets. Seeded tickets already have stable references such as `MTS-4017`.

Update `getCustomerTickets()` in `src/database/customer.repository.ts` to select:

```sql
t.ticket_number,
```

The agent should display `ticket_number` for human-facing references and keep the UUID for internal joins. The database trigger supplies a ticket number when the existing `createServiceTicket()` inserts a new ticket without one.

## 5. Contract and visit fields

The migration adds `annual_visit_limit` and `breakdown_visit_fee` to `service_contracts`, plus `service_contract_id` to `service_visits`. Use the explicit visit-to-contract relationship for AMC usage calculations. Do not count every visit on a machine as an AMC visit; count completed visits linked to the contract and within the requested period.

## 6. Baseline procedure using the existing package

The uploaded repository exposes `npm run baseline`, but its current `src/retrieval/run-baseline.ts` contains five old hardcoded retrieval tests and an old customer UUID. Do not use that result as the v3 benchmark.

For v3:
- Keep the retrieval implementation as-is.
- Adapt its test input to `data/evaluation/retrieval-gold.json`.
- Map result chunks' `metadata.sourceId` / source spans to the stable evidence IDs.
- Save the raw ranked list, including rank, document name, source ID, source class, model, score, chunk ID and matched evidence IDs.
- Do not score with filename-only matching.

The current HTTP chat endpoint is `POST /api/agent/chat` with `{ "message": "...", "conversationId": null }` and `x-customer-id` header. That header is currently demo identity, not secure authentication. Use it only for reproducible baseline profiling; add signed authentication before presenting tenant isolation as secure.

## 7. Expected result folder shape

```text
data/evaluation/results/
  baseline-v3/
    run-metadata.json
    data-integrity.json
    ingestion-report.json
    retrieval-results.json
    sql-results.json
    answer-results.json
    latency-samples.jsonl
    summary.md
  candidate-v3-latency/
    ...same files...
  candidate-v3-ingestion/
    ...same files...
  candidate-v3-retrieval/
    ...same files...
```

Each `run-metadata.json` must include dataset version, manifest SHA-256, Git commit, database seed version, Gemini model, embedding model/dimensions/task type, prompt version, evaluator version and run timestamp.

## 8. Additional stage-specific gold sets

- `data/evaluation/ingestion-gold.json` checks source completeness, metadata, email parsing, duplicate handling and PDF fixture treatment.
- `data/evaluation/historical-extraction-gold.json` checks extracted events/facts, entity links, duplicate handling, uncertainty and approval state.
- `data/evaluation/security-gold.json` contains direct HTTP/database/retrieval/memory/permission tests. The current `x-customer-id` trust model is expected to fail `SEC-HTTP-001`; this is intentionally recorded, not hidden.

## 9. Latency first

After seeding and indexing v3, start the existing Express server and run:

```bash
node tools/latency-profiler.mjs --base-url http://localhost:3000 --runs 10 --warmups 1
```

This is an HTTP-only before profile against five representative scenarios. Preserve its JSON output. Then add the in-process spans from `LATENCY_FIRST.md` without changing routing/tool behaviour and repeat. Only after you know whether Gemini roundtrips, tool execution, SQL, embedding or queueing dominates should you change latency behaviour.

The current `ingest-pdf.ts` auto-detects only `DRY-220` from a filename containing `dry-220`. The fixture filenames in `data/raw/manuals/` now use model-readable names. For PDF parsing tests across all five models, extend the filename-to-model mapping to `DHD-170`, `CHL-095`, `MTC-110` and `GR-420`, or pass the model from the manifest. Do not claim full multi-model PDF metadata support until that is done and tested.
