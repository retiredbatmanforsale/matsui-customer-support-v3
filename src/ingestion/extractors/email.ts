export interface ParsedEmail {
  headers: Record<string, string>;
  body: string;
  sourceId: string | null;
  contentType: string;
  warnings: string[];
}

function parseHeaders(rawHeaders: string): Record<string, string> {
  const unfolded = rawHeaders.replace(/\r?\n[ \t]+/g, " ");
  const headers: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const name = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    headers[name] = headers[name] ? `${headers[name]}, ${value}` : value;
  }
  return headers;
}

function decodeQuotedPrintable(value: string): string {
  const withoutSoftBreaks = value.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let index = 0; index < withoutSoftBreaks.length; index++) {
    if (
      withoutSoftBreaks[index] === "=" &&
      /^[0-9A-F]{2}$/i.test(withoutSoftBreaks.slice(index + 1, index + 3))
    ) {
      bytes.push(parseInt(withoutSoftBreaks.slice(index + 1, index + 3), 16));
      index += 2;
    } else {
      bytes.push(withoutSoftBreaks.charCodeAt(index));
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

function decodePart(body: string, headers: Record<string, string>): string {
  const transferEncoding = (headers["content-transfer-encoding"] ?? "").toLowerCase();
  if (transferEncoding === "base64") {
    return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
  }
  if (transferEncoding === "quoted-printable") return decodeQuotedPrintable(body);
  return body;
}

function extractTextBody(rawBody: string, contentType: string): { body: string; warnings: string[] } {
  const warnings: string[] = [];
  const boundary = contentType.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
  if (!/^multipart\//i.test(contentType) || !boundary) {
    return { body: rawBody, warnings };
  }

  const boundaryValue = boundary[1] ?? boundary[2];
  const parts = rawBody.split(`--${boundaryValue}`);
  const textParts: string[] = [];

  for (const part of parts) {
    const normalized = part.replace(/^\r?\n/, "").replace(/\r?\n--\s*$/, "");
    const separator = normalized.search(/\r?\n\r?\n/);
    if (separator < 0) continue;
    const partHeaders = parseHeaders(normalized.slice(0, separator));
    const partBody = normalized.slice(separator).replace(/^\r?\n\r?\n/, "");
    const partType = (partHeaders["content-type"] ?? "text/plain").toLowerCase();
    if (partType.startsWith("text/plain")) {
      textParts.push(decodePart(partBody, partHeaders));
    }
  }

  if (!textParts.length) {
    throw new Error("Multipart email has no text/plain body; refusing to silently discard content.");
  }
  if (parts.length > textParts.length + 2) {
    warnings.push("Multipart email contained non-text parts; attachments were not ingested.");
  }
  return { body: textParts.join("\n\n"), warnings };
}

/** Minimal RFC-822/MIME parser sufficient for text/plain and multipart text/plain .eml files. */
export function parseEmail(raw: string): ParsedEmail {
  const normalized = raw.replace(/^\uFEFF/, "");
  const separatorMatch = /\r?\n\r?\n/.exec(normalized);
  if (!separatorMatch || separatorMatch.index === undefined) {
    throw new Error("Invalid .eml source: header/body separator not found.");
  }

  const rawHeaders = normalized.slice(0, separatorMatch.index);
  const rawBody = normalized.slice(separatorMatch.index + separatorMatch[0].length);
  const headers = parseHeaders(rawHeaders);
  const contentType = headers["content-type"] ?? "text/plain; charset=utf-8";
  const extracted = extractTextBody(rawBody, contentType);
  const body = extracted.body.replace(/\r/g, "").trim();
  const sourceId = body.match(/^Source document ID:\s*([^\s]+)\s*$/im)?.[1] ?? null;

  return {
    headers,
    body,
    sourceId,
    contentType,
    warnings: extracted.warnings,
  };
}

export function detectExplicitForwardReference(
  body: string,
  knownSourcePaths: Array<{ sourceId: string; path: string }>,
): { duplicateCandidate: boolean; duplicateOfSourceId: string | null; reason: string | null } {
  const forwarded = /forwarded copy|forwarded again|not a separate incident|same underlying .* message/i.test(body);
  if (!forwarded) {
    return { duplicateCandidate: false, duplicateOfSourceId: null, reason: null };
  }

  const referencedFile = body.match(/(?:in|of)\s+([A-Za-z0-9_.-]+\.md)\b/i)?.[1]?.toLowerCase();
  const referenced = referencedFile
    ? knownSourcePaths.find((entry) => entry.path.split(/[\\/]/).pop()?.toLowerCase() === referencedFile)
    : undefined;

  return {
    duplicateCandidate: true,
    duplicateOfSourceId: referenced?.sourceId ?? null,
    reason: referenced
      ? `Source explicitly identifies this as a forwarded copy of ${referencedFile}.`
      : "Source text explicitly describes a forwarded or duplicate message; target source was not resolved automatically.",
  };
}
