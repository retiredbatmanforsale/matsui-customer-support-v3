
import dotenv from "dotenv";
import { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";

dotenv.config();

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === "true"
    ? { rejectUnauthorized: false }
    : false,
});

const customers = {
  apex: "10000000-0000-4000-8000-000000000001",
  northstar: "10000000-0000-4000-8000-000000000002",
};

async function main() {
  try {
    const customerId = customers.apex;

    const machines = await pool.query(
      `SELECT serial_number, model, status
       FROM machines
       WHERE customer_id = $1
       ORDER BY serial_number`,
      [customerId]
    );

    const contracts = await pool.query(
      `SELECT contract_number, status, end_date::text AS end_date
       FROM service_contracts
       WHERE customer_id = $1
       ORDER BY contract_number`,
      [customerId]
    );

    const tickets = await pool.query(
      `SELECT id, title, status, machine_id
       FROM tickets
       WHERE customer_id = $1
       ORDER BY created_at`,
      [customerId]
    );

    const machineIds = machines.rows.map((m) => m.serial_number);

    const ticketMachines = await pool.query(
      `SELECT t.id, m.serial_number
       FROM tickets t
       JOIN machines m
         ON m.id = t.machine_id
        AND m.customer_id = t.customer_id
       WHERE t.customer_id = $1`,
      [customerId]
    );

    const result = {
      customer: "apex",
      machines: machines.rows,
      contracts: contracts.rows,
      tickets: tickets.rows.map((ticket) => ({
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
        machine_serial: ticketMachines.rows.find(
          (row) => row.id === ticket.id
        )?.serial_number ?? null,
      })),
    };

    console.log(JSON.stringify(result, null, 2));

    const outputDir = path.join(
      process.cwd(),
      "data",
      "evaluation",
      "results"
    );

    fs.mkdirSync(outputDir, { recursive: true });

    fs.writeFileSync(
      path.join(outputDir, "sql-ground-truth.json"),
      JSON.stringify(result, null, 2)
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("SQL ground-truth verification failed:", error);
  process.exitCode = 1;
});
