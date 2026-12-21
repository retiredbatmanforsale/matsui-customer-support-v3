import { pool } from "./db.js";

async function testConnection() {
  try {
    const result = await pool.query("SELECT NOW() AS current_time");
    console.log("PostgreSQL connected:", result.rows[0]);
  } catch (error) {
    console.error("Database connection failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

testConnection();