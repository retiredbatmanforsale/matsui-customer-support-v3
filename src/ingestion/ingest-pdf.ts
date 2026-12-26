
// import fs from "node:fs/promises";
// import path from "node:path";
// import { createRequire } from "node:module";
// import { GoogleGenAI } from "@google/genai";

// import { pool } from "../database/db.js";
// import {
//   chunkText,
//   chunkBySections,
//   type DocumentChunk,
// } from "./chunker.js";
// import { generateEmbedding } from "./embeddings.js";
// import { persistDocumentChunks } from "./persist-document.js";

// const require = createRequire(import.meta.url);

// const pdfParse = require("pdf-parse") as (
//   buffer: Buffer
// ) => Promise<{ text: string }>;

// const ai = new GoogleGenAI({
//   vertexai: true,
//   project: process.env.VERTEX_AI_PROJECT!,
//   location: process.env.VERTEX_AI_LOCATION!,
// });

// function normalizePdfText(text: string): string {
//   return text
//     .replace(/\r/g, "\n")
//     .replace(/([a-z0-9])([A-Z][a-z])/g, "$1 $2")
//     .replace(/([A-Z0-9])([A-Z][a-z])/g, "$1 $2")
//     .replace(/\|/g, " | ")
//     .replace(/[ \t]+/g, " ")
//     .replace(/\n[ \t]+/g, "\n")
//     .replace(/\n{3,}/g, "\n\n")
//     .trim();
// }

// function needsAiStructuring(
//   text: string,
//   chunks: DocumentChunk[]
// ): boolean {
//   const lines = text
//     .split("\n")
//     .map((line) => line.trim())
//     .filter(Boolean);

//   const headingCount = lines.filter((line) =>
//     /^(section|chapter)\s+\d+|\d+(\.\d+)*\s+[A-Z]|^(error codes|troubleshooting|maintenance|safety|specifications|installation|operation|warranty)$/i.test(
//       line
//     )
//   ).length;

//   const veryLongLines = lines.filter(
//     (line) => line.length > 500
//   ).length;

//   return (
//     text.length > 1500 &&
//     (
//       (headingCount === 0 && chunks.length <= 2) ||
//       (veryLongLines >= 3 && headingCount === 0)
//     )
//   );
// }

// function normalizeForValidation(text: string): string {
//   return text.replace(/\s+/g, " ").trim();
// }

// async function structureWithGemini(
//   text: string
// ): Promise<DocumentChunk[]> {
//   const model = process.env.GEMINI_MODEL || "gemini-3.5-flash";

//   const normalizedSource = normalizeForValidation(text);

//   const response = await ai.models.generateContent({
//     model,
//     contents: `
// You are a document-structure extraction system.

// Organize the supplied technical document into meaningful sections and chunks.

// Rules:
// 1. Identify section headings where possible.
// 2. Keep error codes with their explanations.
// 3. Keep troubleshooting instructions with the relevant issue.
// 4. Keep related paragraphs together.
// 5. Split large sections into chunks of approximately 1000 characters.
// 6. Preserve the original source wording EXACTLY.
// 7. Do not summarize, paraphrase, correct, or invent information.
// 8. Every chunk's content must be a contiguous excerpt from the supplied text.
// 9. Do not omit meaningful source content.
// 10. Return valid JSON only.

// Required JSON format:
// {
//   "chunks": [
//     {
//       "sectionTitle": "Error Codes",
//       "content": "Exact text copied from the source"
//     }
//   ]
// }

// DOCUMENT:
// ${normalizedSource}
// `,
//     config: {
//       responseMimeType: "application/json",
//     },
//   });

//   const responseText = response.text;

//   if (!responseText) {
//     throw new Error("Gemini returned an empty structuring response");
//   }

//   const parsed = JSON.parse(responseText) as {
//     chunks?: {
//       sectionTitle?: string;
//       content?: string;
//     }[];
//   };

