import type { InstrumentGroup, Tuning } from '../types/tuner';
import { clampA4Hz, DEFAULT_A4_HZ } from './music';
import { parseTuningString, songTuningImporter } from './parser';
import { getPresetsForGroup } from './presets';

export const GEMINI_TUNING_MODEL = 'gemini-4-hydrogen';
export const GEMINI_TUNING_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;

export type GroundingProvider = 'google_search' | 'serper' | 'tavily' | 'none';

export interface GroundingCitation {
  title: string;
  url: string;
}

export interface WebSearchSnippet {
  title: string;
  url: string;
  snippet: string;
}

export interface GeminiAlternateTuning {
  label: string;
  tuningName: string;
  strings: string[];
  capo: number;
}

export interface GeminiSongTuningResult {
  found: boolean;
  songTitle: string;
  artist: string;
  instrumentGroup: InstrumentGroup;
  tuningName: string;
  strings: string[];
  capo: number;
  referencePitchHz: number;
  key?: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string;
  alternateTunings: GeminiAlternateTuning[];
  citations: GroundingCitation[];
  grounded: boolean;
  groundingProvider: GroundingProvider;
}

export const SONG_TUNING_SYSTEM_INSTRUCTION = `You are an expert guitar and ukulele transcriptionist and musicologist.
Your job is to determine the exact open-string tuning, capo fret, and A4 reference pitch used on the official studio recording of a requested song.

Rules:
1. If Google Search is available, use it to verify the tuning from reliable guitar/ukulele transcription sources, gear interviews, and music references. Otherwise rely carefully on verified musicology knowledge rather than guessing.
2. Prioritize the ORIGINAL STUDIO RECORDING's actual guitar/ukulele tuning over simplified beginner chord charts. If an iconic acoustic/live version or easy-chord version exists, include it in alternateTunings.
3. Always report the OPEN-STRING pitches BEFORE placing any capo (for example, Standard tuning with Capo 2 must have strings ["E2","A2","D3","G3","B3","E4"] and capo: 2).
4. Order strings strictly from lowest/top physical string to highest/bottom string with scientific pitch octaves:
   - 6-string guitar (string 6 -> 1): e.g. Standard ["E2","A2","D3","G3","B3","E4"], Drop D ["D2","A2","D3","G3","B3","E4"], Half-Step Down ["Eb2","Ab2","Db3","Gb3","Bb3","Eb4"], Iris ["B1","D2","D3","D3","D4","D4"] or ["B2","D3","D3","D3","D4","D4"].
   - 4-string ukulele (string 4 -> 1): e.g. High-G Standard ["G4","C4","E4","A4"], Low-G ["G3","C4","E4","A4"], Baritone ["D3","G3","B3","E4"].
5. Set referencePitchHz to 440 unless the studio recording is famously documented as recorded noticeably sharp or flat from A4=440 Hz (e.g. 432, 444, 448).
6. Keep notes concise (1-2 short sentences) and practical for a player tuning up right now.
7. If you truly cannot identify the song, set found: false.`;

export const SONG_TUNING_JSON_SCHEMA = {
  type: 'object',
  properties: {
    found: {
      type: 'boolean',
      description: 'True if the requested song was identified.',
    },
    songTitle: {
      type: 'string',
      description: 'Canonical song title.',
    },
    artist: {
      type: 'string',
      description: 'Primary artist or band name.',
    },
    instrumentGroup: {
      type: 'string',
      enum: ['guitar', 'ukulele'],
      description: 'Whether the returned tuning is for 6-string guitar or 4-string ukulele.',
    },
    tuningName: {
      type: 'string',
      description: 'Common name of the tuning (e.g. Standard, Drop D, Half-Step Down (Eb), Open G, DADGAD, Standard (High-G)).',
    },
    strings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Open-string notes with octaves from string 6->1 (guitar) or string 4->1 (ukulele), e.g. ["D2","A2","D3","G3","B3","E4"].',
    },
    capo: {
      type: 'integer',
      description: 'Capo fret number (0 if no capo).',
    },
    referencePitchHz: {
      type: 'integer',
      description: 'A4 concert pitch in Hz (440 for standard recordings).',
    },
    key: {
      type: 'string',
      description: 'Musical key of the song, e.g. D major or F# minor.',
    },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
      description: 'Confidence in the studio tuning match.',
    },
    notes: {
      type: 'string',
      description: '1-2 concise sentences explaining the studio tuning and any helpful context.',
    },
    alternateTunings: {
      type: 'array',
      description: 'Up to 2 alternate tunings (such as live acoustic or easy-capo arrangements) if relevant.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Short label like "Live Acoustic" or "Easy Capo".' },
          tuningName: { type: 'string' },
          strings: { type: 'array', items: { type: 'string' } },
          capo: { type: 'integer' },
        },
        required: ['label', 'tuningName', 'strings', 'capo'],
      },
    },
  },
  required: [
    'found',
    'songTitle',
    'artist',
    'instrumentGroup',
    'tuningName',
    'strings',
    'capo',
    'referencePitchHz',
    'key',
    'confidence',
    'notes',
    'alternateTunings',
  ],
} as const;

