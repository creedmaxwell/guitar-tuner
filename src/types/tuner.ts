export type InstrumentId = 'electric' | 'acoustic' | 'ukulele';

export type InstrumentGroup = 'guitar' | 'ukulele';

export type TunerMode = 'auto' | 'manual' | 'chromatic';

export type AccidentalPref = 'auto' | 'sharp' | 'flat';

export type SensitivityPreset = 'quiet' | 'normal' | 'noisy';

export type TuningCategory = 'standard' | 'drop' | 'open' | 'alternate' | 'custom';

export type TuningSource = 'preset' | 'custom' | 'gemini';

export interface StringTarget {
  /** Standard physical string number: 6..1 for guitar, 4..1 for ukulele */
  stringNumber: number;
  /** Integer MIDI note number (e.g. E2 = 40, A4 = 69) */
  midi: number;
  /** Optional per-string accidental override when global setting is 'auto' */
  preferredAccidental?: 'sharp' | 'flat';
}

export interface Tuning {
  id: string;
  name: string;
  instrumentGroup: InstrumentGroup;
  category: TuningCategory;
  source: TuningSource;
  /** Ordered low-to-high / left-to-right (Guitar: 6→1, Ukulele: 4→1) */
  strings: StringTarget[];
  preferredAccidental?: 'sharp' | 'flat';
  description?: string;
  /** Optional metadata for custom tunings and Gemini-imported song tunings */
  artist?: string;
  songTitle?: string;
  capo?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface AppSettings {
  a4Hz: number;
  accidentalPref: AccidentalPref;
  inTuneChime: boolean;
  sensitivity: SensitivityPreset;
  instrument: InstrumentId;
  mode: TunerMode;
  activeTuningIds: Record<InstrumentGroup, string>;
  /** Optional personal Gemini API key stored locally in browser storage (used if server .env.local key is not set) */
  geminiApiKey: string;
}

export interface InstrumentConfig {
  id: InstrumentId;
  name: string;
  shortName: string;
  group: InstrumentGroup;
  stringCount: number;
  minFreqHz: number;
  maxFreqHz: number;
  /** Multiplier applied to sensitivity noise-gate threshold (<1 = more sensitive) */
  gateMultiplier: number;
  /** YIN threshold override (slightly looser helps quiet unplugged electric fundamentals) */
  yinThreshold: number;
}

export interface RawPitchFrame {
  frequencyHz: number | null;
  clarity: number;
  rms: number;
  timestamp: number;
}

export type TuningDirection = 'flat' | 'sharp' | 'in-tune' | 'idle';

export interface TunerReading {
  hasSignal: boolean;
  detectedHz: number | null;
  targetHz: number | null;
  /** Displayed note name without octave (e.g. 'E', 'E♭', 'F♯') */
  noteName: string;
  /** Plain ASCII note name (e.g. 'E', 'Eb', 'F#') */
  noteAscii: string;
  octave: number | null;
  /** Cents deviation from target (-50..+50 in chromatic, uncapped in string mode) */
  cents: number;
  /** Meter position clamped to [-50, +50] cents */
  clampedCents: number;
  /** Index inside tuning.strings (0..N-1), or null in chromatic/idle */
  activeStringIndex: number | null;
  direction: TuningDirection;
  /** True while actively within ±IN_TUNE_CENTS_TOLERANCE */
  isWithinTolerance: boolean;
  /** True once held within tolerance for the stability hold window */
  isLockedIn: boolean;
  /** 0..1 progress toward stability lock-in */
  lockProgress: number;
  /** 0..1 normalized input signal level for UI level meters */
  inputLevel: number;
  clarity: number;
}

export interface TuningBackupPayload {
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  favoriteIds: string[];
  customTunings: Tuning[];
}

/**
 * Modular importer interface for future external tuning providers (e.g. ultimate-api).
 */
export interface ExternalSongTuningInput {
  tuningText: string;
  name?: string;
  instrumentGroup?: InstrumentGroup;
  artist?: string;
  songTitle?: string;
  capo?: number;
  source?: TuningSource;
}

export interface TuningImporter {
  readonly sourceId: TuningSource;
  parse(input: ExternalSongTuningInput): Tuning;
}
