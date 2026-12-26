
import "dotenv/config";
import { searchTechnicalDocsHybrid as searchTechnicalDocs } from "./retrieval.js";

const CUSTOMER_ID = "10000000-0000-4000-8000-000000000001";

const tests: {
    id: string;
    description: string;
    question: string;
    machineModel: string | undefined;
    expectedFiles: string[];
    expectedTerms: string[];
  }[]  = [
  {
    id: "T1",
    description: "Exact error code retrieval",
    question: "What does MDX-E04 mean?",
    machineModel: "MDX-120",
    expectedFiles: ["mdx-120-manual.pdf"],
    expectedTerms: [],
  },
  {
    id: "T2",
    description: "Semantic airflow troubleshooting",
    question: "What could cause insufficient airflow through the dryer?",
    machineModel: "MDX-120",
    expectedFiles: ["mdx-120-manual.pdf"],
    expectedTerms: [],
  },
  {
    id: "T3",
    description: "MDX-120 model-specific retrieval",
    question: "What does GRE2 mean?",
    machineModel: "MDX-120",
    expectedFiles: ["mdx120_gre2_addendum.md"],
    expectedTerms: [],
  },
  {
    id: "T4",
    description: "MCU-075 model-specific retrieval",
    question: "What does GRE2 mean?",
    machineModel: "MCU-075",
    expectedFiles: ["mcu075_synthetic_manual.md"],
    expectedTerms: [],
  },
  {
    id: "T5",
    description: "Ambiguous model - retrieve both definitions",
    question: "What does GRE2 mean?",
    machineModel: undefined,
    expectedFiles: [
      "mdx120_gre2_addendum.md",
      "mcu075_synthetic_manual.md",
    ],
    expectedTerms: [],
  },
];

async function run() {
  let passed = 0;
  let failed = 0;

  for (const test of tests) {
    console.log("\n========================================");
    console.log(`${test.id}: ${test.description}`);
    console.log(`Question: ${test.question}`);
    console.log(`Model: ${test.machineModel ?? "Not specified"}`);
    console.log("----------------------------------------");

    try {
      const results = await searchTechnicalDocs(
        test.question,
        CUSTOMER_ID,
        test.machineModel,
        5
      );

      const combinedText = results
        .map((r) => `${r.documentName} ${r.sectionTitle} ${r.content}`)
        .join(" ")
        .toLowerCase();

      const missingFiles = test.expectedFiles.filter(
        (file) =>
          !results.some((r) =>
            r.documentName.toLowerCase().includes(file.toLowerCase())
          )
      );

      const missingTerms = test.expectedTerms.filter(
        (term) => !combinedText.includes(term.toLowerCase())
      );

      const modelLeakage =
        test.machineModel &&
        results.some((r) => {
          const text = `${r.documentName} ${r.sectionTitle}`.toLowerCase();

          if (test.machineModel === "MDX-120") {
            return text.includes("mcu075");
          }

          if (test.machineModel === "MCU-075") {
            return text.includes("mdx120");
          }

          return false;
        });

      const success =
        results.length > 0 &&
        missingFiles.length === 0 &&
        missingTerms.length === 0 &&
        !modelLeakage;

      results.forEach((result, index) => {
        console.log(`\nRank: ${index + 1}`);
        console.log(`Document: ${result.documentName}`);
        console.log(`Section: ${result.sectionTitle}`);
        console.log(`Score: ${result.retrievalScore.toFixed(4)}`);
      });

      if (missingFiles.length) {
        console.log("Missing expected files:", missingFiles);
      }

      if (missingTerms.length) {
        console.log("Missing expected terms:", missingTerms);
      }

      if (modelLeakage) {
        console.log("FAIL: Results contain another machine's documents.");
      }

      console.log(`\nRESULT: ${success ? "PASS" : "FAIL"}`);

      if (success) passed++;
      else failed++;
    } catch (error) {
      console.error("TEST ERROR:", error);
      failed++;
    }
  }

  console.log("\n========================================");
  console.log("EVALUATION SUMMARY");
  console.log(`Passed: ${passed}/${tests.length}`);
  console.log(`Failed: ${failed}/${tests.length}`);
  console.log(
    `Pass rate: ${((passed / tests.length) * 100).toFixed(1)}%`
  );
}

run().catch(console.error);
