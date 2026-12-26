import express, { type Request, type Response } from "express";
import { resolve } from "node:path";
import { customerAuthMiddleware } from "./middleware/customer-auth.js";
import customerRoutes from "./modules/customer/customer.routes.js";
import agentRoutes from "./agent/agent.routes.js";
import { evaluationTraceMiddleware } from "./observability/evaluation-trace.js";
import whatsappMockRoutes from "./channels/whatsapp/whatsapp.routes.js";

const app = express();

app.use(express.json());

app.use("/api/customer", customerRoutes);
app.use("/api/agent", evaluationTraceMiddleware, customerAuthMiddleware, agentRoutes);
app.use("/api/mock/whatsapp", whatsappMockRoutes);

app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    service: "matsui-support-agent"
  });
});

app.use(express.static(resolve(process.cwd(), "frontend/dist")));

app.get("/{*splat}", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(resolve(process.cwd(), "frontend/dist/index.html"));
});

const PORT = Number(process.env.PORT || 3000);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
