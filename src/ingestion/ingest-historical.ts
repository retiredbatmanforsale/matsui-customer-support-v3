// import "dotenv/config";

// import fs from "node:fs";
// import path from "node:path";
// import { createHash } from "node:crypto";

// import { pool } from "../database/db.js";
// import { generateEmbedding } from "./embeddings.js";
// import { chunkBySections } from "./chunker.js";
// import { persistDocumentChunks } from "./persist-document.js";

// interface ManifestDocument {
//   source_id: string;
//   path: string;
//   format: string;
//   document_type: string;
//   customer_id: string | null;
//   machine_model: string | null;
//   source_class: string;
//   authority: string;
//   version: number;
//   sha256: string;
//   baseline_active: boolean;
// }

// interface IngestionManifest {
//   dataset_id: string;
//   version: string;
//   documents: ManifestDocument[];
// }

// const PROJECT_ROOT = process.cwd();
// const DATASET_ROOT = path.join(
//   PROJECT_ROOT,
//   "matsui-synthetic-environment-v3"
// );
// const MANIFEST_PATH = path.join(
//   DATASET_ROOT,
//   "data",
//   "ingestion-manifest.json"
// );

// function sha256(content: Buffer): string {
//   return createHash("sha256").update(content).digest("hex");
// }

// async function ingestHistoricalDocuments(): Promise<void> {
//   if (!fs.existsSync(MANIFEST_PATH)) {
//     throw new Error(`Manifest not found: ${MANIFEST_PATH}`);
//   }

//   const manifest = JSON.parse(
//     fs.readFileSync(MANIFEST_PATH, "utf8")
//   ) as IngestionManifest;

//   const baselineDocuments = manifest.documents.filter(
//     (document) =>
//       document.baseline_active &&
//       ["markdown", "markdown_normalized"].includes(document.format)
//   );

//   if (baselineDocuments.length === 0) {
//     throw new Error("No baseline-active Markdown documents found.");
//   }

//   const selected = process.argv.slice(2);

//   const documentsToIngest = selected.length
//     ? baselineDocuments.filter(
//         (document) =>
//           selected.includes(document.source_id) ||
//           selected.includes(path.basename(document.path))
//       )
//     : baselineDocuments;

//   if (documentsToIngest.length === 0) {
//     throw new Error(
//       `No matching baseline documents. Select using a source_id or filename.`
//     );
//   }

//   console.log(`Dataset: ${manifest.dataset_id}`);
//   console.log(`Version: ${manifest.version}`);
//   console.log(`Documents selected: ${documentsToIngest.length}`);

//   let totalChunks = 0;

//   for (const document of documentsToIngest) {
//     const filePath = path.resolve(DATASET_ROOT, document.path);

//     // Prevent manifest paths from escaping the dataset directory.
//     if (
//       filePath !== DATASET_ROOT &&
//       !filePath.startsWith(DATASET_ROOT + path.sep)
//     ) {
//       throw new Error(`Invalid manifest path: ${document.path}`);
//     }

//     if (!fs.existsSync(filePath)) {
//       throw new Error(`Source file not found: ${filePath}`);
//     }

//     const fileBuffer = fs.readFileSync(filePath);
//     const actualHash = sha256(fileBuffer);

//     if (
//       document.sha256 &&
//       actualHash.toLowerCase() !== document.sha256.toLowerCase()
//     ) {
//       throw new Error(
//         `SHA-256 mismatch for ${document.source_id} (${document.path}). ` +
//         `Expected ${document.sha256}; got ${actualHash}.`
//       );
//     }

//     const content = fileBuffer.toString("utf8");

//     // Keep the original chunking algorithm and configuration unchanged.
//     const chunks = chunkBySections(content, 1000, 200);

//     if (chunks.length === 0) {
//       throw new Error(`No chunks generated for ${document.path}`);
//     }

//     console.log(
//       `\n${document.source_id}: ${path.basename(document.path)}`
//     );
//     console.log(`Chunks: ${chunks.length}`);

//     const embeddings: number[][] = [];

//     for (let i = 0; i < chunks.length; i++) {
//       const embedding = await generateEmbedding(
//         chunks[i].content,
//         "RETRIEVAL_DOCUMENT"
//       );

//       embeddings.push(embedding);
//       console.log(`  Embedded ${i + 1}/${chunks.length}`);
//     }

//     const inserted = await persistDocumentChunks({
//       documentName: path.basename(document.path),
//       customerId: document.customer_id,
//       documentType: document.document_type,
//       machineModel: document.machine_model,
//       chunks,
//       embeddings,
//       chunkingMethod: "rule_based",
//       sourceMetadata: {
//         datasetId: manifest.dataset_id,
//         datasetVersion: manifest.version,
//         sourceId: document.source_id,
//         sourceClass: document.source_class,
//         authority: document.authority,
//         sourceVersion: document.version,
//         sourceSha256: actualHash,
//         sourcePath: document.path,
//         baselineActive: document.baseline_active,
//       },
//     });

