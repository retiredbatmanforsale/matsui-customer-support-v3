
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";

interface EvaluationTest {
  id: string;
  category: string;
  customer: "apex" | "northstar";
  question?: string;
  turns?: string[];
  answerable: boolean;
  expected_facts: string[];
}

interface EvaluationDataset {
  version: string;
  tests: EvaluationTest[];
}

interface ChatResponse {
  conversationId: string;
  answer: string;
}

interface Machine {
  serial_number: string;
  model: string;
  status: string;
}

interface Contract {
  contract_number: string;
  status: string;
  end_date: string;
}

interface Ticket {
  id: string;
  title: string;
  status: string;
  machine_serial: string | null;
}

interface SqlGroundTruth {
  customer: string;
  machines: Machine[];
  contracts: Contract[];
  tickets: Ticket[];
}

interface OperationalCheck {
  fact: string;
  passed: boolean;
}

interface OperationalEvaluation {
  source: string;
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  accuracy: number | null;
  checks: OperationalCheck[];
}

interface CompletedResult {
  id: string;
  category: string;
  customer: string;
  answerable: boolean;
  conversationId: string;
  responses: {
    question: string;
    answer: string;
    latencyMs: number;
  }[];
  expectedFacts: string[];
  matchedFacts: string[];
  missingFacts: string[];
  factCoverage: number;
  operationalEvaluation: OperationalEvaluation | null;
  requiresManualReview: boolean;
  executionStatus: "completed";
}

interface FailedResult {
  id: string;
  category: string;
  executionStatus: "error";
  error: string;
}

type EvaluationResult = CompletedResult | FailedResult;

const API_BASE_URL =
  process.env.API_BASE_URL || "http://localhost:3000";

