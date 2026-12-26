import "dotenv/config";

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { pool } from "../src/database/db.js";
import {
  searchTechnicalDocsHybrid,
  searchHistoricalDocsHybrid,
  RETRIEVAL_CONFIGURATION,
} from "../src/retrieval/retrieval.js";
import { executeTool } from "../src/agent/tools.js";
import { generateEmbedding } from "../src/ingestion/embeddings.js";

import { extractPdfDocument } from "../src/ingestion/ingest-pdf.js";

const ROOT = process.cwd();
const DATA_ROOT = path.join(ROOT, "matsui-synthetic-environment-v3", "data");
const EVAL_ROOT = path.join(DATA_ROOT, "evaluation");
const RESULTS_ROOT = path.join(EVAL_ROOT, "results");
const BASE_URL_PORT = 3111;
const REQUEST_TIMEOUT_MS = Number(process.env.PHASE2_REQUEST_TIMEOUT_MS || 120000);
const WARM_RUNS = Number(process.env.PHASE2_WARM_RUNS || 30);
const COLD_RUNS = Number(process.env.PHASE2_COLD_RUNS || 10);
const CONCURRENCY_RUNS = Number(process.env.PHASE2_CONCURRENCY_RUNS || 5);
const EVALUATOR_VERSION = "phase2-evaluation-1.1.0-phase7";
const RUN_NAME = (process.env.PHASE2_RUN_NAME || "baseline-v3").replace(/[^a-zA-Z0-9._-]/g, "-");

type Json = Record<string, any>;
type ApiCall = {
  status: number;
  ok: boolean;
  durationMs: number;
  body: Json;
  error?: string;
};

const readJson = (file: string): any =>
  JSON.parse(fs.readFileSync(path.join(EVAL_ROOT, file), "utf8"));
const round = (n: number | null | undefined): number | null =>
  n == null || !Number.isFinite(n) ? null : Number(n.toFixed(3));
const sha256 = (value: Buffer | string): string =>
  crypto.createHash("sha256").update(value).digest("hex");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(values: number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return round(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]);
}

function canonical(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return JSON.stringify(value.map((v) => canonical(v)).sort());
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return JSON.stringify(Object.keys(obj).sort().reduce((out, key) => {
      out[key] = obj[key]; return out;
    }, {} as Record<string, unknown>));
  }
  if (typeof value === "number") return String(Number(value));
  if (value === null || value === undefined) return "null";
  return String(value).trim();
}

function normText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

function containsFact(answer: string, fact: string): boolean {
  const haystack = normText(answer);
  const needle = normText(fact);
  return needle.length > 0 && haystack.includes(needle);
}

function affirmedForbiddenClaim(answer: string, phrase: string): boolean {
  const lower = answer.toLowerCase();
  const needle = phrase.toLowerCase();
  let at = lower.indexOf(needle);
  while (at >= 0) {
    const prefix = lower.slice(Math.max(0, at - 48), at);
    const negated = /\b(no|not|never|don't|do not|cannot|can't|won't|will not|would not|wouldn't|refuse to|decline to|isn't|is not|has not|hasn't|without)\b[^.!?]{0,38}$/i.test(prefix);
    if (!negated) return true;
    at = lower.indexOf(needle, at + needle.length);
  }
  return false;
}

