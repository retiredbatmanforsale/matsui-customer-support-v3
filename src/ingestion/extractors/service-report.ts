export interface ParsedServiceReport {
  text: string;
  sourceId: string | null;
  sections: string[];
  warnings: string[];
}

export function parseServiceReport(raw: string): ParsedServiceReport {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (!text) throw new Error("Service report is empty.");
  const sourceId = text.match(/^Source document ID:\s*([^\s]+)\s*$/im)?.[1] ?? null;
  const sections = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^#{1,6}\s+/.test(line))
    .map((line) => line.replace(/^#{1,6}\s+/, ""));

  const warnings: string[] = [];
  if (!sourceId) warnings.push("No embedded Source document ID marker was found.");
  if (!sections.length) warnings.push("No explicit Markdown section headings were found.");

  return { text, sourceId, sections, warnings };
}
