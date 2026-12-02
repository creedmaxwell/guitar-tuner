import type { AccidentalPref, StringTarget, Tuning } from '../types/tuner';

export const DEFAULT_A4_HZ = 440;
export const MIN_A4_HZ = 415;
export const MAX_A4_HZ = 465;
export const A4_QUICK_PRESETS = [432, 440, 442, 444] as const;

export const IN_TUNE_CENTS_TOLERANCE = 3;
export const IN_TUNE_HOLD_MS = 400;

export const MIN_CUSTOM_MIDI = 28; // E1 (~41.2 Hz)
export const MAX_CUSTOM_MIDI = 84; // C6 (~1046.5 Hz)

const SHARP_NAMES_DISPLAY = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const FLAT_NAMES_DISPLAY = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

const SHARP_NAMES_ASCII = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const FLAT_NAMES_ASCII = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

/** Convert a MIDI note number (can be fractional) to frequency in Hz for a given A4 reference pitch. */
export function midiToFrequency(midi: number, a4Hz: number = DEFAULT_A4_HZ): number {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

/** Convert a frequency in Hz to a fractional MIDI note number for a given A4 reference pitch. */
export function frequencyToMidi(frequencyHz: number, a4Hz: number = DEFAULT_A4_HZ): number {
  return 69 + 12 * Math.log2(frequencyHz / a4Hz);
}

/** Signed cents offset between detected frequency and target frequency (+ = sharp, - = flat). */
export function centsDifference(detectedHz: number, targetHz: number): number {
  if (detectedHz <= 0 || targetHz <= 0) return 0;
  return 1200 * Math.log2(detectedHz / targetHz);
}

/** Clamp cents for visual gauge rendering. */
export function clampCents(cents: number, range = 50): number {
  return Math.max(-range, Math.min(range, cents));
}

export function resolveSpelling(
  globalPref: AccidentalPref,
  contextualSpelling?: 'sharp' | 'flat',
): 'sharp' | 'flat' {
  if (globalPref === 'sharp' || globalPref === 'flat') {
    return globalPref;
  }
  return contextualSpelling ?? 'sharp';
}

export interface FormattedNote {
  display: string;
  ascii: string;
  octave: number;
  fullDisplay: string;
  fullAscii: string;
  pitchClass: number;
}

export function formatMidiNote(
  midi: number,
  spelling: 'sharp' | 'flat' = 'sharp',
): FormattedNote {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  const display = spelling === 'flat' ? FLAT_NAMES_DISPLAY[pitchClass] : SHARP_NAMES_DISPLAY[pitchClass];
  const ascii = spelling === 'flat' ? FLAT_NAMES_ASCII[pitchClass] : SHARP_NAMES_ASCII[pitchClass];
  return {
    display,
    ascii,
    octave,
    fullDisplay: `${display}${octave}`,
    fullAscii: `${ascii}${octave}`,
    pitchClass,
  };
}

export function formatStringTarget(
  target: StringTarget,
  globalPref: AccidentalPref,
  tuningSpelling?: 'sharp' | 'flat',
): FormattedNote {
  const spelling = resolveSpelling(globalPref, target.preferredAccidental ?? tuningSpelling);
  return formatMidiNote(target.midi, spelling);
}

/** Render a compact string sequence label such as "E A D G B E" or "E♭ A♭ D♭ G♭ B♭ E♭". */
export function formatTuningSequence(
  tuning: Pick<Tuning, 'strings' | 'preferredAccidental'>,
  globalPref: AccidentalPref,
  includeOctaves = false,
): string {
  return tuning.strings
    .map((s) => {
      const formatted = formatStringTarget(s, globalPref, tuning.preferredAccidental);
      return includeOctaves ? formatted.fullDisplay : formatted.display;
    })
    .join(' ');
}

export function clampMidi(midi: number): number {
  return Math.max(MIN_CUSTOM_MIDI, Math.min(MAX_CUSTOM_MIDI, Math.round(midi)));
}

export function clampA4Hz(hz: number): number {
  return Math.max(MIN_A4_HZ, Math.min(MAX_A4_HZ, Math.round(hz)));
}

export function formatFrequency(hz: number | null): string {
  if (hz === null || !Number.isFinite(hz)) return '—';
  return `${hz.toFixed(1)} Hz`;
}

export function formatCents(cents: number): string {
  const rounded = Math.round(cents);
  if (rounded === 0) return '0¢';
  return rounded > 0 ? `+${rounded}¢` : `${rounded}¢`;
}
