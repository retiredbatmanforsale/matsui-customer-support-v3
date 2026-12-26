
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { pool } from "../src/database/db.js";
import { searchTechnicalDocsHybrid } from "../src/retrieval/retrieval.js";
import { performance } from "node:perf_hooks";

async function main() {
  const dataRoot = path.join(
    process.cwd(),
    "matsui-synthetic-environment-v3",
    "data"
  );

  const evaluationRoot = path.join(dataRoot, "evaluation");

  const relationships = JSON.parse(
    fs.readFileSync(path.join(dataRoot, "relationships.json"), "utf8")
  );

  const gold = JSON.parse(
    fs.readFileSync(path.join(evaluationRoot, "retrieval-gold.json"), "utf8")
  );

  const baselinePath = path.join(
    evaluationRoot,
    "results",
    "baseline-v3",
    "retrieval-results.json"
  );

  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
    : null;

  const customerIds = Object.fromEntries(
    relationships.entities.customers.map((c: any) => [c.key, c.id])
  );

  const tests = gold.tests.slice(0, 3);

  for (const test of tests) {
    console.log("\n==================================");
    console.log(`TEST: ${test.id}`);
    console.log(`QUESTION: ${test.question}`);

    const customerId = customerIds[test.customer];

    const started = performance.now();

    const results = await searchTechnicalDocsHybrid(
      test.question,
      customerId,
      test.machine_model ?? undefined,
      10
    );

    const elapsed = performance.now() - started;

    const previous = baseline?.results?.find(
      (r: any) => r.testId === test.id
    );

    console.log(`NEW LATENCY: ${elapsed.toFixed(2)} ms`);

    console.log("\nNEW TOP 5:");
    console.table(
      results.slice(0, 5).map((r: any, i: number) => ({
        rank: i + 1,
        document: r.documentName,
        section: r.sectionTitle,
        retrievalScore: r.retrievalScore
      }))
    );

    if (previous) {
      console.log("\nORIGINAL TOP 5:");
      console.table(
        previous.results.slice(0, 5).map((r: any) => ({
          rank: r.rank,
          document: r.documentName,
          section: r.sectionTitle,
          score: r.score
        }))
      );
    }

    console.log(
      "\nExpected evidence:",
      test.expected_evidence_ids
    );
  }
}

main()
  .catch(console.error)
  .finally(async () => {
    await pool.end();
  });
