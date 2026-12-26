import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  attachEvidenceIds,
  chunkBySections,
  estimateTokenCount,
} from '../dist/ingestion/chunker.js';
import {
  parseEmail,
  detectExplicitForwardReference,
} from '../dist/ingestion/extractors/email.js';
import { parseServiceReport } from '../dist/ingestion/extractors/service-report.js';
import { ingestHistoricalDocuments } from '../dist/ingestion/ingest-historical.js';
import { pool } from '../dist/database/db.js';

after(async () => {
  await pool.end();
});

test('structure-aware chunker preserves heading hierarchy and recognises fault codes without misclassifying model IDs', () => {
  const source = [
    '# DRY-220 Technical Manual',
    '## Error Codes',
    '### DHD-E11',
    'DHD-E11 indicates that dew point remained above the target after regeneration.',
    'The engineer should inspect the regeneration trend and probe readings.',
    '',
    '## Installed equipment',
    'The DRY-220 is installed at the Bhiwadi plant.',
  ].join('\n');

  const chunks = chunkBySections(source, { maxTokens: 100, overlapTokens: 10, sourceId: 'DOC-1' });
  const fault = chunks.find((chunk) => chunk.content.includes('DHD-E11 indicates'));
  const model = chunks.find((chunk) => chunk.content.includes('The DRY-220 is installed'));

  assert.ok(fault, 'fault-code passage should be chunked');
  assert.deepEqual(fault.headingPath, ['DRY-220 Technical Manual', 'Error Codes', 'DHD-E11']);
  assert.equal(fault.blockType, 'error_code');
  assert.ok(model, 'machine model passage should be chunked');
  assert.equal(model.blockType, 'paragraph', 'model identifier DRY-220 must not be treated as a fault code');
  assert.ok(fault.sourceSpans.length > 0);
  assert.ok(fault.startChar >= 0 && fault.endChar > fault.startChar);
});

test('chunker keeps safety warnings intact and preserves table headers when a large table is split', () => {
  const rows = Array.from({ length: 18 }, (_, index) => `| PART-${index + 1} | Compatible heater ${index + 1} | 230V |`);
  const source = [
    '# Parts and Safety',
    '## Compatibility table',
    '| Part number | Description | Voltage |',
    '|---|---|---|',
    ...rows,
    '',
    '## Safety',
    'WARNING: Isolate electrical power before opening the equipment cabinet.',
  ].join('\n');

  const chunks = chunkBySections(source, { maxTokens: 40, overlapTokens: 5 });
  const tableChunks = chunks.filter((chunk) => chunk.blockType === 'table');
  const safety = chunks.find((chunk) => chunk.content.includes('Isolate electrical power'));

  assert.ok(tableChunks.length > 1, 'large table should be split into bounded row groups');
  for (const chunk of tableChunks) {
    assert.match(chunk.content, /\| Part number \| Description \| Voltage \|/);
    assert.match(chunk.content, /\|---\|---\|---\|/);
    assert.ok(estimateTokenCount(chunk.content) <= 40, 'table chunk should respect the approximate token bound');
  }
  assert.equal(safety?.blockType, 'safety_warning');
});

test('oversized prose is split at readable boundaries and receives approximate token bounds', () => {
  const paragraph = Array.from({ length: 90 }, (_, index) =>
    `Sentence ${index + 1} describes a pressure inspection and its expected result.`
  ).join(' ');
  const chunks = chunkBySections(paragraph, { maxTokens: 48, overlapTokens: 8 });

  assert.ok(chunks.length > 2);
  assert.ok(chunks.every((chunk) => estimateTokenCount(chunk.content) <= 48));
  assert.ok(chunks.every((chunk) => chunk.startChar >= 0 && chunk.endChar > chunk.startChar));
});

test('email parser retains message headers and chunker marks dated thread messages', async () => {
  const emailPath = path.resolve('matsui-synthetic-environment-v3/data/raw/emails/horizon_dhd170_email_thread.eml');
  const raw = await fs.readFile(emailPath, 'utf8');
  const parsed = parseEmail(raw);
  const chunks = chunkBySections(parsed.body, {
    maxTokens: 100,
    overlapTokens: 10,
    documentType: 'historical_email',
    sourceId: 'HIST-HFP-DHD-EMAIL-001',
  });

  assert.equal(parsed.headers.subject, 'DHD-170 high dew point');
  assert.equal(parsed.headers['message-id'], '<hist-nsp-dhd-email-001@example.test>');
  assert.equal(parsed.sourceId, 'HIST-HFP-DHD-EMAIL-001');
  assert.ok(chunks.some((chunk) => chunk.blockType === 'email_message'));
  assert.ok(chunks.some((chunk) => chunk.metadata.emailMessageDate === '8 October'));
  assert.ok(chunks.some((chunk) => chunk.metadata.emailMessageDate === '10 October'));
  const day10 = chunks.find((chunk) => chunk.metadata.emailMessageDate === '10 October');
  assert.deepEqual(day10.headingPath, ['Horizon DHD-170 Email Thread', 'Email thread — October 8 to October 11, 2026', '10 October']);
  assert.equal(day10.metadata.emailMessageIndex, 2);
});