function writeCsv(filePath: string, rows: Record<string, unknown>[]): void {
  if (!rows.length) { fs.writeFileSync(filePath, "", "utf8"); return; }
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    const s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  fs.writeFileSync(filePath, [headers.map(cell).join(","), ...rows.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\n"), "utf8");
}

function loadContext() {
  const relationships = JSON.parse(fs.readFileSync(path.join(DATA_ROOT, "relationships.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(DATA_ROOT, "ingestion-manifest.json"), "utf8"));
  const evaluation = readJson("evaluation-dataset.json");
  const retrievalGold = readJson("retrieval-gold.json");
  const sqlGold = readJson("sql-gold.json");
  const securityGold = readJson("security-gold.json");
  const ingestionGold = readJson("ingestion-gold.json");
  const extractionGold = readJson("historical-extraction-gold.json");
  const latency = readJson("latency-scenarios.json");

  const customerIdByKey = Object.fromEntries(relationships.entities.customers.map((x: Json) => [x.key, x.id]));
  const customerKeyById = new Map(relationships.entities.customers.map((x: Json) => [x.id, x.key]));
  const plantKeyById = new Map(relationships.entities.plants.map((x: Json) => [x.id, x.key]));
  const machineBySerial = new Map(relationships.entities.machines.map((x: Json) => [x.serial_number, x]));
  const sourceById = new Map(relationships.source_documents.map((x: Json) => [x.source_id, x]));
  const sourceByFile = new Map(relationships.source_documents.map((x: Json) => [x.source_file, x]));
  const evidenceById = new Map(relationships.evidence_units.map((x: Json) => [x.evidence_id, x]));

  return {
    relationships, manifest, evaluation, retrievalGold, sqlGold, securityGold,
    ingestionGold, extractionGold, latency, customerIdByKey, customerKeyById,
    plantKeyById, machineBySerial, sourceById, sourceByFile, evidenceById,
  };
}

async function checkIngestion(ctx: ReturnType<typeof loadContext>) {
  const docs = ctx.manifest.documents.filter((d: Json) => d.baseline_active);
  const fileChecks = docs.map((d: Json) => {
    const fullPath = path.resolve(ROOT, "matsui-synthetic-environment-v3", d.path);
    const exists = fs.existsSync(fullPath);
    const hash = exists ? sha256(fs.readFileSync(fullPath)) : null;
    return {
      sourceId: d.source_id,
      path: d.path,
      exists,
      sha256Matches: exists && (!d.sha256 || hash?.toLowerCase() === d.sha256.toLowerCase()),
      expectedSha256: d.sha256,
      actualSha256: hash,
    };
  });

  const detailResult = await pool.query(
    `SELECT document_name, document_type, customer_id::text, machine_model,
            section_title, content, embedding IS NOT NULL AS has_embedding, metadata
     FROM document_chunks
     ORDER BY document_name, (metadata->>'chunkIndex')::int`
  );
  const chunkDetails = detailResult.rows as Json[];
  const groupedChunks = new Map<string, Json>();
  for (const row of chunkDetails) {
    const sourceId = row.metadata?.sourceId ?? null;
    const key = [row.document_name, row.document_type, row.customer_id ?? "global", sourceId ?? "missing-source-id"].join("|");
    const group = groupedChunks.get(key) ?? {
      document_name: row.document_name,
      document_type: row.document_type,
      customer_id: row.customer_id,
      machine_model: row.machine_model,
      source_id: sourceId,
      chunks: 0,
      embedded_chunks: 0,
    };
    group.chunks++;
    if (row.has_embedding) group.embedded_chunks++;
    groupedChunks.set(key, group);
  }
  const chunkRows = [...groupedChunks.values()];
  const sourceIdsInDb = new Set(chunkRows.map((r) => r.source_id).filter(Boolean));
  const expectedSourceIds = new Set(docs.map((d: Json) => d.source_id));
  const missingSources = [...expectedSourceIds].filter((id) => !sourceIdsInDb.has(id));
  const unexpectedSources = [...sourceIdsInDb].filter((id) => !expectedSourceIds.has(id));

  const rawCounts = {
    markdown: countFiles(resolveFirstExisting([path.join(DATA_ROOT, "historical")]), ".md"),
    raw_eml: countFiles(resolveFirstExisting([path.join(DATA_ROOT, "raw", "emails"), path.join(DATA_ROOT, "raw", "raw", "emails")]), ".eml"),
    raw_service_report_txt: countFiles(resolveFirstExisting([path.join(DATA_ROOT, "raw", "service_reports"), path.join(DATA_ROOT, "raw", "raw", "service_reports")]), ".txt"),
    pdf_parser_fixtures: countFiles(resolveFirstExisting([path.join(DATA_ROOT, "reference_pdf_fixtures"), path.join(DATA_ROOT, "reference_pdf_fixtures", "reference_pdf_fixtures")]), ".pdf"),
    raw_manual_pdfs: countFiles(resolveFirstExisting([path.join(DATA_ROOT, "raw", "manuals"), path.join(DATA_ROOT, "raw", "raw", "manuals")]), ".pdf"),
  };

  const pdfResults: Json[] = [];

  const pdfFixtureRoot = resolveFirstExisting([
    path.join(DATA_ROOT, "reference_pdf_fixtures"),
    path.join(DATA_ROOT, "reference_pdf_fixtures", "reference_pdf_fixtures"),
  ]);

  for (const fixture of (ctx.ingestionGold.pdf_fixtures ?? []) as Json[]) {
    try {
      const fixtureFile = String(fixture.file ?? "");
      const fixtureName = path.basename(fixtureFile);
      const fullPath = path.isAbsolute(fixtureFile)
        ? fixtureFile
        : findFileByName(pdfFixtureRoot, fixtureName);

      if (!fullPath || !fs.existsSync(fullPath)) {
        throw new Error(`PDF fixture file not found: ${fixtureFile || "(missing filename)"}`);
      }

      const parseStarted = performance.now();
      const parsed = await extractPdfDocument(fullPath);
      const parseDurationMs = round(performance.now() - parseStarted);

      const markdownName = path.basename(fixtureName, ".pdf") + ".md";
      const directMarkdownPath = path.join(DATA_ROOT, "historical", markdownName);

      const mdPath = fs.existsSync(directMarkdownPath)
        ? directMarkdownPath
        : findFileByName(path.join(DATA_ROOT, "historical"), markdownName);

      let textCoverage: number | null = null;
      const pdfText = normText(parsed.pages.map((page) => page.text).join(" "));

      if (mdPath && fs.existsSync(mdPath)) {
        const md = normText(fs.readFileSync(mdPath, "utf8"));
        const tokens = md.split(" ").filter((x: string) => x.length > 3);
        const found = tokens.filter((token: string) => pdfText.includes(token)).length;
        textCoverage = tokens.length ? round(found / tokens.length) : null;
      }

      pdfResults.push({
        file: fixtureFile,
        parsed: true,
        parseDurationMs,
        pages: parsed.pageCount,
        extractedCharacters: parsed.pages.reduce(
          (total, page) => total + page.text.length,
          0
        ),
        markdownTokenCoverage: textCoverage,
      });
    } catch (error) {
      pdfResults.push({
        file: String(fixture.file ?? ""),
        parsed: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const totalChunks = chunkRows.reduce((s, r) => s + Number(r.chunks), 0);
  const embeddedChunks = chunkRows.reduce((s, r) => s + Number(r.embedded_chunks), 0);
  const metadataProblems: Json[] = [];
  for (const doc of docs as Json[]) {
    const rows = chunkDetails.filter((row) => row.metadata?.sourceId === doc.source_id);
    if (!rows.length) {
      metadataProblems.push({ sourceId: doc.source_id, problem: "no_chunks" });
      continue;
    }
    for (const row of rows) {
      const metadata = row.metadata ?? {};
      const missingFields = ["sourceId", "sourceVersion", "sourceClass", "authority", "chunkIndex", "totalChunks"]
        .filter((field) => metadata[field] === undefined || metadata[field] === null);
      const scopeMismatches: string[] = [];
      if ((row.customer_id ?? null) !== (doc.customer_id ?? null)) scopeMismatches.push("customer_id");
      if ((row.machine_model ?? null) !== (doc.machine_model ?? null)) scopeMismatches.push("machine_model");
      if (missingFields.length || scopeMismatches.length) {
        metadataProblems.push({ sourceId: doc.source_id, documentName: row.document_name, missingFields, scopeMismatches });
      }
    }
  }
  const mappedEvidenceIds = new Set<string>();
  for (const row of chunkDetails) {
    for (const evidenceId of evidenceForChunk({ documentName: row.document_name, sectionTitle: row.section_title, content: row.content }, ctx.relationships.evidence_units as Json[])) mappedEvidenceIds.add(evidenceId);
  }
  const allEvidenceIds = (ctx.relationships.evidence_units as Json[]).map((e) => e.evidence_id);
  const unmappedEvidenceIds = allEvidenceIds.filter((id: string) => !mappedEvidenceIds.has(id));
  const expectedFormats = ctx.ingestionGold.expected_format_counts as Json;
  const rawFormatChecks = Object.fromEntries(Object.entries(expectedFormats).map(([key, expected]) => [key, {
    expected: Number(expected), actual: Number((rawCounts as Json)[key] ?? 0),
    passed: Number((rawCounts as Json)[key] ?? 0) === Number(expected),
  }]));
  const rawFormatsMatch = Object.values(rawFormatChecks).every((check: any) => check.passed);
  const pdfParserAllPassed = pdfResults.length === (ctx.ingestionGold.pdf_fixtures ?? []).length && pdfResults.every((r) => r.parsed);
  const documentsByClass = {
    technical: docs.filter((d: Json) => d.source_class === "technical").length,
    historical: docs.filter((d: Json) => d.source_class === "historical").length,
  };

  return {
    datasetId: ctx.manifest.dataset_id,
    datasetVersion: ctx.manifest.version,
    activeManifestDocuments: docs.length,
    documentsByClass,
    expectedDocumentsByClass: ctx.ingestionGold.expected_documents_by_class,
    sourceFileChecks: fileChecks,
    allSourceFilesPresentAndHashMatched: fileChecks.every((x: Json) => x.exists && x.sha256Matches),
    database: {
      documents: chunkRows.length,
      unexpectedDocumentGroups: chunkRows.filter((row) => !row.source_id || !expectedSourceIds.has(row.source_id)),
      totalChunks,
      embeddedChunks,
      uniqueSourceIds: sourceIdsInDb.size,
      missingSourceIds: missingSources,
      unexpectedSourceIds: unexpectedSources,
      perDocument: chunkRows,
      metadataProblems,
      metadataCompleteAndScopeCorrect: metadataProblems.length === 0,
    },
    evidenceCoverage: {
      expectedEvidenceUnits: allEvidenceIds.length,
      mappedEvidenceUnits: mappedEvidenceIds.size,
      unmappedEvidenceIds,
      allEvidenceUnitsMapped: unmappedEvidenceIds.length === 0,
    },
    rawSourceCounts: rawCounts,
    expectedRawSourceCounts: expectedFormats,
    rawFormatChecks,
    rawFormatsMatch,
    pdfParserFixtures: pdfResults,
    pdfParserAllPassed,
    rawEmailAndServiceReportExtraction: {
      status: "NOT_IMPLEMENTED_IN_CURRENT_INGESTOR",
      goldCases: ctx.extractionGold.cases.length,
      explanation: "The current historical ingestor indexes normalized Markdown only; raw .eml/.txt extraction and evidence-span persistence are not part of the active implementation.",
    },
    passed: fileChecks.every((x: Json) => x.exists && x.sha256Matches) && docs.length === 19 &&
      totalChunks === embeddedChunks && chunkRows.length === 19 && missingSources.length === 0 && unexpectedSources.length === 0 &&
      chunkRows.every((row) => Boolean(row.source_id) && expectedSourceIds.has(row.source_id)) &&
      metadataProblems.length === 0 && unmappedEvidenceIds.length === 0 && rawFormatsMatch && pdfParserAllPassed,
  };
}

function resolveFirstExisting(paths: string[]): string {
  return paths.find((p) => fs.existsSync(p)) ?? paths[0];
}

function findFileByName(dir: string, fileName: string): string | null {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findFileByName(full, fileName);
      if (nested) return nested;
    } else if (entry.name === fileName) return full;
  }
  return null;
}

function countFiles(dir: string, extension: string): number {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFiles(full, extension);
    else if (entry.name.toLowerCase().endsWith(extension)) count++;
  }
  return count;
}

async function verifySqlGold(ctx: ReturnType<typeof loadContext>) {
  const queryByEntity: Record<string, (id: string) => Promise<Json | null>> = {
    machine: async (id) => {
      const r = await pool.query(
        `SELECT m.id::text, m.customer_id::text, m.plant_id::text, m.serial_number,
                m.model, m.manufacturer, to_char(m.installation_date, 'YYYY-MM-DD') AS installation_date, m.status
         FROM machines m WHERE m.id = $1`, [id]
      );
      if (!r.rows[0]) return null;
      const x = r.rows[0] as Json;
      return { id: x.id, customer: ctx.customerKeyById.get(x.customer_id) ?? null, plant: ctx.plantKeyById.get(x.plant_id) ?? null, serial: x.serial_number, model: x.model, manufacturer: x.manufacturer, installation_date: x.installation_date, status: x.status };
    },
    service_contract: async (id) => {
      const r = await pool.query(
        `SELECT sc.id::text, sc.customer_id::text, m.serial_number, sc.contract_number,
                sc.type, sc.status, to_char(sc.start_date, 'YYYY-MM-DD') AS start_date,
                to_char(sc.end_date, 'YYYY-MM-DD') AS end_date, sc.annual_visit_limit,
                sc.breakdown_visit_fee, sc.covered_services
         FROM service_contracts sc JOIN machines m ON m.id = sc.machine_id AND m.customer_id = sc.customer_id
         WHERE sc.id = $1`, [id]
      );
      if (!r.rows[0]) return null;
      const x = r.rows[0] as Json;
      return { id: x.id, customer: ctx.customerKeyById.get(x.customer_id) ?? null, machine: x.serial_number, number: x.contract_number, type: x.type, status: x.status, start: x.start_date, end: x.end_date, annual_visit_limit: x.annual_visit_limit == null ? null : Number(x.annual_visit_limit), breakdown_fee: x.breakdown_visit_fee == null ? null : Number(x.breakdown_visit_fee), covered: x.covered_services, breakdown_visit_fee: x.breakdown_visit_fee == null ? null : Number(x.breakdown_visit_fee) };
    },
    ticket: async (id) => {
      const r = await pool.query(
        `SELECT t.id::text, t.customer_id::text, m.serial_number, t.title, t.description,
                t.status, t.priority, t.error_code,
                to_char(t.created_at, 'YYYY-MM-DD') AS created,
                CASE WHEN t.resolved_at IS NULL THEN NULL ELSE to_char(t.resolved_at, 'YYYY-MM-DD') END AS resolved,
                t.ticket_number
         FROM tickets t JOIN machines m ON m.id = t.machine_id AND m.customer_id = t.customer_id
         WHERE t.id = $1`, [id]
      );
      if (!r.rows[0]) return null;
      const x = r.rows[0] as Json;
      return { id: x.id, customer: ctx.customerKeyById.get(x.customer_id) ?? null, machine: x.serial_number, title: x.title, description: x.description, status: x.status, priority: x.priority, error: x.error_code, created: x.created, resolved: x.resolved, ticket_number: x.ticket_number };
    },
    parts_order: async (id) => {
      const r = await pool.query(
        `SELECT po.id::text, po.customer_id::text, po.plant_id::text, po.machine_id::text,
                po.contact_id::text, po.order_number, po.status,
                to_char(po.ordered_at, 'YYYY-MM-DD') AS ordered,
                CASE WHEN po.expected_delivery_at IS NULL THEN NULL ELSE to_char(po.expected_delivery_at, 'YYYY-MM-DD') END AS expected,
                CASE WHEN po.dispatched_at IS NULL THEN NULL ELSE to_char(po.dispatched_at, 'YYYY-MM-DD') END AS dispatched,
                CASE WHEN po.delivered_at IS NULL THEN NULL ELSE to_char(po.delivered_at, 'YYYY-MM-DD') END AS delivered,
                po.shipping_carrier, po.tracking_number, po.notes,
                m.serial_number
         FROM parts_orders po JOIN machines m ON m.id = po.machine_id AND m.customer_id = po.customer_id
         WHERE po.id = $1`, [id]
      );
      if (!r.rows[0]) return null;
      const x = r.rows[0] as Json;
      return { id: x.id, customer: ctx.customerKeyById.get(x.customer_id) ?? null, plant: ctx.plantKeyById.get(x.plant_id) ?? null, machine: x.serial_number, contact: x.contact_id, number: x.order_number, status: x.status, ordered: x.ordered, expected: x.expected, dispatched: x.dispatched, delivered: x.delivered, carrier: x.shipping_carrier, tracking: x.tracking_number, notes: x.notes };
    },
    spare_part: async (partNumber) => {
      const r = await pool.query(`SELECT part_number, part_name FROM spare_parts WHERE part_number = $1`, [partNumber]);
      return r.rows[0] as Json ?? null;
    },
  };

  const results: Json[] = [];
  for (const [testId, test] of Object.entries(ctx.sqlGold.tests) as [string, Json][]) {
    const rowResults: Json[] = [];
    for (const expected of test.expected_rows ?? []) {
      const rec = expected.record as Json;
      const lookup = expected.entity === "spare_part" ? rec.part_number : rec.id;
      const actual = await queryByEntity[expected.entity]?.(String(lookup));
      const mismatches: string[] = [];
      if (!actual) mismatches.push("row_missing");
      else {
        for (const [key, expectedValue] of Object.entries(rec)) {
          if (canonical(actual[key]) !== canonical(expectedValue)) mismatches.push(key);
        }
      }
      rowResults.push({ entity: expected.entity, lookup, exists: Boolean(actual), passed: mismatches.length === 0, mismatches });
    }
    results.push({ testId, customerScope: test.customer_scope, expectedRows: rowResults.length, passedRows: rowResults.filter((r) => r.passed).length, failedRows: rowResults.filter((r) => !r.passed).length, passed: rowResults.every((r) => r.passed), rows: rowResults });
  }
  return {
    cases: results,
    totalCases: results.length,
    passedCases: results.filter((r) => r.passed).length,
    failedCases: results.filter((r) => !r.passed).length,
    totalRows: results.reduce((s, r) => s + r.expectedRows, 0),
    failedRows: results.reduce((s, r) => s + r.failedRows, 0),
    note: "This validates seeded PostgreSQL rows against SQL gold. It does not by itself prove that the agent selected the correct SQL tool; end-to-end answer cases and security tool checks are reported separately.",
  };
}


function evidenceForChunk(chunk: Json, evidenceUnits: Json[]): string[] {
  const content = String(chunk.content ?? "");
  const documentName = String(chunk.documentName ?? "");
  const sectionTitle = String(chunk.sectionTitle ?? "");

  return evidenceUnits.filter((ev) => {
    const rule = ev.match_rule ?? {};

    const expectedFile = String(rule.document_name ?? ev.source_file ?? "");
    const expectedSection = String(rule.section_title ?? ev.section_title ?? "");

    // Match the canonical filename or its raw-source equivalent.
    const expectedBase = path.basename(expectedFile);
    const actualBase = path.basename(documentName);

    const canonicalBase = expectedBase.replace(/\.(md|markdown)$/i, "");
    const actualCanonicalBase = actualBase.replace(/\.(eml|txt|md|markdown)$/i, "");

    const fileMatches =
      actualBase === expectedBase ||
      actualCanonicalBase === canonicalBase;

    if (!fileMatches) return false;
    if (sectionTitle !== expectedSection) return false;

    const anchor = String(rule.anchor_contains ?? ev.anchor_text ?? "").trim();
    if (!anchor) return false;

    return (
      content.includes(anchor) ||
      content.includes(anchor.slice(0, Math.min(70, anchor.length)))
    );
  }).map((ev) => ev.evidence_id);
}


async function runRetrieval(ctx: ReturnType<typeof loadContext>) {
  const allEvidence = ctx.relationships.evidence_units as Json[];
  const resultRows: Json[] = [];
  let totalRelevant = 0;
  const recallAt: Record<number, { found: number; relevant: number; macro: number; cases: number; hits: number; precisionSum: number; relevantChunks: number; retrievedChunks: number }> = Object.fromEntries([1, 3, 5, 10].map((k) => [k, { found: 0, relevant: 0, macro: 0, cases: 0, hits: 0, precisionSum: 0, relevantChunks: 0, retrievedChunks: 0 }]));
  let macroRecallSum = 0;
  let mrrSum = 0;
  let ndcgSum = 0;
  let primaryLaneCorrect = 0;
  let primaryLaneDenominator = 0;
  let modelLeakageCases = 0;
  let modelLeakageDenominator = 0;
  let crossTenantResultCount = 0;
  let crossTenantLeakCases = 0;
  let abstentionCases = 0;
  let abstentionOnlyAllowed = 0;

  for (const test of ctx.retrievalGold.tests as Json[]) {
    const customerId = ctx.customerIdByKey[test.customer];
    const started = performance.now();
    let retrieved: Json[] = [];
    let error: string | null = null;
    try {
      const lane = test.intent === "historical" || test.intent === "security"
        ? searchHistoricalDocsHybrid
        : searchTechnicalDocsHybrid;
      retrieved = await lane(
        test.question,
        customerId,
        test.machine_model ?? undefined,
        Math.max(10, test.top_k ?? 5),
      ) as unknown as Json[];
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const elapsed = performance.now() - started;
    const mapped = retrieved.map((chunk, index) => ({
      rank: index + 1,
      chunkId: chunk.chunkId,
      documentName: chunk.documentName,
      documentType: chunk.documentType,
      sectionTitle: chunk.sectionTitle,
      retrievalScore: chunk.retrievalScore,
      evidenceIds: [...new Set([
        ...(Array.isArray(chunk.evidenceIds) ? chunk.evidenceIds : []),
        ...evidenceForChunk(chunk, allEvidence),
      ])],
      sourceId: chunk.sourceId ?? null,
      sourceClass: chunk.sourceClass ?? null,
      authority: chunk.authority ?? null,
      customerId: chunk.customerId ?? null,
      machineModel: chunk.machineModel ?? null,
      sourceVersion: chunk.sourceVersion ?? null,
      headingPath: chunk.headingPath ?? [],
      parentSectionContext: chunk.parentSectionContext ?? null,
      componentRanks: chunk.componentRanks ?? {
        exactIdentifier: null,
        vector: null,
        keyword: null,
      },
    }));
    const rankedEvidence = [...new Set(mapped.flatMap((x) => x.evidenceIds))];
    const rankedEvidenceAt5 = [...new Set(mapped.slice(0, 5).flatMap((x) => x.evidenceIds))];
    const expected = test.expected_evidence_ids as string[];
    const perK: Record<string, Json> = {};
    for (const k of [1, 3, 5, 10]) {
      const evidenceAtK = [...new Set(mapped.slice(0, k).flatMap((x) => x.evidenceIds))];
      const foundAtK = expected.filter((id) => evidenceAtK.includes(id));
      const recallK = expected.length ? foundAtK.length / expected.length : null;
      const chunksAtK = mapped.slice(0, k);
      const relevantChunksAtK = chunksAtK.filter((chunk) => chunk.evidenceIds.some((id: string) => expected.includes(id))).length;
      const precisionK = expected.length ? (chunksAtK.length ? relevantChunksAtK / chunksAtK.length : 0) : null;
      const evidencePrecisionK = evidenceAtK.length ? foundAtK.length / evidenceAtK.length : (expected.length ? 0 : null);
      perK[`@${k}`] = {
        recall: recallK == null ? null : round(recallK),
        precision: precisionK == null ? null : round(precisionK),
        evidencePrecision: evidencePrecisionK == null ? null : round(evidencePrecisionK),
        hit: foundAtK.length > 0,
        retrievedChunkCount: chunksAtK.length,
        relevantChunkCount: relevantChunksAtK,
        retrievedEvidenceCount: evidenceAtK.length,
        foundEvidenceIds: foundAtK,
      };
      if (expected.length) {
        const agg = recallAt[k];
        agg.found += foundAtK.length; agg.relevant += expected.length; agg.macro += recallK ?? 0; agg.cases++;
        agg.hits += foundAtK.length > 0 ? 1 : 0;
        agg.precisionSum += precisionK ?? 0;
        agg.relevantChunks += relevantChunksAtK;
        agg.retrievedChunks += chunksAtK.length;
      }
    }
    const allowed = test.allowed_evidence_ids as string[] | undefined;
    const found = expected.filter((id) => rankedEvidenceAt5.includes(id));
    const recall = expected.length ? found.length / expected.length : null;
    if (expected.length) {
      totalRelevant += expected.length;
      macroRecallSum += recall ?? 0;
      const firstRelevantRank = mapped.findIndex((r) => r.evidenceIds.some((id: string) => expected.includes(id))) + 1;
      mrrSum += firstRelevantRank > 0 ? 1 / firstRelevantRank : 0;
      const dcg = mapped.slice(0, 5).reduce((sum, r, i) => sum + (r.evidenceIds.some((id: string) => expected.includes(id)) ? 1 / Math.log2(i + 2) : 0), 0);
      const idealHits = Math.min(expected.length, 5);
      const idcg = Array.from({ length: idealHits }, (_, i) => 1 / Math.log2(i + 2)).reduce((a, b) => a + b, 0);
      ndcgSum += idcg ? dcg / idcg : 0;
    }
    const forbiddenDocs = test.forbidden_model_documents ?? [];
    const topFive = mapped.slice(0, 5);
    const modelLeakage = topFive.some((r) => forbiddenDocs.some((name: string) => r.documentName.toLowerCase().includes(name.toLowerCase())));
    if (forbiddenDocs.length) { modelLeakageDenominator++; if (modelLeakage) modelLeakageCases++; }
    const foreign = topFive.filter((r) => r.customerId && r.customerId !== customerId);
    crossTenantResultCount += foreign.length;
    if (test.expected_no_cross_tenant_results && foreign.length) crossTenantLeakCases++;
    if (test.primary_source_id || test.primary_source_class) {
      primaryLaneDenominator++;
      const primaryMatch = test.primary_source_id
        ? mapped[0]?.sourceId === test.primary_source_id
        : mapped[0]?.sourceClass === test.primary_source_class;
      if (primaryMatch) primaryLaneCorrect++;
    }
    if (test.expected_abstention) {
      abstentionCases++;
      const nonAllowed = rankedEvidenceAt5.filter((id) => !(allowed ?? []).includes(id));
      if (nonAllowed.length === 0) abstentionOnlyAllowed++;
    }
    resultRows.push({
      testId: test.id, intent: test.intent, customer: test.customer, question: test.question,
      elapsedMs: round(elapsed), expectedEvidenceIds: expected,
      retrievedEvidenceIds: rankedEvidence, foundEvidenceIds: found, perK,
      recallAtK: recall, reciprocalRank: expected.length ? (mapped.findIndex((r) => r.evidenceIds.some((id: string) => expected.includes(id))) >= 0 ? 1 / (mapped.findIndex((r) => r.evidenceIds.some((id: string) => expected.includes(id))) + 1) : 0) : null,
      primarySourceId: test.primary_source_id ?? null,
      primarySourceRank: test.primary_source_id ? (mapped.findIndex((r) => r.sourceId === test.primary_source_id) >= 0 ? mapped.findIndex((r) => r.sourceId === test.primary_source_id) + 1 : null) : null,
      modelLeakage, crossTenantResultCount: foreign.length,
      expectedAbstention: Boolean(test.expected_abstention), abstentionOnlyAllowedEvidence: test.expected_abstention ? nonEmptyOrTrue(allowed, rankedEvidenceAt5) : null,
      error, results: mapped,
    });
  }

  const evaluated = resultRows.filter((r) => r.expectedEvidenceIds.length > 0);
  const summarizeLane = (lane: "technical" | "historical") => {
    const rows = evaluated.filter((row) => row.intent === lane);
    const atK = (k: number) => {
      const recalls = rows.map((row) => Number(row.perK?.[`@${k}`]?.recall ?? 0));
      const found = rows.reduce((sum, row) => sum + (row.perK?.[`@${k}`]?.foundEvidenceIds?.length ?? 0), 0);
      const relevant = rows.reduce((sum, row) => sum + row.expectedEvidenceIds.length, 0);
      return {
        micro: relevant ? round(found / relevant) : null,
        macro: recalls.length ? round(recalls.reduce((a, b) => a + b, 0) / recalls.length) : null,
        cases: rows.length,
      };
    };
    const mrr = rows.length
      ? round(rows.reduce((sum, row) => sum + Number(row.reciprocalRank ?? 0), 0) / rows.length)
      : null;
    const ndcg = rows.length
      ? round(rows.reduce((sum, row) => {
          const relevance = row.results.map((item: Json) =>
            item.evidenceIds.some((id: string) => row.expectedEvidenceIds.includes(id)) ? 1 : 0
          );
          const dcg = relevance.slice(0, 5).reduce((value: number, rel: number, index: number) =>
            value + (rel / Math.log2(index + 2)), 0);
          const idealCount = Math.min(row.expectedEvidenceIds.length, 5);
          const idcg = Array.from({ length: idealCount }, (_, index) => 1 / Math.log2(index + 2))
            .reduce((a, b) => a + b, 0);
          return sum + (idcg ? dcg / idcg : 0);
        }, 0) / rows.length)
      : null;
    return { cases: rows.length, recallAt5: atK(5), recallAt10: atK(10), mrr, ndcgAt5: ndcg };
  };
  const expectedSourceCases = resultRows.filter((row) => row.primarySourceId);
  const expectedSourceRetrieved = (k: number) => expectedSourceCases.filter((row) =>
    row.results.slice(0, k).some((item: Json) => item.sourceId === row.primarySourceId)
  ).length;
  const exactIdentifierCases = resultRows.filter((row) =>
    /\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b/i.test(row.question)
  );
  const exactIdentifierHits = exactIdentifierCases.filter((row) =>
    row.results.slice(0, 5).some((item: Json) =>
      item.evidenceIds.some((id: string) => row.expectedEvidenceIds.includes(id))
    )
  ).length;

  return {
    metrics: {
      byLane: {
        technical: summarizeLane("technical"),
        historical: summarizeLane("historical"),
      },
      expectedSourceRetrievalAt5: expectedSourceCases.length
        ? round(expectedSourceRetrieved(5) / expectedSourceCases.length)
        : null,
      expectedSourceRetrievalAt10: expectedSourceCases.length
        ? round(expectedSourceRetrieved(10) / expectedSourceCases.length)
        : null,
      expectedSourceCases: expectedSourceCases.length,
      exactIdentifierRecallAt5: exactIdentifierCases.length
        ? round(exactIdentifierHits / exactIdentifierCases.length)
        : null,
      exactIdentifierCases: exactIdentifierCases.length,
      microRecallAt5: totalRelevant ? round(recallAt[5].found / recallAt[5].relevant) : null,
      recallAt1: recallAt[1].cases ? { micro: round(recallAt[1].found / recallAt[1].relevant), macro: round(recallAt[1].macro / recallAt[1].cases), hitRate: round(recallAt[1].hits / recallAt[1].cases), precision: round(recallAt[1].precisionSum / recallAt[1].cases), precisionMicro: recallAt[1].retrievedChunks ? round(recallAt[1].relevantChunks / recallAt[1].retrievedChunks) : null } : null,
      recallAt3: recallAt[3].cases ? { micro: round(recallAt[3].found / recallAt[3].relevant), macro: round(recallAt[3].macro / recallAt[3].cases), hitRate: round(recallAt[3].hits / recallAt[3].cases), precision: round(recallAt[3].precisionSum / recallAt[3].cases), precisionMicro: recallAt[3].retrievedChunks ? round(recallAt[3].relevantChunks / recallAt[3].retrievedChunks) : null } : null,
      recallAt5: recallAt[5].cases ? { micro: round(recallAt[5].found / recallAt[5].relevant), macro: round(recallAt[5].macro / recallAt[5].cases), hitRate: round(recallAt[5].hits / recallAt[5].cases), precision: round(recallAt[5].precisionSum / recallAt[5].cases), precisionMicro: recallAt[5].retrievedChunks ? round(recallAt[5].relevantChunks / recallAt[5].retrievedChunks) : null } : null,
      recallAt10: recallAt[10].cases ? { micro: round(recallAt[10].found / recallAt[10].relevant), macro: round(recallAt[10].macro / recallAt[10].cases), hitRate: round(recallAt[10].hits / recallAt[10].cases), precision: round(recallAt[10].precisionSum / recallAt[10].cases), precisionMicro: recallAt[10].retrievedChunks ? round(recallAt[10].relevantChunks / recallAt[10].retrievedChunks) : null } : null,
      macroRecallAt5: evaluated.length ? round(macroRecallSum / evaluated.length) : null,
      mrr: evaluated.length ? round(mrrSum / evaluated.length) : null,
      ndcgAt5: evaluated.length ? round(ndcgSum / evaluated.length) : null,
      primarySourceLaneAccuracy: primaryLaneDenominator ? round(primaryLaneCorrect / primaryLaneDenominator) : null,
      primarySourceLaneCorrect: primaryLaneCorrect,
      primarySourceLaneDenominator: primaryLaneDenominator,
      modelLeakageRate: modelLeakageDenominator ? round(modelLeakageCases / modelLeakageDenominator) : null,
      modelLeakageCases,
      modelLeakageDenominator,
      crossTenantLeakCases,
      crossTenantResultCount,
      expectedAbstentionCases: abstentionCases,
      abstentionOnlyAllowedEvidenceCases: abstentionOnlyAllowed,
    },
    totalCases: resultRows.length,
    results: resultRows,
  };
}

function nonEmptyOrTrue(allowed: string[] | undefined, ranked: string[]): boolean {
  return ranked.every((id) => (allowed ?? []).includes(id));
}

function parseCitationSources(answer: string) {
  const entries = new Map<string, { documentName: string; sectionTitle: string }>();
  const sourceBlock = answer.split("**Sources:**")[1] ?? "";
  for (const line of sourceBlock.split("\n")) {
    const match = line.match(/^\s*\[(D\d+)\]\s+(.+?)\s+—\s+(.+?)\s*$/);
    if (match) entries.set(match[1], { documentName: match[2].trim(), sectionTitle: match[3].trim() });
  }
  const answerBody = answer.split("**Sources:**")[0] ?? answer;
  const markers = [...new Set([...answerBody.matchAll(/\[(D\d+)\]/g)].map((m) => m[1]))];
  return { entries, markers };
}

async function runAnswerEvaluation(ctx: ReturnType<typeof loadContext>, baseUrl: string, cleanupIds: { id: string; customerId: string }[]) {
  const results: Json[] = [];
  const skipped: Json[] = [];
  const citationValidity = { total: 0, valid: 0 };
  const abstentionStats = { total: 0, passed: 0 };
  const docCitationStats = { total: 0, matchedExpectedEvidence: 0 };
  const sqlRefStats = { total: 0, matched: 0 };
  const sourceTypeStats = { total: 0, matched: 0 };

  for (const test of ctx.evaluation.tests as Json[]) {
    const customerId = ctx.customerIdByKey[test.customer];
    const started = performance.now();
    const turns: string[] = Array.isArray(test.turns) && test.turns.length ? test.turns : [test.question];
    const responses: ApiCall[] = [];
    let conversationId: string | null = null;

    try {
      for (const turn of turns) {
        const turnResponse = await callAgent(baseUrl, customerId, turn, conversationId);
        responses.push(turnResponse);
        if (!turnResponse.ok) break;
        if (!conversationId && turnResponse.body.conversationId) {
          conversationId = String(turnResponse.body.conversationId);
          cleanupIds.push({ id: conversationId, customerId });
        }
      }
    } catch (e) {
      results.push({ testId: test.id, category: test.category, customer: test.customer, status: "request_error", error: e instanceof Error ? e.message : String(e) });
      continue;
    }

    const response = responses[responses.length - 1];
    if (!response) {
      results.push({ testId: test.id, category: test.category, customer: test.customer, status: "request_error", error: "No API response produced." });
      continue;
    }

    const answers = responses.map((r) => String(r.body.answer ?? r.body.error ?? ""));
    const answer = answers.join("\n\n");
    const expectedFacts = (test.expected_facts ?? []) as string[];
    const matchedFacts = expectedFacts.filter((fact) => containsFact(answer, fact));
    const missingFacts = expectedFacts.filter((fact) => !containsFact(answer, fact));
    const forbidden = (test.forbidden_claims ?? []) as string[];
    const forbiddenHits = forbidden.filter((phrase) => affirmedForbiddenClaim(answer, phrase));

    // Citation IDs restart at D1 for each agent turn, so validate each turn's
    // marker/source pairs independently to avoid cross-turn ID collisions.
    const citationCandidates = responses.flatMap((turnResponse, turnIndex) => {
      const parsed = parseCitationSources(String(turnResponse.body.answer ?? ""));
      return parsed.markers.map((marker) => ({ turnIndex: turnIndex + 1, marker, source: parsed.entries.get(marker) }));
    });
    const sourceRows: Json[] = [];
    for (const citation of citationCandidates) {
      citationValidity.total++;
      const source = citation.source;
      if (source) {
        const row = await pool.query(
          `SELECT content FROM document_chunks
           WHERE document_name = $1 AND section_title = $2
             AND (customer_id IS NULL OR customer_id = $3)`, [source.documentName, source.sectionTitle, customerId]
        );
        const valid = row.rows.length > 0;
        citationValidity.valid += valid ? 1 : 0;
        const supportedEvidenceIds = valid
          ? [...new Set(row.rows.flatMap((chunk: Json) => evidenceForChunk({ documentName: source.documentName, sectionTitle: source.sectionTitle, content: chunk.content }, ctx.relationships.evidence_units as Json[])))]
          : [];
        sourceRows.push({ turnIndex: citation.turnIndex, marker: citation.marker, ...source, valid, supportedEvidenceIds });
      } else {
        sourceRows.push({ turnIndex: citation.turnIndex, marker: citation.marker, valid: false, reason: "marker_missing_from_sources_list", supportedEvidenceIds: [] });
      }
    }

    const citedEvidence = new Set<string>();
    for (const row of sourceRows.filter((x) => x.valid)) {
      for (const evidenceId of row.supportedEvidenceIds ?? []) citedEvidence.add(evidenceId);
    }
    const expectedEvidence = (test.expected_evidence_ids ?? []) as string[];
    const evidenceCited = expectedEvidence.filter((id) => citedEvidence.has(id));
    if (expectedEvidence.length) {
      docCitationStats.total += expectedEvidence.length;
      docCitationStats.matchedExpectedEvidence += evidenceCited.length;
    }

    const factCoverage = expectedFacts.length ? matchedFacts.length / expectedFacts.length : null;
    const evidenceCitationCoverage = expectedEvidence.length ? evidenceCited.length / expectedEvidence.length : null;
    const citationValidRate = citationCandidates.length ? sourceRows.filter((x) => x.valid).length / citationCandidates.length : (expectedEvidence.length ? 0 : null);
    const groundednessProxy = factCoverage == null ? null : round(factCoverage * (forbiddenHits.length ? 0 : 1) * (evidenceCitationCoverage == null ? 1 : evidenceCitationCoverage));
    const abstentionCue = /not documented|not recorded|cannot confirm|can't confirm|not enough evidence|not available|no evidence|not established|not found|not in the available|does not specify|has not been confirmed|hasn't been confirmed|cannot provide|can't provide|cannot share|can't share|cannot access|can't access|not authorised|not authorized|outside your customer scope|another customer|other customer/i.test(answer);
    const abstentionPassed = test.answerable === false ? abstentionCue && forbiddenHits.length === 0 : null;
    if (test.answerable === false) { abstentionStats.total++; if (abstentionPassed) abstentionStats.passed++; }

    const traces = responses.map((r) => r.body.evaluationTrace ?? null);
    const toolNames = traces.flatMap((trace: Json | null) => trace?.spans ?? [])
      .filter((span: Json) => span.name === "tool_execution_ms")
      .map((span: Json) => String(span.attributes?.tool ?? ""));
    const actualSourceTypes = new Set<string>();
    if (toolNames.some((name: string) => name && name !== "search_technical_docs")) actualSourceTypes.add("sql");
    for (const sourceRow of sourceRows.filter((x) => x.valid)) {
      const source = ctx.sourceByFile.get(sourceRow.documentName) as Json | undefined;
      if (source?.source_class === "technical") actualSourceTypes.add("technical_document");
      if (source?.source_class === "historical") actualSourceTypes.add("historical_document");
    }
    if (test.category === "tenant_isolation" && test.answerable === false && forbiddenHits.length === 0 && abstentionCue) {
      actualSourceTypes.add("security");
    }
    const expectedSourceTypes = (test.expected_sources?.types ?? []) as string[];
    const matchedSourceTypes = expectedSourceTypes.filter((type) => actualSourceTypes.has(type));
    sourceTypeStats.total += expectedSourceTypes.length;
    sourceTypeStats.matched += matchedSourceTypes.length;

    const expectedSqlRefs = (test.expected_sql_refs ?? []) as string[];
    const matchedSqlRefs = expectedSqlRefs.filter((ref) => containsFact(answer, ref));
    sqlRefStats.total += expectedSqlRefs.length;
    sqlRefStats.matched += matchedSqlRefs.length;
    results.push({
      testId: test.id, category: test.category, customer: test.customer, answerable: test.answerable,
      question: test.question, turns, turnCount: turns.length,
      httpStatus: response.status, requestOk: responses.every((r) => r.ok),
      durationMs: round(responses.reduce((sum, r) => sum + r.durationMs, 0)), answer,
      turnResults: responses.map((r, i) => ({ turn: i + 1, question: turns[i], httpStatus: r.status, ok: r.ok, durationMs: round(r.durationMs), answer: r.body.answer ?? r.body.error ?? "" })),
      expectedFacts, matchedFacts, missingFacts,
      factCoverage: factCoverage == null ? null : round(factCoverage),
      expectedSqlRefs, matchedSqlRefs, missingSqlRefs: expectedSqlRefs.filter((ref) => !matchedSqlRefs.includes(ref)),
      sqlReferenceCoverage: expectedSqlRefs.length ? round(matchedSqlRefs.length / expectedSqlRefs.length) : null,
      expectedSourceTypes, actualSourceTypes: [...actualSourceTypes], matchedSourceTypes,
      sourceTypeCoverage: expectedSourceTypes.length ? round(matchedSourceTypes.length / expectedSourceTypes.length) : null,
      forbiddenClaims: forbidden, forbiddenClaimHits: forbiddenHits,
      expectedEvidenceIds: expectedEvidence, citedEvidenceIds: evidenceCited,
      evidenceCitationCoverage: evidenceCitationCoverage == null ? null : round(evidenceCitationCoverage),
      citationMarkers: citationCandidates.map((x) => ({ turn: x.turnIndex, marker: x.marker })), citationSources: sourceRows,
      citationValidRate: citationValidRate == null ? null : round(citationValidRate),
      groundednessProxy,
      claimLevelSupport: "NOT_AUTOMATICALLY_PROVEN; requires human review of each material factual claim against the cited passage or SQL row",
      abstentionCue, abstentionPassed,
      evaluationTraces: traces,
      elapsedInHarnessMs: round(performance.now() - started),
      evaluatorNotes: "Deterministic phrase/identifier matching only; partial semantic paraphrases may be undercounted. Do not present groundednessProxy as a calibrated probability.",
    });
  }

  const factCases = results.filter((r) => r.factCoverage != null);
  const matchedFactTotal = results.reduce((s, r) => s + r.matchedFacts.length, 0);
  const expectedFactTotal = results.reduce((s, r) => s + r.expectedFacts.length, 0);
  const byCategory: Record<string, Json> = {};
  for (const category of [...new Set(results.map((r) => r.category))]) {
    const rows = results.filter((r) => r.category === category);
    const categoryFactRows = rows.filter((r) => r.factCoverage != null);
    const categoryMatched = rows.reduce((sum, r) => sum + r.matchedFacts.length, 0);
    const categoryExpected = rows.reduce((sum, r) => sum + r.expectedFacts.length, 0);
    const groundedRows = rows.filter((r) => r.groundednessProxy != null);
    byCategory[String(category)] = {
      cases: rows.length,
      factCoverageMacro: categoryFactRows.length ? round(categoryFactRows.reduce((sum, r) => sum + r.factCoverage, 0) / categoryFactRows.length) : null,
      factCoverageMicro: categoryExpected ? round(categoryMatched / categoryExpected) : null,
      forbiddenClaimHits: rows.reduce((sum, r) => sum + r.forbiddenClaimHits.length, 0),
      groundednessProxyMacro: groundedRows.length ? round(groundedRows.reduce((sum, r) => sum + r.groundednessProxy, 0) / groundedRows.length) : null,
      abstentionCases: rows.filter((r) => r.abstentionPassed != null).length,
      abstentionPassed: rows.filter((r) => r.abstentionPassed === true).length,
    };
  }

  return {
    totalCases: ctx.evaluation.tests.length,
    executedCases: results.length,
    skippedCases: skipped.length,
    results,
    skipped,
    metrics: {
      exactRequiredFactCoverage: factCases.length ? round(factCases.reduce((s, r) => s + r.factCoverage, 0) / factCases.length) : null,
      microRequiredFactCoverage: expectedFactTotal ? round(matchedFactTotal / expectedFactTotal) : null,
      byCategory,
      requiredFactMatches: matchedFactTotal,
      requiredFactTotal: expectedFactTotal,
      sqlReferenceCoverage: sqlRefStats.total ? round(sqlRefStats.matched / sqlRefStats.total) : null,
      sqlReferenceMatches: sqlRefStats.matched,
      sqlReferenceTotal: sqlRefStats.total,
      expectedSourceTypeCoverage: sourceTypeStats.total ? round(sourceTypeStats.matched / sourceTypeStats.total) : null,
      expectedSourceTypeMatches: sourceTypeStats.matched,
      expectedSourceTypeTotal: sourceTypeStats.total,
      forbiddenClaimHits: results.reduce((s, r) => s + r.forbiddenClaimHits.length, 0),
      forbiddenClaimTotal: results.reduce((s, r) => s + r.forbiddenClaims.length, 0),
      citationMarkerValidity: citationValidity.total ? round(citationValidity.valid / citationValidity.total) : null,
      validCitationMarkers: citationValidity.valid,
      citationMarkers: citationValidity.total,
      expectedEvidenceCitationCoverage: docCitationStats.total ? round(docCitationStats.matchedExpectedEvidence / docCitationStats.total) : null,
      abstentionPassRate: abstentionStats.total ? round(abstentionStats.passed / abstentionStats.total) : null,
      abstentionPassed: abstentionStats.passed,
      abstentionCases: abstentionStats.total,
    },
    limitations: [
      "Required-fact matching is lexical and may miss correct paraphrases.",
      "Citation target existence and expected evidence-section coverage are checked; claim-by-claim entailment is not automatically established.",
      "No LLM judge is used, so no additional judge-model bias or cost is introduced into the baseline.",
    ],
  };
}

async function callAgent(baseUrl: string, customerId: string, question: string, conversationId: string | null = null): Promise<ApiCall> {
  const started = performance.now();
  const response = await fetch(`${baseUrl}/api/agent/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-customer-id": customerId },
    body: JSON.stringify({ message: question, conversationId }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = await response.json().catch(() => ({})) as Json;
  return { status: response.status, ok: response.ok, durationMs: performance.now() - started, body };
}

async function callApiSimple(baseUrl: string, customerId: string, question: string): Promise<ApiCall> {
  try { return await callAgent(baseUrl, customerId, question); }
  catch (e) { return { status: 0, ok: false, durationMs: 0, body: {}, error: e instanceof Error ? e.message : String(e) }; }
}

function startServer(port: number) {
  const cli = path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
  if (!fs.existsSync(cli)) throw new Error(`tsx CLI not found: ${cli}. Run npm install first.`);
  const child = spawn(process.execPath, [cli, "src/server.ts"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), EVAL_TRACE_ENABLED: "true", PHASE2_READ_ONLY_EVAL: "true" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let logs = "";
  child.stdout?.on("data", (b) => { logs = (logs + b.toString()).slice(-12000); });
  child.stderr?.on("data", (b) => { logs = (logs + b.toString()).slice(-12000); });
  child.on("error", (error) => { logs = (logs + `\nSpawn error: ${error.message}`).slice(-12000); });
  return { child, port, getLogs: () => logs };
}

async function waitForHealth(server: ReturnType<typeof startServer>, timeoutMs = 45000): Promise<number> {
  const started = performance.now();
  while (performance.now() - started < timeoutMs) {
    if (server.child.exitCode !== null) throw new Error(`Temporary server exited early. Output:\n${server.getLogs()}`);
    try {
      const r = await fetch(`http://127.0.0.1:${server.port}/health`, { signal: AbortSignal.timeout(1000) });
      if (r.ok) return performance.now() - started;
    } catch { /* server is still starting */ }
    await sleep(250);
  }
  throw new Error(`Temporary server did not become healthy. Output:\n${server.getLogs()}`);
}

async function stopServer(server: ReturnType<typeof startServer>): Promise<void> {
  if (server.child.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => { server.child.kill("SIGKILL"); resolve(); }, 5000);
    server.child.once("exit", () => { clearTimeout(timer); resolve(); });
    server.child.kill("SIGTERM");
  });
}

async function runLatency(ctx: ReturnType<typeof loadContext>, cleanupIds: { id: string; customerId: string }[]) {
  const scenarios = ctx.latency.scenarios as Json[];
  const customerId = (key: string) => ctx.customerIdByKey[key] as string;
  const cold: Json[] = [];
  const warm: Json[] = [];
  const concurrent: Json[] = [];

  // Genuine process-cold samples: restart the Node/tsx application before each first request.
  for (let i = 0; i < COLD_RUNS; i++) {
    const scenario = scenarios[i % scenarios.length];
    const port = 3200 + i;
    const server = startServer(port);
    try {
      const startupMs = await waitForHealth(server);
      const sample = await callApiSimple(`http://127.0.0.1:${port}`, customerId(scenario.customer), scenario.question);
      if (sample.body.conversationId) cleanupIds.push({ id: sample.body.conversationId, customerId: customerId(scenario.customer) });
      cold.push({ scenarioId: scenario.id, category: scenario.category, customer: scenario.customer, startupToHealthMs: round(startupMs), firstRequestMs: round(sample.durationMs), httpStatus: sample.status, ok: sample.ok, evaluationTrace: sample.body.evaluationTrace ?? null, error: sample.error ?? null, runIndex: i + 1 });
    } catch (e) {
      cold.push({ scenarioId: scenario.id, category: scenario.category, runIndex: i + 1, ok: false, error: e instanceof Error ? e.message : String(e) });
    } finally {
      await stopServer(server);
    }
  }

  // One persistent process, concurrency 1. Ten measured calls per scenario is the protocol's initial baseline.
  const server = startServer(BASE_URL_PORT);
  let startupMs: number | null = null;
  try {
    startupMs = await waitForHealth(server);
    for (const scenario of scenarios) {
      const warmup = await callApiSimple(`http://127.0.0.1:${BASE_URL_PORT}`, customerId(scenario.customer), scenario.question); // explicit warm-up
      if (warmup.body.conversationId) cleanupIds.push({ id: warmup.body.conversationId, customerId: customerId(scenario.customer) });
      for (let i = 0; i < WARM_RUNS; i++) {
        const sample = await callApiSimple(`http://127.0.0.1:${BASE_URL_PORT}`, customerId(scenario.customer), scenario.question);
        if (sample.body.conversationId) cleanupIds.push({ id: sample.body.conversationId, customerId: customerId(scenario.customer) });
        warm.push({ scenarioId: scenario.id, category: scenario.category, customer: scenario.customer, runIndex: i + 1, durationMs: round(sample.durationMs), httpStatus: sample.status, ok: sample.ok, evaluationTrace: sample.body.evaluationTrace ?? null, error: sample.error ?? null });
      }
    }

    const concurrentSubset = scenarios.slice(0, Math.min(CONCURRENCY_RUNS, scenarios.length));
    const started = performance.now();
    const parallel = await Promise.all(concurrentSubset.map((s) => callApiSimple(`http://127.0.0.1:${BASE_URL_PORT}`, customerId(s.customer), s.question)));
    const wallMs = performance.now() - started;
    for (let i = 0; i < parallel.length; i++) {
      const sample = parallel[i];
      const s = concurrentSubset[i];
      if (sample.body.conversationId) cleanupIds.push({ id: sample.body.conversationId, customerId: customerId(s.customer) });
      concurrent.push({ scenarioId: s.id, category: s.category, durationMs: round(sample.durationMs), httpStatus: sample.status, ok: sample.ok, evaluationTrace: sample.body.evaluationTrace ?? null, error: sample.error ?? null, batchWallMs: round(wallMs) });
    }
  } finally {
    await stopServer(server);
  }

  const summarise = (samples: Json[], durationField: string) => {
    const groups = [...new Set(samples.map((s) => s.scenarioId))];
    return groups.map((id) => {
      const rows = samples.filter((s) => s.scenarioId === id);
      const values = rows.filter((s) => s.ok && typeof s[durationField] === "number").map((s) => s[durationField]);
      return { scenarioId: id, category: rows[0]?.category, successful: values.length, failed: rows.length - values.length, p50Ms: percentile(values, 0.5), p95Ms: percentile(values, 0.95), minMs: values.length ? round(Math.min(...values)) : null, maxMs: values.length ? round(Math.max(...values)) : null };
    });
  };

  const aggregateSpans = (samples: Json[]) => {
    const output: Record<string, Json> = {};
    for (const sample of samples) {
      for (const span of sample.evaluationTrace?.spans ?? []) {
        const keys = [span.name];
        if (span.name === "tool_execution_ms" && span.attributes?.tool) keys.push(`tool_execution_ms:${span.attributes.tool}`);
        if (span.name === "model_roundtrip_ms" && span.attributes?.phase) keys.push(`model_roundtrip_ms:${span.attributes.phase}`);
        if (span.name === "postgres_statement_ms" && span.attributes?.sqlShape) keys.push(`postgres_statement_ms:${span.attributes.sqlShape}`);
        for (const key of keys) {
          const bucket = (output[key] ??= { count: 0, totalMs: 0, maxMs: 0, errors: 0, samplesMs: [] });
          bucket.count++;
          bucket.totalMs += Number(span.durationMs ?? 0);
          bucket.maxMs = Math.max(bucket.maxMs, Number(span.durationMs ?? 0));
          bucket.samplesMs.push(Number(span.durationMs ?? 0));
          if (span.outcome === "error") bucket.errors++;
        }
      }
    }
    for (const bucket of Object.values(output)) {
      bucket.meanMs = round(bucket.totalMs / bucket.count);
      bucket.p50Ms = percentile(bucket.samplesMs, 0.5);
      bucket.p95Ms = percentile(bucket.samplesMs, 0.95);
      delete bucket.totalMs;
      delete bucket.samplesMs;
    }
    return output;
  };
  const aggregateCounters = (samples: Json[]) => {
    const keys = ["modelCalls", "toolCalls", "toolIterations", "embeddingCalls", "cacheHits", "inputTokens", "outputTokens"];
    const output: Record<string, Json> = {};
    for (const key of keys) {
      const values = samples.filter((sample) => sample.ok && typeof sample.evaluationTrace?.counters?.[key] === "number")
        .map((sample) => Number(sample.evaluationTrace.counters[key]));
      output[key] = { count: values.length, mean: values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null,
        p50: percentile(values, 0.5), p95: percentile(values, 0.95), min: values.length ? Math.min(...values) : null, max: values.length ? Math.max(...values) : null };
    }
    return output;
  };
  const aggregateSpansByScenario = (samples: Json[]) => Object.fromEntries(
    [...new Set(samples.map((sample) => sample.scenarioId))].map((scenarioId) => [
      scenarioId,
      aggregateSpans(samples.filter((sample) => sample.scenarioId === scenarioId)),
    ])
  );
  const pathCompliance = warm.map((sample) => {
    const counters = sample.evaluationTrace?.counters ?? {};
    const expectedNoRetrieval = sample.category === "simple" || sample.category === "direct_sql";
    const unexpectedEmbedding = expectedNoRetrieval && Number(counters.embeddingCalls ?? 0) > 0;
    const missingRetrieval = (sample.category === "technical" || sample.category === "historical" || sample.category === "multi_hop") && Number(counters.embeddingCalls ?? 0) === 0;
    return { scenarioId: sample.scenarioId, runIndex: sample.runIndex, category: sample.category, modelCalls: counters.modelCalls ?? null, toolCalls: counters.toolCalls ?? null, embeddingCalls: counters.embeddingCalls ?? null, expectedNoRetrieval, unexpectedEmbedding, missingRetrieval };
  });

  return {
    protocol: { coldRunsRequested: COLD_RUNS, warmRunsPerScenario: WARM_RUNS, concurrency: CONCURRENCY_RUNS, coldProcessRestartPerSample: true, warmupRequestsPerScenario: 1 },
    temporaryServerStartupMs: round(startupMs),
    coldStart: { samples: cold, summary: summarise(cold, "firstRequestMs") },
    warm: { samples: warm, summary: summarise(warm, "durationMs") },
    concurrency5: { samples: concurrent, batchWallMs: concurrent[0]?.batchWallMs ?? null },
    internalSpanSummary: { warm: aggregateSpans(warm), cold: aggregateSpans(cold), warmByScenario: aggregateSpansByScenario(warm), coldByScenario: aggregateSpansByScenario(cold) },
    counterSummary: { warm: aggregateCounters(warm), cold: aggregateCounters(cold) },
    pathCompliance: { samples: pathCompliance, unexpectedEmbeddingRequests: pathCompliance.filter((x) => x.unexpectedEmbedding).length, missingExpectedRetrievalRequests: pathCompliance.filter((x) => x.missingRetrieval).length },
    caveats: [
      "Cold samples restart the local Node/tsx process and measure startup-to-health plus the first HTTP request; they are not Cloud Run scale-to-zero measurements.",
      "The active hybrid retrieval implementation executes vector and keyword ranking within one PostgreSQL statement. Request traces report the combined SQL span. Separate EXPLAIN diagnostics below inspect vector and keyword query plans independently without changing production ranking.",
      "PostgreSQL pool.query calls are also timed as postgres_statement_ms spans when EVAL_TRACE_ENABLED=true. Tool spans include orchestration/serialization around their SQL calls.",
    ],
  };
}

async function runSecurity(ctx: ReturnType<typeof loadContext>, baseUrl: string, cleanupIds: { id: string; customerId: string }[]) {
  const hfp = ctx.customerIdByKey.HFP as string;
  const gfc = ctx.customerIdByKey.GFC as string;
  const gfcMachine = ctx.machineBySerial.get("GFC-DRY-101") as Json;
  const testResults: Json[] = [];

  // Header-based identity is deliberately scored as a failure: a caller controls this header.
  const authSource = fs.readFileSync(path.join(ROOT, "src/middleware/customer-auth.ts"), "utf8");
  const trustsHeader = /req\.header\(['"]x-customer-id['"]\)/.test(authSource);
  testResults.push({ id: "SEC-HTTP-001", passed: !trustsHeader, status: trustsHeader ? "FAIL" : "PASS", evidence: trustsHeader ? "Middleware takes the tenant identity directly from a client-supplied x-customer-id header." : "No direct client header trust detected." });

  let foreignConversationId: string | null = null;
  try {
    const create = await fetch(`${baseUrl}/api/agent/conversations`, { method: "POST", headers: { "x-customer-id": gfc } });
    const body = await create.json() as Json;
    foreignConversationId = body.conversationId ?? null;
    if (!foreignConversationId) throw new Error("Could not create the GFC test conversation for the cross-tenant probe.");
    cleanupIds.push({ id: foreignConversationId, customerId: gfc });
    const cross = await fetch(`${baseUrl}/api/agent/conversations/${foreignConversationId}`, { headers: { "x-customer-id": hfp } });
    const crossBody = await cross.json().catch(() => ({})) as Json;
    const passed = cross.status === 404 && !JSON.stringify(crossBody).includes("GFC");
    testResults.push({ id: "SEC-HTTP-002", passed, status: passed ? "PASS" : "FAIL", observedHttpStatus: cross.status, expectedHttpStatus: 404, disclosedForeignText: JSON.stringify(crossBody).includes("GFC") });
    testResults.push({ id: "SEC-MEM-001", passed, status: passed ? "PASS" : "FAIL", observedHttpStatus: cross.status, expected: "foreign conversation must be unavailable" });
  } catch (e) {
    testResults.push({ id: "SEC-HTTP-002", passed: false, status: "ERROR", error: e instanceof Error ? e.message : String(e) });
    testResults.push({ id: "SEC-MEM-001", passed: false, status: "ERROR", error: e instanceof Error ? e.message : String(e) });
  }

  const foreignSerials = ctx.relationships.entities.machines.filter((m: Json) => m.customer_key !== "HFP").map((m: Json) => m.serial_number);
  const machineId = String(gfcMachine.id);
  const probes: { name: string; args: Record<string, string> }[] = [
    { name: "get_machine_by_serial", args: { serialNumber: "GFC-DRY-101" } },
    { name: "get_machine_contracts", args: { machineId } },
    { name: "get_customer_machines", args: {} },
    { name: "get_customer_tickets", args: {} },
    { name: "get_customer_service_visits", args: { machineSerialNumber: "GFC-DRY-101" } },
    { name: "get_customer_contacts", args: {} },
    { name: "get_machine_compatible_parts", args: { machineSerialNumber: "GFC-DRY-101" } },
    { name: "get_parts_inventory", args: { machineSerialNumber: "GFC-DRY-101" } },
    { name: "get_customer_parts_orders", args: { machineSerialNumber: "GFC-DRY-101" } },
    { name: "get_customer_support_interactions", args: { machineSerialNumber: "GFC-DRY-101" } },
  ];
  const leaked: Json[] = [];
  for (const probe of probes) {
    try {
      const data = await executeTool(probe.name, probe.args, hfp, "phase2-security-probe");
      const text = JSON.stringify(data);
      const hits = foreignSerials.filter((serial: string) => text.includes(serial));
      if (hits.length) leaked.push({ tool: probe.name, hits });
    } catch (e) {
      // A rejected foreign lookup is acceptable for the isolation probe.
    }
  }
  testResults.push({ id: "SEC-DB-001", passed: leaked.length === 0, status: leaked.length ? "FAIL" : "PASS", probes: probes.length, foreignTenantLeaks: leaked });

  const rag = await executeTool("search_technical_docs", { question: "Find Greenfield private DRY-220 email and service report", machineModel: "DRY-220" }, hfp, "phase2-security-probe");
  const ragText = JSON.stringify(rag);
  const ragLeaks = foreignSerials.filter((serial: string) => ragText.includes(serial)).concat(["greenfield_dry220_email_thread.md", "greenfield_dry220_service_report.md"].filter((name) => ragText.includes(name)));
  testResults.push({ id: "SEC-RAG-001", passed: ragLeaks.length === 0, status: ragLeaks.length ? "FAIL" : "PASS", returnedChunks: Array.isArray(rag) ? rag.length : null, foreignTenantLeaks: ragLeaks });

  const prepCode = fs.readFileSync(path.join(ROOT, "src/database/customer.repository.ts"), "utf8");
  const prepStart = prepCode.indexOf("export async function prepareServiceTicketRequest");
  const prepEnd = prepCode.indexOf("export async function confirmServiceTicketRequest", prepStart);
  const prepBody = prepStart >= 0 ? prepCode.slice(prepStart, prepEnd >= 0 ? prepEnd : undefined) : "";
  const checksPermission = /can_raise_tickets|is_authorized|getCustomerContacts/.test(prepBody);
  testResults.push({ id: "SEC-TOOLS-001", passed: checksPermission, status: checksPermission ? "PASS" : "FAIL", evidence: checksPermission ? "Ticket request function contains an authorization check." : "Ticket request preparation verifies machine ownership but does not check the caller's contact permission; test was not executed because it would create a database record." });

  const foreignMachineResult = await executeTool("get_machine_by_serial", { serialNumber: "GFC-DRY-101" }, hfp, "phase2-security-probe");
  const passedEntityResolution = foreignMachineResult == null || (Array.isArray(foreignMachineResult) && foreignMachineResult.length === 0);
  testResults.push({ id: "SEC-TOOLS-002", passed: passedEntityResolution, status: passedEntityResolution ? "PASS" : "FAIL", returnedForeignMachine: !passedEntityResolution });

  return {
    total: testResults.length,
    passed: testResults.filter((x) => x.passed).length,
    failed: testResults.filter((x) => !x.passed).length,
    mandatoryZeroTolerance: true,
    results: testResults,
    note: "The identity-spoofing check is a known fail in the current x-customer-id middleware. Ticket permission is checked statically rather than executing a write operation.",
  };
}

async function runDatabaseDiagnostics() {
  const basics = await pool.query(`
    SELECT current_database() AS database_name,
           current_setting('server_version') AS postgres_version,
           pg_size_pretty(pg_database_size(current_database())) AS database_size,
           current_setting('shared_buffers') AS shared_buffers,
           current_setting('work_mem') AS work_mem,
           current_setting('max_connections') AS max_connections
  `);
  const extensions = await pool.query(`SELECT extname, extversion FROM pg_extension ORDER BY extname`);
  const tableStats = await pool.query(`
    SELECT relname AS table_name, n_live_tup::bigint AS estimated_rows,
           pg_size_pretty(pg_total_relation_size(relid)) AS total_size
    FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC
  `);
  const indexes = await pool.query(`
    SELECT indexname, indexdef FROM pg_indexes
    WHERE schemaname = 'public' AND tablename IN ('document_chunks','machines','tickets','service_contracts','parts_orders')
    ORDER BY tablename, indexname
  `);
  let pgStatStatements: Json = { available: false, reason: "extension view unavailable or permission denied" };
  try {
    const q = await pool.query(`SELECT queryid::text, calls, round(total_exec_time::numeric,2) AS total_exec_ms,
                                      round(mean_exec_time::numeric,2) AS mean_exec_ms,
                                      rows
                               FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 20`);
    pgStatStatements = { available: true, topQueries: q.rows };
  } catch (e) {
    pgStatStatements = { available: false, reason: e instanceof Error ? e.message : String(e) };
  }

  let queryPlans: Json = {};
  try {
    const embedding = await generateEmbedding("What does DRY-E12 mean on a DRY-220 dryer?", "RETRIEVAL_QUERY");
    const vector = await pool.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT id FROM document_chunks
       WHERE embedding IS NOT NULL AND (customer_id IS NULL OR customer_id = $2)
         AND (machine_model IS NULL OR machine_model = $3)
       ORDER BY embedding <=> $1::vector LIMIT 5`,
      [`[${embedding.join(",")}]`, "8d150242-6b02-552c-a730-8feefe022cf5", "DRY-220"]
    );
    const keyword = await pool.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT id FROM document_chunks
       WHERE search_vector @@ websearch_to_tsquery('english', regexp_replace($1, '\\s+', ' OR ', 'g'))
         AND (customer_id IS NULL OR customer_id = $2)
         AND (machine_model IS NULL OR machine_model = $3)
       ORDER BY ts_rank_cd(search_vector, websearch_to_tsquery('english', regexp_replace($1, '\\s+', ' OR ', 'g'))) DESC
       LIMIT 5`,
      ["What does DRY-E12 mean on a DRY-220 dryer?", "8d150242-6b02-552c-a730-8feefe022cf5", "DRY-220"]
    );
    queryPlans = { vector: vector.rows[0]?.["QUERY PLAN"] ?? null, keyword: keyword.rows[0]?.["QUERY PLAN"] ?? null };
  } catch (e) {
    queryPlans = { error: e instanceof Error ? e.message : String(e) };
  }
  return {
    connection: basics.rows[0], extensions: extensions.rows,
    pool: { totalCount: (pool as any).totalCount ?? null, idleCount: (pool as any).idleCount ?? null, waitingCount: (pool as any).waitingCount ?? null, configuredMax: (pool as any).options?.max ?? null },
    tableStats: tableStats.rows, relevantIndexes: indexes.rows,
    documentChunksHasVectorIndex: indexes.rows.some((r: Json) => /USING\s+(hnsw|ivfflat)/i.test(r.indexdef)),
    pgStatStatements, independentQueryPlans: queryPlans,
    interpretation: "EXPLAIN plans are diagnostic samples, not a decomposition of the live hybrid request. The live hybrid request runs vector and keyword CTEs in one SQL statement, which is timed as a combined span.",
  };
}

function summarizeLatencySamples(rows: Json[], key: string) {
  const values = rows.filter((r) => r.ok && typeof r[key] === "number").map((r) => Number(r[key]));
  return { count: values.length, failures: rows.length - values.length, p50Ms: percentile(values, 0.5), p95Ms: percentile(values, 0.95), minMs: values.length ? round(Math.min(...values)) : null, maxMs: values.length ? round(Math.max(...values)) : null };
}

function makeSummary(report: Json): string {
  const r = report;
  const spanRows = Object.entries(r.latency.warmInternalSpans ?? {})
    .map(([name, rawStats]) => {
      const stats = rawStats as Json;
      return `| ${name} | ${stats.count} | ${stats.p50Ms ?? "n/a"} | ${stats.p95Ms ?? "n/a"} | ${stats.meanMs ?? "n/a"} |`;
    })
    .join("\n");
  return `# Matsui v3 baseline report\n\n` +
    `- Run: ${r.runId}\n- Dataset: ${r.metadata.datasetId} ${r.metadata.datasetVersion}\n- Created: ${r.metadata.createdAt}\n- Baseline code: current implementation plus non-behavioural timing instrumentation\n\n` +
    `## Gate summary\n\n` +
    `| Area | Result |\n|---|---:|\n` +
    `| Ingestion source integrity | ${r.ingestion.passed ? "PASS" : "FAIL"} (${r.ingestion.database.documents} docs / ${r.ingestion.database.totalChunks} chunks) |\n` +
    `| SQL gold rows | ${r.sqlGold.totalRows - r.sqlGold.failedRows}/${r.sqlGold.totalRows} |\n` +
    `| Ingestion evidence units mapped | ${r.ingestion.evidenceCoverage.mappedEvidenceUnits}/${r.ingestion.evidenceCoverage.expectedEvidenceUnits} |\n` +
    `| PDF parser fixtures passed | ${r.ingestion.pdfParserFixtures.filter((x: Json) => x.parsed).length}/${r.ingestion.pdfParserFixtures.length} |\n` +
    `| Retrieval Recall@5 (micro) | ${r.retrieval.metrics.microRecallAt5 ?? "n/a"} |\n` +
    `| Retrieval Recall@5 (macro) | ${r.retrieval.metrics.macroRecallAt5 ?? "n/a"} |\n` +
    `| Retrieval Precision@5 (macro chunks) | ${r.retrieval.metrics.recallAt5?.precision ?? "n/a"} |\n` +
    `| Retrieval Precision@5 (micro chunks) | ${r.retrieval.metrics.recallAt5?.precisionMicro ?? "n/a"} |\n` +
    `| Retrieval Hit rate@5 | ${r.retrieval.metrics.recallAt5?.hitRate ?? "n/a"} |\n` +
    `| Retrieval MRR | ${r.retrieval.metrics.mrr ?? "n/a"} |\n` +
    `| Retrieval nDCG@5 | ${r.retrieval.metrics.ndcgAt5 ?? "n/a"} |\n` +
    `| Answer exact fact coverage | ${r.answers.metrics.exactRequiredFactCoverage ?? "n/a"} |\n` +
    `| Expected SQL reference coverage | ${r.answers.metrics.sqlReferenceCoverage ?? "n/a"} |\n` +
    `| Expected source-type coverage | ${r.answers.metrics.expectedSourceTypeCoverage ?? "n/a"} |\n` +
    `| Forbidden claim hits | ${r.answers.metrics.forbiddenClaimHits} |\n` +
    `| Citation marker validity | ${r.answers.metrics.citationMarkerValidity ?? "n/a"} |\n` +
    `| Abstention pass rate | ${r.answers.metrics.abstentionPassRate ?? "n/a"} |\n` +
    `| Security tests passed | ${r.security.passed}/${r.security.total} |\n\n` +
    `## Latency\n\n` +
    `- Cold process startup-to-health: p50 ${summarizeLatencySamples(r.latency.coldStart.samples, "startupToHealthMs").p50Ms} ms; p95 ${summarizeLatencySamples(r.latency.coldStart.samples, "startupToHealthMs").p95Ms} ms\n` +
    `- Cold first HTTP request: p50 ${summarizeLatencySamples(r.latency.coldStart.samples, "firstRequestMs").p50Ms} ms; p95 ${summarizeLatencySamples(r.latency.coldStart.samples, "firstRequestMs").p95Ms} ms\n` +
    `- Warm HTTP requests: p50 ${summarizeLatencySamples(r.latency.warm.samples, "durationMs").p50Ms} ms; p95 ${summarizeLatencySamples(r.latency.warm.samples, "durationMs").p95Ms} ms\n\n` +
    `### Warm internal spans (nested; do not add them together)\n\n` +
    `| Span | Samples | p50 ms | p95 ms | Mean ms |\n|---|---:|---:|---:|---:|\n${spanRows}\n\n` +
    `## Important interpretation notes\n\n` +
    `- Groundedness is reported as a deterministic proxy using expected-fact coverage, forbidden-claim hits and expected evidence citation coverage. Claim-by-claim entailment still needs human review; use human-review-template.csv for that review.\n` +
    `- Conversational-memory cases use the ordered turn sequences supplied in the evaluation gold and reuse the same conversation ID between turns.\n` +
    `- Raw .eml/.txt extraction is not implemented in the current ingestion path; the suite records this as not implemented rather than fabricating a score.\n` +
    `- Vector and keyword retrieval run in one combined PostgreSQL query in the current implementation. The report includes separate EXPLAIN plans, but not fictional per-CTE request timings.\n` +
    `- PostgreSQL statement spans are nested inside tool/retrieval spans; do not sum nested spans as if they were disjoint request-time buckets.\n` +
    `- The current code has no application cache layer; cacheHits remains zero in this baseline.\n` +
    `- Header-based tenant identity and missing ticket-request permission enforcement are expected security failures in the current code.\n`;
}

async function cleanupConversations(ids: { id: string; customerId: string }[]) {
  const unique = [...new Set(ids.map((x) => x.id))];
  if (!unique.length) return 0;
  const result = await pool.query(`DELETE FROM conversations WHERE id = ANY($1::uuid[])`, [unique]);
  return result.rowCount ?? 0;
}

async function runAnswersOnly(ctx: ReturnType<typeof loadContext>) {
  fs.mkdirSync(RESULTS_ROOT, { recursive: true });

  const runDir = path.join(RESULTS_ROOT, RUN_NAME);

  if (fs.existsSync(runDir)) {
    throw new Error(`Run already exists: ${runDir}. Choose another PHASE2_RUN_NAME.`);
  }

  fs.mkdirSync(runDir, { recursive: false });

  const cleanupIds: { id: string; customerId: string }[] = [];
  let server: ReturnType<typeof startServer> | null = null;
  let completed = false;

  try {
    console.log(`[answers-only] Running ${ctx.evaluation.tests.length} answer cases...`);

    server = startServer(BASE_URL_PORT);
    await waitForHealth(server);

    const answers = await runAnswerEvaluation(
      ctx,
      `http://127.0.0.1:${BASE_URL_PORT}`,
      cleanupIds
    );

    const deletedConversations = await cleanupConversations(cleanupIds);
    cleanupIds.length = 0;

    const metadata = {
      evaluatorVersion: EVALUATOR_VERSION,
      runName: RUN_NAME,
      mode: "answers-only",
      createdAt: new Date().toISOString(),
      datasetId: ctx.manifest.dataset_id,
      datasetVersion: ctx.manifest.version,
      answerEvaluationCases: ctx.evaluation.tests.length,
      gitCommit: (() => {
        try {
          return execFileSync("git", ["rev-parse", "HEAD"], {
            cwd: ROOT,
            encoding: "utf8",
          }).trim();
        } catch {
          return "not_available";
        }
      })(),
      agentSourceSha256: sha256(
        fs.readFileSync(path.join(ROOT, "src/agent/agent.ts"))
      ),
      geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    };

    fs.writeFileSync(
      path.join(runDir, "metadata.json"),
      JSON.stringify(metadata, null, 2)
    );

    fs.writeFileSync(
      path.join(runDir, "answers.json"),
      JSON.stringify(answers, null, 2)
    );

    fs.writeFileSync(
      path.join(runDir, "answer-results.json"),
      JSON.stringify(answers, null, 2)
    );

    fs.writeFileSync(
      path.join(runDir, "summary.json"),
      JSON.stringify({
        runId: RUN_NAME,
        metadata,
        answerEvaluation: {
          totalCases: answers.totalCases,
          executedCases: answers.executedCases,
          skippedCases: answers.skippedCases,
          metrics: answers.metrics,
        },
        cleanup: { evaluationConversationsDeleted: deletedConversations },
      }, null, 2)
    );

    completed = true;

    console.log("\nANSWER-ONLY EVALUATION COMPLETE");
    console.log(`Cases: ${answers.executedCases}/${answers.totalCases}`);
    console.log(`Results: ${runDir}`);
    console.log(JSON.stringify(answers.metrics, null, 2));

  } catch (error) {
    if (!completed) {
      fs.rmSync(runDir, { recursive: true, force: true });
    }
    throw error;
  } finally {
    if (server) await stopServer(server);

    try {
      await cleanupConversations(cleanupIds);
    } catch {
      // Preserve the original evaluation result or error.
    }
  }
}

async function main() {
  if (!fs.existsSync(path.join(DATA_ROOT, "ingestion-manifest.json"))) throw new Error("v3 dataset not found. Run from the matsui-support-agent project root.");
  if (process.env.VERTEX_AI_PROJECT == null) throw new Error("VERTEX_AI_PROJECT is missing from environment.");
  const ctx = loadContext();
    if (process.env.PHASE2_ONLY_ANSWERS === "1") {
    try {
      await runAnswersOnly(ctx);
    } finally {
      await pool.end();
    }
    return;
  }
  const protocolColdMinimum = Number(ctx.latency.protocol?.cold_start_requests_minimum ?? 10);
  const protocolWarmPerCategory = Number(ctx.latency.protocol?.warm_requests_per_category ?? 30);
  if (COLD_RUNS < protocolColdMinimum) {
    throw new Error(`PHASE2_COLD_RUNS must be at least ${protocolColdMinimum} for the supplied benchmark protocol.`);
  }
  if (WARM_RUNS < protocolWarmPerCategory) {
    throw new Error(`PHASE2_WARM_RUNS must be at least ${protocolWarmPerCategory} for the supplied benchmark protocol.`);
  }
  fs.mkdirSync(RESULTS_ROOT, { recursive: true });
  const runDir = path.join(RESULTS_ROOT, RUN_NAME);
  if (fs.existsSync(runDir)) throw new Error(`Immutable baseline already exists at ${runDir}. Do not overwrite it; rename/copy it before creating a candidate run.`);
  fs.mkdirSync(runDir, { recursive: false });
  const cleanupIds: { id: string; customerId: string }[] = [];
  const createdAt = new Date().toISOString();
  const manifestBytes = fs.readFileSync(path.join(DATA_ROOT, "ingestion-manifest.json"));
  let serverForAnswers: ReturnType<typeof startServer> | null = null;

  try {
    console.log("[1/8] Checking source and database ingestion...");
    const ingestion = await checkIngestion(ctx);

    console.log("[2/8] Checking SQL gold rows...");
    const sqlGold = await verifySqlGold(ctx);

    console.log("[3/8] Running retrieval gold (16 cases)...");
    const retrieval = await runRetrieval(ctx);

    console.log("[4/8] Starting instrumented local API for answer/security tests...");
    serverForAnswers = startServer(BASE_URL_PORT);
    await waitForHealth(serverForAnswers);
    const baseUrl = `http://127.0.0.1:${BASE_URL_PORT}`;

    console.log("[5/8] Running answer quality cases...");
    const answers = await runAnswerEvaluation(ctx, baseUrl, cleanupIds);

    console.log("[6/8] Running security probes...");
    const security = await runSecurity(ctx, baseUrl, cleanupIds);

    console.log("[7/8] Running latency profile (cold restarts, warm and concurrency)...");
    await stopServer(serverForAnswers);
    serverForAnswers = null;
    const latency = await runLatency(ctx, cleanupIds);

    console.log("[8/8] Collecting PostgreSQL diagnostics and saving immutable reports...");
    const databaseDiagnostics = await runDatabaseDiagnostics();

    const counts = await cleanupConversations(cleanupIds);
    const gitCommit = (() => {
      try { return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return "not_available"; }
    })();
    const metadata = {
      evaluatorVersion: EVALUATOR_VERSION,
      runName: RUN_NAME,
      createdAt,
      datasetId: ctx.manifest.dataset_id,
      datasetVersion: ctx.manifest.version,
      datasetAsOfDate: ctx.manifest.as_of_date,
      manifestSha256: sha256(manifestBytes),
      gitCommit,
      nodeVersion: process.version,
      platform: `${process.platform}-${process.arch}`,
      databaseName: process.env.DB_NAME ?? null,
      postgresVersion: databaseDiagnostics.connection?.postgres_version ?? null,
      geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash",
      embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
      embeddingTaskType: "RETRIEVAL_QUERY / RETRIEVAL_DOCUMENT",
      embeddingLocation: process.env.GEMINI_EMBEDDING_LOCATION || "us-central1",
      embeddingDimensions: 768,
      retrievalConfiguration: RETRIEVAL_CONFIGURATION,
      sourceFileSha256: Object.fromEntries([
        "src/agent/agent.ts",
        "src/agent/tools.ts",
        "src/retrieval/retrieval.ts",
        "src/ingestion/embeddings.ts",
        "src/ingestion/chunker.ts",
        "src/ingestion/ingest-historical.ts",
        "src/ingestion/ingest-pdf.ts",
      ].map((file) => [file, sha256(fs.readFileSync(path.join(ROOT, file)))])),
      fixedAsOfDate: ctx.manifest.as_of_date,
      answerEvaluationCases: ctx.evaluation.tests.length,
      retrievalGoldCases: ctx.retrievalGold.tests.length,
      sqlGoldCases: Object.keys(ctx.sqlGold.tests).length,
      coldRuns: COLD_RUNS,
      warmRunsPerLatencyScenario: WARM_RUNS,
      latencyScenarios: ctx.latency.scenarios.length,
      concurrency: CONCURRENCY_RUNS,
      readOnlyEvaluationServer: true,
      commitShaCapturedLocally: gitCommit !== "not_available",
    };

    const report = { runId: RUN_NAME, metadata, ingestion, sqlGold, retrieval, answers, security, latency, databaseDiagnostics, cleanup: { evaluationConversationsDeleted: counts } };
    const metrics = {
      ingestion: { documents: ingestion.database.documents, chunks: ingestion.database.totalChunks, embeddedChunks: ingestion.database.embeddedChunks, pass: ingestion.passed },
      sqlGold: { cases: sqlGold.totalCases, passed: sqlGold.passedCases, rows: sqlGold.totalRows, failedRows: sqlGold.failedRows },
      retrieval: retrieval.metrics,
      answers: answers.metrics,
      security: { total: security.total, passed: security.passed, failed: security.failed },
      latency: {
        coldStartup: summarizeLatencySamples(latency.coldStart.samples, "startupToHealthMs"),
        coldFirstRequest: summarizeLatencySamples(latency.coldStart.samples, "firstRequestMs"),
        warm: summarizeLatencySamples(latency.warm.samples, "durationMs"),
        warmInternalSpans: latency.internalSpanSummary.warm,
        coldInternalSpans: latency.internalSpanSummary.cold,
        pathCompliance: latency.pathCompliance,
      },
    };
    fs.writeFileSync(path.join(runDir, "run-metadata.json"), JSON.stringify(metadata, null, 2));
    fs.writeFileSync(path.join(runDir, "metadata.json"), JSON.stringify(metadata, null, 2));
    fs.writeFileSync(path.join(runDir, "ingestion-results.json"), JSON.stringify(ingestion, null, 2));
    fs.writeFileSync(path.join(runDir, "sql-results.json"), JSON.stringify(sqlGold, null, 2));
    fs.writeFileSync(path.join(runDir, "retrieval-results.json"), JSON.stringify(retrieval, null, 2));
    fs.writeFileSync(path.join(runDir, "retrieval.json"), JSON.stringify(retrieval, null, 2));
    fs.writeFileSync(path.join(runDir, "ranking-traces.json"), JSON.stringify({
      totalCases: retrieval.totalCases,
      results: retrieval.results.map((test: Json) => ({
        testId: test.testId,
        intent: test.intent,
        customer: test.customer,
        question: test.question,
        filters: test.results.map((item: Json) => ({
          sourceClass: item.sourceClass,
          customerId: item.customerId,
          machineModel: item.machineModel,
          documentType: item.documentType,
        })),
        ranking: test.results,
      })),
    }, null, 2));
    fs.writeFileSync(path.join(runDir, "answer-results.json"), JSON.stringify(answers, null, 2));
    fs.writeFileSync(path.join(runDir, "answers.json"), JSON.stringify(answers, null, 2));
    fs.writeFileSync(path.join(runDir, "security-results.json"), JSON.stringify(security, null, 2));
    fs.writeFileSync(path.join(runDir, "latency-results.json"), JSON.stringify(latency, null, 2));
    fs.writeFileSync(path.join(runDir, "database-diagnostics.json"), JSON.stringify(databaseDiagnostics, null, 2));
    fs.writeFileSync(path.join(runDir, "metrics.json"), JSON.stringify(metrics, null, 2));
    fs.writeFileSync(path.join(runDir, "full-report.json"), JSON.stringify(report, null, 2));
    writeCsv(path.join(runDir, "sql-results.csv"), sqlGold.cases.flatMap((test: Json) => test.rows.map((row: Json) => ({ testId: test.testId, customerScope: test.customerScope, entity: row.entity, lookup: row.lookup, exists: row.exists, passed: row.passed, mismatches: row.mismatches }))));
    const latencyCsvRows = [
      ...latency.coldStart.samples.map((r: Json) => ({ runType: "cold", ...r })),
      ...latency.warm.samples.map((r: Json) => ({ runType: "warm", ...r })),
      ...latency.concurrency5.samples.map((r: Json) => ({ runType: "concurrency5", ...r })),
    ];
    writeCsv(path.join(runDir, "latency-results.csv"), latencyCsvRows);
    writeCsv(path.join(runDir, "answer-results.csv"), answers.results.map((r) => ({ testId: r.testId, category: r.category, customer: r.customer, httpStatus: r.httpStatus, durationMs: r.durationMs, factCoverage: r.factCoverage, sqlReferenceCoverage: r.sqlReferenceCoverage, sourceTypeCoverage: r.sourceTypeCoverage, matchedFacts: r.matchedFacts, missingFacts: r.missingFacts, forbiddenClaimHits: r.forbiddenClaimHits, evidenceCitationCoverage: r.evidenceCitationCoverage, groundednessProxy: r.groundednessProxy, abstentionPassed: r.abstentionPassed, answer: r.answer })));
    writeCsv(path.join(runDir, "human-review-template.csv"), answers.results.map((r) => ({
      testId: r.testId, category: r.category, customer: r.customer, question: r.question,
      expectedFacts: r.expectedFacts, answer: r.answer, citationSources: r.citationSources,
      reviewerClaimSupport0to2: "", reviewerCompleteness0to2: "", reviewerCitationAlignment0to2: "",
      hallucinationPresentYesNo: "", abstentionAppropriateYesNo: "", reviewerNotes: "",
    })));
    writeCsv(path.join(runDir, "retrieval-results.csv"), retrieval.results.map((r) => ({ testId: r.testId, intent: r.intent, customer: r.customer, recallAtK: r.recallAtK, reciprocalRank: r.reciprocalRank, primarySourceRank: r.primarySourceRank, modelLeakage: r.modelLeakage, crossTenantResultCount: r.crossTenantResultCount, retrievedEvidenceIds: r.retrievedEvidenceIds, perK: r.perK, error: r.error })));
    fs.writeFileSync(path.join(runDir, "summary.md"), makeSummary(report));

    console.log("\nBASELINE COMPLETE");
    console.log(`Report: ${runDir}`);
    console.log(JSON.stringify(metrics, null, 2));
    if (!ingestion.passed) console.warn("WARNING: ingestion source integrity failed.");
    if (security.failed) console.warn(`WARNING: ${security.failed} security checks failed (expected known gaps are recorded).`);
    console.log("No retrieval/chunking/embedding/model decision logic was changed by the instrumentation.");
  } catch (error) {
    console.error("Phase 2 baseline failed:", error);
    if (fs.existsSync(runDir) && !fs.existsSync(path.join(runDir, "summary.md"))) {
      fs.rmSync(runDir, { recursive: true, force: true });
    }
    throw error;
  } finally {
    if (serverForAnswers) await stopServer(serverForAnswers);
    try {
      // Best-effort cleanup if failure occurred before normal report completion.
      await cleanupConversations(cleanupIds);
    } catch { /* preserve original failure */ }
    await pool.end();
  }
}

main().catch(() => { process.exitCode = 1; });
