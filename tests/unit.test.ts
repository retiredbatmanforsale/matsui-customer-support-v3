
import { describe, it, expect, vi, beforeEach } from "vitest";
import { chunkText, chunkBySections } from "../src/ingestion/chunker.js";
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
  searchTechnicalDocs,
  searchTechnicalDocsByKeyword,
  searchTechnicalDocsHybrid,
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
      120,
      20
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.sectionTitle === "Maintenance")).toBe(true);
    expect(chunks.every((chunk) => chunk.content.length <= 120)).toBe(true);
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

describe("Technical document retrieval", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    embeddingMock.mockResolvedValue([0.1, 0.2, 0.3]);

    queryMock.mockResolvedValue({
      rows: [
        {
          document_name: "MDX-120 Manual",
          document_type: "technical_manual",
          section_title: "Troubleshooting",
          content: "Check the pressure sensor.",
          similarity: "0.92",
        },
      ],
    });
  });

  it("performs vector retrieval with customer and machine filters", async () => {
    const results = await searchTechnicalDocs(
      "pressure sensor",
      "customer-123",
      "MDX-120"
    );

    expect(embeddingMock).toHaveBeenCalledWith(
      "pressure sensor",
      "RETRIEVAL_QUERY"
    );

    expect(queryMock).toHaveBeenCalledOnce();

    const [sql, params] = queryMock.mock.calls[0];

    expect(sql).toContain("customer_id = $2");
    expect(sql).toContain("machine_model = $3");
    expect(params[1]).toBe("customer-123");
    expect(params[2]).toBe("MDX-120");

    expect(results[0].documentName).toBe("MDX-120 Manual");
    expect(results[0].similarity).toBe(0.92);
  });

  it("performs keyword retrieval with tenant filtering", async () => {
    const results = await searchTechnicalDocsByKeyword(
      "pressure sensor",
      "customer-123",
      "MDX-120"
    );

    const [sql, params] = queryMock.mock.calls[0];

    expect(sql).toContain("search_vector");
    expect(sql).toContain("customer_id = $2");
    expect(params[1]).toBe("customer-123");
    expect(results).toHaveLength(1);
  });

  it("performs hybrid retrieval using one generated embedding", async () => {
    const results = await searchTechnicalDocsHybrid(
      "pressure sensor",
      "customer-123",
      "MDX-120"
    );

    expect(embeddingMock).toHaveBeenCalledOnce();

    const [sql, params] = queryMock.mock.calls[0];

    expect(sql).toContain("vector_results");
    expect(sql).toContain("keyword_results");
    expect(sql).toContain("final_scores");
    expect(sql).toContain("customer_id = $3");
    expect(params[2]).toBe("customer-123");

    expect(results[0].sectionTitle).toBe("Troubleshooting");
  });

  it("returns an empty result when retrieval finds no documents", async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });

    const results = await searchTechnicalDocs(
      "unknown issue",
      "customer-123"
    );

    expect(results).toEqual([]);
  });
});
