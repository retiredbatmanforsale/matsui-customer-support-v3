
import fs from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import process from "node:process";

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
  error?: string;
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

const API_BASE_URL =
  process.env.API_BASE_URL || "http://localhost:3000";

const CUSTOMERS = {
  apex: "10000000-0000-4000-8000-000000000001",
  northstar: "10000000-0000-4000-8000-000000000002",
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsFact(answer: string, fact: string) {
  return normalize(answer).includes(normalize(fact));
}

function containsDate(answer: string, date: string) {
  const [year, month, day] = date.slice(0, 10).split("-");

  const numericDate = `${year} ${month} ${day}`;
  const numericDateSlash = `${day} ${month} ${year}`;

  const monthNames = [
    "January", "February", "March", "April",
    "May", "June", "July", "August",
    "September", "October", "November", "December",
  ];

  const monthName = monthNames[Number(month) - 1];

  const dateFormats = [
    `${monthName} ${Number(day)}, ${year}`,
    `${Number(day)} ${monthName} ${year}`,
    numericDate,
    numericDateSlash,
  ];

  return dateFormats.some((format) =>
    containsFact(answer, format)
  );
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
  const data = (await response.json()) as ChatResponse;

  if (!response.ok) {
    throw new Error(
      `API ${response.status}: ${JSON.stringify(data)}`
    );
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
) {
  const checks: {
    fact: string;
    passed: boolean;
  }[] = [];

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

    checks.push({
      fact: `Contract: ${contract.contract_number}`,
      passed: containsFact(answer, contract.contract_number),
    });

    checks.push({
      fact: `Status: ${contract.status}`,
      passed: containsFact(answer, contract.status),
    });

    checks.push({
      fact: `Expiry date: ${contract.end_date}`,
      passed: containsDate(answer, contract.end_date),
    });
  }

  if (testId === "OP-003") {
    for (const ticket of groundTruth.tickets) {
      checks.push({
        fact: `Ticket: ${ticket.title}`,
        passed: containsFact(answer, ticket.title),
      });

      checks.push({
        fact: `Status of ${ticket.title}: ${ticket.status}`,
        passed: containsFact(answer, ticket.status),
      });
    }
  }

  const passed = checks.filter((check) => check.passed).length;

  return {
    source: "PostgreSQL SQL ground truth",
    totalChecks: checks.length,
    passedChecks: passed,
    failedChecks: checks.length - passed,
    accuracy:
      checks.length === 0
        ? null
        : Math.round((passed / checks.length) * 100),
    checks,
  };
}

async function runTest(
  test: EvaluationTest,
  groundTruth: SqlGroundTruth
) {
  const customerId = CUSTOMERS[test.customer];
  const questions = test.turns ?? [test.question!];

  let conversationId: string | undefined;

  const responses: {
    question: string;
    answer: string;
    latencyMs: number;
  }[] = [];

  for (const question of questions) {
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

  const normalizedAnswer = normalize(combinedAnswer);

  const matchedFacts = test.expected_facts.filter((fact) =>
    normalizedAnswer.includes(normalize(fact))
  );

  const missingFacts = test.expected_facts.filter(
    (fact) => !matchedFacts.includes(fact)
  );

  const factCoverage =
    test.expected_facts.length === 0
      ? 0
      : Math.round(
          (matchedFacts.length / test.expected_facts.length) * 100
        );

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
    conversationId,
    responses,
    expectedFacts: test.expected_facts,
    matchedFacts,
    missingFacts,
    factCoverage,
    operationalEvaluation,
    requiresManualReview: true,
  };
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

  const results = [];

  console.log(`Running ${dataset.tests.length} evaluation tests...\n`);

  for (const test of dataset.tests) {
    console.log(`[${test.id}] ${test.category}`);

    try {
      const result = await runTest(test, groundTruth);

      results.push({
        ...result,
        executionStatus: "completed",
      });

      console.log(
        `  Keyword coverage: ${result.factCoverage}%`
      );

      if (result.operationalEvaluation) {
        console.log(
          `  SQL factual accuracy: ${result.operationalEvaluation.accuracy}%`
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

  const completed = results.filter(
    (result) => result.executionStatus === "completed"
  ).length;

  const operationalResults = results.filter(
    (result) =>
      result.executionStatus === "completed" &&
      "operationalEvaluation" in result &&
      result.operationalEvaluation !== null
  );

  const totalSqlChecks = operationalResults.reduce(
    (sum, result) =>
      sum + (result.operationalEvaluation?.totalChecks ?? 0),
    0
  );

  const passedSqlChecks = operationalResults.reduce(
    (sum, result) =>
      sum + (result.operationalEvaluation?.passedChecks ?? 0),
    0
  );

  const output = {
    datasetVersion: dataset.version,
    runAt: new Date().toISOString(),
    apiBaseUrl: API_BASE_URL,
    totalTests: dataset.tests.length,
    completedTests: completed,
    failedExecutions: dataset.tests.length - completed,
    sqlOperationalSummary: {
      evaluatedTests: operationalResults.length,
      totalChecks: totalSqlChecks,
      passedChecks: passedSqlChecks,
      failedChecks: totalSqlChecks - passedSqlChecks,
      accuracy:
        totalSqlChecks === 0
          ? null
          : Math.round(
              (passedSqlChecks / totalSqlChecks) * 100
            ),
    },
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
  console.log(`Completed: ${completed}/${dataset.tests.length}`);
  console.log(
    `SQL factual accuracy: ${output.sqlOperationalSummary.accuracy ?? "N/A"}%`
  );
  console.log(`Results saved: ${outputPath}`);
  console.log("--------------------------------");
}

main().catch((error) => {
  console.error("Evaluation runner failed:", error);
  process.exit(1);
});
