
// export interface DocumentChunk {
//   sectionTitle: string;
//   content: string;
// }

// const DEFAULT_CHUNK_SIZE = 1000;
// const DEFAULT_OVERLAP = 200;

// // Detect Markdown and common plain-text document headings.
// function getHeading(line: string): string | null {
//   const value = line.trim();

//   if (!value || value.length > 150) {
//     return null;
//   }

//   // Markdown headings: #, ##, ###, etc.
//   const markdownMatch = value.match(/^#{1,6}\s+(.+?)\s*#*$/);

//   if (markdownMatch) {
//     return markdownMatch[1].trim();
//   }

//   // Numbered sections and chapters.
//   if (
//     /^section\s+\d+[\s:.-]/i.test(value) ||
//     /^chapter\s+\d+[\s:.-]/i.test(value) ||
//     /^\d+(\.\d+)*\s+[A-Z]/.test(value)
//   ) {
//     return value;
//   }

//   // Common standalone headings.
//   if (
//     /^(error codes|troubleshooting|maintenance|safety|specifications|installation|operation|warranty|technical specifications|inspection|diagnostics|chronology|evidence assessment|data-quality notes and evidence boundaries|data-quality and reasoning notes|guidance for an AI support agent|asset and case context)$/i.test(value)
//   ) {
//     return value;
//   }

//   // Existing uppercase heading detection.
//   if (/^[A-Z][A-Z0-9\s&/-]{3,60}$/.test(value)) {
//     return value;
//   }

//   return null;
// }

// // Keep the original chunkText function for existing ingestion scripts.
// export function chunkText(
//   text: string,
//   chunkSize = DEFAULT_CHUNK_SIZE,
//   overlap = DEFAULT_OVERLAP
// ): string[] {
//   const cleaned = text
//     .replace(/\r/g, "")
//     .replace(/[ \t]+/g, " ")
//     .replace(/\n{3,}/g, "\n\n")
//     .trim();

//   const chunks: string[] = [];
//   let start = 0;

//   while (start < cleaned.length) {
//     let end = Math.min(start + chunkSize, cleaned.length);

//     if (end < cleaned.length) {
//       const boundary = cleaned.lastIndexOf(" ", end);

//       if (boundary > start) {
//         end = boundary;
//       }
//     }

//     const chunk = cleaned.slice(start, end).trim();

//     if (chunk) {
//       chunks.push(chunk);
//     }

//     if (end >= cleaned.length) break;

//     start = Math.max(end - overlap, start + 1);
//   }

//   return chunks;
// }

// // Split large sections while preserving paragraph boundaries.
// function splitLargeSection(
//   content: string,
//   sectionTitle: string,
//   chunkSize = DEFAULT_CHUNK_SIZE,
//   overlap = DEFAULT_OVERLAP
// ): DocumentChunk[] {
//   const paragraphs = content
//     .split(/\n\s*\n/)
//     .map((paragraph) => paragraph.trim())
//     .filter(Boolean);

//   const chunks: DocumentChunk[] = [];
//   let current = "";

//   for (const paragraph of paragraphs) {
//     if (paragraph.length > chunkSize) {
//       if (current.trim()) {
//         chunks.push({
//           sectionTitle,
//           content: current.trim(),
//         });
//         current = "";
//       }

//       for (const piece of chunkText(paragraph, chunkSize, overlap)) {
//         chunks.push({
//           sectionTitle,
//           content: piece,
//         });
//       }

//       continue;
//     }

//     if (
//       current &&
//       current.length + paragraph.length + 2 > chunkSize
//     ) {
//       chunks.push({
//         sectionTitle,
//         content: current.trim(),
//       });

//       const previousWords = current
//         .split(/\s+/)
//         .slice(-Math.ceil(overlap / 6))
//         .join(" ");

