# Matsui AI Customer Support Agent

A customer-aware support assistant prototype for Matsui Technologies India. It combines operational data in PostgreSQL, technical and historical document retrieval, Gemini tool calling, persisted conversations, and confirmation-based support actions.

> **Demo-data notice:** The customer accounts, machine serials, equipment models, error codes, manuals, service records, parts, and conversations in this project are synthetic. The technical documents are fictional test fixtures, not real Matsui documentation. Do not use them to operate or repair real equipment.

## Project status

- The web application and Express backend are deployed to Google Cloud Run.
- The latest deployment smoke check returned HTTP 200 from `/health`.
- The current implementation includes technical and historical retrieval, operational SQL tools, a mock WhatsApp webhook adapter, service-ticket confirmation, and a separate human-support handoff workflow.
- This is an assignment prototype, **not a production-ready customer-support system**. The known security and workflow limitations are listed below and in [EVALUATION_REPORT.md](./EVALUATION_REPORT.md).

Demo endpoint: <https://matsui-support-agent-374794970112.asia-south1.run.app/>

## What the application does

Customers can select one of three synthetic demo accounts, create or reopen conversations, and ask questions about:

- Registered plants and machines.
- Warranty and annual maintenance contracts (AMC).
- Service tickets, visits, parts, inventory, and parts orders.
- Technical manuals, model-specific error codes, and troubleshooting guidance.
- Historical service reports, customer emails, and prior support interactions.
- Multi-turn follow-ups that depend on earlier conversation context.

The agent can prepare a service-ticket request for customer confirmation. Human-support handoff is a separate workflow: it stores a confirmed escalation record but does not create a service ticket or visit, notify an employee, or place the request in a live support queue.

## Architecture

```text
React + TypeScript web client
          |
          | REST requests (demo x-customer-id header)
          v
Express + Node.js backend (Cloud Run)
          |
          +---- Conversation/message service
          |          |
          |          +---- Pending ticket / handoff confirmation
          |
          +---- Gemini agent (Vertex AI function calling)
                     |
                     +---- Operational SQL tools --------+
                     |                                   |
                     +---- Technical retrieval ----------+---- PostgreSQL 18
                     |                                         + pgvector
                     +---- Historical retrieval ---------+
                     |
                     +---- Action tools (ticket / handoff)

Document preparation (separate ingestion workflow):
manifest -> extraction/normalisation -> chunking -> embeddings
         -> document_chunks in PostgreSQL/pgvector
```

The Express backend owns conversation state, customer context, database access, and state-changing operations. Gemini selects tools and drafts responses; it does not receive unrestricted database credentials or execute arbitrary SQL itself. The backend executes narrowly scoped tools and returns their results to the model.

### Main components

| Component | Responsibility |
|---|---|
| React, TypeScript, Vite | Demo customer selection, conversation list, chat UI, and Markdown answer rendering. |
| Node.js, Express, TypeScript | REST API, customer context, conversation lifecycle, tool execution, and action confirmation. |
| Gemini through Vertex AI | Intent understanding, tool selection, multi-step reasoning, and response generation. |
| PostgreSQL 18 | Source of truth for customers, plants, machines, contracts, tickets, visits, parts, inventory, orders, and conversations. |
| pgvector + PostgreSQL full-text search | Retrieval over the indexed technical and historical document chunks. |
| Vertex AI embeddings | Creates document and query vectors for semantic retrieval. |
| Ingestion pipeline | Validates source manifests, prepares document chunks, creates embeddings, and persists provenance metadata. |

The current agent loop uses Gemini's native function calling and a custom backend tool executor. LangGraph and multi-model routing were considered but intentionally deferred: the current workflow did not require a graph framework or a separate model-classification stage to meet the assignment scope.

## Data and retrieval design

### Operational data stays in SQL

Live or stateful facts such as contract status, machine ownership, ticket status, visit history, inventory quantity, and order status are queried from PostgreSQL. They are not treated as vector-search facts of record.

### Documents use hybrid retrieval

The v3 synthetic corpus contains **19 logical documents**: 8 technical sources and 11 historical sources. The baseline ingestion snapshot contains 78 embedded chunks and maps all 44 canonical evidence units.

Retrieval is separated into lanes:

- **Technical:** public/global technical material and explicitly applicable customer-scoped technical material.
- **Historical:** customer-scoped historical documents; another customer's records are not eligible.
- **Operational SQL:** relational lookups for current operational facts; this is not a vector lane.

