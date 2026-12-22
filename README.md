# Matsui AI Customer Support Agent

An AI-powered customer support agent for Matsui Technologies India. The system combines structured operational data, technical documentation, historical service information, and conversational context to answer customer queries about their machines, service contracts, maintenance history, and spare parts.

## 1. Project Overview

The application is designed to act as a customer-aware Matsui support representative rather than a conventional FAQ chatbot.

It combines:

- PostgreSQL for structured operational information.
- pgvector for vector-based document retrieval.
- Keyword and semantic search for technical and historical documents.
- Google Vertex AI Gemini for reasoning and response generation.
- Conversational memory for multi-turn interactions.
- Customer-scoped data retrieval and access filtering.
- A service-ticket preparation and confirmation workflow.


## 2. Technology Stack

| Component | Technology |
|---|---|
| Backend | Node.js, Express, TypeScript |
| Frontend | React, TypeScript, Vite |
| Database | PostgreSQL |
| Vector Search | pgvector |
| LLM | Gemini through Vertex AI |
| Embeddings | gemini-embedding-001 |
| AI SDK | Google GenAI SDK |
| Testing | Vitest |
| Cloud Platform | Google Cloud / Vertex AI |

## 3. Architecture

The application follows a backend-driven agent architecture.

1. The frontend sends a customer message to the Express backend.
2. The backend resolves the customer context.
3. The agent determines which information sources are required.
4. Structured questions are answered using PostgreSQL queries.
5. Technical and historical questions use hybrid document retrieval.
6. Retrieved information and conversation context are passed to Gemini.
7. The agent processes tool calls where necessary and generates a contextual response.
8. The response is returned to the frontend.

### Information retrieval strategy

**PostgreSQL**
- Customer and plant information.
- Machines and installation details.
- Warranty and AMC information.
- Support tickets and service visits.
- Parts compatibility, inventory, and orders.

**Document retrieval**
- Technical manuals and specifications.
- Error codes and troubleshooting procedures.
- Service bulletins.
- Historical service reports.
- Customer emails and previous interactions.

Structured operational records are queried directly instead of embedding everything into a vector database.

## 4. Data and Ingestion

The project uses a synthetic Matsui customer environment containing related customer, plant, machine, contract, ticket, service visit, inventory, and parts-order records.

The document pipeline includes:

- Document text processing.
- Heading-based chunking.
- Embedding generation.
- Vector and keyword retrieval.
- Metadata-based customer and machine filtering.
- Historical document retrieval.

Synthetic technical documents and historical interactions are used to demonstrate retrieval across different information sources.

## 5. Customer Context and Security

The application uses customer-scoped database queries and retrieval filters to restrict information to the relevant customer.

Customer identity is currently resolved using the `x-customer-id` request header.

**Production limitation:** This is a demonstration-level identity mechanism. It will be replaced with JWT-based authentication and verified customer/contact identity. The current header must not be treated as a production security boundary.

## 6. Conversational Memory and Agent Capabilities

The agent supports:

- Multi-turn conversations.
- Retention of relevant machine and issue context.
- Operational database queries.
- Technical troubleshooting using retrieved documentation.
- Historical service and interaction lookups.
- Multi-source reasoning.
- Service-ticket preparation and customer confirmation.

Actions that create service records require a confirmation step handled by the backend instead of relying on the agent.

## 7. Setup and Running Instructions

### Prerequisites

- Node.js
- npm
- PostgreSQL
- PostgreSQL with the pgvector extension
- Google Cloud project with Vertex AI API enabled
- Google Cloud authentication configured

### Clone the repository

```bash
git clone https://github.com/retiredbatmanforsale/matsui-customer-support-v3.git

cd matsui-customer-support-v3
```

Switch to the candidate branch if necessary:

```bash
git checkout candidate/Shivanshvohra
```

### Install dependencies

```bash
npm install
```

Install frontend dependencies:

```bash
cd frontend
npm install
cd ..
```

### Environment configuration

Create a `.env` file in the backend root using the repository's environment-variable template, if available.

The Vertex AI configuration includes:

```env
VERTEX_AI_PROJECT=your-google-cloud-project-id
VERTEX_AI_LOCATION=asia-south1

GEMINI_MODEL=gemini-3.5-flash

GEMINI_EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSIONS=768
GEMINI_EMBEDDING_LOCATION=us-central1
```

Configure the PostgreSQL connection variables according to the application's database configuration.

Authenticate with Google Cloud:

```bash
gcloud auth application-default login
```