test('explicit forwarded copy is flagged as a duplicate candidate, not silently discarded', async () => {
  const duplicatePath = path.resolve('matsui-synthetic-environment-v3/data/raw/emails/horizon_dhd170_duplicate_message.eml');
  const raw = await fs.readFile(duplicatePath, 'utf8');
  const parsed = parseEmail(raw);
  const duplicate = detectExplicitForwardReference(parsed.body, [
    { sourceId: 'HIST-HFP-DHD-EMAIL-001', path: 'data/historical/horizon_dhd170_email_thread.md' },
  ]);

  assert.equal(parsed.sourceId, 'HIST-HFP-DHD-DUP-001');
  assert.equal(duplicate.duplicateCandidate, true);
  assert.equal(duplicate.duplicateOfSourceId, 'HIST-HFP-DHD-EMAIL-001');
});

test('service-report extractor preserves source identity and section headings', async () => {
  const reportPath = path.resolve('matsui-synthetic-environment-v3/data/raw/service_reports/greenfield_dry220_service_report.txt');
  const raw = await fs.readFile(reportPath, 'utf8');
  const parsed = parseServiceReport(raw);

  assert.equal(parsed.sourceId, 'HIST-GFC-DRY-SERVICE-001');
  assert.ok(parsed.sections.length > 0);
  assert.match(parsed.text, /Source document ID:/);
});

test('all 19 raw/normalized manifest representations preflight with all 44 stable evidence units mapped', async () => {
  const reportPath = path.join(os.tmpdir(), `matsui-ingestion-phase6-${process.pid}.json`);
  const report = await ingestHistoricalDocuments({
    representation: 'raw',
    dryRun: true,
    selected: [],
    reportPath,
  });

  assert.equal(report.totalSources, 19);
  assert.equal(report.expectedEvidenceUnits, 44);
  assert.equal(report.mappedEvidenceIds.length, 44);
  assert.deepEqual(report.unmappedEvidenceIds, []);
  assert.equal(new Set(report.sources.map((source) => source.sourceId)).size, 19);
  assert.equal(report.sources.filter((source) => source.format === 'raw_eml').length, 8);
  assert.equal(report.sources.filter((source) => source.format === 'raw_service_report_txt').length, 3);
  assert.equal(report.sources.filter((source) => source.format === 'markdown').length, 8);

  const duplicateCandidates = report.sources.filter((source) => source.duplicateCandidate);
  assert.equal(duplicateCandidates.length, 1);
  assert.equal(duplicateCandidates[0].sourceId, 'HIST-HFP-DHD-DUP-001');
  assert.equal(duplicateCandidates[0].duplicateOfSourceId, 'HIST-HFP-DHD-EMAIL-001');

  const rawSourcesWithoutManifestHashes = report.sources.filter((source) => source.format.startsWith('raw_'));
  assert.ok(rawSourcesWithoutManifestHashes.every((source) => source.hashVerificationStatus === 'no_expected_hash_in_manifest'));
  assert.ok(rawSourcesWithoutManifestHashes.every((source) => /^[a-f0-9]{64}$/i.test(source.sha256)));

  const persistedReport = JSON.parse(await fs.readFile(reportPath, 'utf8'));
  assert.equal(persistedReport.totalSources, 19);
  await fs.rm(reportPath, { force: true });
});

test('evidence anchors map to source spans and stable IDs remain attached to chunks', () => {
  const sourceId = 'DOC-EVIDENCE-1';
  const source = '# Error Codes\n## DRY-E12\nDRY-E12 indicates abnormal filter pressure. Inspect the filter element.';
  const chunks = chunkBySections(source, { sourceId, maxTokens: 100, overlapTokens: 10 });
  const result = attachEvidenceIds(chunks, source, sourceId, [{
    evidence_id: 'EVIDENCE-DRY-E12',
    source_id: sourceId,
    anchor_text: 'DRY-E12 indicates abnormal filter pressure.',
  }]);

  assert.deepEqual(result.mappedEvidenceIds, ['EVIDENCE-DRY-E12']);
  assert.deepEqual(result.unmappedEvidenceIds, []);
  assert.ok(chunks.some((chunk) => chunk.evidenceIds.includes('EVIDENCE-DRY-E12')));
});

test('normalized baseline representation remains reproducible and maps the same stable evidence', async () => {
  const reportPath = path.join(os.tmpdir(), `matsui-ingestion-normalized-${process.pid}.json`);
  const report = await ingestHistoricalDocuments({
    representation: 'normalized',
    dryRun: true,
    selected: [],
    reportPath,
  });

  assert.equal(report.totalSources, 19);
  assert.equal(report.expectedEvidenceUnits, 44);
  assert.equal(report.mappedEvidenceIds.length, 44);
  assert.deepEqual(report.unmappedEvidenceIds, []);
  assert.equal(report.sources.filter((source) => source.format === 'markdown').length, 8);
  assert.equal(report.sources.filter((source) => source.format === 'markdown_normalized').length, 11);
  assert.ok(report.sources.every((source) => source.expectedSha256Verified === true));
  await fs.rm(reportPath, { force: true });
});
