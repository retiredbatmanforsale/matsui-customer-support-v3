import "dotenv/config";
import { performance } from "node:perf_hooks";
import { generateEmbedding } from "../src/ingestion/embeddings.js";

const question = "Why is my MX-500 machine overheating?";
const results: number[] = [];

for (let i = 0; i < 5; i++) {
  const start = performance.now();

  try {
    const embedding = await generateEmbedding(question, "RETRIEVAL_QUERY");
    const duration = performance.now() - start;

    results.push(duration);

    console.log(
      `Request ${i + 1}: ${duration.toFixed(2)} ms | Dimensions: ${embedding.length}`
    );
  } catch (error) {
    console.error(`Request ${i + 1} failed:`, error);
  }
}

if (results.length > 0) {
  const sorted = [...results].sort((a, b) => a - b);

  console.log("\n===== RESULTS =====");
  console.log(`Successful requests: ${results.length}/5`);
  console.log(`Average: ${(results.reduce((a, b) => a + b, 0) / results.length).toFixed(2)} ms`);
  console.log(`Min: ${sorted[0].toFixed(2)} ms`);
  console.log(`Max: ${sorted[sorted.length - 1].toFixed(2)} ms`);
  console.log(`Median: ${sorted[Math.floor(sorted.length / 2)].toFixed(2)} ms`);
}