export function buildSongLookupPrompt(
  query: string,
  instrumentGroup: InstrumentGroup,
  webSnippets?: WebSearchSnippet[],
): string {
  const instLabel = instrumentGroup === 'ukulele' ? '4-string ukulele' : '6-string guitar';
  const base = `Find the accurate ${instLabel} tuning, capo, and A4 reference pitch for the song: "${query.trim()}".`;

  if (!webSnippets || webSnippets.length === 0) {
    return base;
  }

  const formattedSnippets = webSnippets
    .slice(0, 8)
    .map(
      (s, idx) =>
        `[${idx + 1}] ${s.title} (${s.url})\n${s.snippet}`,
    )
    .join('\n\n');

  return `${base}

Use the live web search results below as your primary ground truth (prefer exact studio tuning details cited across multiple guitar/tab/gear sources over guessing from memory):

${formattedSnippets}`;
}

/** Extract unique web source citations from an Interactions API response's `steps`. */
export function extractCitationsFromSteps(steps: unknown): GroundingCitation[] {
  if (!Array.isArray(steps)) return [];
  const seen = new Set<string>();
  const citations: GroundingCitation[] = [];

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as Record<string, unknown>;
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;

    for (const block of s.content) {
      if (!block || typeof block !== 'object') continue;
      const b = block as Record<string, unknown>;
      if (!Array.isArray(b.annotations)) continue;

      for (const ann of b.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as Record<string, unknown>;
        if (a.type !== 'url_citation') continue;
        const url = typeof a.url === 'string' ? a.url.trim() : '';
        if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
        seen.add(url);
        let title = typeof a.title === 'string' && a.title.trim() ? a.title.trim() : '';
        if (!title) {
          try {
            title = new URL(url).hostname.replace(/^www\./, '');
          } catch {
            title = url;
          }
        }
        citations.push({ title, url });
      }
    }
  }

  return citations.slice(0, 6);
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function normalizeStringList(
  rawStrings: unknown,
  instrumentGroup: InstrumentGroup,
): string[] | null {
  if (!Array.isArray(rawStrings)) return null;
  const cleaned = rawStrings
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim());
  const expected = instrumentGroup === 'ukulele' ? 4 : 6;
  if (cleaned.length !== expected) return null;

  try {
    // Validate every note token via StageTune's tuning parser
    parseTuningString(cleaned.join(' '), instrumentGroup);
    return cleaned;
  } catch {
    return null;
  }
}

function sanitizeCapo(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.round(raw);
    return n >= 0 && n <= 12 ? n : 0;
  }
  return 0;
}

function reconcileTuningName(
  rawName: string,
  strings: string[],
  instrumentGroup: InstrumentGroup,
): string {
  const trimmed = rawName.trim();
  try {
    const parsed = parseTuningString(strings.join(' '), instrumentGroup);
    const presets = getPresetsForGroup(instrumentGroup);
    const exactPreset = presets.find(
      (p) =>
        p.strings.length === parsed.strings.length &&
        p.strings.every((s, idx) => s.midi === parsed.strings[idx].midi),
    );

    // If the model mistakenly wrote "Standard" for non-standard pitches, correct the label automatically
    const claimsStandard = /^standard(\s*\(high-g\))?$/i.test(trimmed);
    const isActuallyStandard =
      exactPreset?.id === 'guitar-standard' || exactPreset?.id === 'ukulele-standard';

    if (claimsStandard && !isActuallyStandard) {
      if (exactPreset) return exactPreset.name;
      const letters = strings.map((s) => s.replace(/-?\d+$/, '')).join(' ');
      return `Alternate (${letters})`;
    }

    if (!trimmed) {
      return exactPreset?.name ?? `Alternate (${strings.map((s) => s.replace(/-?\d+$/, '')).join(' ')})`;
    }
  } catch {
    // Fall through to raw trimmed name
  }
  return trimmed || 'Custom';
}

