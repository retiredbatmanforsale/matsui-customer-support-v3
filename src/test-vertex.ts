
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  vertexai: true,
  project: process.env.VERTEX_AI_PROJECT!,
  location: process.env.VERTEX_AI_LOCATION!,
});

async function main() {
  console.log("Project:", process.env.VERTEX_AI_PROJECT);
  console.log("Location:", process.env.VERTEX_AI_LOCATION);
  console.log("Model:", process.env.GEMINI_MODEL);

  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    contents: "Reply with: Node SDK Vertex works",
  });

  console.log(response.text);
}

main().catch(console.error);
