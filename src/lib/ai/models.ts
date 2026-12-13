/**
 * @title AI Model & Vector Embedding Provider
 * @notice Centralizes LLM selection and 1536-dimension vector embeddings for Neo4j lookups.
 * @dev Falls back gracefully across Google Gemini, xAI, OpenAI, and Anthropic based on configured keys.
 */
import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import { xai } from "@ai-sdk/xai";
import { embed, embedMany } from "ai";

export const EMBEDDING_DIMENSIONS = 1536;

/**
 * @notice Returns the primary conversational model for interviews and grounded Q&A.
 * @return Configured Vercel AI SDK language model instance.
 */
export function getPrimaryChatModelId(): string {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) return "gemini-2.5-flash";
  if (process.env.XAI_API_KEY) return "grok-3-mini";
  if (process.env.OPENAI_API_KEY) return "gpt-5.4-mini";
  return "claude-sonnet-5-5";
}

export function getPrimaryChatModel() {
  const id = getPrimaryChatModelId();
  if (id === "gemini-2.5-flash") return google(id);
  if (id === "grok-3-mini") return xai(id);
  if (id === "gpt-5.4-mini") return openai(id);
  return anthropic("claude-sonnet-5-5");
}

/**
 * @notice Returns a low-latency model for structured JSON extraction and repo classification.
 * @return Configured Vercel AI SDK language model instance.
 */
export function getFastStructuredModel() {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return google("gemini-2.5-flash");
  }
  if (process.env.XAI_API_KEY) {
    return xai("grok-3-mini");
  }
  if (process.env.OPENAI_API_KEY) {
    return openai("gpt-5.4-mini");
  }
  return anthropic("claude-haiku-5-5");
}

export type JudgeProvider = "google" | "xai" | "openai" | "anthropic";

function providerHasKey(provider: JudgeProvider): boolean {
  if (provider === "google") return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
  if (provider === "xai") return Boolean(process.env.XAI_API_KEY);
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY);
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/**
 * @notice Provider that answers card questions. The gap judge must use a different one.
 */
export function getPrimaryChatProvider(): JudgeProvider | null {
  const id = getPrimaryChatModelId();
  if (id.startsWith("gemini")) return "google";
  if (id.startsWith("grok")) return "xai";
  if (id.startsWith("gpt")) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

const JUDGE_MODELS: Record<JudgeProvider, { modelId: string; model: () => ReturnType<typeof google> }> = {
  anthropic: {
    modelId: "claude-haiku-5-5",
    model: () => anthropic("claude-haiku-5-5"),
  },
  openai: {
    modelId: "gpt-5.4-mini",
    model: () => openai("gpt-5.4-mini"),
  },
  xai: {
    modelId: "grok-3-mini",
    model: () => xai("grok-3-mini"),
  },
  google: {
    modelId: "gemini-2.5-flash",
    model: () => google("gemini-2.5-flash"),
  },
};

/**
 * @notice A judge from a different provider than the model that answers card questions.
 * @return Null when every configured key belongs to the answering provider.
 */
export function getJudgeSelection(): {
  provider: JudgeProvider;
  modelId: string;
  model: ReturnType<typeof google>;
} | null {
  const primary = getPrimaryChatProvider();
  const order: JudgeProvider[] = ["anthropic", "openai", "xai", "google"];
  for (const provider of order) {
    if (provider === primary) continue;
    if (!providerHasKey(provider)) continue;
    const picked = JUDGE_MODELS[provider];
    return {
      provider,
      modelId: picked.modelId,
      model: picked.model(),
    };
  }
  return null;
}

/**
 * @notice Deterministic local hash vector used only when external embedding APIs are unreachable.
 * @dev Preserves strict 1536-dimension compatibility with Neo4j vector indexes.
 * @param text Input text to hash into a normalized vector.
 * @return Normalized 1536-dimensional number array.
 */
function fallbackHashEmbedding(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % EMBEDDING_DIMENSIONS;
    const sign = (hash & 1) === 0 ? 1 : -1;
    vec[idx] += sign;
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

/**
 * @notice Generates a 1536-dimension semantic embedding for a single string.
 * @param value Input text to embed.
 * @return 1536-dimension embedding vector.
 */
export async function embedText(value: string): Promise<number[]> {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    try {
      const { embedding } = await embed({
        model: google.embedding("gemini-embedding-001"),
        value,
        dimensions: EMBEDDING_DIMENSIONS,
      });
      return embedding;
    } catch {
      // Fall through to next provider
    }
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const { embedding } = await embed({
        model: openai.embedding("text-embedding-3-small"),
        value,
        dimensions: EMBEDDING_DIMENSIONS,
      });
      return embedding;
    } catch {
      // Fall through to deterministic fallback
    }
  }

  return fallbackHashEmbedding(value);
}

/**
 * @notice Generates 1536-dimension semantic embeddings for a batch of strings.
 * @param values Array of strings to embed.
 * @return Array of 1536-dimension embedding vectors.
 */
export async function embedTexts(values: string[]): Promise<number[][]> {
  if (values.length === 0) return [];

  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    try {
      const { embeddings } = await embedMany({
        model: google.embedding("gemini-embedding-001"),
        values,
        dimensions: EMBEDDING_DIMENSIONS,
      });
      return embeddings;
    } catch {
      // Fall through to next provider
    }
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const { embeddings } = await embedMany({
        model: openai.embedding("text-embedding-3-small"),
        values,
        dimensions: EMBEDDING_DIMENSIONS,
      });
      return embeddings;
    } catch {
      // Fall through to deterministic fallback
    }
  }

  return values.map(fallbackHashEmbedding);
}

/**
 * @notice Computes cosine similarity between two equal-length vectors.
 * @param a First vector.
 * @param b Second vector.
 * @return Similarity score in [-1, 1], or 0 when undefined.
 */
export function cosineSim(a?: number[], b?: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
