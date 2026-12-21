
import fs from "node:fs";
import path from "node:path";

import { pool } from "../database/db.js";
import { generateEmbedding } from "./embeddings.js";
import { chunkBySections } from "./chunker.js";

const HISTORICAL_DIR = path.join(process.cwd(), "data", "historical");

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
  // All historical documents use the same heading-aware chunker.
  // This preserves Markdown headings and dated event boundaries,
  // including in historical email threads.
  return chunkBySections(content, 1000, 200);
}

async function ingestHistoricalDocuments() {
  const selectedFiles = process.argv.slice(2);

  const documentsToIngest = selectedFiles.length
    ? DOCUMENTS.filter((doc) => selectedFiles.includes(doc.file))
    : DOCUMENTS;

  if (documentsToIngest.length === 0) {
    throw new Error("No matching documents selected for ingestion.");
  }

  for (const doc of documentsToIngest) {
    const filePath = path.join(HISTORICAL_DIR, doc.file);

    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing historical document: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, "utf-8");

    const chunks = prepareDocumentChunks(content);

    if (chunks.length === 0) {
      console.log(`Skipping empty document: ${doc.file}`);
      continue;
    }

    // Replace existing chunks for this document.
    await pool.query(
      `DELETE FROM document_chunks WHERE document_name = $1`,
      [doc.file]
    );

    console.log(
      `Ingesting ${doc.file}: ${chunks.length} chunks`
    );

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];

      const embedding = await generateEmbedding(
        chunk.content,
        "RETRIEVAL_DOCUMENT"
      );

      await pool.query(
        `INSERT INTO document_chunks
          (customer_id, document_name, document_type, machine_model,
           section_title, content, embedding, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8)`,
        [
          doc.customerId,
          doc.file,
          doc.documentType,
          doc.machineModel,
          chunk.sectionTitle,
          chunk.content,
          `[${embedding.join(",")}]`,
          JSON.stringify({
            chunkIndex: i,
            totalChunks: chunks.length,
            source: doc.file,
            chunkingMethod: "rule_based",
          }),
        ]
      );

      console.log(
        `  Inserted ${i + 1}/${chunks.length}: ${chunk.sectionTitle}`
      );
    }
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
