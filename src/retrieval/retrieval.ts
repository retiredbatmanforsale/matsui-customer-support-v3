import { pool } from "../database/db.js";
import { generateEmbedding } from "../ingestion/embeddings.js";
import { measureTrace, incrementTrace } from "../observability/evaluation-trace.js";

export type RetrievalLane = "technical" | "historical";

export interface RetrievalComponentRanks {
  exactIdentifier: number | null;
  vector: number | null;
  keyword: number | null;
}

export interface RetrievedChunk {
  chunkId: string;
  documentName: string;
  documentType: string;
  sectionTitle: string;
  content: string;
  retrievalScore: number;
  sourceId: string | null;
  sourceClass: RetrievalLane;
  authority: string | null;
  customerId: string | null;
  machineModel: string | null;
  sourceVersion: number | null;
  evidenceIds: string[];
  headingPath: string[];
  parentSectionContext: string | null;
  componentRanks: RetrievalComponentRanks;
  metadata: Record<string, unknown>;
}

interface SearchOptions {
  lane: RetrievalLane;
  machineModel?: string;
  limit: number;
  documentType?: string;
}

function positiveIntegerConfig(name: string, fallback: number, maximum = 500): number {
  const configured = process.env[name];
  if (configured == null || configured.trim() === "") return fallback;
  const parsed = Number(configured);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}.`);
  }
  return parsed;
}

/** Values are recorded in run metadata so tuning experiments remain reproducible. */
export const RETRIEVAL_CONFIGURATION = Object.freeze({
  rrfK: positiveIntegerConfig("RETRIEVAL_RRF_K", 60),
  exactIdentifierWeight: positiveIntegerConfig("RETRIEVAL_EXACT_IDENTIFIER_WEIGHT", 5),
  candidateMultiplier: positiveIntegerConfig("RETRIEVAL_CANDIDATE_MULTIPLIER", 4, 20),
  minimumCandidatePool: positiveIntegerConfig("RETRIEVAL_MIN_CANDIDATES", 20, 200),
  reranker: "none",
  lanes: ["technical", "historical", "operational_sql"],
});

/** Extract model/error/part/ticket identifiers for exact, boundary-aware matching. */
export function extractExactIdentifiers(question: string): string[] {
  const matches = question.toUpperCase().match(/\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b/g) ?? [];
  return [...new Set(matches.filter((value) => /[A-Z]/.test(value) && /[0-9]/.test(value)))];
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Keep malformed/legacy metadata from breaking the complete retrieval request.
    }
  }
  return {};
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function mapRetrievedRow(row: Record<string, unknown>): RetrievedChunk {
  const metadata = parseJsonObject(row.metadata);
  const componentRanks: RetrievalComponentRanks = {
    exactIdentifier: row.exact_identifier_rank == null ? null : Number(row.exact_identifier_rank),
    vector: row.vector_rank == null ? null : Number(row.vector_rank),
    keyword: row.keyword_rank == null ? null : Number(row.keyword_rank),
  };

  return {
    chunkId: String(row.id),
    documentName: String(row.document_name),
    documentType: String(row.document_type),
    sectionTitle: String(row.section_title),
    content: String(row.content),
    retrievalScore: Number(row.retrieval_score),
    sourceId: row.source_id == null ? null : String(row.source_id),
    sourceClass: String(row.source_class) as RetrievalLane,
    authority: row.authority == null ? null : String(row.authority),
    customerId: row.customer_id == null ? null : String(row.customer_id),
    machineModel: row.machine_model == null ? null : String(row.machine_model),
    sourceVersion: row.source_version == null ? null : Number(row.source_version),
    evidenceIds: stringArray(row.evidence_ids),
    headingPath: stringArray(metadata.headingPath),
    parentSectionContext: row.parent_section_context == null
      ? null
      : String(row.parent_section_context),
    componentRanks,
    metadata,
  };
}

async function searchLaneHybrid(
  question: string,
  customerId: string,
  options: SearchOptions,
): Promise<RetrievedChunk[]> {
  const normalizedQuestion = question.trim();
  if (!normalizedQuestion) return [];
  if (!customerId.trim()) throw new Error("A verified customer ID is required for document retrieval.");
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 50) {
    throw new Error("Retrieval limit must be an integer between 1 and 50.");
  }

  incrementTrace("embeddingCalls");
  const embedding = await measureTrace(
    "query_embedding_ms",
    () => generateEmbedding(normalizedQuestion, "RETRIEVAL_QUERY"),
  );

  if (embedding.length !== 768 || !embedding.every(Number.isFinite)) {
    throw new Error("Query embedding must contain 768 finite dimensions.");
  }

  const exactIdentifiers = extractExactIdentifiers(normalizedQuestion);
  const candidatePool = Math.max(options.limit * RETRIEVAL_CONFIGURATION.candidateMultiplier, RETRIEVAL_CONFIGURATION.minimumCandidatePool);

  const result = await measureTrace(
    "hybrid_retrieval_sql_ms",
    () => pool.query(
      `
      WITH query_data AS (
        SELECT
          $1::vector AS embedding,
          websearch_to_tsquery('english', $2::text) AS tsquery
      ),
      eligible AS (
        SELECT dc.*
        FROM document_chunks dc
        WHERE dc.embedding IS NOT NULL
          AND dc.metadata->>'sourceClass' = $5::text
          AND (
            (
              $5::text = 'technical'
              AND (dc.customer_id IS NULL OR dc.customer_id = $3::uuid)
            )
            OR
            (
              $5::text = 'historical'
              AND dc.customer_id = $3::uuid
            )
          )
                    AND (
            $4::text IS NULL
            OR upper(dc.machine_model) = upper($4::text)
            OR (
              $5::text = 'technical'
              AND dc.machine_model IS NULL
              AND (
                -- Applicability explicitly recorded on this chunk.
                COALESCE(
                  dc.metadata->'applicableModels',
                  '[]'::jsonb
                ) ? $4::text

                -- Applicability explicitly stated in this chunk.
                OR to_tsvector(
                  'simple',
                  concat_ws(
                    ' ',
                    dc.document_name,
                    dc.section_title,
                    dc.content
                  )
                ) @@ phraseto_tsquery('simple', $4::text)

                -- Check applicability at document level, not only
                -- in the individual chunk being retrieved.
                OR EXISTS (
                  SELECT 1
                  FROM document_chunks scope_chunk
                  WHERE scope_chunk.metadata->>'sourceId'
                          = dc.metadata->>'sourceId'
                    AND scope_chunk.metadata->>'sourceVersion'
                          IS NOT DISTINCT FROM dc.metadata->>'sourceVersion'
                    AND scope_chunk.customer_id
                          IS NOT DISTINCT FROM dc.customer_id
                    AND scope_chunk.metadata->>'sourceClass' = 'technical'
                    AND (
                      COALESCE(
                        scope_chunk.metadata->'applicableModels',
                        '[]'::jsonb
                      ) ? $4::text

                      OR COALESCE(
                        scope_chunk.metadata->'applicableModels',
                        '[]'::jsonb
                      ) ? 'ALL'

                      OR COALESCE(
                        scope_chunk.metadata->'applicableModels',
                        '[]'::jsonb
                      ) ? '*'

                      -- The bulletin has a separate applicability section.
                      OR (
                        (
                          scope_chunk.section_title ILIKE '%applicab%'
                          OR scope_chunk.section_title ILIKE '%model scope%'
                        )
                        AND to_tsvector(
                          'simple',
                          concat_ws(
                            ' ',
                            scope_chunk.section_title,
                            scope_chunk.content
                          )
                        ) @@ phraseto_tsquery('simple', $4::text)
                      )

                      -- The global catalogue explicitly applies to all
                      -- listed models.
                      OR (
                        dc.document_type = 'parts_catalogue'
                        AND scope_chunk.content ~*
                          'Applicable model:[[:space:]]*All listed models'
                      )
                    )
                    AND (
                      scope_chunk.metadata->>'baselineActive' IS NULL
                      OR scope_chunk.metadata->>'baselineActive' = 'true'
                    )
                )
              )
            )
          )
          AND ($6::text IS NULL OR dc.document_type = $6::text)
          AND (
            dc.metadata->>'baselineActive' IS NULL
            OR dc.metadata->>'baselineActive' = 'true'
          )
      ),
      exact_ranked AS (
        SELECT
          eligible.id,
          COUNT(DISTINCT token.identifier)::int AS matched_identifier_count,
          ROW_NUMBER() OVER (
            ORDER BY COUNT(DISTINCT token.identifier) DESC, eligible.id
          )::int AS rank
        FROM eligible
        CROSS JOIN UNNEST($8::text[]) AS token(identifier)
        WHERE concat_ws(
          ' ', eligible.document_name, eligible.section_title,
          eligible.content, eligible.metadata::text
        ) ~* ('(^|[^[:alnum:]])' || token.identifier || '([^[:alnum:]]|$)')
        GROUP BY eligible.id
        ORDER BY matched_identifier_count DESC, eligible.id
        LIMIT $7::int
      ),
      vector_ranked AS (
        SELECT
          eligible.id,
          ROW_NUMBER() OVER (
            ORDER BY eligible.embedding <=> query_data.embedding, eligible.id
          )::int AS rank
        FROM eligible
        CROSS JOIN query_data
        ORDER BY eligible.embedding <=> query_data.embedding, eligible.id
        LIMIT $7::int
      ),
      keyword_ranked AS (
        SELECT
          eligible.id,
          ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(eligible.search_vector, query_data.tsquery) DESC, eligible.id
          )::int AS rank
        FROM eligible
        CROSS JOIN query_data
        WHERE numnode(query_data.tsquery) > 0
          AND eligible.search_vector @@ query_data.tsquery
        ORDER BY ts_rank_cd(eligible.search_vector, query_data.tsquery) DESC, eligible.id
        LIMIT $7::int
      ),
      component_rows AS (
        SELECT id, 'exact'::text AS component, rank, $10::double precision AS weight
        FROM exact_ranked
        UNION ALL
        SELECT id, 'vector'::text AS component, rank, 1.0::double precision AS weight
        FROM vector_ranked
        UNION ALL
        SELECT id, 'keyword'::text AS component, rank, 1.0::double precision AS weight
        FROM keyword_ranked
      ),
      fused AS (
        SELECT
          id,
          SUM(weight / ($9::double precision + rank)) AS retrieval_score
        FROM component_rows
        GROUP BY id
      ),
      component_ranks AS (
        SELECT
          id,
          MAX(rank) FILTER (WHERE component = 'exact') AS exact_identifier_rank,
          MAX(rank) FILTER (WHERE component = 'vector') AS vector_rank,
          MAX(rank) FILTER (WHERE component = 'keyword') AS keyword_rank
        FROM component_rows
        GROUP BY id
      )
      SELECT
        dc.id::text AS id,
        dc.document_name,
        dc.document_type,
        dc.section_title,
        dc.content,
        fused.retrieval_score,
        dc.metadata->>'sourceId' AS source_id,
        dc.metadata->>'sourceClass' AS source_class,
        dc.metadata->>'authority' AS authority,
        dc.customer_id::text AS customer_id,
        dc.machine_model,
        dc.metadata->>'sourceVersion' AS source_version,
        dc.metadata->'evidenceIds' AS evidence_ids,
        dc.metadata,
        component_ranks.exact_identifier_rank,
        component_ranks.vector_rank,
        component_ranks.keyword_rank,
        parent_context.parent_section_context
      FROM fused
      JOIN eligible dc ON dc.id = fused.id
      JOIN component_ranks ON component_ranks.id = dc.id
      LEFT JOIN LATERAL (
        SELECT LEFT(string_agg(parent_chunks.content, E'\\n\\n' ORDER BY parent_chunks.chunk_index), 2400)
          AS parent_section_context
        FROM (
          SELECT
            parent.content,
            COALESCE((parent.metadata->>'chunkIndex')::int, 0) AS chunk_index
          FROM document_chunks parent
          WHERE dc.metadata->>'sourceId' IS NOT NULL
            AND parent.metadata->>'sourceId' = dc.metadata->>'sourceId'
            AND jsonb_array_length(COALESCE(dc.metadata->'headingPath', '[]'::jsonb)) > 1
            AND parent.metadata->'headingPath' = (
              SELECT COALESCE(jsonb_agg(path_item.value ORDER BY path_item.ordinality), '[]'::jsonb)
              FROM jsonb_array_elements(COALESCE(dc.metadata->'headingPath', '[]'::jsonb))
                WITH ORDINALITY AS path_item(value, ordinality)
              WHERE path_item.ordinality < jsonb_array_length(COALESCE(dc.metadata->'headingPath', '[]'::jsonb))
            )
          ORDER BY COALESCE((parent.metadata->>'chunkIndex')::int, 0)
          LIMIT 2
        ) AS parent_chunks
      ) AS parent_context ON TRUE
      ORDER BY
        fused.retrieval_score DESC,
        component_ranks.exact_identifier_rank ASC NULLS LAST,
        component_ranks.vector_rank ASC NULLS LAST,
        component_ranks.keyword_rank ASC NULLS LAST,
        dc.id
      LIMIT $11::int
      `,
      [
        `[${embedding.join(",")}]`,
        normalizedQuestion,
        customerId,
        options.machineModel ?? null,
        options.lane,
        options.documentType ?? null,
        candidatePool,
        exactIdentifiers,
        RETRIEVAL_CONFIGURATION.rrfK,
        RETRIEVAL_CONFIGURATION.exactIdentifierWeight,
        options.limit,
      ],
    ),
    {
      queryShape: `phase7_${options.lane}_exact_vector_keyword_rrf_parent_context`,
      candidatePool,
      resultLimit: options.limit,
      exactIdentifierCount: exactIdentifiers.length,
    },
  );

  return result.rows.map((row: Record<string, unknown>) => mapRetrievedRow(row));
}

/** Technical lane: public technical sources plus any matching customer-scoped technical source. */
export function searchTechnicalDocsHybrid(
  question: string,
  customerId: string,
  machineModel?: string,
  limit = 5,
  documentType?: string,
): Promise<RetrievedChunk[]> {
  return searchLaneHybrid(question, customerId, {
    lane: "technical",
    machineModel,
    limit,
    documentType,
  });
}

/** Historical lane: strictly customer-owned evidence; never includes global/other-customer rows. */
export function searchHistoricalDocsHybrid(
  question: string,
  customerId: string,
  machineModel?: string,
  limit = 5,
  documentType?: string,
): Promise<RetrievedChunk[]> {
  return searchLaneHybrid(question, customerId, {
    lane: "historical",
    machineModel,
    limit,
    documentType,
  });
}