//   if (!Array.isArray(parsed.chunks) || parsed.chunks.length === 0) {
//     throw new Error("Gemini returned an invalid chunk structure");
//   }

//   const validated: DocumentChunk[] = [];
//   let cursor = 0;

//   for (const chunk of parsed.chunks) {
//     if (
//       typeof chunk.content !== "string" ||
//       typeof chunk.sectionTitle !== "string" ||
//       !chunk.content.trim()
//     ) {
//       throw new Error("Gemini returned an invalid chunk");
//     }

//     const content = normalizeForValidation(chunk.content);
//     const position = normalizedSource.indexOf(content, cursor);

//     if (position === -1) {
//       throw new Error(
//         "Gemini changed or reordered source text. Rejecting AI chunks."
//       );
//     }

//     validated.push({
//       sectionTitle: chunk.sectionTitle.trim(),
//       content,
//     });

//     cursor = position + content.length;
//   }

//   const coveredCharacters = validated.reduce(
//     (total, chunk) => total + chunk.content.length,
//     0
//   );

//   if (coveredCharacters < normalizedSource.length * 0.85) {
//     throw new Error(
//       "Gemini omitted too much source content. Rejecting AI chunks."
//     );
//   }

//   return validated;
// }

// export async function ingestPdf(
//   filePath: string,
//   customerId: string | null = null,
//   machineModel: string | null = null
// ) {
//   const buffer = await fs.readFile(filePath);
//   const parsed = await pdfParse(buffer);

//   if (!parsed.text.trim()) {
//     throw new Error(`No text extracted from ${filePath}`);
//   }

//   const documentName = path.basename(filePath);
//   const normalizedText = normalizePdfText(parsed.text);

//   let chunks = chunkBySections(normalizedText);
//   let usedGemini = false;

//   if (needsAiStructuring(normalizedText, chunks)) {
//     console.log(
//       `Document structure is unclear. Trying Gemini: ${documentName}`
//     );

//     try {
//       chunks = await structureWithGemini(normalizedText);
//       usedGemini = true;

//       console.log("Gemini successfully structured the document.");
//     } catch (error) {
//       console.error(
//         "Gemini structuring failed. Using ordinary chunking:",
//         error
//       );

//       chunks = chunkText(normalizedText).map((content) => ({
//         sectionTitle: "General",
//         content,
//       }));
//     }
//   }

//   if (chunks.length === 0) {
//     chunks = chunkText(normalizedText).map((content) => ({
//       sectionTitle: "General",
//       content,
//     }));
//   }

//   console.log(
//     `Prepared ${chunks.length} chunks from ${documentName}`
//   );

//   // Generate every embedding before modifying existing database records.
//   const embeddings: number[][] = [];

//   for (let i = 0; i < chunks.length; i++) {
//     const embedding = await generateEmbedding(
//       chunks[i].content,
//       "RETRIEVAL_DOCUMENT"
//     );

//     embeddings.push(embedding);

//     console.log(
//       `Prepared embedding ${i + 1}/${chunks.length}`
//     );
//   }

//   // Replace existing document chunks atomically.
//   const inserted = await persistDocumentChunks({
//     documentName,
//     customerId,
//     documentType: "technical_manual",
//     machineModel,
//     chunks,
//     embeddings,
//     chunkingMethod: usedGemini
//       ? "gemini_assisted"
//       : "rule_based",
//   });

//   console.log(
//     `Successfully replaced ${documentName}: ${inserted} chunks`
//   );

//   return {
//     documentName,
//     inserted,
//     chunkingMethod: usedGemini
//       ? "gemini_assisted"
//       : "rule_based",
//   };
// }

// async function main() {
//   const directory = path.resolve("data/raw/manuals");
//   const files = await fs.readdir(directory);

//   const pdfFiles = files.filter((file) =>
//     file.toLowerCase().endsWith(".pdf")
//   );