//       current = previousWords
//         ? `${previousWords}\n\n${paragraph}`
//         : paragraph;
//     } else {
//       current = current
//         ? `${current}\n\n${paragraph}`
//         : paragraph;
//     }
//   }

//   if (current.trim()) {
//     chunks.push({
//       sectionTitle,
//       content: current.trim(),
//     });
//   }

//   return chunks;
// }

// // Structure-aware chunking for PDFs and Markdown documents.
// export function chunkBySections(
//   text: string,
//   chunkSize = DEFAULT_CHUNK_SIZE,
//   overlap = DEFAULT_OVERLAP
// ): DocumentChunk[] {
//   const lines = text
//     .replace(/\r/g, "")
//     .split("\n");

//   const sections: {
//     title: string;
//     content: string[];
//   }[] = [];

//   let currentTitle = "General";
//   let currentContent: string[] = [];

//   for (const line of lines) {
//     const heading = getHeading(line);

//     if (heading) {
//       if (currentContent.join("\n").trim()) {
//         sections.push({
//           title: currentTitle,
//           content: currentContent,
//         });
//       }

//       currentTitle = heading;
//       currentContent = [];
//       continue;
//     }

//     currentContent.push(line);
//   }

//   if (currentContent.join("\n").trim()) {
//     sections.push({
//       title: currentTitle,
//       content: currentContent,
//     });
//   }

//   const result: DocumentChunk[] = [];

//   for (const section of sections) {
//     const content = section.content.join("\n").trim();

//     if (!content) continue;

//     result.push(
//       ...splitLargeSection(
//         content,
//         section.title,
//         chunkSize,
//         overlap
//       )
//     );
//   }

//   return result;
// }


import { createHash } from "node:crypto";

export type ChunkBlockType =
  | "paragraph"
  | "table"
  | "error_code"
  | "procedure"
  | "safety_warning"
  | "email_message"
  | "service_report_section";

export interface SourceSpan {
  start: number;
  end: number;
}

export interface DocumentChunk {
  sectionTitle: string;
  headingPath: string[];
  blockType: ChunkBlockType;
  content: string;
  pageNumber: number | null;
  startChar: number;
  endChar: number;
  sourceSpans: SourceSpan[];
  evidenceIds: string[];
  metadata: Record<string, unknown>;
}

export interface ChunkingOptions {
  /** Approximate target, not a model-tokenizer exact count. */
  maxTokens?: number;
  /** Approximate overlap for oversized prose blocks. */
  overlapTokens?: number;
  sourceId?: string;
  documentType?: string;
  pageNumber?: number | null;
  baseOffset?: number;
}

export interface EvidenceUnit {
  evidence_id: string;
  source_id: string;
  anchor_text: string;
}

interface SourceLine {
  raw: string;
  text: string;
  start: number;
  end: number;
}

interface SourceBlock {
  content: string;
  headingPath: string[];
  blockType: ChunkBlockType;
  startChar: number;
  endChar: number;
  pageNumber: number | null;
  metadata: Record<string, unknown>;
}

const DEFAULT_MAX_TOKENS = 400;
const DEFAULT_OVERLAP_TOKENS = 50;
const CHARS_PER_TOKEN_ESTIMATE = 4;

/** A deterministic approximation used to bound chunks without a tokenizer call. */
export function estimateTokenCount(value: string): number {
  if (!value) return 0;
  return Math.ceil(value.length / CHARS_PER_TOKEN_ESTIMATE);
}