For technical and historical document search, the implementation combines:

1. Boundary-aware exact identifier matches for error codes, model IDs, part numbers, serial numbers, and similar identifiers.
2. Vector similarity using pgvector.
3. PostgreSQL full-text keyword ranking.

The ranked lists are fused with weighted Reciprocal Rank Fusion (RRF). The evaluated configuration uses `k = 60`, an exact-identifier weight of `5`, a candidate multiplier of `4`, a minimum candidate pool of `20`, and no reranker. This is PostgreSQL full-text search, not BM25.

When a question names a machine serial, the backend verifies that serial against the active customer's SQL records before using its model for technical retrieval. Model applicability is checked using document/chunk metadata and sibling-section context rather than assuming that a missing model field makes a document universally applicable.

### Ingestion

The ingestion manifest controls active sources, stable source IDs, source paths, formats, customer/model scope, authority, version, and hashes. The pipeline normalises source content, chunks it with structural context, creates 768-dimensional embeddings, and persists chunks and provenance transactionally. The active baseline corpus uses the manifest's normalised Markdown sources. Raw email/report files and PDF fixtures should not be indexed alongside equivalent Markdown copies in the same baseline, because that would duplicate evidence.

Important files:

- `matsui-synthetic-environment-v3/data/ingestion-manifest.json`
- `matsui-synthetic-environment-v3/data/relationships.json`
- `src/ingestion/ingest-historical.ts`
- `src/ingestion/chunker.ts`
- `src/ingestion/embeddings.ts`
- `src/ingestion/persist-document.ts`
- `src/ingestion/ingest-pdf.ts`
- `src/retrieval/retrieval.ts`

## Technology stack

| Layer | Technology |
|---|---|
| Backend | Node.js, Express, TypeScript |
| Frontend | React 19, TypeScript, Vite |
| Database | PostgreSQL 18 |
| Vector extension | pgvector |
| Generation model | Gemini via Google Vertex AI; evaluation run used `gemini-3.5-flash` |
| Embedding model | Configured through environment variables; the `retrieval-v2` evaluation used `text-embedding-005` with 768 dimensions |
| SDK | `@google/genai` |
| Backend tests | Vitest and Node.js test runner |
| Hosting | Google Cloud Run; PostgreSQL is hosted separately |

## Local setup

### Prerequisites

- Node.js and npm.
- PostgreSQL 18 with the pgvector extension.
- A Google Cloud project with the Vertex AI API enabled.
- Google Cloud Application Default Credentials or a service account with Vertex AI permissions.

### 1. Clone and install

```bash
git clone https://github.com/retiredbatmanforsale/matsui-customer-support-v3.git
cd matsui-customer-support-v3
git checkout candidate/Shivanshvohra
npm install
cd frontend
npm install
cd ..
```

### 2. Configure the backend

Create a backend-root `.env` file. Use values from your own database and Google Cloud project; do not commit secrets.

```env
PORT=3000

DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=matsui_support
DB_USER=your_database_user
DB_PASSWORD=your_database_password
DB_SSL=false

VERTEX_AI_PROJECT=your_google_cloud_project_id
VERTEX_AI_LOCATION=asia-south1
GEMINI_MODEL=gemini-3.5-flash
GEMINI_EMBEDDING_MODEL=text-embedding-005
GEMINI_EMBEDDING_LOCATION=asia-south1

WHATSAPP_MOCK_ENABLED=false
WHATSAPP_MOCK_TOKEN=replace_with_a_local_mock_token
EVAL_TRACE_ENABLED=false
```

The embedding model and location must match the embeddings stored in the database. Use the same configuration for ingestion and query embedding. For a hosted database, set `DB_SSL=true` only when required by that database's connection configuration.

Authenticate for local Vertex AI development:

```bash
gcloud auth application-default login
gcloud config set project YOUR_PROJECT_ID
gcloud services enable aiplatform.googleapis.com
```

### 3. Prepare the database

The v3 dataset folder includes a canonical schema, seed data, verification SQL, and a Windows PowerShell rebuild script. For a clean local demonstration database, review the script and then run it from the repository root in PowerShell:

```powershell
.\matsui-synthetic-environment-v3\database\rebuild-database.ps1
```

