
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.VERTEX_AI_PROJECT!,
  location: process.env.GEMINI_EMBEDDING_LOCATION || "us-central1",
});

export async function generateEmbedding(
  text: string,
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY"
): Promise<number[]> {
  const response = await ai.models.embedContent({
    model: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
    contents: text,
    config: {
      taskType,
      outputDimensionality: 768,
    },
  });

  const values = response.embeddings?.[0]?.values;

  if (
    !values ||
    values.length !== 768 ||
    !values.every(Number.isFinite)
  ) {
    throw new Error("Invalid embedding returned by Vertex AI");
  }

  return values;
}
