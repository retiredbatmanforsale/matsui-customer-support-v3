import express, { type Request, type Response } from "express";
import { customerAuthMiddleware } from "./middleware/customer-auth.js";
import customerRoutes from "./modules/customer/customer.routes.js";
import agentRoutes from "./agent/agent.routes.js";

const app = express();

app.use(express.json());

app.use("/api/customer", customerRoutes);
app.use("/api/agent", customerAuthMiddleware, agentRoutes);

app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    service: "matsui-support-agent"
  });
});

const PORT = 3000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});