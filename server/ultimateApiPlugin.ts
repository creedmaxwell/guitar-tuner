import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  parseUgSearchHtml,
  parseUgTabHtml,
  validateUltimateGuitarTabUrl,
} from './ugParser';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes
const FETCH_TIMEOUT_MS = 12000;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setCached<T>(key: string, value: T): void {
  if (cache.size > 150) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function fetchTextWithTimeout(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`Ultimate Guitar returned HTTP ${resp.status}.`);
    }
    return await resp.text();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new Error('Request to Ultimate Guitar timed out. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function proxyToExternalUltimateApi(
  externalBase: string,
  subPathAndQuery: string,
  res: ServerResponse,
): Promise<void> {
  const target = `${externalBase.replace(/\/+$/, '')}${subPathAndQuery}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const upstream = await fetch(target, { signal: controller.signal });
    const text = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.end(text);
  } catch (err) {
    sendJson(res, 502, {
      error: `Failed to reach external Ultimate API (${externalBase}): ${
        err instanceof Error ? err.message : 'Unknown error'
      }`,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  externalApiBase?: string,
): Promise<boolean> {
  const rawUrl = req.url ?? '';
  if (!rawUrl.startsWith('/api/ultimate')) {
    return false;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed.' });
    return true;
  }

  const parsed = new URL(rawUrl, 'http://localhost');
  const subPath = parsed.pathname.replace(/^\/api\/ultimate/, '') || '/';

  // If user configured an external Python ultimate-api backend (e.g. http://127.0.0.1:5000), proxy directly
  if (externalApiBase) {
    await proxyToExternalUltimateApi(externalApiBase, `${subPath}${parsed.search}`, res);
    return true;
  }

  try {
    if (subPath === '/' || subPath === '/health') {
      sendJson(res, 200, { ok: true, provider: 'vite-ultimate-api' });
      return true;
    }

    if (subPath === '/search') {
      const q = (parsed.searchParams.get('q') ?? '').trim();
      const instParam = parsed.searchParams.get('instrument');
      const filterGroup =
        instParam === 'ukulele' ? 'ukulele' : instParam === 'guitar' ? 'guitar' : undefined;

      if (q.length < 2) {
        sendJson(res, 400, { error: 'Please enter at least 2 characters to search.' });
        return true;
      }

      const cacheKey = `search:${filterGroup ?? 'all'}:${q.toLowerCase()}`;
      const cached = getCached<{ query: string; results: unknown[] }>(cacheKey);
      if (cached) {
        sendJson(res, 200, { ...cached, cached: true });
        return true;
      }

      // Ask Ultimate Guitar specifically for ukulele tabs when ukulele is selected
      const ugSearchUrl = new URL('https://www.ultimate-guitar.com/search.php');
      ugSearchUrl.searchParams.set('search_type', 'title');
      ugSearchUrl.searchParams.set('value', q);
      if (filterGroup === 'ukulele') {
        ugSearchUrl.searchParams.set('type', '800');
      }

      const html = await fetchTextWithTimeout(ugSearchUrl.toString());
      const results = parseUgSearchHtml(html, filterGroup);
      const payload = { query: q, results };
      setCached(cacheKey, payload);
      sendJson(res, 200, payload);
      return true;
    }

    if (subPath === '/tab') {
      const tabUrlParam = parsed.searchParams.get('url') ?? '';
      const validUrl = validateUltimateGuitarTabUrl(tabUrlParam);

      const cacheKey = `tab:${validUrl}`;
      const cached = getCached(cacheKey);
      if (cached) {
        sendJson(res, 200, cached);
        return true;
      }

      const html = await fetchTextWithTimeout(validUrl);
      const result = parseUgTabHtml(html, validUrl);
      setCached(cacheKey, result);
      sendJson(res, 200, result);
      return true;
    }

    sendJson(res, 404, { error: 'Unknown Ultimate API endpoint.' });
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ultimate API request failed.';
    sendJson(res, 400, { error: message });
    return true;
  }
}

export function ultimateApiPlugin(): Plugin {
  const externalApiBase = process.env.ULTIMATE_API_URL?.trim() || undefined;

  const attachMiddleware = (middlewares: {
    use: (
      fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void,
    ) => void;
  }) => {
    middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/ultimate')) {
        next();
        return;
      }
      void handleRequest(req, res, externalApiBase).catch((err) => {
        sendJson(res, 500, {
          error: err instanceof Error ? err.message : 'Internal server error.',
        });
      });
    });
  };

  return {
    name: 'stagetune-ultimate-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}
