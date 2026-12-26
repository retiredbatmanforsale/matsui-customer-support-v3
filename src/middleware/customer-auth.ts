import { Request, Response, NextFunction } from "express";
import { performance } from "node:perf_hooks";
import { recordTraceSpan } from "../observability/evaluation-trace.js";

export function customerAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authStarted = performance.now();
  const customerId = req.header("x-customer-id");

  if (!customerId) {
    recordTraceSpan("auth_ms", performance.now() - authStarted, { outcome: "missing_identity" }, "error");
    res.status(401).json({ error: "Customer authentication required" });
    return;
  }

  recordTraceSpan("auth_ms", performance.now() - authStarted, { identitySource: "x-customer-id_header" });
  res.locals.customerId = customerId;
  next();
}