//     totalChunks += inserted;
//     console.log(`Persisted: ${inserted}`);
//   }

//   console.log("\n========== INGESTION SUMMARY ==========");
//   console.log(`Documents ingested: ${documentsToIngest.length}`);
//   console.log(`Total chunks persisted: ${totalChunks}`);
//   console.log("Manifest SHA-256 checks: passed");
// }

// ingestHistoricalDocuments()
//   .catch((error) => {
//     console.error("Historical ingestion failed:", error);
//     process.exitCode = 1;
//   })
//   .finally(async () => {
//     await pool.end();
//   });

import "dotenv/config";

import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

import { pool } from "../database/db.js";
import { generateEmbedding, getEmbeddingConfiguration } from "./embeddings.js";
import { attachEvidenceIds, chunkBySections, type EvidenceUnit } from "./chunker.js";
import { parseEmail, detectExplicitForwardReference } from "./extractors/email.js";
import { parseServiceReport } from "./extractors/service-report.js";
import { persistDocumentChunks } from "./persist-document.js";

interface ManifestDocument {
  source_id: string;
  path: string;
  raw_source_path?: string;
  format: string;
  document_type: string;
  customer_id: string | null;
  customer_key?: string | null;
  machine_model: string | null;
  source_class: string;
  authority: string;
  version: number;
  sha256: string;
  raw_sha256?: string;
  baseline_active: boolean;
}

interface IngestionManifest {
  dataset_id: string;
  version: string;
  documents: ManifestDocument[];
}

interface RelationshipsFile {
  evidence_units?: EvidenceUnit[];
}

type Representation = "normalized" | "raw";

export interface CliOptions {
  representation: Representation;
  dryRun: boolean;
  selected: string[];
  reportPath: string;
}

const PROJECT_ROOT = process.cwd();
const DATASET_ROOT = path.join(PROJECT_ROOT, "matsui-synthetic-environment-v3");
const MANIFEST_PATH = path.join(DATASET_ROOT, "data", "ingestion-manifest.json");
const RELATIONSHIPS_PATH = path.join(DATASET_ROOT, "data", "relationships.json");
const DEFAULT_REPORT_PATH = path.join(
  DATASET_ROOT,
  "data",
  "evaluation",
  "results",
  "ingestion-v1",
  "ingestion-report.json",
);