//   if (pdfFiles.length === 0) {
//     console.log("No PDFs found in data/raw/manuals");
//     return;
//   }

//   for (const file of pdfFiles) {
//     const machineModel = file.toLowerCase().includes("mdx-120")
//       ? "MDX-120"
//       : null;

//     await ingestPdf(
//       path.join(directory, file),
//       null,
//       machineModel
//     );
//   }

//   console.log("PDF ingestion completed");
// }

// main()
//   .catch((error) => {
//     console.error("PDF ingestion failed:", error);
//     process.exitCode = 1;
//   })
//   .finally(async () => {
//     await pool.end();
//   });
import "dotenv/config";

import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { pool } from "../database/db.js";
import { generateEmbedding, getEmbeddingConfiguration } from "./embeddings.js";
import { chunkBySections, type DocumentChunk } from "./chunker.js";
import { persistDocumentChunks } from "./persist-document.js";

const require = createRequire(import.meta.url);
const pdfModule = require("pdf-parse") as {
  PDFParse?: new (options: { data: Uint8Array }) => {
    getText: (options?: Record<string, unknown>) => Promise<{
      text?: string;
      pages?: Array<{ text?: string; num?: number; pageNumber?: number }>;
    }>;
    getTable?: () => Promise<{
      pages?: Array<{ tables?: unknown[][][] }>;
    }>;
    destroy: () => Promise<void>;
  };
} | ((buffer: Buffer, options?: { pagerender?: (page: any) => Promise<string> }) => Promise<{ text: string; numpages: number }>);

export interface ExtractedPdfPage {
  pageNumber: number | null;
  text: string;
  tables: string[][][];
}

export interface ExtractedPdfDocument {
  pages: ExtractedPdfPage[];
  pageCount: number | null;
  parserVersion: string;
  warnings: string[];
}

