
export interface DocumentChunk {
  sectionTitle: string;
  content: string;
}

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_OVERLAP = 200;

// Detect Markdown and common plain-text document headings.
function getHeading(line: string): string | null {
  const value = line.trim();

  if (!value || value.length > 150) {
    return null;
  }

  // Markdown headings: #, ##, ###, etc.
  const markdownMatch = value.match(/^#{1,6}\s+(.+?)\s*#*$/);

  if (markdownMatch) {
    return markdownMatch[1].trim();
  }

  // Numbered sections and chapters.
  if (
    /^section\s+\d+[\s:.-]/i.test(value) ||
    /^chapter\s+\d+[\s:.-]/i.test(value) ||
    /^\d+(\.\d+)*\s+[A-Z]/.test(value)
  ) {
    return value;
  }

  // Common standalone headings.
  if (
    /^(error codes|troubleshooting|maintenance|safety|specifications|installation|operation|warranty|technical specifications|inspection|diagnostics|chronology|evidence assessment|data-quality notes and evidence boundaries|data-quality and reasoning notes|guidance for an AI support agent|asset and case context)$/i.test(value)
  ) {
    return value;
  }

  // Existing uppercase heading detection.
  if (/^[A-Z][A-Z0-9\s&/-]{3,60}$/.test(value)) {
    return value;
  }

  return null;
}

// Keep the original chunkText function for existing ingestion scripts.
export function chunkText(
  text: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_OVERLAP
): string[] {
  const cleaned = text
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + chunkSize, cleaned.length);

    if (end < cleaned.length) {
      const boundary = cleaned.lastIndexOf(" ", end);

      if (boundary > start) {
        end = boundary;
      }
    }

    const chunk = cleaned.slice(start, end).trim();

    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= cleaned.length) break;

    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}

// Split large sections while preserving paragraph boundaries.
function splitLargeSection(
  content: string,
  sectionTitle: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_OVERLAP
): DocumentChunk[] {
  const paragraphs = content
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const chunks: DocumentChunk[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (paragraph.length > chunkSize) {
      if (current.trim()) {
        chunks.push({
          sectionTitle,
          content: current.trim(),
        });
        current = "";
      }

      for (const piece of chunkText(paragraph, chunkSize, overlap)) {
        chunks.push({
          sectionTitle,
          content: piece,
        });
      }

      continue;
    }

    if (
      current &&
      current.length + paragraph.length + 2 > chunkSize
    ) {
      chunks.push({
        sectionTitle,
        content: current.trim(),
      });

      const previousWords = current
        .split(/\s+/)
        .slice(-Math.ceil(overlap / 6))
        .join(" ");

      current = previousWords
        ? `${previousWords}\n\n${paragraph}`
        : paragraph;
    } else {
      current = current
        ? `${current}\n\n${paragraph}`
        : paragraph;
    }
  }

  if (current.trim()) {
    chunks.push({
      sectionTitle,
      content: current.trim(),
    });
  }

  return chunks;
}

// Structure-aware chunking for PDFs and Markdown documents.
export function chunkBySections(
  text: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  overlap = DEFAULT_OVERLAP
): DocumentChunk[] {
  const lines = text
    .replace(/\r/g, "")
    .split("\n");

  const sections: {
    title: string;
    content: string[];
  }[] = [];

  let currentTitle = "General";
  let currentContent: string[] = [];

  for (const line of lines) {
    const heading = getHeading(line);

    if (heading) {
      if (currentContent.join("\n").trim()) {
        sections.push({
          title: currentTitle,
          content: currentContent,
        });
      }

      currentTitle = heading;
      currentContent = [];
      continue;
    }

    currentContent.push(line);
  }

  if (currentContent.join("\n").trim()) {
    sections.push({
      title: currentTitle,
      content: currentContent,
    });
  }

  const result: DocumentChunk[] = [];

  for (const section of sections) {
    const content = section.content.join("\n").trim();

    if (!content) continue;

    result.push(
      ...splitLargeSection(
        content,
        section.title,
        chunkSize,
        overlap
      )
    );
  }

  return result;
}
