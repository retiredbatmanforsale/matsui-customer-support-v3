
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { GoogleGenAI } from "@google/genai";

import { pool } from "../database/db.js";
import {
  chunkText,
  chunkBySections,
  type DocumentChunk,
} from "./chunker.js";
import { generateEmbedding } from "./embeddings.js";

const require = createRequire(import.meta.url);

const pdfParse = require("pdf-parse") as (
  buffer: Buffer
) => Promise<{ text: string }>;

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.VERTEX_AI_PROJECT!,
  location: process.env.VERTEX_AI_LOCATION!,
});

function normalizePdfText(text: string): string {
  return text
    .replace(/\r/g, "\n")
    .replace(/([a-z0-9])([A-Z][a-z])/g, "$1 $2")
    .replace(/([A-Z0-9])([A-Z][a-z])/g, "$1 $2")
    .replace(/\|/g, " | ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Decide whether the document has enough recognizable structure.
function needsAiStructuring(
  text: string,
  chunks: DocumentChunk[]
): boolean {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const headingCount = lines.filter((line) =>
    /^(section|chapter)\s+\d+|\d+(\.\d+)*\s+[A-Z]|^(error codes|troubleshooting|maintenance|safety|specifications|installation|operation|warranty)$/i.test(
      line
    )
  ).length;

  const veryLongLines = lines.filter(
    (line) => line.length > 500
  ).length;

  // Use AI only for sufficiently long documents with poor structure.
  return (
    text.length > 1500 &&
    (
      (headingCount === 0 && chunks.length <= 2) ||
      (veryLongLines >= 3 && headingCount === 0)
    )
  );
}

function normalizeForValidation(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Gemini must return exact source excerpts, not rewritten content.
async function structureWithGemini(
  text: string
): Promise<DocumentChunk[]> {
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";

  const normalizedSource = normalizeForValidation(text);

  const response = await ai.models.generateContent({
    model,
    contents: `
You are a document-structure extraction system.

Organize the supplied technical document into meaningful sections and chunks.

Rules:
1. Identify section headings where possible.
2. Keep error codes with their explanations.
3. Keep troubleshooting instructions with the relevant issue.
4. Keep related paragraphs together.
5. Split large sections into chunks of approximately 1000 characters.
6. Preserve the original source wording EXACTLY.
7. Do not summarize, paraphrase, correct, or invent information.
8. Every chunk's content must be a contiguous excerpt from the supplied text.
9. Do not omit meaningful source content.
10. Return valid JSON only.

Required JSON format:
{
  "chunks": [
    {
      "sectionTitle": "Error Codes",
      "content": "Exact text copied from the source"
    }
  ]
}

DOCUMENT:
${normalizedSource}
`,
    config: {
      responseMimeType: "application/json",
    },
  });

  const responseText = response.text;

  if (!responseText) {
    throw new Error("Gemini returned an empty structuring response");
  }

  const parsed = JSON.parse(responseText) as {
    chunks?: {
      sectionTitle?: string;
      content?: string;
    }[];
  };

  if (!Array.isArray(parsed.chunks) || parsed.chunks.length === 0) {
    throw new Error("Gemini returned an invalid chunk structure");
  }

  const validated: DocumentChunk[] = [];
  let cursor = 0;

  for (const chunk of parsed.chunks) {
    if (
      typeof chunk.content !== "string" ||
      typeof chunk.sectionTitle !== "string" ||
      !chunk.content.trim()
    ) {
      throw new Error("Gemini returned an invalid chunk");
    }

    const content = normalizeForValidation(chunk.content);
    const position = normalizedSource.indexOf(content, cursor);

    if (position === -1) {
      throw new Error(
        "Gemini changed or reordered source text. Rejecting AI chunks."
      );
    }

    validated.push({
      sectionTitle: chunk.sectionTitle.trim(),
      content,
    });

    cursor = position + content.length;
  }

  // Reject AI output if it omitted too much of the source.
  const coveredCharacters = validated.reduce(
    (total, chunk) => total + chunk.content.length,
    0
  );

  if (coveredCharacters < normalizedSource.length * 0.85) {
    throw new Error(
      "Gemini omitted too much source content. Rejecting AI chunks."
    );
  }

  return validated;
}

export async function ingestPdf(
  filePath: string,
  customerId: string | null = null,
  machineModel: string | null = null
) {
  const buffer = await fs.readFile(filePath);
  const parsed = await pdfParse(buffer);

  if (!parsed.text.trim()) {
    throw new Error(`No text extracted from ${filePath}`);
  }

  const documentName = path.basename(filePath);
  const normalizedText = normalizePdfText(parsed.text);

  // First attempt: deterministic structure-aware chunking.
  let chunks = chunkBySections(normalizedText);

  let usedGemini = false;

  // Only use Gemini when deterministic parsing is insufficient.
  if (needsAiStructuring(normalizedText, chunks)) {
    console.log(
      `Document structure is unclear. Trying Gemini: ${documentName}`
    );

    try {
      chunks = await structureWithGemini(normalizedText);
      usedGemini = true;

      console.log("Gemini successfully structured the document.");
    } catch (error) {
      console.error(
        "Gemini structuring failed. Using ordinary chunking:",
        error
      );

      chunks = chunkText(normalizedText).map((content) => ({
        sectionTitle: "General",
        content,
      }));
    }
  }

  if (chunks.length === 0) {
    chunks = chunkText(normalizedText).map((content) => ({
      sectionTitle: "General",
      content,
    }));
  }

  console.log(
    `Prepared ${chunks.length} chunks from ${documentName}`
  );

  // Make ingestion repeatable without creating duplicate chunks.
  await pool.query(
    "DELETE FROM document_chunks WHERE document_name = $1",
    [documentName]
  );

  let inserted = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];

    const embedding = await generateEmbedding(
      chunk.content,
      "RETRIEVAL_DOCUMENT"
    );

    await pool.query(
      `INSERT INTO document_chunks (
        customer_id,
        document_name,
        document_type,
        machine_model,
        section_title,
        content,
        embedding,
        metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8::jsonb)`,
      [
        customerId,
        documentName,
        "technical_manual",
        machineModel,
        chunk.sectionTitle,
        chunk.content,
        `[${embedding.join(",")}]`,
        JSON.stringify({
          chunkIndex: i,
          totalChunks: chunks.length,
          source: documentName,
          chunkingMethod: usedGemini
            ? "gemini_assisted"
            : "rule_based",
        }),
      ]
    );

    inserted++;

    console.log(
      `Inserted chunk ${inserted}/${chunks.length}`
    );
  }

  return {
    documentName,
    inserted,
    chunkingMethod: usedGemini
      ? "gemini_assisted"
      : "rule_based",
  };
}

async function main() {
  const directory = path.resolve("data/raw/manuals");
  const files = await fs.readdir(directory);

  const pdfFiles = files.filter((file) =>
    file.toLowerCase().endsWith(".pdf")
  );

  if (pdfFiles.length === 0) {
    console.log("No PDFs found in data/raw/manuals");
    return;
  }

  for (const file of pdfFiles) {
    const machineModel = file.toLowerCase().includes("mdx-120")
      ? "MDX-120"
      : null;

    await ingestPdf(
      path.join(directory, file),
      null,
      machineModel
    );
  }

  console.log("PDF ingestion completed");
}

main()
  .catch(console.error)
  .finally(() => pool.end());
