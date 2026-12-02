import type {
  ExternalSongTuningInput,
  InstrumentGroup,
  StringTarget,
  Tuning,
  TuningImporter,
} from '../types/tuner';
import { clampMidi } from './music';

const NOTE_BASE_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Default reference MIDI anchors when an external source omits octaves (e.g. "Eb Ab Db Gb Bb Eb"). */
const DEFAULT_OCTAVE_ANCHORS: Record<InstrumentGroup, number[]> = {
  guitar: [40, 45, 50, 55, 59, 64], // E2 A2 D3 G3 B3 E4
  ukulele: [67, 60, 64, 69], // G4 C4 E4 A4
};

interface ParsedToken {
  pitchClass: number;
  octave: number | null;
  accidental: 'sharp' | 'flat' | null;
}

const TOKEN_RE = /^([A-Ga-g])([#♯b♭]?)(-?\d)?$/;

export function parseNoteToken(raw: string): ParsedToken | null {
  const cleaned = raw.trim();
  const match = TOKEN_RE.exec(cleaned);
  if (!match) return null;

  const letter = match[1].toUpperCase();
  const accChar = match[2];
  const octaveStr = match[3];

  let semitone = NOTE_BASE_SEMITONE[letter];
  let accidental: 'sharp' | 'flat' | null = null;
  if (accChar === '#' || accChar === '♯') {
    semitone += 1;
    accidental = 'sharp';
  } else if (accChar === 'b' || accChar === '♭') {
    semitone -= 1;
    accidental = 'flat';
  }

  const pitchClass = ((semitone % 12) + 12) % 12;
  const octave = octaveStr !== undefined ? Number.parseInt(octaveStr, 10) : null;
  return { pitchClass, octave, accidental };
}

/**
 * Resolve the nearest MIDI note to an anchor that matches `pitchClass`,
 * biasing slightly downward on exact tritone ties (since down-tunings are far more common).
 */
function nearestMidiToAnchor(pitchClass: number, anchorMidi: number): number {
  const anchorClass = ((anchorMidi % 12) + 12) % 12;
  let delta = pitchClass - anchorClass;
  if (delta > 6) delta -= 12;
  if (delta <= -6) delta += 12;
  // On exact +6 tritone, prefer tuning down (-6) rather than +6 up
  if (delta === 6) delta = -6;
  return clampMidi(anchorMidi + delta);
}

/**
 * Parse a human or API tuning string such as:
 *   - "E A D G B E"
 *   - "Eb Ab Db Gb Bb Eb"
 *   - "D2 A2 D3 G3 B3 E4"
 *   - "C# G# C# F# A# D#"
 *   - "G4-C4-E4-A4"
 *   - "DADGAD"
 */
export function parseTuningString(
  tuningText: string,
  explicitGroup?: InstrumentGroup,
): {
  instrumentGroup: InstrumentGroup;
  strings: StringTarget[];
  preferredAccidental: 'sharp' | 'flat';
} {
  const trimmed = tuningText.trim();
  if (!trimmed) {
    throw new Error('Tuning text cannot be empty.');
  }

  // Split by whitespace/commas/hyphens/slashes first; fallback to compact notation like "DADGAD" or "EbAbDbGbBbEb"
  let rawTokens = trimmed
    .split(/[\s,|/;-]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (rawTokens.length === 1 && trimmed.length >= 4) {
    const compactMatches = trimmed.match(/[A-Ga-g][#♯b♭]?(?:-?\d)?/g);
    if (compactMatches && compactMatches.join('').toLowerCase() === trimmed.toLowerCase()) {
      rawTokens = compactMatches;
    }
  }

  const parsed = rawTokens.map((tok) => {
    const res = parseNoteToken(tok);
    if (!res) {
      throw new Error(`Invalid note token "${tok}" in tuning "${tuningText}".`);
    }
    return res;
  });

  let instrumentGroup: InstrumentGroup;
  if (explicitGroup) {
    instrumentGroup = explicitGroup;
  } else if (parsed.length === 4) {
    instrumentGroup = 'ukulele';
  } else if (parsed.length === 6) {
    instrumentGroup = 'guitar';
  } else {
    throw new Error(
      `Expected 6 notes for guitar or 4 notes for ukulele, got ${parsed.length}.`,
    );
  }

  const expectedCount = instrumentGroup === 'guitar' ? 6 : 4;
  if (parsed.length !== expectedCount) {
    throw new Error(
      `Expected ${expectedCount} notes for ${instrumentGroup}, got ${parsed.length}.`,
    );
  }

  const anchors = DEFAULT_OCTAVE_ANCHORS[instrumentGroup];
  let flatCount = 0;
  let sharpCount = 0;

  const strings: StringTarget[] = parsed.map((token, idx) => {
    if (token.accidental === 'flat') flatCount += 1;
    if (token.accidental === 'sharp') sharpCount += 1;

    const midi =
      token.octave !== null
        ? clampMidi((token.octave + 1) * 12 + token.pitchClass)
        : nearestMidiToAnchor(token.pitchClass, anchors[idx]);

    return {
      stringNumber: expectedCount - idx,
      midi,
      ...(token.accidental ? { preferredAccidental: token.accidental } : {}),
    };
  });

  const preferredAccidental: 'sharp' | 'flat' = flatCount > sharpCount ? 'flat' : 'sharp';
  return { instrumentGroup, strings, preferredAccidental };
}

/**
 * Default importer ready for future `ultimate-api` song tuning imports.
 */
export const ultimateApiTuningImporter: TuningImporter = {
  sourceId: 'ultimate-api',
  parse(input: ExternalSongTuningInput): Tuning {
    const { instrumentGroup, strings, preferredAccidental } = parseTuningString(
      input.tuningText,
      input.instrumentGroup,
    );
    const now = Date.now();
    const fallbackName =
      input.name?.trim() ||
      (input.songTitle
        ? input.artist
          ? `${input.songTitle} — ${input.artist}`
          : input.songTitle
        : input.tuningText.trim());

    return {
      id: `imported-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name: fallbackName,
      instrumentGroup,
      category: 'custom',
      source: input.source ?? 'ultimate-api',
      strings,
      preferredAccidental,
      artist: input.artist?.trim() || undefined,
      songTitle: input.songTitle?.trim() || undefined,
      capo: typeof input.capo === 'number' && input.capo > 0 ? input.capo : undefined,
      createdAt: now,
      updatedAt: now,
    };
  },
};
