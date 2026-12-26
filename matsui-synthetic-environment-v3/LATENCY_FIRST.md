# Latency First — Implementation Plan

## Why latency comes first

The earlier run recorded p50 14.86s and p95 23.49s for 12 full-agent requests. Those measurements are a warning signal, not a stable estimate. The old corpus and new v3 corpus are different; measure the current code again on v3 before comparing changes.

Do not replace a measured bottleneck with a guessed one. The present implementation includes a Gemini tool loop; a request may need an initial model call, one or more sequential tool-call rounds and a final synthesis call. Tools in the same round already run concurrently with `Promise.all`, so investigate the number of *roundtrips* and what makes them sequential.

## First step: run the external profiler without changing behaviour

After the database and document corpus have been seeded/ingested, start the existing server and run:

```bash
node tools/latency-profiler.mjs --base-url http://localhost:3000 --runs 10 --warmups 1
```

This sends the same five diagnostic questions through the current API, records end-to-end HTTP timings and writes raw JSON to `data/evaluation/results/`. It uses the existing demo `x-customer-id` header only for benchmark reproducibility; it does not make that header secure authentication.

Run this once before changing latency behaviour. Then add internal spans as a non-behavioural instrumentation change and repeat.

## First code change: add tracing only

Add a small timing helper and trace object (use `performance.now()` in Node). Record success and failure durations.

```typescript
export interface TraceSpan {
  name: string;
  durationMs: number;
  outcome: "ok" | "error";
  attributes?: Record<string, string | number | boolean>;
}

export interface RequestTrace {
  requestId: string;
  datasetId: string;
  startedAt: string;
  spans: TraceSpan[];
  counters: {
    modelCalls: number;
    toolCalls: number;
    toolIterations: number;
    embeddingCalls: number;
    cacheHits: number;
    inputTokens: number;
    outputTokens: number;
  };
}

export async function measure<T>(
  trace: RequestTrace,
  name: string,
  fn: () => Promise<T>,
  attributes?: TraceSpan["attributes"]
): Promise<T> {
  const started = performance.now();
  try {
    const result = await fn();
    trace.spans.push({ name, durationMs: performance.now() - started,
      outcome: "ok", attributes });
    return result;
  } catch (error) {
    trace.spans.push({ name, durationMs: performance.now() - started,
      outcome: "error", attributes });
    throw error;
  }
}
```

Instrument these places:
- `src/agent/agent.ts`: model request start/end per round; count roundtrips and tool iterations.
- `src/agent/tools.ts`: start/end each tool independently; record tool name and outcome.
- `src/retrieval/retrieval.ts`: embedding generation, vector SQL and keyword SQL separately.
- `src/database/customer.repository.ts`: optionally record slow SQL query duration and query name, never parameter values or customer PII.
- HTTP route: total request duration and cold/warm marker.

Do not log message content, email addresses, phone numbers, JWTs, SQL parameters or raw customer documents in the trace.

## Run order

1. Add tracing only. Keep behavior identical.
2. Run `latency-scenarios.json` against `baseline-v3`.
3. Inspect the slowest 20% of traces. Attribute time to model, tool, SQL, embedding and queueing.
4. Select one bottleneck and change only that path.
5. Re-run the same scenario set and compare p50/p95 plus answer/retrieval quality.
6. Repeat.

## Candidate optimisations (apply only when traces support them)

- Avoid an LLM roundtrip for a simple deterministic greeting or direct SQL read.
- Parse a clear serial number and resolve it in a tenant-scoped repository query before agent planning.
- Combine independent SQL lookups into a single purpose-built read operation for common questions.
- Ensure a technical query embeds once and reuses that embedding for vector retrieval.
- Cache query embeddings (not dynamic SQL answers) using a key that includes model and task type.
- Keep PostgreSQL pool and Meridian clients warm.
- Reduce repeated context/history payload and retrieve only a focused parent section.
- Add explicit timeout and retry budgets; an uncontrolled retry may worsen p95.

Do not:
- reduce retrieval top-k blindly before measuring retrieval quality;
- use a smaller model without rerunning answer quality and grounding tests;
- cache ticket, inventory, warranty status or other changing operational facts;
- run all tools for every prompt;
- claim a latency improvement based on a single request.
