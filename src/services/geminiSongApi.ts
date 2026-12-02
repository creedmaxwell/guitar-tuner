import type { InstrumentGroup } from '../types/tuner';
import {
  buildSongLookupPrompt,
  extractCitationsFromSteps,
  GEMINI_TUNING_FALLBACK_MODELS,
  GEMINI_TUNING_MODEL,
  parseGeminiSongResponse,
  SONG_TUNING_JSON_SCHEMA,
  SONG_TUNING_SYSTEM_INSTRUCTION,
  type GeminiSongTuningResult,
} from '../core/geminiTuning';

export interface GeminiApiHealth {
  ok: boolean;
  configured: boolean;
  serverKeyConfigured: boolean;
  mode: 'server' | 'browser-direct';
  model: string;
  error?: string;
}

export class GeminiLookupError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'GeminiLookupError';
    this.code = code;
  }
}

export async function checkGeminiTuningHealth(
  personalApiKey?: string,
): Promise<GeminiApiHealth> {
  const key = (personalApiKey ?? '').trim();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (key) headers['x-gemini-api-key'] = key;

  try {
    const resp = await fetch('/api/song-tuning/health', { headers });
    const ct = resp.headers.get('content-type') ?? '';
    if (resp.ok && ct.includes('application/json')) {
      const data = (await resp.json()) as Record<string, unknown>;
      return {
        ok: Boolean(data.ok),
        configured: Boolean(data.configured),
        serverKeyConfigured: Boolean(data.serverKeyConfigured),
        mode: 'server',
        model: typeof data.model === 'string' ? data.model : GEMINI_TUNING_MODEL,
      };
    }
  } catch {
    // Fall through to static browser-direct mode
  }

  return {
    ok: true,
    configured: Boolean(key),
    serverKeyConfigured: false,
    mode: 'browser-direct',
    model: GEMINI_TUNING_MODEL,
  };
}

async function lookupViaBrowserSdk(
  query: string,
  instrumentGroup: InstrumentGroup,
  apiKey: string,
): Promise<GeminiSongTuningResult> {
  const { GoogleGenAI } = await import('@google/genai');
  const client = new GoogleGenAI({ apiKey: apiKey.trim().replace(/^['"]|['"]$/g, '') });

  const attempts: Array<{ model: string; useSearch: boolean }> = [
    { model: GEMINI_TUNING_MODEL, useSearch: true },
    ...GEMINI_TUNING_FALLBACK_MODELS.map((model) => ({ model, useSearch: false })),
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const interaction = await client.interactions.create({
        model: attempt.model,
        system_instruction: SONG_TUNING_SYSTEM_INSTRUCTION,
        input: buildSongLookupPrompt(query, instrumentGroup),
        ...(attempt.useSearch ? { tools: [{ type: 'google_search' }] } : {}),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SONG_TUNING_JSON_SCHEMA as unknown as Record<string, unknown>,
        },
        store: false,
      });

      const rawText = interaction.output_text ?? '';
      if (!rawText.trim()) {
        throw new GeminiLookupError('Gemini returned an empty response. Please try again.');
      }

      const citations = attempt.useSearch
        ? extractCitationsFromSteps(interaction.steps)
        : [];
      return parseGeminiSongResponse(
        rawText,
        instrumentGroup,
        citations,
        attempt.useSearch ? 'google_search' : 'none',
      );
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : '';
      const isRetryable =
        /high demand|overloaded|unavailable|quota|rate|503|429/i.test(msg) ||
        (attempt.useSearch && /not supported|permission|400|403/i.test(msg));
      if (!isRetryable) {
        throw err;
      }
    }
  }
  throw lastErr ?? new GeminiLookupError('Gemini models are temporarily busy. Please try again.');
}

export async function lookupSongTuningWithGemini(
  query: string,
  instrumentGroup: InstrumentGroup,
  personalApiKey?: string,
  signal?: AbortSignal,
): Promise<GeminiSongTuningResult> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    throw new GeminiLookupError('Enter a song title (and artist if helpful).');
  }

  const key = (personalApiKey ?? '').trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (key) {
    headers['x-gemini-api-key'] = key;
  }

  try {
    const resp = await fetch('/api/song-tuning/lookup', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query: trimmed, instrumentGroup }),
      signal,
    });

    const contentType = resp.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json()) as Record<string, unknown>;
      if (!resp.ok) {
        throw new GeminiLookupError(
          typeof data.error === 'string'
            ? data.error
            : `Song lookup failed (HTTP ${resp.status}).`,
          typeof data.code === 'string' ? data.code : undefined,
        );
      }
      return data.result as GeminiSongTuningResult;
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || err instanceof GeminiLookupError) {
      throw err;
    }
    // If local server middleware isn't running (e.g. static PWA deploy), fall through to direct SDK call
  }

  if (!key) {
    throw new GeminiLookupError(
      'Gemini API key not configured. Add GEMINI_API_KEY in .env.local or enter your key in Settings.',
      'MISSING_API_KEY',
    );
  }

  return await lookupViaBrowserSdk(trimmed, instrumentGroup, key);
}
