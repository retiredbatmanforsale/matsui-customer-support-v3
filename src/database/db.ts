import { Pool } from "pg";
import dotenv from "dotenv";
import { measureTrace } from "../observability/evaluation-trace.js";

dotenv.config();

export const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === "true"
    ? { rejectUnauthorized: false }
    : false,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err);
});

if (process.env.EVAL_TRACE_ENABLED === "true") {
  const originalQuery = pool.query.bind(pool) as (...args: any[]) => Promise<any>;
  (pool as any).query = (...args: any[]) => measureTrace(
    "postgres_statement_ms",
    () => originalQuery(...args),
    { sqlShape: typeof args[0] === "string" ? args[0].trim().split(/\s+/).slice(0, 4).join(" ") : "query_config" }
  );
}