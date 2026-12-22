
import { pool } from "../database/db.js";
import type { DocumentChunk } from "./chunker.js";

interface PersistDocumentInput {
  documentName: string;
  customerId: string | null;
  documentType: string;
  machineModel: string | null;
  chunks: DocumentChunk[];
  embeddings: number[][];
  chunkingMethod: string;
}

export async function persistDocumentChunks(
  input: PersistDocumentInput
): Promise<number> {
  const {
    documentName,
    customerId,
    documentType,
    machineModel,
    chunks,
    embeddings,
    chunkingMethod,
  } = input;

  if (chunks.length === 0 || chunks.length !== embeddings.length) {
    throw new Error("Chunk and embedding counts do not match.");
  }

  // Validate everything before modifying existing database records.
  for (const embedding of embeddings) {
    if (
      embedding.length !== 768 ||
      !embedding.every(Number.isFinite)
    ) {
      throw new Error("Invalid embedding detected. Aborting ingestion.");
    }
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock concurrent replacements of the same logical document.
    const lockKey = [
      documentName,
      customerId ?? "global",
      documentType,
      machineModel ?? "all-models",
    ].join(":");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [lockKey]
    );

    // Delete only the matching document version/scope.
    await client.query(
      `DELETE FROM document_chunks
       WHERE document_name = $1
         AND customer_id IS NOT DISTINCT FROM $2::uuid
         AND document_type = $3
         AND machine_model IS NOT DISTINCT FROM $4`,
      [documentName, customerId, documentType, machineModel]
    );

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];

      await client.query(
        `INSERT INTO document_chunks (
          customer_id,
          document_name,
          document_type,
          machine_model,
          section_title,
          content,
          embedding,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8::jsonb)`,
        [
          customerId,
          documentName,
          documentType,
          machineModel,
          chunk.sectionTitle,
          chunk.content,
          `[${embeddings[i].join(",")}]`,
          JSON.stringify({
            chunkIndex: i,
            totalChunks: chunks.length,
            source: documentName,
            chunkingMethod,
          }),
        ]
      );
    }

    await client.query("COMMIT");

    return chunks.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
