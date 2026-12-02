import type {
  InstrumentConfig,
  InstrumentGroup,
  InstrumentId,
  StringTarget,
  Tuning,
} from '../types/tuner';

export const INSTRUMENTS: Record<InstrumentId, InstrumentConfig> = {
  electric: {
    id: 'electric',
    name: 'Electric Guitar',
    shortName: 'Electric',
    group: 'guitar',
    stringCount: 6,
    minFreqHz: 52,
    maxFreqHz: 1100,
    gateMultiplier: 0.65,
    yinThreshold: 0.17,
  },
  acoustic: {
    id: 'acoustic',
    name: 'Acoustic Guitar',
    shortName: 'Acoustic',
    group: 'guitar',
    stringCount: 6,
    minFreqHz: 52,
    maxFreqHz: 1100,
    gateMultiplier: 1.0,
    yinThreshold: 0.14,
  },
  ukulele: {
    id: 'ukulele',
    name: 'Ukulele',
    shortName: 'Ukulele',
    group: 'ukulele',
    stringCount: 4,
    minFreqHz: 130,
    maxFreqHz: 1350,
    gateMultiplier: 0.9,
    yinThreshold: 0.14,
  },
};

export const INSTRUMENT_LIST: InstrumentConfig[] = [
  INSTRUMENTS.electric,
  INSTRUMENTS.acoustic,
  INSTRUMENTS.ukulele,
];

function makeStrings(midis: number[]): StringTarget[] {
  const count = midis.length;
  return midis.map((midi, idx) => ({
    stringNumber: count - idx,
    midi,
  }));
}

export const GUITAR_PRESETS: Tuning[] = [
  // Standard family
  {
    id: 'guitar-standard',
    name: 'Standard',
    instrumentGroup: 'guitar',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Classic 6-string standard tuning',
    strings: makeStrings([40, 45, 50, 55, 59, 64]), // E2 A2 D3 G3 B3 E4
  },
  {
    id: 'guitar-eb-standard',
    name: 'Half-Step Down (Eb)',
    instrumentGroup: 'guitar',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'flat',
    description: '1 semitone below Standard — classic rock & blues',
    strings: makeStrings([39, 44, 49, 54, 58, 63]), // Eb2 Ab2 Db3 Gb3 Bb3 Eb4
  },
  {
    id: 'guitar-d-standard',
    name: 'Full-Step Down (D)',
    instrumentGroup: 'guitar',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'flat',
    description: '2 semitones below Standard — warm, heavier feel',
    strings: makeStrings([38, 43, 48, 53, 57, 62]), // D2 G2 C3 F3 A3 D4
  },
  {
    id: 'guitar-csharp-standard',
    name: 'C# Standard',
    instrumentGroup: 'guitar',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: '3 semitones below Standard',
    strings: makeStrings([37, 42, 47, 52, 56, 61]), // C#2 F#2 B2 E3 G#3 C#4
  },
  {
    id: 'guitar-c-standard',
    name: 'C Standard',
    instrumentGroup: 'guitar',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'flat',
    description: '4 semitones below Standard — stoner & metal',
    strings: makeStrings([36, 41, 46, 51, 55, 60]), // C2 F2 Bb2 Eb3 G3 C4
  },
  {
    id: 'guitar-half-step-up',
    name: 'Half-Step Up (F)',
    instrumentGroup: 'guitar',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'flat',
    description: '1 semitone above Standard',
    strings: makeStrings([41, 46, 51, 56, 60, 65]), // F2 Bb2 Eb3 Ab3 C4 F4
  },

  // Drop family
  {
    id: 'guitar-drop-d',
    name: 'Drop D',
    instrumentGroup: 'guitar',
    category: 'drop',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Low E dropped to D for one-finger power chords',
    strings: makeStrings([38, 45, 50, 55, 59, 64]), // D2 A2 D3 G3 B3 E4
  },
  {
    id: 'guitar-drop-csharp',
    name: 'Drop C#',
    instrumentGroup: 'guitar',
    category: 'drop',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Eb Standard with the 6th string dropped to C#',
    strings: makeStrings([37, 44, 49, 54, 58, 63]), // C#2 G#2 C#3 F#3 A#3 D#4
  },
  {
    id: 'guitar-drop-c',
    name: 'Drop C',
    instrumentGroup: 'guitar',
    category: 'drop',
    source: 'preset',
    preferredAccidental: 'flat',
    description: 'D Standard with the 6th string dropped to C',
    strings: makeStrings([36, 43, 48, 53, 57, 62]), // C2 G2 C3 F3 A3 D4
  },
  {
    id: 'guitar-drop-b',
    name: 'Drop B',
    instrumentGroup: 'guitar',
    category: 'drop',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'C# Standard with the 6th string dropped to B1',
    strings: makeStrings([35, 42, 47, 52, 56, 61]), // B1 F#2 B2 E3 G#3 C#4
  },
  {
    id: 'guitar-double-drop-d',
    name: 'Double Drop D',
    instrumentGroup: 'guitar',
    category: 'drop',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Both E strings dropped to D — folk & Neil Young vibe',
    strings: makeStrings([38, 45, 50, 55, 59, 62]), // D2 A2 D3 G3 B3 D4
  },

  // Open family
  {
    id: 'guitar-open-g',
    name: 'Open G',
    instrumentGroup: 'guitar',
    category: 'open',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Open G major chord — slide & Stones riffs',
    strings: makeStrings([38, 43, 50, 55, 59, 62]), // D2 G2 D3 G3 B3 D4
  },
  {
    id: 'guitar-open-d',
    name: 'Open D',
    instrumentGroup: 'guitar',
    category: 'open',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Open D major chord — resonant acoustic & slide',
    strings: makeStrings([38, 45, 50, 54, 57, 62]), // D2 A2 D3 F#3 A3 D4
  },
  {
    id: 'guitar-open-e',
    name: 'Open E',
    instrumentGroup: 'guitar',
    category: 'open',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Open E major chord — bright blues & slide',
    strings: makeStrings([40, 47, 52, 56, 59, 64]), // E2 B2 E3 G#3 B3 E4
  },
  {
    id: 'guitar-open-a',
    name: 'Open A',
    instrumentGroup: 'guitar',
    category: 'open',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Open A major chord — delta blues & slide',
    strings: makeStrings([40, 45, 52, 57, 61, 64]), // E2 A2 E3 A3 C#4 E4
  },
  {
    id: 'guitar-open-c',
    name: 'Open C',
    instrumentGroup: 'guitar',
    category: 'open',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Wide, lush open C major voicing',
    strings: makeStrings([36, 43, 48, 55, 60, 64]), // C2 G2 C3 G3 C4 E4
  },

  // Alternate family
  {
    id: 'guitar-dadgad',
    name: 'DADGAD',
    instrumentGroup: 'guitar',
    category: 'alternate',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Modal Dsus4 acoustic tuning — Celtic & fingerstyle',
    strings: makeStrings([38, 45, 50, 55, 57, 62]), // D2 A2 D3 G3 A3 D4
  },
];