function lineHeading(value: string): { title: string; level: number } | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 150) return null;

  const markdown = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
  if (markdown) {
    return { title: markdown[2].trim(), level: markdown[1].length };
  }

  // Thread dates must be checked before numbered headings (e.g. "8 October:").
  if (/^\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?(?:,\s*\d{1,2}:\d{2}\s*(?:IST|[A-Z]{2,4})?)?:?$/i.test(trimmed)) {
    return { title: trimmed.replace(/:$/, ""), level: 3 };
  }

  const numbered = trimmed.match(/^(\d+(?:\.\d+)*)([.)])?\s+(.+)$/);
  if (numbered) {
    return {
      title: trimmed,
      level: Math.min(numbered[1].split(".").length, 6),
    };
  }

  const chapter = trimmed.match(/^(section|chapter)\s+\d+(?:\.\d+)*\s*[:.-]?\s*(.*)$/i);
  if (chapter) {
    const number = trimmed.match(/\d+(?:\.\d+)*/)?.[0] ?? "1";
    return {
      title: trimmed,
      level: Math.min(number.split(".").length, 6),
    };
  }

  if (/^(error codes|troubleshooting|maintenance|safety|specifications|installation|operation|warranty|technical specifications|inspection|diagnostics|chronology|evidence assessment|data-quality notes and evidence boundaries|data-quality and reasoning notes|guidance for an AI support agent|asset and case context)$/i.test(trimmed)) {
    return { title: trimmed, level: 2 };
  }

  // Avoid treating ordinary short labels and identifiers as headings.
  if (/^[A-Z][A-Z0-9\s&/-]{3,60}$/.test(trimmed) && !/\b[A-Z]{2,}-[A-Z0-9-]+\b/.test(trimmed)) {
    return { title: trimmed, level: 1 };
  }

  return null;
}

function classifyBlock(
  content: string,
  options: ChunkingOptions,
  headingPath: string[],
): ChunkBlockType {
  const lines = content.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2 && lines.every((line) => line.includes("|"))) return "table";
  if (/\b(?:WARNING|DANGER|CAUTION|SAFETY PRECAUTION)\b/i.test(content)) return "safety_warning";

  // Preserve dated email-thread boundaries even when the message mentions a fault code.
  if (options.documentType === "historical_email" && headingPath.some((heading) =>
    /^\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?$/i.test(heading.replace(/:$/, "")),
  )) return "email_message";

  // Match common Matsui-style fault identifiers (e.g. DHD-E11, DRY-E12, RCY-G2).
  // Deliberately exclude model/asset IDs such as DRY-220 and GR-420.
  const faultCodePattern = /\b[A-Z]{2,6}-[A-Z]{1,3}\d{1,4}\b/;
  const codeInHeading = headingPath.some((heading) => faultCodePattern.test(heading));
  if (/\b(?:error\s*code|fault\s*code)\b/i.test(content) || faultCodePattern.test(content) || codeInHeading) {
    return "error_code";
  }
  if (lines.some((line) => /^(?:\d+[.)]|step\s+\d+|[-*]\s+)/i.test(line))) return "procedure";
  if (options.documentType === "historical_service_report") return "service_report_section";
  return "paragraph";
}

function buildLines(text: string, baseOffset: number): SourceLine[] {
  const lines = text.split("\n");
  let offset = baseOffset;
  return lines.map((raw) => {
    const withoutCR = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const leading = withoutCR.length - withoutCR.trimStart().length;
    const trailing = withoutCR.trimEnd().length;
    const line: SourceLine = {
      raw,
      text: withoutCR,
      start: offset + leading,
      end: offset + trailing,
    };
    offset += raw.length + 1;
    return line;
  });
}

