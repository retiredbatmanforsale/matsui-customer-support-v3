import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { NextFunction, Request, Response } from "express";

export interface EvaluationTraceSpan {
  name: string;
  durationMs: number;
  outcome: "ok" | "error";
  attributes?: Record<string, string | number | boolean>;
}

export interface EvaluationTrace {
  requestId: string;
  startedAt: string;
  spans: EvaluationTraceSpan[];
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

const traceStorage = new AsyncLocalStorage<EvaluationTrace>();

function createTrace(): EvaluationTrace {
  return {
    requestId: randomUUID(),
    startedAt: new Date().toISOString(),
    spans: [],
    counters: {
      modelCalls: 0,
      toolCalls: 0,
      toolIterations: 0,
      embeddingCalls: 0,
      cacheHits: 0,
      inputTokens: 0,
      outputTokens: 0,
    },
  };
}

export function incrementTrace(
  counter: keyof EvaluationTrace["counters"],
  amount = 1
): void {
  const trace = traceStorage.getStore();
  if (trace) trace.counters[counter] += amount;
}

export function recordTraceSpan(
  name: string,
  durationMs: number,
  attributes?: Record<string, string | number | boolean>,
  outcome: "ok" | "error" = "ok"
): void {
  const trace = traceStorage.getStore();
  if (!trace) return;
  trace.spans.push({
    name,
    durationMs: Number(Math.max(0, durationMs).toFixed(3)),
    outcome,
    ...(attributes ? { attributes } : {}),
  });
}

export async function measureTrace<T>(
  name: string,
  operation: () => Promise<T> | T,
  attributes?: Record<string, string | number | boolean>
): Promise<T> {
  const started = performance.now();
  try {
    const result = await operation();
    recordTraceSpan(name, performance.now() - started, attributes, "ok");
    return result;
  } catch (error) {
    recordTraceSpan(name, performance.now() - started, attributes, "error");
    throw error;
  }
}

function snapshot(trace: EvaluationTrace): EvaluationTrace {
  return {
    requestId: trace.requestId,
    startedAt: trace.startedAt,
    spans: [...trace.spans],
    counters: { ...trace.counters },
  };
}

/**
 * Local-only diagnostic middleware. It is inactive unless
 * EVAL_TRACE_ENABLED=true. It adds an evaluationTrace field to JSON responses
 * so the benchmark can collect timings without changing agent decisions.
 */
export function evaluationTraceMiddleware(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (process.env.EVAL_TRACE_ENABLED !== "true") {
    next();
    return;
  }

  const trace = createTrace();
  const requestStarted = performance.now();
  const originalJson = res.json.bind(res);

  res.setHeader("x-evaluation-request-id", trace.requestId);

  res.json = ((body: unknown) => {
    recordTraceSpan(
      "request_total_ms",
      performance.now() - requestStarted,
      { method: _req.method, path: _req.path }
    );

    const payload: Record<string, unknown> =
      body && typeof body === "object" && !Array.isArray(body)
        ? { ...(body as Record<string, unknown>) }
        : { data: body };

    // Estimate serialization cost separately. Express still performs the
    // actual serialization; this measures the same payload shape in-process.
    const serializationStarted = performance.now();
    JSON.stringify(payload);
    recordTraceSpan(
      "response_serialization_ms",
      performance.now() - serializationStarted
    );

    payload.evaluationTrace = snapshot(trace);
    return originalJson(payload);
  }) as Response["json"];

  traceStorage.run(trace, () => next());
}
