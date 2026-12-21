import { Request, Response, NextFunction } from "express";

export function customerAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const customerId = req.header("x-customer-id");

  if (!customerId) {
    res.status(401).json({ error: "Customer authentication required" });
    return;
  }

  res.locals.customerId = customerId;
  next();
}