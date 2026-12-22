
import fs from "node:fs";
import path from "node:path";

import { pool } from "../database/db.js";
import { generateEmbedding } from "./embeddings.js";
import { chunkBySections } from "./chunker.js";
import { persistDocumentChunks } from "./persist-document.js";

const HISTORICAL_DIR = path.join(
  process.cwd(),
  "data",
  "historical"
);

const DOCUMENTS = [
  {
    file: "apex_mdx120_email_thread.md",
    customerId: "10000000-0000-4000-8000-000000000001",
    documentType: "historical_email",
    machineModel: "MDX-120",
  },
  {
    file: "northstar_mdx180_case.md",
    customerId: "10000000-0000-4000-8000-000000000002",
    documentType: "historical_case",
    machineModel: "MDX-180",
  },
  {
    file: "vertex_sg300_order_ambiguity.md",
    customerId: "10000000-0000-4000-8000-000000000003",
    documentType: "historical_order",
    machineModel: "SG-300",
  },
  {
    file: "synthetic_service_bulletin_SB-MTS-2026-014.md",
    customerId: null,
    documentType: "service_bulletin",
    machineModel: null,
  },
  {
    file: "mdx120_gre2_addendum.md",
    customerId: null,
    documentType: "technical_manual",
    machineModel: "MDX-120",
  },
  {
    file: "mcu075_synthetic_manual.md",
    customerId: null,
    documentType: "technical_manual",
    machineModel: "MCU-075",
  },
];

function prepareDocumentChunks(content: string) {
  return chunkBySections(content, 1000, 200);
}

async function ingestHistoricalDocuments() {
  const selectedFiles = process.argv.slice(2);

  const documentsToIngest = selectedFiles.length
    ? DOCUMENTS.filter((doc) =>
        selectedFiles.includes(doc.file)
      )
    : DOCUMENTS;

  if (documentsToIngest.length === 0) {
    throw new Error(
      "No matching documents selected for ingestion."
    );
  }

  for (const doc of documentsToIngest) {
    const filePath = path.join(HISTORICAL_DIR, doc.file);

    if (!fs.existsSync(filePath)) {
      throw new Error(
        `Missing historical document: ${filePath}`
      );
    }

    const content = fs.readFileSync(filePath, "utf-8");

    const chunks = prepareDocumentChunks(content);

    if (chunks.length === 0) {
      console.log(`Skipping empty document: ${doc.file}`);
      continue;
    }

    console.log(
      `Ingesting ${doc.file}: ${chunks.length} chunks`
    );

    // Generate all embeddings before changing the database.
    const embeddings: number[][] = [];

    for (let i = 0; i < chunks.length; i++) {
      const embedding = await generateEmbedding(
        chunks[i].content,
        "RETRIEVAL_DOCUMENT"
      );

      embeddings.push(embedding);

      console.log(
        `Prepared embedding ${i + 1}/${chunks.length}`
      );
    }

    // Atomically replace only this document's matching scope.
    const inserted = await persistDocumentChunks({
      documentName: doc.file,
      customerId: doc.customerId,
      documentType: doc.documentType,
      machineModel: doc.machineModel,
      chunks,
      embeddings,
      chunkingMethod: "rule_based",
    });

    console.log(
      `Successfully replaced ${doc.file}: ${inserted} chunks`
    );
  }

  console.log("Historical ingestion completed.");
}

ingestHistoricalDocuments()
  .catch((error) => {
    console.error("Historical ingestion failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
