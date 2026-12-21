
import "dotenv/config";
import { searchTechnicalDocsHybrid  as searchTechnicalDocs } from "./retrieval.js";

const tests = [
  {
    id: "T1",
    description: "Exact error code",
    customerId: "10000000-0000-4000-8000-000000000001",
    machineModel: "MDX-120",
    question: "What does MDX-E04 mean?",
    expected: "MDX-120 technical manual",
  },
  {
    id: "T2",
    description: "Semantic troubleshooting",
    customerId: "10000000-0000-4000-8000-000000000001",
    machineModel: "MDX-120",
    question: "What could cause insufficient airflow through the dryer?",
    expected: "MDX-120 airflow troubleshooting passage",
  },
    {
    id: "T6",
    description: "GRE2 collision - MDX-120",
    customerId: "10000000-0000-4000-8000-000000000001",
    machineModel: "MDX-120",
    question: "What does GRE2 mean?",
    expected: "mdx120_gre2_addendum.md",
  },
  {
    id: "T7",
    description: "GRE2 collision - MCU-075",
    customerId: "10000000-0000-4000-8000-000000000001",
    machineModel: "MCU-075",
    question: "What does GRE2 mean?",
    expected: "mcu075_synthetic_manual.md",
  },
  {
    id: "T8",
    description: "GRE2 collision - machine not specified",
    customerId: "10000000-0000-4000-8000-000000000001",
    machineModel: undefined,
    question: "What does GRE2 mean?",
    expected: "Both machine-specific definitions may appear",
  }
  
];

async function run() {
  for (const test of tests) {
    console.log("\n========================================");
    console.log(`${test.id}: ${test.description}`);
    console.log(`Question: ${test.question}`);
    console.log(`Expected: ${test.expected}`);
    console.log("----------------------------------------");

    try {
      const results = await searchTechnicalDocs(
        test.question,
        test.customerId,
        test.machineModel,
        5
      );

      if (results.length === 0) {
        console.log("RESULT: NO DOCUMENTS RETRIEVED");
        continue;
      }

      results.forEach((result, index) => {
        console.log(`\nRank: ${index + 1}`);
        console.log(`Document: ${result.documentName}`);
        console.log(`Section: ${result.sectionTitle}`);
        console.log(`Similarity: ${result.similarity.toFixed(4)}`);
        console.log(`Content: ${result.content}`);
      });
    } catch (error) {
      console.error("TEST ERROR:", error);
    }
  }
}

run().finally(() => process.exit(0));