export const UKULELE_PRESETS: Tuning[] = [
  {
    id: 'ukulele-standard',
    name: 'Standard (High-G)',
    instrumentGroup: 'ukulele',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Classic re-entrant soprano, concert & tenor tuning',
    strings: makeStrings([67, 60, 64, 69]), // G4 C4 E4 A4
  },
  {
    id: 'ukulele-low-g',
    name: 'Low-G',
    instrumentGroup: 'ukulele',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Linear tuning with G3 for fuller bass range',
    strings: makeStrings([55, 60, 64, 69]), // G3 C4 E4 A4
  },
  {
    id: 'ukulele-baritone',
    name: 'Baritone (DGBE)',
    instrumentGroup: 'ukulele',
    category: 'standard',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Matches the top 4 strings of a guitar',
    strings: makeStrings([50, 55, 59, 64]), // D3 G3 B3 E4
  },
  {
    id: 'ukulele-d-tuning',
    name: 'D-Tuning (ADF#B)',
    instrumentGroup: 'ukulele',
    category: 'alternate',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Traditional bright D6 ukulele tuning',
    strings: makeStrings([69, 62, 66, 71]), // A4 D4 F#4 B4
  },
  {
    id: 'ukulele-half-step-down',
    name: 'Half-Step Down',
    instrumentGroup: 'ukulele',
    category: 'alternate',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: '1 semitone below High-G Standard',
    strings: makeStrings([66, 59, 63, 68]), // F#4 B3 D#4 G#4
  },
  {
    id: 'ukulele-slack-key',
    name: 'Slack Key (GCEG)',
    instrumentGroup: 'ukulele',
    category: 'open',
    source: 'preset',
    preferredAccidental: 'sharp',
    description: 'Hawaiian open C major ukulele tuning',
    strings: makeStrings([67, 60, 64, 67]), // G4 C4 E4 G4
  },
];

export const ALL_PRESETS: Tuning[] = [...GUITAR_PRESETS, ...UKULELE_PRESETS];

export function getPresetsForGroup(group: InstrumentGroup): Tuning[] {
  return group === 'guitar' ? GUITAR_PRESETS : UKULELE_PRESETS;
}

export function getDefaultTuningId(group: InstrumentGroup): string {
  return group === 'guitar' ? 'guitar-standard' : 'ukulele-standard';
}

export function getInstrumentGroup(instrument: InstrumentId): InstrumentGroup {
  return INSTRUMENTS[instrument].group;
}