function buildBlocks(text: string, options: ChunkingOptions): SourceBlock[] {
  const baseOffset = options.baseOffset ?? 0;
  const lines = buildLines(text, baseOffset);
  const blocks: SourceBlock[] = [];
  let headingPath: string[] = [];
  let paragraph: SourceLine[] = [];
  const emailMessageIndexes = new Map<string, number>();

  const flush = () => {
    if (paragraph.length === 0) return;
    const content = paragraph.map((line) => line.text.trim()).join("\n").trim();
    if (content) {
      const first = paragraph[0];
      const last = paragraph[paragraph.length - 1];
      const messageHeading = options.documentType === "historical_email"
        ? [...headingPath].reverse().find((heading) => /^\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?$/i.test(heading.replace(/:$/, "")))
        : undefined;
      const normalizedMessageHeading = messageHeading?.replace(/:$/, "");
      if (normalizedMessageHeading && !emailMessageIndexes.has(normalizedMessageHeading)) {
        emailMessageIndexes.set(normalizedMessageHeading, emailMessageIndexes.size + 1);
      }
      const faultCodes = [...new Set(content.match(/\b[A-Z]{2,6}-[A-Z]{1,3}\d{1,4}\b/g) ?? [])];
      blocks.push({
        content,
        headingPath: [...headingPath],
        blockType: classifyBlock(content, options, headingPath),
        startChar: first.start,
        endChar: last.end,
        pageNumber: options.pageNumber ?? null,
        metadata: {
          ...(normalizedMessageHeading
            ? {
                emailMessageDate: normalizedMessageHeading,
                emailMessageIndex: emailMessageIndexes.get(normalizedMessageHeading),
              }
            : {}),
          ...(faultCodes.length ? { detectedFaultCodes: faultCodes } : {}),
        },
      });
    }
    paragraph = [];
  };

  for (const line of lines) {
    const heading = lineHeading(line.text);
    if (heading) {
      flush();
      headingPath = [
        ...headingPath.slice(0, Math.max(0, heading.level - 1)),
        heading.title,
      ];
      continue;
    }

    if (!line.text.trim()) {
      flush();
      continue;
    }

    // Keep Markdown table rows together even if blank-line formatting is absent.
    const currentIsTable = paragraph.length > 0 && paragraph.every((entry) => entry.text.includes("|"));
    const nextIsTable = line.text.includes("|");
    if (paragraph.length > 0 && currentIsTable !== nextIsTable) flush();
    paragraph.push(line);
  }
  flush();
  return blocks;
}

function spanForBlock(block: SourceBlock): SourceSpan[] {
  return [{ start: block.startChar, end: block.endChar }];
}

function makeChunk(
  blocks: SourceBlock[],
  content: string,
  options: ChunkingOptions,
  additional: Record<string, unknown> = {},
  sourceSpans?: SourceSpan[],
): DocumentChunk {
  const first = blocks[0];
  const last = blocks[blocks.length - 1];
  const spans = sourceSpans ?? blocks.flatMap(spanForBlock);
  const startChar = Math.min(...spans.map((span) => span.start));
  const endChar = Math.max(...spans.map((span) => span.end));
  const headingPath = [...first.headingPath];
  const sectionTitle = headingPath[headingPath.length - 1] ?? "General";
  const blockType = blocks.length === 1 ? first.blockType : "paragraph";

  return {
    sectionTitle,
    headingPath,
    blockType,
    content,
    pageNumber: first.pageNumber,
    startChar,
    endChar,
    sourceSpans: spans,
    evidenceIds: [],
    metadata: {
      estimatedTokens: estimateTokenCount(content),
      sourceId: options.sourceId ?? null,
      ...first.metadata,
      ...additional,
    },
  };
}

function splitTextBlock(block: SourceBlock, options: ChunkingOptions): DocumentChunk[] {
  const maxChars = (options.maxTokens ?? DEFAULT_MAX_TOKENS) * CHARS_PER_TOKEN_ESTIMATE;
  const overlapChars = Math.max(0, (options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS) * CHARS_PER_TOKEN_ESTIMATE);
  const output: DocumentChunk[] = [];
  let start = 0;

  while (start < block.content.length) {
    let end = Math.min(start + maxChars, block.content.length);
    if (end < block.content.length) {
      const sentenceBoundary = Math.max(
        block.content.lastIndexOf(". ", end),
        block.content.lastIndexOf("? ", end),
        block.content.lastIndexOf("! ", end),
      );
      const paragraphBoundary = block.content.lastIndexOf(" ", end);
      const boundary = sentenceBoundary > start + maxChars * 0.45 ? sentenceBoundary + 1 : paragraphBoundary;
      if (boundary > start) end = boundary;
    }

    const slice = block.content.slice(start, end).trim();
    if (slice) {
      const leadingTrim = block.content.slice(start, end).length - block.content.slice(start, end).trimStart().length;
      const trailingTrim = block.content.slice(start, end).length - block.content.slice(start, end).trimEnd().length;
      const actualStart = block.startChar + start + leadingTrim;
      const actualEnd = block.startChar + end - trailingTrim;
      output.push(makeChunk(
        [block],
        slice,
        options,
        { oversizedBlockSplit: true },
        [{ start: actualStart, end: actualEnd }],
      ));
    }

    if (end >= block.content.length) break;
    start = Math.max(end - overlapChars, start + 1);
  }
  return output;
}

