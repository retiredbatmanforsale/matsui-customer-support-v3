
import { pool } from "../database/db.js";
import { generateEmbedding } from "../ingestion/embeddings.js";

export interface RetrievedChunk {
  documentName: string;
  documentType: string;
  sectionTitle: string;
  content: string;
  similarity: number;
}

export async function searchTechnicalDocs(
  question: string,
  customerId: string,
  machineModel?: string,
  limit = 5,
  documentType?: string
): Promise<RetrievedChunk[]> {
  const embedding = await generateEmbedding(question, "RETRIEVAL_QUERY");

  const result = await pool.query(
    `
    SELECT
      document_name,
      document_type,
      section_title,
      content,
      1 - (embedding <=> $1::vector) AS similarity
    FROM document_chunks
    WHERE embedding IS NOT NULL
      AND (customer_id IS NULL OR customer_id = $2)
      AND ($3::text IS NULL OR machine_model IS NULL OR machine_model = $3)
      AND ($5::text IS NULL OR document_type = $5)
    ORDER BY embedding <=> $1::vector
    LIMIT $4
    `,
    [`[${embedding.join(",")}]`, customerId, machineModel ?? null, limit,documentType ?? null,]
  );

  return result.rows.map((row) => ({
    documentName: row.document_name,
    documentType: row.document_type,
    sectionTitle: row.section_title,
    content: row.content,
    similarity: Number(row.similarity),
  }));
}


export async function searchTechnicalDocsByKeyword(
  question: string,
  customerId: string,
  machineModel?: string,
  limit = 5,
  documentType?: string
): Promise<RetrievedChunk[]> {
  const result = await pool.query(
    `
    SELECT
      document_name,
      document_type,
      section_title,
      content,
      ts_rank_cd(
        search_vector,
        websearch_to_tsquery(
          'english',
          regexp_replace($1, '\\s+', ' OR ', 'g')
        )
      ) AS similarity
    FROM document_chunks
    WHERE search_vector @@ websearch_to_tsquery(
      'english',
      regexp_replace($1, '\\s+', ' OR ', 'g')
    )
      AND (customer_id IS NULL OR customer_id = $2)
      AND ($3::text IS NULL OR machine_model IS NULL OR machine_model = $3)
      AND ($5::text IS NULL OR document_type = $5)
    ORDER BY similarity DESC
    LIMIT $4
    `,
    [
      question,
      customerId,
      machineModel ?? null,
      limit,
      documentType ?? null,
    ]
  );

  return result.rows.map((row) => ({
    documentName: row.document_name,
    documentType: row.document_type,
    sectionTitle: row.section_title,
    content: row.content,
    similarity: Number(row.similarity),
  }));
}

export async function searchTechnicalDocsHybrid(
  question: string,
  customerId: string,
  machineModel?: string,
  limit = 5,
  documentType?: string
): Promise<RetrievedChunk[]> {
  // Generate the query embedding once.
  const embedding = await generateEmbedding(
    question,
    "RETRIEVAL_QUERY"
  );

  const result = await pool.query(
    `
    WITH query_data AS (
      SELECT
        $1::vector AS embedding,
        websearch_to_tsquery(
          'english',
          regexp_replace($2, '\\s+', ' OR ', 'g')
        ) AS tsquery
    ),

    -- Search 1: Vector ranking
    vector_results AS (
      SELECT
        dc.id,
        ROW_NUMBER() OVER (
          ORDER BY dc.embedding <=> q.embedding
        ) AS rank
      FROM document_chunks dc
      CROSS JOIN query_data q
      WHERE dc.embedding IS NOT NULL
        AND (dc.customer_id IS NULL OR dc.customer_id = $3)
        AND (
          $4::text IS NULL
          OR dc.machine_model IS NULL
          OR dc.machine_model = $4
        )
        AND (
          $5::text IS NULL
          OR dc.document_type = $5
        )
      ORDER BY dc.embedding <=> q.embedding
      LIMIT $6
    ),

    -- Search 2: Keyword ranking
    keyword_results AS (
      SELECT
        dc.id,
        ROW_NUMBER() OVER (
          ORDER BY ts_rank_cd(dc.search_vector, q.tsquery) DESC
        ) AS rank
      FROM document_chunks dc
      CROSS JOIN query_data q
      WHERE dc.search_vector @@ q.tsquery
        AND (dc.customer_id IS NULL OR dc.customer_id = $3)
        AND (
          $4::text IS NULL
          OR dc.machine_model IS NULL
          OR dc.machine_model = $4
        )
        AND (
          $5::text IS NULL
          OR dc.document_type = $5
        )
      ORDER BY ts_rank_cd(dc.search_vector, q.tsquery) DESC
      LIMIT $6
    ),

    -- Combine both rankings using RRF
    combined AS (
      SELECT
        id,
        1.0 / (60 + rank) AS rrf_score
      FROM vector_results

      UNION ALL

      SELECT
        id,
        1.0 / (60 + rank) AS rrf_score
      FROM keyword_results
    ),

    final_scores AS (
      SELECT
        id,
        SUM(rrf_score) AS score
      FROM combined
      GROUP BY id
    )

    SELECT
      dc.document_name,
      dc.document_type,
      dc.section_title,
      dc.content,
      fs.score AS similarity
    FROM final_scores fs
    JOIN document_chunks dc ON dc.id = fs.id
    ORDER BY fs.score DESC
    LIMIT $6
    `,
    [
      `[${embedding.join(",")}]`,
      question,
      customerId,
      machineModel ?? null,
      documentType ?? null,
      limit,
    ]
  );

  return result.rows.map((row) => ({
    documentName: row.document_name,
    documentType: row.document_type,
    sectionTitle: row.section_title,
    content: row.content,
    similarity: Number(row.similarity),
  }));
}


