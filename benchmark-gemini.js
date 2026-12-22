
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.VERTEX_AI_PROJECT,
  location: process.env.VERTEX_AI_LOCATION,
});

async function benchmark() {
  for (let i = 1; i <= 5; i++) {
    const start = performance.now();

    try {
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL,
        contents: "Reply with exactly: Hi!",
      });

      console.log({
        request: i,
        latencyMs: Math.round(performance.now() - start),
        response: response.text,
      });
    } catch (error) {
      console.error(`Request ${i} failed:`, error.message);
    }
  }
}

benchmark();
