// import { pool } from "../database/db.js";
// import type { DocumentChunk } from "./chunker.js";

// interface PersistDocumentInput {
//   documentName: string;
//   customerId: string | null;
//   documentType: string;
//   machineModel: string | null;
//   chunks: DocumentChunk[];
//   embeddings: number[][];
//   chunkingMethod: string;
//   sourceMetadata?: Record<string, unknown>;
// }

// export async function persistDocumentChunks(
//   input: PersistDocumentInput
// ): Promise<number> {
//   const {
//     documentName,
//     customerId,
//     documentType,
//     machineModel,
//     chunks,
//     embeddings,
//     chunkingMethod,
//     sourceMetadata = {},
//   } = input;

//   if (chunks.length === 0 || chunks.length !== embeddings.length) {
//     throw new Error("Chunk and embedding counts do not match.");
//   }

//   // Validate every embedding before modifying existing database records.
//   for (const embedding of embeddings) {
//     if (
//       embedding.length !== 768 ||
//       !embedding.every(Number.isFinite)
//     ) {
//       throw new Error("Invalid embedding detected. Aborting ingestion.");
//     }
//   }

//   const client = await pool.connect();

//   try {
//     await client.query("BEGIN");

//     const lockKey = [
//       documentName,
//       customerId ?? "global",
//       documentType,
//       machineModel ?? "all-models",
//     ].join(":");

//     await client.query(
//       "SELECT pg_advisory_xact_lock(hashtext($1))",
//       [lockKey]
//     );

//     await client.query(
//       `DELETE FROM document_chunks
//        WHERE document_name = $1
//          AND customer_id IS NOT DISTINCT FROM $2::uuid
//          AND document_type = $3
//          AND machine_model IS NOT DISTINCT FROM $4`,
//       [documentName, customerId, documentType, machineModel]
//     );

//     for (let i = 0; i < chunks.length; i++) {
//       const chunk = chunks[i];

//       await client.query(
//         `INSERT INTO document_chunks (
//           customer_id,
//           document_name,
//           document_type,
//           machine_model,
//           section_title,
//           content,
//           embedding,
//           metadata
//         )
//         VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8::jsonb)`,
//         [
//           customerId,
//           documentName,
//           documentType,
//           machineModel,
//           chunk.sectionTitle,
//           chunk.content,
//           `[${embeddings[i].join(",")}]`,
//           JSON.stringify({
//             chunkIndex: i,
//             totalChunks: chunks.length,
//             source: documentName,
//             chunkingMethod,
//             ...sourceMetadata,
//           }),
//         ]
//       );
//     }

//     await client.query("COMMIT");
//     return chunks.length;
//   } catch (error) {
//     await client.query("ROLLBACK");
//     throw error;
//   } finally {
//     client.release();
//   }
// }

import { pool } from "../database/db.js";
import { stableChunkFingerprint, type DocumentChunk } from "./chunker.js";

interface PersistDocumentInput {
  documentName: string;
  customerId: string | null;
  documentType: string;
  machineModel: string | null;
  chunks: DocumentChunk[];
  embeddings: number[][];
  chunkingMethod: string;
  sourceMetadata?: Record<string, unknown>;
}

export async function persistDocumentChunks(
  input: PersistDocumentInput,
): Promise<number> {
  const {
    documentName,
    customerId,
    documentType,
    machineModel,
    chunks,
    embeddings,
    chunkingMethod,
    sourceMetadata = {},
  } = input;

  if (chunks.length === 0 || chunks.length !== embeddings.length) {
    throw new Error("Chunk and embedding counts do not match.");
  }

  for (const [index, embedding] of embeddings.entries()) {
    if (embedding.length !== 768 || !embedding.every(Number.isFinite)) {
      throw new Error(`Invalid 768-dimensional embedding at chunk ${index}. No database rows were changed.`);
    }
  }

  const sourceId = typeof sourceMetadata.sourceId === "string"
    ? sourceMetadata.sourceId
    : null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const lockKey = sourceId
      ? `source:${sourceId}`
      : [documentName, customerId ?? "global", documentType, machineModel ?? "all-models"].join(":");

    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext($1))",
      [lockKey],
    );

    if (sourceId) {
      // Manifest source ID is the stable identity; file names can change between representations.
      await client.query(
        `DELETE FROM document_chunks WHERE metadata->>'sourceId' = $1`,
        [sourceId],
      );
    } else {
      // Backward-compatible path for older callers without a manifest source ID.
      await client.query(
        `DELETE FROM document_chunks
         WHERE document_name = $1
           AND customer_id IS NOT DISTINCT FROM $2::uuid
           AND document_type = $3
           AND machine_model IS NOT DISTINCT FROM $4`,
        [documentName, customerId, documentType, machineModel],
      );
    }

    for (let index = 0; index < chunks.length; index++) {
      const chunk = chunks[index];
      const metadata = {
        ...sourceMetadata,
        chunkIndex: index,
        totalChunks: chunks.length,
        source: documentName,
        chunkingMethod,
        headingPath: chunk.headingPath,
        blockType: chunk.blockType,
        pageNumber: chunk.pageNumber,
        sourceStart: chunk.startChar,
        sourceEnd: chunk.endChar,
        sourceSpans: chunk.sourceSpans,
        evidenceIds: chunk.evidenceIds,
        estimatedTokens: chunk.metadata.estimatedTokens,
        chunkFingerprint: sourceId ? stableChunkFingerprint(sourceId, chunk) : null,
        ...chunk.metadata,
      };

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
          `[${embeddings[index].join(",")}]`,
          JSON.stringify(metadata),
        ],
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
