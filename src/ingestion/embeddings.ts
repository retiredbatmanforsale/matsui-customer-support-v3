
import { GoogleGenAI } from "@google/genai";

export interface EmbeddingConfiguration {
  project: string;
  location: string;
  model: string;
  dimensions: number;
}

const EMBEDDING_DIMENSIONS = 768;

// Keep requests below the five-per-minute quota.
const EMBEDDING_MIN_INTERVAL_MS = 13_500;
const QUOTA_COOLDOWN_MS = 61_000;
const MAX_QUOTA_ATTEMPTS = 3;

let cachedClient: GoogleGenAI | null = null;

// Shared queue: prevents concurrent calls from exceeding the limit.
let embeddingQueue: Promise<void> = Promise.resolve();
let nextRequestAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isQuotaError(error: unknown): boolean {
  const candidate = error as {
    status?: unknown;
    code?: unknown;
    message?: unknown;
  };

  const message = [
    candidate?.status,
    candidate?.code,
    candidate?.message,
    String(error),
  ].join(" ");

  return (
    Number(candidate?.status) === 429 ||
    Number(candidate?.code) === 429 ||
    /429|RESOURCE_EXHAUSTED|quota exceeded/i.test(message)
  );
}

export function getEmbeddingConfiguration(): EmbeddingConfiguration {
  const project = process.env.VERTEX_AI_PROJECT?.trim();
  const location = process.env.GEMINI_EMBEDDING_LOCATION?.trim();
  const model = process.env.GEMINI_EMBEDDING_MODEL?.trim();

  const missing = [
    !project ? "VERTEX_AI_PROJECT" : null,
    !location ? "GEMINI_EMBEDDING_LOCATION" : null,
    !model ? "GEMINI_EMBEDDING_MODEL" : null,
  ].filter(Boolean);

  if (missing.length) {
    throw new Error(
      `Embedding configuration is incomplete. Set: ${missing.join(", ")}. ` +
      "Refusing to silently fall back to another embedding model or region.",
    );
  }

  return {
    project: project!,
    location: location!,
    model: model!,
    dimensions: EMBEDDING_DIMENSIONS,
  };
}

function getClient(configuration: EmbeddingConfiguration): GoogleGenAI {
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      vertexai: true,
      project: configuration.project,
      location: configuration.location,
    });
  }

  return cachedClient;
}

async function runRateLimited<T>(
  request: () => Promise<T>,
): Promise<T> {
  let release!: () => void;

  const previous = embeddingQueue;

  embeddingQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;

  try {
    const waitMs = Math.max(0, nextRequestAt - Date.now());

    // if (waitMs > 0) {
    //   console.log(
    //     `[Embedding throttle] Waiting ${Math.ceil(waitMs / 1000)} seconds`,
    //   );

    //   await sleep(waitMs);
    // }

    nextRequestAt = Date.now() + EMBEDDING_MIN_INTERVAL_MS;

    try {
      return await request();
    } catch (error) {
      if (isQuotaError(error)) {
        nextRequestAt = Math.max(
          nextRequestAt,
          Date.now() + QUOTA_COOLDOWN_MS,
        );
      }

      throw error;
    }
  } finally {
    release();
  }
}

export async function generateEmbedding(
  text: string,
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
): Promise<number[]> {
  if (!text.trim()) {
    throw new Error("Cannot generate an embedding for empty text.");
  }

  const configuration = getEmbeddingConfiguration();
  const ai = getClient(configuration);

  let response;

  for (let attempt = 1; attempt <= MAX_QUOTA_ATTEMPTS; attempt++) {
    try {
      response = await runRateLimited(() =>
        ai.models.embedContent({
          model: configuration.model,
          contents: text,
          config: {
            taskType,
            outputDimensionality: configuration.dimensions,
          },
        }),
      );

      break;
    } catch (error) {
      if (!isQuotaError(error) || attempt === MAX_QUOTA_ATTEMPTS) {
        throw error;
      }

      console.warn(
        `[Embedding quota] Attempt ${attempt}/${MAX_QUOTA_ATTEMPTS} failed. ` +
        "Retrying after the cooldown.",
      );
    }
  }

  const values = response?.embeddings?.[0]?.values;

  if (
    !values ||
    values.length !== configuration.dimensions ||
    !values.every(Number.isFinite)
  ) {
    throw new Error(
      `Vertex AI returned an invalid embedding. Expected ` +
      `${configuration.dimensions} finite values from ${configuration.model}.`,
    );
  }

  return values;
}