function splitTableBlock(block: SourceBlock, options: ChunkingOptions): DocumentChunk[] {
  const lines = block.content.split("\n").filter(Boolean);
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  if (estimateTokenCount(block.content) <= maxTokens || lines.length < 3) {
    return [makeChunk([block], block.content, options)];
  }

  const header = lines.slice(0, Math.min(2, lines.length));
  const rows = lines.slice(header.length);
  const output: DocumentChunk[] = [];
  let group: string[] = [];
  let groupStartLine = header.length;

  const flush = () => {
    if (!group.length) return;
    const content = [...header, ...group].join("\n");
    const startOfRows = block.content.indexOf(group[0]);
    const endOfRows = block.content.lastIndexOf(group[group.length - 1]) + group[group.length - 1].length;
    const headerStart = block.startChar;
    const headerEnd = block.startChar + header.join("\n").length;
    output.push(makeChunk(
      [block],
      content,
      options,
      { tableHeaderRepeated: true, tableRowStart: groupStartLine, tableRowEnd: groupStartLine + group.length - 1 },
      [
        { start: headerStart, end: headerEnd },
        { start: block.startChar + startOfRows, end: block.startChar + endOfRows },
      ],
    ));
    groupStartLine += group.length;
    group = [];
  };

  for (const row of rows) {
    const candidate = [...header, ...group, row].join("\n");
    if (group.length > 0 && estimateTokenCount(candidate) > maxTokens) flush();
    group.push(row);
  }
  flush();
  return output;
}

/** Structure-aware, token-bounded chunking. The numeric overload preserves legacy callers. */
export function chunkBySections(
  text: string,
  optionsOrLegacyChars: ChunkingOptions | number = {},
  legacyOverlapChars?: number,
): DocumentChunk[] {
  let options: ChunkingOptions;
  if (typeof optionsOrLegacyChars === "number") {
    // Legacy numeric calls were character-based. Convert to approximate token limits.
    options = {
      maxTokens: Math.max(1, Math.ceil(optionsOrLegacyChars / CHARS_PER_TOKEN_ESTIMATE)),
      overlapTokens: Math.max(0, Math.ceil((legacyOverlapChars ?? 0) / CHARS_PER_TOKEN_ESTIMATE)),
    };
  } else {
    options = optionsOrLegacyChars;
  }

  if (!text.trim()) return [];
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  if (!Number.isInteger(maxTokens) || maxTokens < 32) {
    throw new Error("maxTokens must be an integer of at least 32");
  }
  const blocks = buildBlocks(text, options);
  const chunks: DocumentChunk[] = [];
  let pending: SourceBlock[] = [];

  const flushPending = () => {
    if (!pending.length) return;
    const content = pending.map((block) => block.content).join("\n\n");
    chunks.push(makeChunk(pending, content, options));
    pending = [];
  };

  for (const block of blocks) {
    const special = block.blockType !== "paragraph";
    if (special) {
      flushPending();
      if (block.blockType === "table") chunks.push(...splitTableBlock(block, options));
      else if (estimateTokenCount(block.content) > maxTokens) chunks.push(...splitTextBlock(block, options));
      else chunks.push(makeChunk([block], block.content, options));
      continue;
    }

    if (estimateTokenCount(block.content) > maxTokens) {
      flushPending();
      chunks.push(...splitTextBlock(block, options));
      continue;
    }

    const candidate = [...pending, block].map((entry) => entry.content).join("\n\n");
    const sameHeading = pending.length === 0 ||
      pending[pending.length - 1].headingPath.join(" > ") === block.headingPath.join(" > ");
    if (pending.length > 0 && (!sameHeading || estimateTokenCount(candidate) > maxTokens)) {
      flushPending();
    }
    pending.push(block);
  }
  flushPending();
  return chunks;
}

