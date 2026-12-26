
import "dotenv/config";
import { pool } from "../src/database/db.js";
import { generateEmbedding } from "../src/ingestion/embeddings.js";

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function generateWithRetry(
  content: string,
  chunkId: string
): Promise<number[]> {
  const retryDelays = [60_000, 120_000, 240_000];

  for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
    try {
      return await generateEmbedding(
        content,
        "RETRIEVAL_DOCUMENT"
      );
    } catch (error) {
      const status = (error as { status?: number }).status;

      if (status !== 429 || attempt === retryDelays.length) {
        throw error;
      }

      const wait = retryDelays[attempt];

      console.log(
        `429 quota reached for ${chunkId}. Retrying in ${wait / 1000}s...`
      );

      await sleep(wait);
    }
  }

  throw new Error(`Embedding failed for chunk ${chunkId}`);
}

async function main() {
  console.log("Embedding configuration:", {
    model: process.env.GEMINI_EMBEDDING_MODEL,
    location: process.env.GEMINI_EMBEDDING_LOCATION,
  });

  if (
    process.env.GEMINI_EMBEDDING_MODEL !== "text-embedding-005" ||
    process.env.GEMINI_EMBEDDING_LOCATION !== "asia-south1"
  ) {
    throw new Error(
      "Expected text-embedding-005 in asia-south1. Check .env."
    );
  }

  const result = await pool.query(
    `SELECT id, content
     FROM document_chunks
     ORDER BY id`
  );

  const rows = result.rows as {
    id: string;
    content: string;
  }[];

  if (rows.length !== 74) {
    throw new Error(
      `Expected 74 chunks, found ${rows.length}. Aborting.`
    );
  }

  console.log(`Found ${rows.length} chunks.`);

  const generated: {
    id: string;
    embedding: number[];
  }[] = [];

  for (let i = 0; i < rows.length; i++) {
    // 15 seconds between requests = at most 4 requests/minute.
    if (i > 0) {
      await sleep(15_000);
    }

    const embedding = await generateWithRetry(
      rows[i].content,
      rows[i].id
    );

    if (
      embedding.length !== 768 ||
      !embedding.every(Number.isFinite)
    ) {
      throw new Error(
        `Invalid embedding for chunk ${rows[i].id}`
      );
    }

    generated.push({
      id: rows[i].id,
      embedding,
    });

    console.log(`Generated ${i + 1}/74`);
  }

  console.log("All embeddings generated. Updating database...");

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    for (const item of generated) {
      const updated = await client.query(
        `UPDATE document_chunks
         SET embedding = $1::vector
         WHERE id = $2`,
        [`[${item.embedding.join(",")}]`, item.id]
      );

      if (updated.rowCount !== 1) {
        throw new Error(`Failed to update chunk ${item.id}`);
      }
    }

    await client.query("COMMIT");

    console.log("All 74 embeddings updated successfully.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const verification = await pool.query(`
    SELECT
      COUNT(*)::int AS total_chunks,
      COUNT(embedding)::int AS embedded_chunks,
      COUNT(DISTINCT document_name)::int AS documents
    FROM document_chunks
  `);

  console.log("Verification:", verification.rows[0]);
}

main()
  .catch((error) => {
    console.error("Re-embedding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