function normalizePdfText(text: string): string {
  return text
    .replace(/\r/g, "\n")
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function normalizeTable(table: unknown[][]): string[][] {
  return table.map((row) => row.map((cell) => String(cell ?? "").trim()));
}

function tableToMarkdown(table: string[][]): string {
  if (!table.length) return "";
  const width = Math.max(...table.map((row) => row.length));
  const padded = table.map((row) => [...row, ...Array(Math.max(0, width - row.length)).fill("")]);
  const lines = padded.map((row) => `| ${row.join(" | ")} |`);
  if (padded.length > 1) {
    const separator = `| ${Array(width).fill("---").join(" | ")} |`;
    lines.splice(1, 0, separator);
  }
  return lines.join("\n");
}

async function parseWithPdfParseV2(buffer: Buffer): Promise<ExtractedPdfDocument> {
  if (!pdfModule || typeof pdfModule !== "object" || typeof pdfModule.PDFParse !== "function") {
    throw new Error("pdf-parse v2 API is not available.");
  }

  const parser = new pdfModule.PDFParse({ data: new Uint8Array(buffer) });
  const warnings: string[] = [];
  try {
    const textResult = await parser.getText({ lineEnforce: true });
    let tableResult: { pages?: Array<{ tables?: unknown[][][] }> } | null = null;
    if (typeof parser.getTable === "function") {
      try {
        tableResult = await parser.getTable();
      } catch (error) {
        warnings.push(`Table extraction failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    } else {
      warnings.push("Installed pdf-parse does not expose getTable(); table extraction was unavailable.");
    }

    const rawPages = Array.isArray(textResult.pages) ? textResult.pages : [];
    const pages: ExtractedPdfPage[] = rawPages.map((page, index) => {
      const tables = (tableResult?.pages?.[index]?.tables ?? []).map((table) => normalizeTable(table));
      let text = normalizePdfText(page.text ?? "");
      const tableMarkdown = tables.map(tableToMarkdown).filter(Boolean);
      for (const markdown of tableMarkdown) {
        const marker = markdown.split("\n")[0].replace(/[|]/g, "").trim();
        if (marker && !text.toLowerCase().includes(marker.toLowerCase())) {
          text = [text, markdown].filter(Boolean).join("\n\n");
        }
      }
      return {
        pageNumber: page.pageNumber ?? page.num ?? index + 1,
        text,
        tables,
      };
    });

    if (pages.length === 0 && textResult.text?.trim()) {
      warnings.push("Parser returned combined text but no page-level records; page numbers are unavailable.");
      pages.push({ pageNumber: null, text: normalizePdfText(textResult.text), tables: [] });
    }

    return {
      pages: pages.filter((page) => page.text.trim() || page.tables.length > 0),
      pageCount: rawPages.length || null,
      parserVersion: "pdf-parse-v2",
      warnings,
    };
  } finally {
    await parser.destroy();
  }
}

async function parseWithPdfParseV1(buffer: Buffer): Promise<ExtractedPdfDocument> {
  if (typeof pdfModule !== "function") throw new Error("Installed pdf-parse parser API is unsupported.");
  const pages: ExtractedPdfPage[] = [];
  const parsed = await pdfModule(buffer, {
    pagerender: async (page: any) => {
      const pageNumber = pages.length + 1;
      const textContent = await page.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      let lastY: number | undefined;
      let output = "";
      for (const item of textContent.items ?? []) {
        const currentY = item.transform?.[5];
        if (lastY !== undefined && currentY !== lastY) output += "\n";
        else if (output && !output.endsWith(" ") && !output.endsWith("\n")) output += " ";
        output += item.str ?? "";
        lastY = currentY;
      }
      const text = normalizePdfText(output);
      pages.push({ pageNumber, text, tables: [] });
      return text;
    },
  });

  return {
    pages,
    pageCount: parsed.numpages,
    parserVersion: "pdf-parse-v1-legacy",
    warnings: ["Legacy pdf-parse v1 does not expose structured table extraction."],
  };
}

export async function extractPdfDocument(filePath: string): Promise<ExtractedPdfDocument> {
  const buffer = await fs.readFile(filePath);
  const moduleIsV2 = typeof pdfModule === "object" && typeof pdfModule.PDFParse === "function";
  try {
    const result = moduleIsV2
      ? await parseWithPdfParseV2(buffer)
      : await parseWithPdfParseV1(buffer);
    if (!result.pages.length || !result.pages.some((page) => page.text.trim() || page.tables.length)) {
      throw new Error(`No extractable text or tables were found in ${filePath}. Scanned/image-only PDFs require OCR or manual review.`);
    }
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!moduleIsV2) {
      throw new Error(
        `PDF parsing failed with the installed legacy pdf-parse package: ${message}. ` +
        "Upgrade to pdf-parse 2.4.5 and rerun the parser fixtures.",
      );
    }
    throw error;
  }
}

export async function preparePdfChunks(
  filePath: string,
  sourceId: string,
  documentType = "technical_manual",
): Promise<{ extracted: ExtractedPdfDocument; chunks: DocumentChunk[] }> {
  const extracted = await extractPdfDocument(filePath);
  const chunks: DocumentChunk[] = [];
  for (const page of extracted.pages) {
    const pageChunks = chunkBySections(page.text, {
      maxTokens: 400,
      overlapTokens: 50,
      sourceId,
      documentType,
      pageNumber: page.pageNumber,
    });
    chunks.push(...pageChunks);
  }
  return { extracted, chunks };
}

export async function ingestPdf(
  filePath: string,
  input: {
    sourceId: string;
    customerId?: string | null;
    documentType?: string;
    machineModel?: string | null;
    sourceMetadata?: Record<string, unknown>;
    persist?: boolean;
  },
) {
  const { extracted, chunks } = await preparePdfChunks(
    filePath,
    input.sourceId,
    input.documentType ?? "technical_manual",
  );
  if (!chunks.length) throw new Error(`No chunks generated from ${filePath}`);

  if (!input.persist) {
    return {
      sourceId: input.sourceId,
      documentName: path.basename(filePath),
      pageCount: extracted.pageCount,
      chunkCount: chunks.length,
      parserVersion: extracted.parserVersion,
      warnings: extracted.warnings,
      persisted: false,
    };
  }

  const configuration = getEmbeddingConfiguration();
  const embeddings: number[][] = [];
  for (const chunk of chunks) embeddings.push(await generateEmbedding(chunk.content, "RETRIEVAL_DOCUMENT"));

  const inserted = await persistDocumentChunks({
    documentName: path.basename(filePath),
    customerId: input.customerId ?? null,
    documentType: input.documentType ?? "technical_manual",
    machineModel: input.machineModel ?? null,
    chunks,
    embeddings,
    chunkingMethod: "pdf_page_structure_aware_v1",
    sourceMetadata: {
      ...(input.sourceMetadata ?? {}),
      sourceId: input.sourceId,
      sourcePath: filePath,
      originalFormat: "pdf",
      parserVersion: extracted.parserVersion,
      pageCount: extracted.pageCount,
      embeddingModel: configuration.model,
      embeddingDimensions: configuration.dimensions,
    },
  });

  return {
    sourceId: input.sourceId,
    documentName: path.basename(filePath),
    pageCount: extracted.pageCount,
    chunkCount: inserted,
    parserVersion: extracted.parserVersion,
    warnings: extracted.warnings,
    persisted: true,
  };
}

async function runPdfFixtureChecks() {
  const root = path.join(process.cwd(), "matsui-synthetic-environment-v3");
  const fixtureDirectory = path.join(root, "data", "reference_pdf_fixtures");
  const reportDirectory = path.join(root, "data", "evaluation", "results", "ingestion-v1");
  const names = (await fs.readdir(fixtureDirectory)).filter((name) => name.toLowerCase().endsWith(".pdf")).sort();
  const results: Array<Record<string, unknown>> = [];

  for (const name of names) {
    const filePath = path.join(fixtureDirectory, name);
    try {
      const sourceId = `PDF-FIXTURE-${name.replace(/[^a-z0-9]+/gi, "-").toUpperCase()}`;
      const { extracted, chunks } = await preparePdfChunks(filePath, sourceId);
      results.push({
        file: name,
        status: "passed",
        pageCount: extracted.pageCount,
        extractedPages: extracted.pages.length,
        nonEmptyPages: extracted.pages.filter((page) => page.text.trim()).length,
        tableCount: extracted.pages.reduce((total, page) => total + page.tables.length, 0),
        chunkCount: chunks.length,
        pageNumbersPreserved: extracted.pages.every((page) => page.pageNumber !== null),
        parserVersion: extracted.parserVersion,
        warnings: extracted.warnings,
      });
      console.log(`PASS ${name}: ${extracted.pages.length} pages, ${chunks.length} chunks`);
    } catch (error) {
      results.push({
        file: name,
        status: "failed",
        error: error instanceof Error ? error.message : String(error),
      });
      console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const report = {
    createdAt: new Date().toISOString(),
    parserOnly: true,
    indexed: false,
    fixtureCount: names.length,
    passed: results.filter((result) => result.status === "passed").length,
    failed: results.filter((result) => result.status === "failed").length,
    results,
  };
  await fs.mkdir(reportDirectory, { recursive: true });
  await fs.writeFile(path.join(reportDirectory, "pdf-parser.json"), JSON.stringify(report, null, 2), "utf8");
  console.log(`PDF parser report saved. Passed: ${report.passed}/${report.fixtureCount}`);
  if (report.failed > 0) throw new Error(`${report.failed} PDF fixtures failed parsing.`);
  return report;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runPdfFixtureChecks()
    .catch((error) => {
      console.error("PDF fixture validation failed:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await pool.end();
    });
}
