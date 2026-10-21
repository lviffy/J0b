import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { embed, embedMany, type LanguageModel } from 'ai';
import { extractSkillsFromText } from '@placementos/shared';

export const EMBEDDING_DIMENSIONS = 1536;

export function getActiveEmbeddingModelName(): string {
  if (process.env.OPENAI_API_KEY) {
    return process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return process.env.EMBEDDING_MODEL ?? 'gemini-embedding-001';
  }
  return 'local-deterministic-1536';
}

export function getFastModel(): LanguageModel | null {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google(process.env.AI_FAST_MODEL ?? 'gemini-2.5-flash');
  }
  if (process.env.OPENAI_API_KEY) {
    const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return openai('gpt-4o-mini');
  }
  return null;
}

export function getReasoningModel(): LanguageModel | null {
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google(process.env.AI_REASONING_MODEL ?? 'gemini-2.5-pro');
  }
  if (process.env.OPENAI_API_KEY) {
    const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
    return openai('gpt-4o');
  }
  return null;
}

function fnv1aHash(token: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Produces a deterministic L2-normalized 1536-dimensional feature-hashed vector
 * encoding canonical skills, token unigrams, and bigrams. Used when external
 * embedding API keys are absent (local dev, CI, offline verification).
 */
export function deterministicSemanticEmbedding(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIMENSIONS);
  const cleaned = text.toLowerCase().replace(/[^a-z0-9+#.\s]/g, ' ');
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);
  const canonicalSkills = extractSkillsFromText(text);

  // Higher weight on canonical technical skills so pgvector cosine match rewards real skill overlap
  for (const skill of canonicalSkills) {
    const key = `skill:${skill.toLowerCase()}`;
    const idx1 = fnv1aHash(key, 17) % EMBEDDING_DIMENSIONS;
    const idx2 = fnv1aHash(key, 97) % EMBEDDING_DIMENSIONS;
    vec[idx1] = (vec[idx1] ?? 0) + 3.0;
    vec[idx2] = (vec[idx2] ?? 0) + 2.0;
  }

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    const idx = fnv1aHash(`tok:${tok}`, 31) % EMBEDDING_DIMENSIONS;
    const sign = (fnv1aHash(tok, 53) & 1) === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign * 1.0;

    if (i + 1 < tokens.length) {
      const bigram = `bi:${tok}_${tokens[i + 1]!}`;
      const bIdx = fnv1aHash(bigram, 71) % EMBEDDING_DIMENSIONS;
      vec[bIdx] = (vec[bIdx] ?? 0) + 0.75;
    }
  }

  let normSq = 0;
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    const v = vec[i] ?? 0;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq) || 1;
  const result = new Array<number>(EMBEDDING_DIMENSIONS);
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    result[i] = Number(((vec[i] ?? 0) / norm).toFixed(6));
  }
  return result;
}

export async function generateEmbedding(text: string): Promise<{
  embedding: number[];
  model: string;
}> {
  if (process.env.OPENAI_API_KEY) {
    try {
      const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const modelId = process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';
      const { embedding } = await embed({
        model: openai.embedding(modelId),
        value: text,
      });
      if (embedding.length === EMBEDDING_DIMENSIONS) {
        return { embedding, model: modelId };
      }
    } catch (err) {
      console.warn('[ai/embeddings] OpenAI embed failed, using deterministic fallback:', err);
    }
  }

  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    try {
      const google = createGoogleGenerativeAI({
        apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
      });
      const modelId = 'gemini-embedding-001';
      const { embedding } = await embed({
        model: google.textEmbeddingModel(modelId),
        value: text,
        providerOptions: {
          google: { outputDimensionality: EMBEDDING_DIMENSIONS },
        },
      });
      if (embedding.length === EMBEDDING_DIMENSIONS) {
        return { embedding, model: modelId };
      }
    } catch (err) {
      console.warn('[ai/embeddings] Google embed failed, using deterministic fallback:', err);
    }
  }

  return {
    embedding: deterministicSemanticEmbedding(text),
    model: 'local-deterministic-1536',
  };
}

export async function generateEmbeddingsBatch(
  texts: string[],
): Promise<{ embeddings: number[][]; model: string }> {
  if (texts.length === 0) {
    return { embeddings: [], model: getActiveEmbeddingModelName() };
  }

  if (process.env.OPENAI_API_KEY) {
    try {
      const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const modelId = process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';
      const { embeddings } = await embedMany({
        model: openai.embedding(modelId),
        values: texts,
      });
      if (embeddings.every((e) => e.length === EMBEDDING_DIMENSIONS)) {
        return { embeddings, model: modelId };
      }
    } catch (err) {
      console.warn('[ai/embeddings] Batch embed failed, falling back:', err);
    }
  }

  return {
    embeddings: texts.map((t) => deterministicSemanticEmbedding(t)),
    model: 'local-deterministic-1536',
  };
}
