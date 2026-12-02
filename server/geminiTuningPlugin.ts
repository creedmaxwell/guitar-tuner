import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { GoogleGenAI } from '@google/genai';
import {
  buildSongLookupPrompt,
  extractCitationsFromSteps,
  GEMINI_TUNING_FALLBACK_MODELS,
  GEMINI_TUNING_MODEL,
  parseGeminiSongResponse,
  SONG_TUNING_JSON_SCHEMA,
  SONG_TUNING_SYSTEM_INSTRUCTION,
  type GeminiSongTuningResult,
  type GroundingCitation,
  type GroundingProvider,
  type WebSearchSnippet,
} from '../src/core/geminiTuning';

interface CacheEntry {
  value: GeminiSongTuningResult;
  model: string;
  expiresAt: number;
}

const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes
const SEARCH_COOLDOWN_MS = 1000 * 60 * 10; // Free-tier google_search 429 cooldown
const BUSY_COOLDOWN_MS = 1000 * 60; // Transient 503 high-demand cooldown
const cache = new Map<string, CacheEntry>();
const attemptCooldownUntil = new Map<string, number>();

function attemptId(model: string, useSearch: boolean): string {
  return `${model}:${useSearch ? 'search' : 'plain'}`;
}

function isOnCooldown(keyPrefix: string, model: string, useSearch: boolean): boolean {
  const until = attemptCooldownUntil.get(`${keyPrefix}:${attemptId(model, useSearch)}`);
  return Boolean(until && Date.now() < until);
}

function markCooldown(
  keyPrefix: string,
  model: string,
  useSearch: boolean,
  durationMs: number,
): void {
  attemptCooldownUntil.set(
    `${keyPrefix}:${attemptId(model, useSearch)}`,
    Date.now() + durationMs,
  );
}

function getCached(key: string): CacheEntry | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry;
}

function setCached(key: string, value: GeminiSongTuningResult, model: string): void {
  if (cache.size > 200) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value, model, expiresAt: Date.now() + CACHE_TTL_MS });
}

function parseVarFromEnvFile(filePath: string, varName: string): string {
  try {
    if (!fs.existsSync(filePath)) return '';
    const content = fs.readFileSync(filePath, 'utf-8');
    const re = new RegExp(`^(?:export\\s+)?${varName}\\s*=\\s*(.+)$`);
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const match = re.exec(line);
      if (!match?.[1]) continue;
      let val = match[1].trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1).trim();
      }
      if (val) return val;
    }
  } catch {
    // Ignore read errors
  }
  return '';
}

/**
 * Resolve an env variable with project-local files taking priority over stale shell env:
 * .env.local -> .env -> process.env[varName]
 */
function resolveEnvVar(rootDir: string, varName: string): string {
  return (
    parseVarFromEnvFile(path.join(rootDir, '.env.local'), varName) ||
    parseVarFromEnvFile(path.join(rootDir, '.env'), varName) ||
    (process.env[varName] ?? '').trim()
  );
}