export function parseGeminiSongResponse(
  rawOutputText: string,
  requestedGroup: InstrumentGroup,
  citations: GroundingCitation[] = [],
  groundingProvider: GroundingProvider = citations.length > 0 ? 'google_search' : 'none',
): GeminiSongTuningResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFences(rawOutputText));
  } catch {
    throw new Error('Gemini returned an unreadable response. Please try again.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Unexpected response format from Gemini.');
  }

  const obj = parsed as Record<string, unknown>;
  const found = obj.found !== false;
  const instrumentGroup: InstrumentGroup =
    obj.instrumentGroup === 'ukulele' || obj.instrumentGroup === 'guitar'
      ? obj.instrumentGroup
      : requestedGroup;
  const grounded = groundingProvider !== 'none';

  if (!found) {
    return {
      found: false,
      songTitle: typeof obj.songTitle === 'string' ? obj.songTitle : '',
      artist: typeof obj.artist === 'string' ? obj.artist : '',
      instrumentGroup,
      tuningName: '',
      strings: [],
      capo: 0,
      referencePitchHz: DEFAULT_A4_HZ,
      confidence: 'low',
      notes:
        typeof obj.notes === 'string' && obj.notes.trim()
          ? obj.notes.trim()
          : 'Could not identify that song. Try including both the song title and artist name.',
      alternateTunings: [],
      citations,
      grounded,
      groundingProvider,
    };
  }

  const validStrings = normalizeStringList(obj.strings, instrumentGroup);
  if (!validStrings) {
    throw new Error(
      `Gemini returned an invalid ${instrumentGroup} string set. Please try searching again with the artist name.`,
    );
  }

  const alternates: GeminiAlternateTuning[] = [];
  if (Array.isArray(obj.alternateTunings)) {
    for (const alt of obj.alternateTunings) {
      if (!alt || typeof alt !== 'object') continue;
      const a = alt as Record<string, unknown>;
      const altStrings = normalizeStringList(a.strings, instrumentGroup);
      if (!altStrings) continue;
      const altName = reconcileTuningName(
        typeof a.tuningName === 'string' ? a.tuningName : '',
        altStrings,
        instrumentGroup,
      );
      const altLabel =
        typeof a.label === 'string' && a.label.trim() ? a.label.trim() : altName;
      alternates.push({
        label: altLabel,
        tuningName: altName,
        strings: altStrings,
        capo: sanitizeCapo(a.capo),
      });
      if (alternates.length >= 2) break;
    }
  }

  const rawRefHz =
    typeof obj.referencePitchHz === 'number' && Number.isFinite(obj.referencePitchHz)
      ? clampA4Hz(obj.referencePitchHz)
      : DEFAULT_A4_HZ;

  const confidence: 'high' | 'medium' | 'low' =
    obj.confidence === 'high' || obj.confidence === 'medium' || obj.confidence === 'low'
      ? obj.confidence
      : 'medium';

  const tuningName = reconcileTuningName(
    typeof obj.tuningName === 'string' ? obj.tuningName : '',
    validStrings,
    instrumentGroup,
  );

  return {
    found: true,
    songTitle:
      typeof obj.songTitle === 'string' && obj.songTitle.trim()
        ? obj.songTitle.trim()
        : 'Imported Song',
    artist:
      typeof obj.artist === 'string' && obj.artist.trim()
        ? obj.artist.trim()
        : 'Unknown Artist',
    instrumentGroup,
    tuningName,
    strings: validStrings,
    capo: sanitizeCapo(obj.capo),
    referencePitchHz: rawRefHz,
    key: typeof obj.key === 'string' && obj.key.trim() ? obj.key.trim() : undefined,
    confidence,
    notes: typeof obj.notes === 'string' ? obj.notes.trim() : '',
    alternateTunings: alternates,
    citations,
    grounded,
    groundingProvider,
  };
}

/**
 * Convert a validated Gemini song result (or one of its alternate versions) into a StageTune Tuning
 * and identify whether it matches an existing built-in preset.
 */
export function buildTuningFromGeminiResult(
  result: GeminiSongTuningResult,
  options?: { customName?: string; alternateIndex?: number | null },
): {
  tuning: Tuning;
  matchingPreset: Tuning | null;
  selectedTuningName: string;
  selectedCapo: number;
} {
  const alt =
    typeof options?.alternateIndex === 'number' && options.alternateIndex >= 0
      ? result.alternateTunings[options.alternateIndex]
      : undefined;

  const selectedStrings = alt ? alt.strings : result.strings;
  const selectedTuningName = alt ? alt.tuningName : result.tuningName;
  const selectedCapo = alt ? alt.capo : result.capo;

  const isPlainStandard =
    selectedTuningName.toLowerCase() === 'standard' ||
    selectedTuningName.toLowerCase() === 'standard (high-g)';

  const defaultName = alt
    ? `${result.songTitle} (${alt.label})`
    : !isPlainStandard
      ? `${result.songTitle} (${selectedTuningName})`
      : result.songTitle;

  const tuning = songTuningImporter.parse({
    tuningText: selectedStrings.join(' '),
    instrumentGroup: result.instrumentGroup,
    name: options?.customName?.trim() || defaultName,
    songTitle: result.songTitle,
    artist: result.artist,
    capo: selectedCapo > 0 ? selectedCapo : undefined,
    source: 'gemini',
  });

  tuning.description = [
    selectedTuningName,
    selectedCapo > 0 ? `Capo ${selectedCapo}` : null,
    result.referencePitchHz !== DEFAULT_A4_HZ ? `A4 ${result.referencePitchHz}Hz` : null,
    result.key ? `Key ${result.key}` : null,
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

  return { tuning, matchingPreset, selectedTuningName, selectedCapo };
}
