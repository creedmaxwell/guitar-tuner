import type { InstrumentGroup, Tuning } from '../types/tuner';
import { ultimateApiTuningImporter } from '../core/parser';
import { getPresetsForGroup } from '../core/presets';

export interface SongSearchResult {
  id: number;
  songName: string;
  artistName: string;
  type: 'Chords' | 'Tabs' | 'Ukulele Chords';
  instrumentGroup: InstrumentGroup;
  tabUrl: string;
  rating: number;
  votes: number;
  version: number;
  difficulty?: string;
  tonality?: string;
  isAcoustic: boolean;
  versionDescription?: string;
}

export interface SongTabTuning {
  id: number | null;
  songTitle: string;
  artist: string;
  tabType: string;
  instrumentGroup: InstrumentGroup;
  tabUrl: string;
  tuningName: string;
  tuningValue: string;
  inferredStandard: boolean;
  capo?: number;
  tonality?: string;
  difficulty?: string;
  rating?: number;
  votes?: number;
}

function resolveApiBase(customBaseUrl?: string): string {
  const trimmed = (customBaseUrl ?? '').trim().replace(/\/+$/, '');
  return trimmed || '/api/ultimate';
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      'Could not reach the Ultimate API server. Make sure the dev server or Python ultimate-api server is running.',
    );
  }

  const contentType = resp.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Ultimate API is not available on this host. Run via `npm run dev` or configure a standalone Python `ultimate_api.py` URL in Settings.',
    );
  }

  const data = (await resp.json()) as Record<string, unknown>;
  if (!resp.ok) {
    throw new Error(
      typeof data.error === 'string'
        ? data.error
        : `Ultimate API returned HTTP ${resp.status}.`,
    );
  }

  return data as T;
}

export async function checkUltimateApiHealth(
  customBaseUrl?: string,
): Promise<{ ok: boolean; provider?: string; error?: string }> {
  try {
    const base = resolveApiBase(customBaseUrl);
    const data = await fetchJson<{ ok: boolean; provider?: string }>(`${base}/health`);
    return { ok: Boolean(data.ok), provider: data.provider };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Ultimate API.',
    };
  }
}

export async function searchUltimateSongs(
  query: string,
  instrumentGroup?: InstrumentGroup,
  customBaseUrl?: string,
  signal?: AbortSignal,
): Promise<SongSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const base = resolveApiBase(customBaseUrl);
  const params = new URLSearchParams({ q });
  if (instrumentGroup) {
    params.set('instrument', instrumentGroup);
  }

  const data = await fetchJson<{ results: SongSearchResult[] }>(
    `${base}/search?${params.toString()}`,
    signal,
  );
  return Array.isArray(data.results) ? data.results : [];
}

export async function fetchUltimateTabTuning(
  tabUrl: string,
  customBaseUrl?: string,
  signal?: AbortSignal,
): Promise<SongTabTuning> {
  const base = resolveApiBase(customBaseUrl);
  const params = new URLSearchParams({ url: tabUrl.trim() });
  return await fetchJson<SongTabTuning>(
    `${base}/tab?${params.toString()}`,
    signal,
  );
}

/**
 * Convert an Ultimate Guitar tab tuning payload into a StageTune Tuning object,
 * and also detect if its string pitches match an existing built-in preset.
 */
export function buildTuningFromSongTab(
  tab: SongTabTuning,
  customName?: string,
): {
  tuning: Tuning;
  matchingPreset: Tuning | null;
} {
  const defaultName =
    tab.tuningName && tab.tuningName.toLowerCase() !== 'standard'
      ? `${tab.songTitle} (${tab.tuningName})`
      : tab.songTitle;

  const tuning = ultimateApiTuningImporter.parse({
    tuningText: tab.tuningValue,
    instrumentGroup: tab.instrumentGroup,
    name: customName?.trim() || defaultName,
    songTitle: tab.songTitle,
    artist: tab.artist,
    capo: tab.capo,
    source: 'ultimate-api',
  });

  tuning.description = [
    tab.tuningName,
    tab.capo ? `Capo ${tab.capo}` : null,
    tab.tonality ? `Key ${tab.tonality}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const presets = getPresetsForGroup(tuning.instrumentGroup);
  const matchingPreset =
    presets.find(
      (p) =>
        p.strings.length === tuning.strings.length &&
        p.strings.every((s, idx) => s.midi === tuning.strings[idx].midi),
    ) ?? null;

  return { tuning, matchingPreset };
}
