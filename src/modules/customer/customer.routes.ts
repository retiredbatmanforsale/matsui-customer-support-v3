import { Router } from "express";
import {
  getCustomerPlants,
  getCustomerMachines,
  getCustomerTickets,
} from "../../database/customer.repository.js";

import { customerAuthMiddleware } from "../../middleware/customer-auth.js";

const router = Router();

router.use(customerAuthMiddleware);

router.get("/plants", async (_req, res) => {
  try {
    const data = await getCustomerPlants(res.locals.customerId);
    res.json({ data });
  } catch {
    res.status(500).json({ error: "Failed to fetch plants" });
  }
});

router.get("/machines", async (_req, res) => {
  try {
    const data = await getCustomerMachines(res.locals.customerId);
    res.json({ data });
  } catch {
    res.status(500).json({ error: "Failed to fetch machines" });
  }
});

router.get("/tickets", async (_req, res) => {
  try {
    const data = await getCustomerTickets(res.locals.customerId);
    res.json({ data });
  } catch {
    res.status(500).json({ error: "Failed to fetch tickets" });
  }
});

export default router;