Ensure the Vertex AI API is enabled:

```bash
gcloud services enable aiplatform.googleapis.com
```

### Database setup

A PostgreSQL database backup (`.backup`) is attached to the submission email. The database can be restored directly from this backup instead of manually recreating the schema and loading the synthetic dataset.

1. Create a PostgreSQL database.
2. Ensure PostgreSQL and the pgvector extension are installed.
3. Restore the provided backup using `pg_restore`.
4. Verify that the required tables, extensions, and synthetic data have been restored.
5. Configure the database connection variables in the backend `.env` file.

The database must be restored and accessible before starting the backend.

### Start the backend

From the repository root:

```bash
npm run dev
```

### Start the frontend

In another terminal:

```bash
cd frontend
npm run dev
```

Open the local frontend URL printed by Vite.

## 8. Testing

### TypeScript build

```bash
npm run build
```

**Latest result:** Passed with no TypeScript compilation errors.

### Unit tests

```bash
npm test
```

**Latest result: 13/13 tests passed.**

Test coverage includes:

- Document chunking and section preservation.
- Customer authentication middleware.
- Tenant-aware vector retrieval.
- Tenant-aware keyword retrieval.
- Hybrid retrieval.

A previously recorded integration run also completed with 8/8 tests passing.

## 9. Evaluation Results

The evaluation runner completed 11 scenarios.

| Metric | Result |
|---|---:|
| Completed scenarios | 11/11 |
| Failed executions | 0 |
| Expected facts | 31 |
| Matched facts | 17 |
| Fact coverage | 55% |
| Operational checks passed | 15/16 |
| Operational check pass rate | 94% |

### Latency

The initial evaluation recorded:

| Metric | Result |
|---|---:|
| Average latency | 13.93 seconds |
| p50 | 14.10 seconds |
| p95 | 24.99 seconds |

A separate direct Gemini benchmark showed approximately one-second latency for subsequent warm requests after an initial slower request. Simple backend greetings also returned in approximately 1–1.6 seconds after the first request.

An operational machine lookup took approximately 3.2–3.9 seconds.

These are separate measurements and should not be treated as a single benchmark.

**Evaluation limitation:** Fact coverage currently uses keyword/exact-phrase matching. It is not a complete measure of semantic answer correctness.

## 10. Known Limitations and Future Improvements

The current implementation demonstrates the core customer-aware support and retrieval workflows. The following areas remain incomplete or require further work.

### Service requests and human escalation

- Service-ticket preparation and customer confirmation are implemented.
- Integration with a real human support representative or support desk is not implemented.

### Multichannel support

- The current demonstration uses the web chat interface.
- WhatsApp integration is not implemented.
- Cross-channel conversation continuity and verified WhatsApp identity remain future work.

### Retrieval and knowledge relationships

- Technical documentation should receive higher priority than historical emails and interaction records for troubleshooting queries.
- Current document chunking is primarily heading-based.
- A dedicated knowledge graph or explicit logical relationship layer connecting machines, error codes, parts, and historical service records has not been implemented.
- Ingestion needs stronger relationship extraction, duplicate detection, contradiction handling, and validation.

### Agent orchestration

- Certain invalid or unavailable error-code queries can result in excessive tool calls.
- Better stopping conditions, tool-call limits, and failure handling are required.

### Authentication

- Customer identification currently relies on a request header.
- Production deployment requires verified identity and JWT-based authentication.

### Evaluation and reliability

The current evaluation framework does not automatically measure all the requested dimensions.

Further work is required for:

- Retrieval Recall@K.
- Citation accuracy.
- Groundedness.
- Hallucination rate.
- Human-reviewed unanswerable-question correctness.
- Before-and-after improvement measurements.

### Latency and cost

- The initial evaluation indicates high latency for complex agent queries.
- Direct Gemini and simple backend benchmarks suggest that the model endpoint itself is not consistently slow.
- Further profiling is needed to isolate orchestration, retrieval, and model-call overhead.
- Cost per conversation and token usage have not yet been measured.

## 11. Future Roadmap

1. Implement verified customer authentication.
2. Add a dedicated human escalation workflow.
3. Integrate WhatsApp through a mock adapter or Meta Cloud API.
4. Improve document ingestion and logical relationship extraction.
5. Prioritize technical documentation during troubleshooting retrieval.
6. Optimize agent orchestration and unnecessary model calls.
7. Expand evaluation to semantic correctness, retrieval accuracy, groundedness, and citation quality.
8. Establish reproducible before-and-after latency and cost measurements.

---