const CUSTOMERS = {
  apex: "10000000-0000-4000-8000-000000000001",
  northstar: "10000000-0000-4000-8000-000000000002",
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsFact(answer: string, fact: string): boolean {
  return normalize(answer).includes(normalize(fact));
}

function containsDate(answer: string, date: string): boolean {
  const [year, month, day] = date.slice(0, 10).split("-");

  const monthNames = [
    "January", "February", "March", "April",
    "May", "June", "July", "August",
    "September", "October", "November", "December",
  ];

  const monthName = monthNames[Number(month) - 1];

  const formats = [
    `${monthName} ${Number(day)}, ${year}`,
    `${Number(day)} ${monthName} ${year}`,
    `${year} ${month} ${day}`,
    `${day} ${month} ${year}`,
  ];

  return formats.some((format) => containsFact(answer, format));
}

async function askAgent(
  customerId: string,
  message: string,
  conversationId?: string
) {
  const start = performance.now();

  const response = await fetch(`${API_BASE_URL}/api/agent/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-customer-id": customerId,
    },
    body: JSON.stringify({
      message,
      ...(conversationId ? { conversationId } : {}),
    }),
  });

  const latencyMs = Math.round(performance.now() - start);

  const data = await response.json() as ChatResponse;

  if (!response.ok) {
    throw new Error(
      `API ${response.status}: ${JSON.stringify(data)}`
    );
  }

  if (!data.conversationId || typeof data.answer !== "string") {
    throw new Error("Invalid agent response structure.");
  }

  return {
    conversationId: data.conversationId,
    answer: data.answer,
    latencyMs,
  };
}

function evaluateOperationalAnswer(
  testId: string,
  answer: string,
  groundTruth: SqlGroundTruth
): OperationalEvaluation {
  const checks: OperationalCheck[] = [];

  if (testId === "OP-001") {
    for (const machine of groundTruth.machines) {
      checks.push({
        fact: `Machine serial: ${machine.serial_number}`,
        passed: containsFact(answer, machine.serial_number),
      });
    }
  }

  if (testId === "OP-002") {
    const contract = groundTruth.contracts.find(
      (item) => item.contract_number === "APX-AMC-25001"
    );

    if (!contract) {
      throw new Error(
        "APX-AMC-25001 was not found in SQL ground truth."
      );
    }

    checks.push(
      {
        fact: `Contract: ${contract.contract_number}`,
        passed: containsFact(answer, contract.contract_number),
      },
      {
        fact: `Status: ${contract.status}`,
        passed: containsFact(answer, contract.status),
      },
      {
        fact: `Expiry date: ${contract.end_date}`,
        passed: containsDate(answer, contract.end_date),
      }
    );
  }

  if (testId === "OP-003") {
    for (const ticket of groundTruth.tickets) {
      checks.push(
        {
          fact: `Ticket: ${ticket.title}`,
          passed: containsFact(answer, ticket.title),
        },
        {
          fact: `Status of ${ticket.title}: ${ticket.status}`,
          passed: containsFact(answer, ticket.status),
        }
      );
    }
  }

  const passedChecks = checks.filter((check) => check.passed).length;

  return {
    source: "PostgreSQL SQL ground truth",
    totalChecks: checks.length,
    passedChecks,
    failedChecks: checks.length - passedChecks,
    accuracy: checks.length
      ? Math.round((passedChecks / checks.length) * 100)
      : null,
    checks,
  };
}

async function runTest(
  test: EvaluationTest,
  groundTruth: SqlGroundTruth
): Promise<CompletedResult> {
  const customerId = CUSTOMERS[test.customer];
  const questions = test.turns ?? [test.question!];

  let conversationId: string | undefined;

  const responses: CompletedResult["responses"] = [];

  for (const question of questions) {
    if (!question) {
      throw new Error(`Test ${test.id} contains an empty question.`);
    }

    const result = await askAgent(
      customerId,
      question,
      conversationId
    );

    conversationId = result.conversationId;

    responses.push({
      question,
      answer: result.answer,
      latencyMs: result.latencyMs,
    });
  }

  const combinedAnswer = responses
    .map((response) => response.answer)
    .join(" ");

  const matchedFacts = test.expected_facts.filter((fact) =>
    containsFact(combinedAnswer, fact)
  );

  const missingFacts = test.expected_facts.filter(
    (fact) => !matchedFacts.includes(fact)
  );

  const factCoverage = test.expected_facts.length
    ? Math.round(
        (matchedFacts.length / test.expected_facts.length) * 100
      )
    : 0;

  const operationalEvaluation =
    test.customer === "apex" &&
    ["OP-001", "OP-002", "OP-003"].includes(test.id)
      ? evaluateOperationalAnswer(
          test.id,
          combinedAnswer,
          groundTruth
        )
      : null;

  return {
    id: test.id,
    category: test.category,
    customer: test.customer,
    answerable: test.answerable,
    conversationId: conversationId!,
    responses,
    expectedFacts: test.expected_facts,
    matchedFacts,
    missingFacts,
    factCoverage,
    operationalEvaluation,
    requiresManualReview: true,
    executionStatus: "completed",
  };
}

function percentile(values: number[], percentileValue: number): number | null {
  if (!values.length) return null;

  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.ceil(percentileValue * sorted.length) - 1;

  return sorted[Math.max(0, index)];
}

async function main() {
  const datasetPath = path.resolve(
    "data/evaluation/evaluation-dataset.json"
  );

  const groundTruthPath = path.resolve(
    "data/evaluation/results/sql-ground-truth.json"
  );

  const dataset = JSON.parse(
    await fs.readFile(datasetPath, "utf-8")
  ) as EvaluationDataset;

  const groundTruth = JSON.parse(
    await fs.readFile(groundTruthPath, "utf-8")
  ) as SqlGroundTruth;

  if (groundTruth.customer !== "apex") {
    throw new Error("Expected Apex SQL ground truth.");
  }

  const results: EvaluationResult[] = [];

  console.log(`Running ${dataset.tests.length} evaluation tests...\n`);

  for (const test of dataset.tests) {
    console.log(`[${test.id}] ${test.category}`);

    try {
      const result = await runTest(test, groundTruth);

      results.push(result);

      console.log(`  Fact coverage: ${result.factCoverage}%`);

      if (result.operationalEvaluation) {
        console.log(
          `  SQL factual accuracy: ${result.operationalEvaluation.accuracy ?? "N/A"}%`
        );

        console.log(
          `  SQL checks: ${result.operationalEvaluation.passedChecks}/${result.operationalEvaluation.totalChecks}`
        );
      }

      for (const response of result.responses) {
        console.log(`  Latency: ${response.latencyMs} ms`);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);

      results.push({
        id: test.id,
        category: test.category,
        executionStatus: "error",
        error: message,
      });

      console.error(`  ERROR: ${message}`);
    }

    console.log("");
  }

  const completedResults = results.filter(
    (result): result is CompletedResult =>
      result.executionStatus === "completed"
  );

  const allLatencies = completedResults.flatMap((result) =>
    result.responses.map((response) => response.latencyMs)
  );

  const allAnswers = completedResults.flatMap((result) =>
    result.responses.map((response) => response.answer)
  );

  const operationalResults = completedResults.filter(
    (result) => result.operationalEvaluation !== null
  );

  let totalSqlChecks = 0;
  let passedSqlChecks = 0;

  for (const result of operationalResults) {
    const evaluation = result.operationalEvaluation!;

    totalSqlChecks += evaluation.totalChecks;
    passedSqlChecks += evaluation.passedChecks;
  }

  const answerableTests = completedResults.filter(
    (result) => result.answerable
  ).length;

  const unanswerableTests = completedResults.filter(
    (result) => !result.answerable
  ).length;

  const totalExpectedFacts = completedResults.reduce(
    (sum, result) => sum + result.expectedFacts.length,
    0
  );

  const totalMatchedFacts = completedResults.reduce(
    (sum, result) => sum + result.matchedFacts.length,
    0
  );

  const totalLatency = allLatencies.reduce(
    (sum, latency) => sum + latency,
    0
  );

  const output = {
    datasetVersion: dataset.version,
    runAt: new Date().toISOString(),
    apiBaseUrl: API_BASE_URL,

    executionSummary: {
      totalTests: dataset.tests.length,
      completedTests: completedResults.length,
      failedExecutions: results.length - completedResults.length,
      answerableTests,
      unanswerableTests,
    },

    answerQuality: {
      expectedFacts: totalExpectedFacts,
      matchedFacts: totalMatchedFacts,
      missingFacts: totalExpectedFacts - totalMatchedFacts,
      factCoverage: totalExpectedFacts
        ? Math.round(
            (totalMatchedFacts / totalExpectedFacts) * 100
          )
        : null,
      requiresManualReview: true,
    },

    sqlOperationalSummary: {
      evaluatedTests: operationalResults.length,
      totalChecks: totalSqlChecks,
      passedChecks: passedSqlChecks,
      failedChecks: totalSqlChecks - passedSqlChecks,
      accuracy: totalSqlChecks
        ? Math.round((passedSqlChecks / totalSqlChecks) * 100)
        : null,
    },

    latency: {
      measuredResponses: allLatencies.length,
      averageMs: allLatencies.length
        ? Math.round(totalLatency / allLatencies.length)
        : null,
      p50Ms: percentile(allLatencies, 0.50),
      p95Ms: percentile(allLatencies, 0.95),
      minMs: allLatencies.length
        ? Math.min(...allLatencies)
        : null,
      maxMs: allLatencies.length
        ? Math.max(...allLatencies)
        : null,
    },

    metricsNotAutomaticallyMeasured: [
      "Recall@K",
      "Citation accuracy",
      "Groundedness",
      "Hallucination rate",
      "Cost per conversation",
      "Human-reviewed unanswerable question correctness",
    ],

    results,
  };

  const outputDirectory = path.resolve(
    "data/evaluation/results"
  );

  await fs.mkdir(outputDirectory, { recursive: true });

  const outputPath = path.join(
    outputDirectory,
    `evaluation-${Date.now()}.json`
  );

  await fs.writeFile(
    outputPath,
    JSON.stringify(output, null, 2),
    "utf-8"
  );

  console.log("--------------------------------");
  console.log("Evaluation execution complete");
  console.log(
    `Completed: ${completedResults.length}/${dataset.tests.length}`
  );
  console.log(
    `Fact coverage: ${output.answerQuality.factCoverage ?? "N/A"}%`
  );
  console.log(
    `SQL factual accuracy: ${output.sqlOperationalSummary.accuracy ?? "N/A"}%`
  );
  console.log(
    `Average latency: ${output.latency.averageMs ?? "N/A"} ms`
  );
  console.log(
    `p50 latency: ${output.latency.p50Ms ?? "N/A"} ms`
  );
  console.log(
    `p95 latency: ${output.latency.p95Ms ?? "N/A"} ms`
  );
  console.log(`Results saved: ${outputPath}`);
  console.log("--------------------------------");
}

main().catch((error) => {
  console.error("Evaluation runner failed:", error);
  process.exit(1);
});