/** Legacy fixed-character fallback retained for callers that explicitly need it. */
export function chunkText(
  text: string,
  chunkSize = 1000,
  overlap = 200,
): string[] {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) throw new Error("chunkSize must be positive");
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= chunkSize) throw new Error("overlap must be between 0 and chunkSize - 1");
  const cleaned = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);
    if (end < cleaned.length) {
      const boundary = cleaned.lastIndexOf(" ", end);
      if (boundary > start) end = boundary;
    }
    const chunk = cleaned.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= cleaned.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

function normalizeWithMap(input: string): { normalized: string; sourceIndexes: number[] } {
  let normalized = "";
  const sourceIndexes: number[] = [];
  let previousWasSpace = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (/\s/.test(char)) {
      if (!previousWasSpace && normalized.length > 0) {
        normalized += " ";
        sourceIndexes.push(index);
      }
      previousWasSpace = true;
      continue;
    }
    normalized += char.toLowerCase();
    sourceIndexes.push(index);
    previousWasSpace = false;
  }
  return { normalized: normalized.trim(), sourceIndexes };
}

/** Attach dataset-provided stable evidence IDs by matching their anchor text to source spans. */
export function attachEvidenceIds(
  chunks: DocumentChunk[],
  sourceText: string,
  sourceId: string,
  evidenceUnits: EvidenceUnit[],
): { mappedEvidenceIds: string[]; unmappedEvidenceIds: string[] } {
  const sourceMap = normalizeWithMap(sourceText);
  const mappedEvidenceIds: string[] = [];
  const unmappedEvidenceIds: string[] = [];

  for (const evidence of evidenceUnits.filter((unit) => unit.source_id === sourceId)) {
    const anchor = normalizeWithMap(evidence.anchor_text).normalized;
    if (!anchor) {
      unmappedEvidenceIds.push(evidence.evidence_id);
      continue;
    }
    const position = sourceMap.normalized.indexOf(anchor);
    if (position < 0) {
      unmappedEvidenceIds.push(evidence.evidence_id);
      continue;
    }

    const rawStart = sourceMap.sourceIndexes[position];
    const rawEnd = sourceMap.sourceIndexes[position + anchor.length - 1] + 1;
    const matching = chunks.filter((chunk) =>
      chunk.sourceSpans.some((span) => span.start < rawEnd && span.end > rawStart),
    );

    if (!matching.length) {
      unmappedEvidenceIds.push(evidence.evidence_id);
      continue;
    }

    // One evidence passage may span chunk boundaries; attach the same stable ID to each overlap.
    for (const chunk of matching) {
      if (!chunk.evidenceIds.includes(evidence.evidence_id)) chunk.evidenceIds.push(evidence.evidence_id);
    }
    mappedEvidenceIds.push(evidence.evidence_id);
  }

  return { mappedEvidenceIds, unmappedEvidenceIds };
}

export function stableChunkFingerprint(sourceId: string, chunk: DocumentChunk): string {
  return createHash("sha256")
    .update(`${sourceId}|${chunk.pageNumber ?? ""}|${chunk.startChar}|${chunk.endChar}|${chunk.content}`)
    .digest("hex");
}