function sha256(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function parseArguments(argv: string[]): CliOptions {
  let representation: Representation = "normalized";
  let dryRun = false;
  let reportPath = DEFAULT_REPORT_PATH;
  const selected: string[] = [];

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--representation") {
      const value = argv[++index];
      if (value !== "raw" && value !== "normalized") {
        throw new Error("--representation must be either raw or normalized");
      }
      representation = value;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--report") {
      const value = argv[++index];
      if (!value) throw new Error("--report requires an output path");
      reportPath = path.resolve(value);
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown argument: ${arg}`);
    } else {
      selected.push(arg);
    }
  }

  return { representation, dryRun, selected, reportPath };
}

function resolveInsideDataset(relativePath: string): string {
  const resolved = path.resolve(DATASET_ROOT, relativePath);
  if (resolved !== DATASET_ROOT && !resolved.startsWith(DATASET_ROOT + path.sep)) {
    throw new Error(`Manifest path escapes dataset directory: ${relativePath}`);
  }
  return resolved;
}

function extractSourceId(text: string): string | null {
  return text.match(/^Source document ID:\s*([^\s]+)\s*$/im)?.[1] ?? null;
}

function chooseSourcePath(document: ManifestDocument, representation: Representation): {
  path: string;
  representationUsed: Representation;
  format: string;
} {
  if (representation === "raw" && document.raw_source_path) {
    const extension = path.extname(document.raw_source_path).toLowerCase();
    const format = extension === ".eml"
      ? "raw_eml"
      : extension === ".txt"
        ? "raw_service_report_txt"
        : extension.replace(/^\./, "") || "unknown";
    return {
      path: document.raw_source_path,
      representationUsed: "raw",
      format,
    };
  }
  return {
    path: document.path,
    representationUsed: "normalized",
    format: document.format,
  };
}

async function loadManifest(): Promise<IngestionManifest> {
  const content = await fs.readFile(MANIFEST_PATH, "utf8");
  const manifest = JSON.parse(content) as IngestionManifest;
  if (!manifest.dataset_id || !manifest.version || !Array.isArray(manifest.documents)) {
    throw new Error("Invalid ingestion manifest: dataset_id, version and documents are required.");
  }
  return manifest;
}

async function loadEvidenceUnits(): Promise<EvidenceUnit[]> {
  try {
    const relationships = JSON.parse(await fs.readFile(RELATIONSHIPS_PATH, "utf8")) as RelationshipsFile;
    return Array.isArray(relationships.evidence_units) ? relationships.evidence_units : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

function validateEmbeddedSourceId(text: string, expectedSourceId: string): void {
  const actualSourceId = extractSourceId(text);
  if (actualSourceId && actualSourceId !== expectedSourceId) {
    throw new Error(`Embedded source ID mismatch: manifest=${expectedSourceId}, source=${actualSourceId}`);
  }
}

async function ingestHistoricalDocuments(options = parseArguments(process.argv.slice(2))) {
  const manifest = await loadManifest();
  const evidenceUnits = await loadEvidenceUnits();
  const baselineDocuments = manifest.documents.filter((document) => document.baseline_active);

  if (baselineDocuments.length !== 19) {
    console.warn(`Expected 19 active v3 documents, manifest contains ${baselineDocuments.length}.`);
  }

  const selectedDocuments = options.selected.length
    ? baselineDocuments.filter((document) => {
        const rawName = document.raw_source_path ? path.basename(document.raw_source_path) : "";
        return options.selected.includes(document.source_id) ||
          options.selected.includes(path.basename(document.path)) ||
          (rawName && options.selected.includes(rawName));
      })
    : baselineDocuments;

  if (selectedDocuments.length === 0) {
    throw new Error("No matching active manifest documents were selected.");
  }

  const knownSources = baselineDocuments.map((document) => ({
    sourceId: document.source_id,
    path: document.path,
  }));

  const report = {
    datasetId: manifest.dataset_id,
    datasetVersion: manifest.version,
    representationRequested: options.representation,
    dryRun: options.dryRun,
    createdAt: new Date().toISOString(),
    totalSources: selectedDocuments.length,
    totalChunks: 0,
    expectedEvidenceUnits: evidenceUnits.filter((unit) => selectedDocuments.some((doc) => doc.source_id === unit.source_id)).length,
    mappedEvidenceIds: [] as string[],
    unmappedEvidenceIds: [] as string[],
    sources: [] as Array<Record<string, unknown>>,
  };

  console.log(`Dataset: ${manifest.dataset_id} v${manifest.version}`);
  console.log(`Representation: ${options.representation}; dry run: ${options.dryRun}`);
  console.log(`Active source documents selected: ${selectedDocuments.length}`);

  for (const document of selectedDocuments) {
    const selectedSource = chooseSourcePath(document, options.representation);
    const filePath = resolveInsideDataset(selectedSource.path);
    const fileBuffer = await fs.readFile(filePath);
    const actualHash = sha256(fileBuffer);
    const isNormalized = selectedSource.representationUsed === "normalized";
    const expectedHash = isNormalized ? document.sha256 : document.raw_sha256;
    const hashVerified = Boolean(expectedHash && actualHash.toLowerCase() === expectedHash.toLowerCase());

    if (isNormalized && document.sha256 && !hashVerified) {
      throw new Error(
        `SHA-256 mismatch for ${document.source_id} (${selectedSource.path}). ` +
        `Expected ${document.sha256}; got ${actualHash}.`,
      );
    }
    if (!isNormalized && expectedHash && !hashVerified) {
      throw new Error(`Raw SHA-256 mismatch for ${document.source_id}.`);
    }

    let sourceText = fileBuffer.toString("utf8");
    let emailHeaders: Record<string, string> | null = null;
    let emailWarnings: string[] = [];
    let duplicate = {
      duplicateCandidate: false,
      duplicateOfSourceId: null as string | null,
      reason: null as string | null,
    };

    if (selectedSource.format === "raw_eml") {
      const parsedEmail = parseEmail(sourceText);
      sourceText = parsedEmail.body;
      emailHeaders = parsedEmail.headers;
      emailWarnings = parsedEmail.warnings;
      if (parsedEmail.sourceId && parsedEmail.sourceId !== document.source_id) {
        throw new Error(`.eml embedded source ID mismatch for ${document.source_id}: ${parsedEmail.sourceId}`);
      }
      duplicate = detectExplicitForwardReference(sourceText, knownSources);
    } else if (selectedSource.format === "raw_service_report_txt") {
      const parsedReport = parseServiceReport(sourceText);
      sourceText = parsedReport.text;
      emailWarnings = parsedReport.warnings;
      if (parsedReport.sourceId && parsedReport.sourceId !== document.source_id) {
        throw new Error(`Service report embedded source ID mismatch for ${document.source_id}: ${parsedReport.sourceId}`);
      }
    }

    validateEmbeddedSourceId(sourceText, document.source_id);
    const chunks = chunkBySections(sourceText, {
      maxTokens: 400,
      overlapTokens: 50,
      sourceId: document.source_id,
      documentType: document.document_type,
    });

    if (chunks.length === 0) {
      throw new Error(`No chunks generated for ${document.source_id} (${selectedSource.path}).`);
    }

    const evidence = attachEvidenceIds(chunks, sourceText, document.source_id, evidenceUnits);
    report.totalChunks += chunks.length;
    report.mappedEvidenceIds.push(...evidence.mappedEvidenceIds);
    report.unmappedEvidenceIds.push(...evidence.unmappedEvidenceIds);

    const sourceMetadata = {
      datasetId: manifest.dataset_id,
      datasetVersion: manifest.version,
      sourceId: document.source_id,
      sourceClass: document.source_class,
      authority: document.authority,
      sourceVersion: document.version,
      sourceSha256: actualHash,
      expectedSha256: expectedHash ?? null,
      manifestSha256Verified: hashVerified,
      sourcePath: selectedSource.path,
      normalizedSourcePath: document.path,
      rawSourcePath: document.raw_source_path ?? null,
      originalFormat: selectedSource.format,
      manifestFormat: document.format,
      sourceRepresentation: selectedSource.representationUsed,
      baselineActive: document.baseline_active,
      customerKey: document.customer_key ?? null,
      emailHeaders,
      emailWarnings,
      duplicateCandidate: duplicate.duplicateCandidate,
      duplicateOfSourceId: duplicate.duplicateOfSourceId,
      duplicateReason: duplicate.reason,
    };

    const sourceReport: Record<string, unknown> = {
      sourceId: document.source_id,
      documentName: path.basename(selectedSource.path),
      documentType: document.document_type,
      format: selectedSource.format,
      representation: selectedSource.representationUsed,
      sha256: actualHash,
      expectedSha256Verified: expectedHash ? hashVerified : null,
      hashVerificationStatus: expectedHash ? (hashVerified ? "verified" : "mismatch") : "no_expected_hash_in_manifest",
      customerId: document.customer_id,
      machineModel: document.machine_model,
      chunkCount: chunks.length,
      mappedEvidenceIds: evidence.mappedEvidenceIds,
      unmappedEvidenceIds: evidence.unmappedEvidenceIds,
      duplicateCandidate: duplicate.duplicateCandidate,
      duplicateOfSourceId: duplicate.duplicateOfSourceId,
      warnings: emailWarnings,
    };

    if (!options.dryRun) {
      const embeddingConfig = getEmbeddingConfiguration();
      const embeddings: number[][] = [];
      for (let index = 0; index < chunks.length; index++) {
        embeddings.push(await generateEmbedding(chunks[index].content, "RETRIEVAL_DOCUMENT"));
        console.log(`  ${document.source_id}: embedded ${index + 1}/${chunks.length}`);
      }

      const inserted = await persistDocumentChunks({
        documentName: path.basename(selectedSource.path),
        customerId: document.customer_id,
        documentType: document.document_type,
        machineModel: document.machine_model,
        chunks,
        embeddings,
        chunkingMethod: "structure_aware_token_bounded_v1",
        sourceMetadata: {
          ...sourceMetadata,
          embeddingModel: embeddingConfig.model,
          embeddingDimensions: embeddingConfig.dimensions,
        },
      });
      sourceReport.persistedChunks = inserted;
    }

    report.sources.push(sourceReport);
    console.log(`${document.source_id}: ${chunks.length} chunks; evidence ${evidence.mappedEvidenceIds.length} mapped`);
  }

  report.mappedEvidenceIds = [...new Set(report.mappedEvidenceIds)];
  report.unmappedEvidenceIds = [...new Set(report.unmappedEvidenceIds)];

  const outputPath = options.reportPath;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(report, null, 2), "utf8");
  console.log(`\nIngestion ${options.dryRun ? "preflight" : "run"} complete.`);
  console.log(`Sources: ${report.totalSources}; chunks: ${report.totalChunks}`);
  console.log(`Evidence mapped: ${report.mappedEvidenceIds.length}; unmapped: ${report.unmappedEvidenceIds.length}`);
  console.log(`Report: ${outputPath}`);

  if (report.unmappedEvidenceIds.length > 0) {
    throw new Error(`Ingestion validation failed: ${report.unmappedEvidenceIds.length} evidence anchors were not mapped.`);
  }

  return report;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  ingestHistoricalDocuments()
    .catch((error) => {
      console.error("Historical ingestion failed:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (process.argv.includes("--dry-run")) return;
      await pool.end();
    });
}

export { ingestHistoricalDocuments };
