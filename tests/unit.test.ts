
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  chunkText,
  chunkBySections,
  estimateTokenCount,
} from "../src/ingestion/chunker.js";
import { customerAuthMiddleware } from "../src/middleware/customer-auth.js";

const { queryMock, embeddingMock } = vi.hoisted(() => ({
  queryMock: vi.fn(),
  embeddingMock: vi.fn(),
}));

vi.mock("../src/database/db.js", () => ({
  pool: {
    query: queryMock,
  },
}));

vi.mock("../src/ingestion/embeddings.js", () => ({
  generateEmbedding: embeddingMock,
}));

import {
  extractExactIdentifiers,
  searchTechnicalDocsHybrid,
  searchHistoricalDocsHybrid,
} from "../src/retrieval/retrieval.js";

describe("Document chunking", () => {
  it("returns no chunks for empty input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkBySections("   ")).toEqual([]);
  });

  it("splits long text into chunks within the configured size", () => {
    const input = "machine ".repeat(100);
    const chunks = chunkText(input, 100, 20);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 100)).toBe(true);
  });

  it("normalizes whitespace without losing document content", () => {
    const chunks = chunkText("  Machine   maintenance\r\n\r\n guide  ");

    expect(chunks.join(" ")).toContain("Machine maintenance");
    expect(chunks.join(" ")).toContain("guide");
  });

  it("preserves Markdown section headings", () => {
    const chunks = chunkBySections(
      "# Maintenance\n\nInspect the filters.\n\n## Troubleshooting\n\nCheck the pressure."
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0].sectionTitle).toBe("Maintenance");
    expect(chunks[1].sectionTitle).toBe("Troubleshooting");
  });

  it("assigns content before the first heading to General", () => {
    const chunks = chunkBySections(
      "General machine information.\n\n# Safety\n\nWear protective equipment."
    );

    expect(chunks[0].sectionTitle).toBe("General");
    expect(chunks[1].sectionTitle).toBe("Safety");
  });

  it("splits oversized sections while retaining their section title", () => {
    const content = "This is a maintenance instruction. ".repeat(30);

    const chunks = chunkBySections(
      `# Maintenance\n\n${content}`,
      {
        maxTokens: 32,
        overlapTokens: 5,
      }
    );

    expect(chunks.length).toBeGreaterThan(1);

    expect(
      chunks.every((chunk) => chunk.sectionTitle === "Maintenance")
    ).toBe(true);

    expect(
      chunks.every((chunk) => estimateTokenCount(chunk.content) <= 32)
    ).toBe(true);
  });
});

describe("Customer authentication middleware", () => {
  function createResponse() {
    return {
      locals: {} as Record<string, unknown>,
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
  }

  it("rejects requests without a customer ID", () => {
    const req = {
      header: vi.fn().mockReturnValue(undefined),
    };

    const res = createResponse();
    const next = vi.fn();

    customerAuthMiddleware(req as any, res as any, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: "Customer authentication required",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects an empty customer ID", () => {
    const req = {
      header: vi.fn().mockReturnValue(""),
    };

    const res = createResponse();
    const next = vi.fn();

    customerAuthMiddleware(req as any, res as any, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("stores the customer ID and continues for authenticated requests", () => {
    const req = {
      header: vi.fn().mockReturnValue("customer-123"),
    };

    const res = createResponse();
    const next = vi.fn();

    customerAuthMiddleware(req as any, res as any, next);

    expect(res.locals.customerId).toBe("customer-123");
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("Phase 7 document retrieval", () => {
  const customerId = "8d150242-6b02-552c-a730-8feefe022cf5";

  beforeEach(() => {
    vi.clearAllMocks();
    embeddingMock.mockResolvedValue(new Array(768).fill(0.1));
    queryMock.mockResolvedValue({
      rows: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          document_name: "dry-220_synthetic_manual.md",
          document_type: "technical_manual",
          section_title: "Error code DRY-E12",
          content: "DRY-E12 indicates a high filter differential pressure.",
          retrieval_score: "0.092",
          source_id: "DOC-DRY220-001",
          source_class: "technical",
          authority: "primary_technical",
          customer_id: null,
          machine_model: "DRY-220",
          source_version: "1",
          evidence_ids: ["EV-TECH-DRY-002"],
          metadata: { headingPath: ["Troubleshooting", "Error codes"] },
          exact_identifier_rank: "1",
          vector_rank: "2",
          keyword_rank: "1",
          parent_section_context: "Troubleshooting\nGeneral diagnostic context.",
        },
      ],
    });
  });

  it("extracts exact error, model and part identifiers without duplicates", () => {
    expect(extractExactIdentifiers("DRY-E12 on DRY-220; part MS-440; DRY-E12"))
      .toEqual(["DRY-E12", "DRY-220", "MS-440"]);
  });

  it("runs one hybrid query in the technical lane and maps explainability fields", async () => {
    const results = await searchTechnicalDocsHybrid(
      "What does DRY-E12 mean on DRY-220?",
      customerId,
      "DRY-220",
      5,
    );

    expect(embeddingMock).toHaveBeenCalledOnce();
    expect(queryMock).toHaveBeenCalledOnce();
    const [sql, params] = queryMock.mock.calls[0];

    expect(sql).toContain("metadata->>'sourceClass'");
    expect(sql).toContain("upper(dc.machine_model) = upper($4::text)");
    expect(sql).toContain("phraseto_tsquery('simple', $4::text)");
    expect(sql).not.toContain("dc.machine_model IS NULL OR");
    expect(sql).toContain("exact_ranked");
    expect(sql).toContain("vector_ranked");
    expect(sql).toContain("keyword_ranked");
    expect(sql).toContain("retrieval_score");
    expect(sql).toContain("parent_section_context");
    expect(params[2]).toBe(customerId);
    expect(params[3]).toBe("DRY-220");
    expect(params[4]).toBe("technical");
    expect(params[7]).toEqual(["DRY-E12", "DRY-220"]);

    expect(results[0]).toMatchObject({
      documentName: "dry-220_synthetic_manual.md",
      retrievalScore: 0.092,
      sourceId: "DOC-DRY220-001",
      sourceClass: "technical",
      machineModel: "DRY-220",
      evidenceIds: ["EV-TECH-DRY-002"],
      componentRanks: { exactIdentifier: 1, vector: 2, keyword: 1 },
    });
    expect(results[0].parentSectionContext).toContain("General diagnostic context");
  });

  it("uses a distinct strict-customer historical lane", async () => {
    await searchHistoricalDocsHybrid("What did the engineer observe?", customerId, "DRY-220", 5);
    const [sql, params] = queryMock.mock.calls[0];

    expect(sql).toContain("dc.customer_id = $3::uuid");
    expect(sql).toContain("$5::text = 'historical'");
    expect(params[2]).toBe(customerId);
    expect(params[4]).toBe("historical");
  });

  it("rejects embeddings that do not match the persisted 768-dimensional index", async () => {
    embeddingMock.mockResolvedValueOnce([0.1, 0.2, 0.3]);
    await expect(searchTechnicalDocsHybrid("pressure", customerId)).rejects.toThrow(
      "Query embedding must contain 768 finite dimensions",
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("returns an empty array when neither lane returns candidates", async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });
    const results = await searchTechnicalDocsHybrid("unknown issue", customerId);
    expect(results).toEqual([]);
  });
});
