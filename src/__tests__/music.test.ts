import { describe, expect, it } from 'vitest';
import {
  centsDifference,
  formatMidiNote,
  formatTuningSequence,
  frequencyToMidi,
  midiToFrequency,
} from '../core/music';
import { GUITAR_PRESETS, UKULELE_PRESETS } from '../core/presets';

describe('music math', () => {
  it('converts standard A4=440Hz and E2 accurately', () => {
    expect(midiToFrequency(69, 440)).toBeCloseTo(440, 5);
    expect(midiToFrequency(40, 440)).toBeCloseTo(82.40689, 4);
    expect(midiToFrequency(67, 440)).toBeCloseTo(391.99544, 4);
  });

  it('scales frequencies with custom A4 reference pitch (432 Hz / 442 Hz)', () => {
    expect(midiToFrequency(69, 432)).toBeCloseTo(432, 5);
    expect(midiToFrequency(57, 432)).toBeCloseTo(216, 5);
    expect(midiToFrequency(69, 442)).toBeCloseTo(442, 5);
    expect(frequencyToMidi(432, 432)).toBeCloseTo(69, 5);
  });

  it('computes exact signed cents deviation', () => {
    expect(centsDifference(440, 440)).toBeCloseTo(0, 5);
    // +1 semitone = +100 cents
    expect(centsDifference(440 * Math.pow(2, 1 / 12), 440)).toBeCloseTo(100, 4);
    // -15 cents flat
    expect(centsDifference(440 * Math.pow(2, -15 / 1200), 440)).toBeCloseTo(-15, 4);
  });

  it('formats notes with sharp, flat, and auto per-tuning spelling', () => {
    expect(formatMidiNote(39, 'flat').fullDisplay).toBe('E♭2');
    expect(formatMidiNote(39, 'sharp').fullDisplay).toBe('D♯2');

    const ebTuning = GUITAR_PRESETS.find((t) => t.id === 'guitar-eb-standard')!;
    expect(formatTuningSequence(ebTuning, 'auto')).toBe('E♭ A♭ D♭ G♭ B♭ E♭');
    expect(formatTuningSequence(ebTuning, 'sharp')).toBe('D♯ G♯ C♯ F♯ A♯ D♯');

    const ukeStd = UKULELE_PRESETS.find((t) => t.id === 'ukulele-standard')!;
    expect(formatTuningSequence(ukeStd, 'auto', true)).toBe('G4 C4 E4 A4');
  });
});