**Destructive operation:** this script drops and recreates only the `matsui_support` database and requires the exact confirmation `RESET matsui_support`. Back up anything important and never run it against a database containing data you need to keep.

The clean dataset starts with an empty `document_chunks` table. Run ingestion after the database has been seeded, using the project scripts and the active manifest representation appropriate to your local setup. Do not ingest both raw and normalised copies of the same source.

### 4. Start the backend and frontend

Terminal 1, from the repository root:

```bash
npm run dev
```

Terminal 2:

```bash
cd frontend
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). The Vite development server proxies `/api` requests to `http://localhost:3000`.

Health check:

```bash
curl http://localhost:3000/health
```

Expected response:

```json
{"status":"ok","service":"matsui-support-agent"}
```

## Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Express backend in watch mode. |
| `npm run build` | Type-check and compile the backend. |
| `npm test` | Run the Vitest suite. |
| `npm run test:ingestion` | Run ingestion tests. |
| `npm run test:whatsapp` | Run focused WhatsApp mock tests. |
| `npm run test:handoff` | Run focused handoff-related tests. |
| `npm run test:integration` | Run the integration test script. |
| `npm run eval:baseline` | Run the broader evaluation harness; this calls Vertex AI and can take materially longer than unit tests. |
| `npm run ingest:historical:preflight:normalized` | Dry-run the normalised historical ingestion manifest. |
| `npm run ingest:pdf:fixtures` | Exercise the PDF parser fixtures. |

Frontend commands, from `frontend/`:

```bash
npm run dev
npm run build
npm run lint
```

## Latest verification snapshot

Reported local verification on 26 December 2026:

- Backend TypeScript build passed.
- Vitest: 38 tests passed across 5 test files.
- Focused ingestion tests: 9/9 passed.
- Focused WhatsApp tests: 19/19 passed.
- Focused handoff tests: 12/12 passed.

The focused WhatsApp and handoff tests overlap with the broader test suite; do not add those counts together as if they were independent tests. See [EVALUATION_REPORT.md](./EVALUATION_REPORT.md) for benchmark metrics, the comparison protocol, and limitations.

## Channels and action workflows

### Web chat

The web UI contains three hard-coded synthetic customer choices. It sends the selected customer ID using the `x-customer-id` header. This provides a convenient demo selector, not secure authentication.

### WhatsApp mock adapter

The webhook is a mock integration, disabled unless `WHATSAPP_MOCK_ENABLED=true` and protected by a configured mock token. It demonstrates event parsing, deduplication/idempotency, customer/contact resolution, and reuse of the shared message-processing service. It does not connect to Meta or send real WhatsApp messages.

### Service-ticket request

A ticket request is prepared as a draft. The backend creates the ticket only after the customer explicitly confirms the draft. Confirmation is handled by deterministic backend logic rather than allowing the model to perform an unreviewed state change.

### Human-support handoff

A handoff is a separate escalation record. The customer reviews a draft and confirms or cancels it. Confirmation opens the handoff record and clears its pending state. It does not create a service ticket, create a service visit, schedule an engineer, notify staff, or place the item in a live dashboard/queue.

## Security and production limitations

This project should be treated as a prototype. At minimum, production work would need to:

1. Replace the client-supplied `x-customer-id` header with verified user/contact authentication and derive tenant scope from trusted identity claims.
2. Enforce contact-level permissions for state-changing ticket operations.
3. Add a staff queue, assignment, notifications, and operational controls for handoffs.
4. Replace the mock WhatsApp adapter with a real provider integration and verified webhook configuration.
5. Add stronger production rate limits, monitoring, secrets management, and operational alerting.
6. Improve answer-quality evaluation and review the known cases recorded in the evaluation report.

The benchmark's security suite passed 5 of 7 checks. Its two failures are material: tenant identity can be spoofed through the demo header, and ticket-request preparation does not enforce the caller's contact permission. Passing retrieval isolation probes does not make the demo identity boundary production-safe.

## Evaluation and documentation

- [Evaluation report](./EVALUATION_REPORT.md)
- [Synthetic dataset guide](./matsui-synthetic-environment-v3/README.md)
- [Benchmark protocol](./matsui-synthetic-environment-v3/BENCHMARK_PROTOCOL.md)
- [Relationship and ground-truth guide](./matsui-synthetic-environment-v3/RELATIONSHIPS_AND_GROUND_TRUTH.md)
- [Frontend guide](./frontend/README.md)