async function fetchExternalWebSnippets(
  query: string,
  instrumentGroup: 'guitar' | 'ukulele',
  rootDir: string,
): Promise<{ provider: GroundingProvider; snippets: WebSearchSnippet[] }> {
  const searchQuery = `${query} ${instrumentGroup} tuning`;
  const serperKey = resolveEnvVar(rootDir, 'SERPER_API_KEY');

  if (serperKey) {
    try {
      const resp = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: {
          'X-API-KEY': serperKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ q: searchQuery, num: 6 }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          answerBox?: { title?: string; snippet?: string; answer?: string; link?: string };
          organic?: Array<{ title?: string; link?: string; snippet?: string }>;
        };
        const snippets: WebSearchSnippet[] = [];
        if (data.answerBox && (data.answerBox.answer || data.answerBox.snippet)) {
          snippets.push({
            title: data.answerBox.title || 'Google Answer',
            url: data.answerBox.link || 'https://www.google.com',
            snippet: [data.answerBox.answer, data.answerBox.snippet].filter(Boolean).join(' — '),
          });
        }
        for (const item of data.organic ?? []) {
          if (item.link && item.snippet) {
            snippets.push({
              title: item.title || item.link,
              url: item.link,
              snippet: item.snippet,
            });
          }
        }
        if (snippets.length > 0) {
          return { provider: 'serper', snippets: snippets.slice(0, 7) };
        }
      }
    } catch {
      // Fall through gracefully
    }
  }

  const tavilyKey = resolveEnvVar(rootDir, 'TAVILY_API_KEY');
  if (tavilyKey) {
    try {
      const resp = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: searchQuery,
          search_depth: 'basic',
          max_results: 6,
          include_answer: true,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          answer?: string;
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        const snippets: WebSearchSnippet[] = [];
        if (data.answer) {
          snippets.push({
            title: 'Web Summary',
            url: 'https://tavily.com',
            snippet: data.answer,
          });
        }
        for (const item of data.results ?? []) {
          if (item.url && item.content) {
            snippets.push({
              title: item.title || item.url,
              url: item.url,
              snippet: item.content.slice(0, 450),
            });
          }
        }
        if (snippets.length > 0) {
          return { provider: 'tavily', snippets: snippets.slice(0, 7) };
        }
      }
    } catch {
      // Fall through gracefully
    }
  }

  return { provider: 'none', snippets: [] };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > 16384) {
      throw new Error('Request payload too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function extractReadableError(err: unknown): { status: number; message: string } {
  const e = err as { statusCode?: number; status?: number; body?: string; message?: string };
  let status =
    typeof e?.statusCode === 'number'
      ? e.statusCode
      : typeof e?.status === 'number'
        ? e.status
        : 500;
  let message = e?.message || 'Gemini lookup failed.';

  if (typeof e?.body === 'string' && e.body.trim()) {
    try {
      const parsed = JSON.parse(e.body);
      const first = Array.isArray(parsed) ? parsed[0] : parsed;
      const apiErr = first?.error;
      if (apiErr?.message) {
        message = String(apiErr.message);
      }
      if (typeof apiErr?.code === 'number') {
        status = apiErr.code;
      }
    } catch {
      // Keep original message
    }
  }

  if (status === 500) {
    if (/api key|unauthorized|unauthenticated|401/i.test(message)) status = 401;
    else if (/quota|rate|429/i.test(message)) status = 429;
    else if (/high demand|overloaded|unavailable|503/i.test(message)) status = 503;
  }

  return { status, message };
}

function isRetryableModelError(status: number, message: string): boolean {
  return (
    status === 503 ||
    status === 429 ||
    /high demand|overloaded|unavailable|503/i.test(message)
  );
}

async function handleGeminiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  rootDir: string,
): Promise<boolean> {
  const rawUrl = req.url ?? '';
  if (!rawUrl.startsWith('/api/song-tuning')) {
    return false;
  }

  const parsed = new URL(rawUrl, 'http://localhost');
  const subPath = parsed.pathname.replace(/^\/api\/song-tuning/, '') || '/';
  const serverApiKey = resolveEnvVar(rootDir, 'GEMINI_API_KEY');
  const headerKey =
    typeof req.headers['x-gemini-api-key'] === 'string'
      ? req.headers['x-gemini-api-key'].trim().replace(/^['"]|['"]$/g, '')
      : '';
  const effectiveKey = headerKey || serverApiKey;
  const externalSearchProvider = resolveEnvVar(rootDir, 'SERPER_API_KEY')
    ? 'serper'
    : resolveEnvVar(rootDir, 'TAVILY_API_KEY')
      ? 'tavily'
      : null;

  if (subPath === '/' || subPath === '/health') {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed.' });
      return true;
    }
    sendJson(res, 200, {
      ok: true,
      configured: Boolean(effectiveKey),
      serverKeyConfigured: Boolean(serverApiKey),
      externalSearchProvider,
      model: GEMINI_TUNING_MODEL,
    });
    return true;
  }

  if (subPath === '/lookup') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
      return true;
    }

    if (!effectiveKey) {
      sendJson(res, 503, {
        code: 'MISSING_API_KEY',
        error:
          'Gemini API key not configured. Add GEMINI_API_KEY to .env.local (or .env) or enter your key in Settings.',
      });
      return true;
    }

    try {
      const body = await readJsonBody(req);
      const query = typeof body.query === 'string' ? body.query.trim() : '';
      const instrumentGroup = body.instrumentGroup === 'ukulele' ? 'ukulele' : 'guitar';

      if (query.length < 2) {
        sendJson(res, 400, { error: 'Please enter a song title (and artist if helpful).' });
        return true;
      }

      const cacheKey = `${instrumentGroup}:${externalSearchProvider ?? 'native'}:${query.toLowerCase()}`;
      const cached = getCached(cacheKey);
      if (cached) {
        sendJson(res, 200, {
          result: cached.value,
          model: cached.model,
          grounded: cached.value.grounded,
          cached: true,
        });
        return true;
      }

      // If user configured a free Serper or Tavily search key, ground Free-Tier Gemini with real web snippets!
      const external = await fetchExternalWebSnippets(query, instrumentGroup, rootDir);
      const hasExternalSnippets = external.snippets.length > 0;
      const externalCitations: GroundingCitation[] = external.snippets
        .filter((s) => /^https?:\/\//i.test(s.url) && s.url !== 'https://www.google.com' && s.url !== 'https://tavily.com')
        .slice(0, 5)
        .map((s) => ({ title: s.title, url: s.url }));

      const client = new GoogleGenAI({ apiKey: effectiveKey });
      const keyPrefix = effectiveKey.slice(-6);
      let lastError: unknown = null;

      // If we already fetched external web snippets, run directly on Free-Tier Gemini models without paid google_search tool.
      // Otherwise try Gemini native google_search grounding first (works on Paid Tier), then fall back to Free-Tier models.
      const allAttempts: Array<{ model: string; useSearch: boolean }> = hasExternalSnippets
        ? GEMINI_TUNING_FALLBACK_MODELS.map((model) => ({ model, useSearch: false }))
        : [
            { model: GEMINI_TUNING_MODEL, useSearch: true },
            ...GEMINI_TUNING_FALLBACK_MODELS.map((model) => ({ model, useSearch: false })),
          ];

      const attempts = [
        ...allAttempts.filter((a) => !isOnCooldown(keyPrefix, a.model, a.useSearch)),
        ...allAttempts.filter((a) => isOnCooldown(keyPrefix, a.model, a.useSearch)),
      ];

      for (const attempt of attempts) {
        try {
          const interaction = await client.interactions.create({
            model: attempt.model,
            system_instruction: SONG_TUNING_SYSTEM_INSTRUCTION,
            input: buildSongLookupPrompt(
              query,
              instrumentGroup,
              hasExternalSnippets ? external.snippets : undefined,
            ),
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
            throw new Error('Gemini returned an empty response. Please try again.');
          }

          const provider: GroundingProvider = hasExternalSnippets
            ? external.provider
            : attempt.useSearch
              ? 'google_search'
              : 'none';

          const citations = hasExternalSnippets
            ? externalCitations
            : attempt.useSearch
              ? extractCitationsFromSteps(interaction.steps)
              : [];

          const result = parseGeminiSongResponse(
            rawText,
            instrumentGroup,
            citations,
            provider,
          );

          if (result.found) {
            setCached(cacheKey, result, attempt.model);
          }

          sendJson(res, 200, {
            result,
            model: attempt.model,
            grounded: result.grounded,
            cached: false,
          });
          return true;
        } catch (modelErr) {
          lastError = modelErr;
          const { status, message } = extractReadableError(modelErr);
          const isFallbackable =
            isRetryableModelError(status, message) ||
            (attempt.useSearch && (status === 400 || status === 403 || status === 429));
          if (!isFallbackable) {
            throw modelErr;
          }
          markCooldown(
            keyPrefix,
            attempt.model,
            attempt.useSearch,
            attempt.useSearch && status === 429 ? SEARCH_COOLDOWN_MS : BUSY_COOLDOWN_MS,
          );
        }
      }

      throw lastError ?? new Error('All Gemini models are temporarily busy. Please try again.');
    } catch (err) {
      const { status, message } = extractReadableError(err);
      sendJson(res, status, { error: message });
      return true;
    }
  }

  sendJson(res, 404, { error: 'Unknown song-tuning API endpoint.' });
  return true;
}

export function geminiTuningPlugin(rootDir: string = process.cwd()): Plugin {
  const attach = (middlewares: {
    use: (
      fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  }) => {
    middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/song-tuning')) {
        next();
        return;
      }
      void handleGeminiRequest(req, res, rootDir).catch((err) => {
        const { status, message } = extractReadableError(err);
        sendJson(res, status, { error: message });
      });
    });
  };

  return {
    name: 'stagetune-gemini-tuning',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}
