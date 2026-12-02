import { describe, expect, it } from 'vitest';
import { StringMatcherEngine } from '../core/stringMatcher';
import { GUITAR_PRESETS, UKULELE_PRESETS } from '../core/presets';

describe('StringMatcherEngine', () => {
  const guitarStandard = GUITAR_PRESETS.find((t) => t.id === 'guitar-standard')!;
  const ukeSlackKey = UKULELE_PRESETS.find((t) => t.id === 'ukulele-slack-key')!;

  it('identifies nearest string in Auto mode and locks in after 400ms within ±3 cents', () => {
    const engine = new StringMatcherEngine();
    const tuned = new Set<number>();

    // Start at t=1000ms with A2 = 110.05 Hz (~+0.8 cents)
    const f1 = engine.evaluate({
      detectedHz: 110.05,
      clarity: 0.96,
      inputLevel: 0.5,
      timestamp: 1000,
      mode: 'auto',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: tuned,
    });

    expect(f1.reading.activeStringIndex).toBe(1); // String 5 (A2)
    expect(f1.reading.noteName).toBe('A');
    expect(f1.reading.octave).toBe(2);
    expect(f1.reading.isWithinTolerance).toBe(true);
    expect(f1.reading.isLockedIn).toBe(false);
    expect(f1.justLockedIn).toBe(false);

    // Hold through t=1420ms -> should lock in and fire justLockedIn once!
    const f2 = engine.evaluate({
      detectedHz: 110.02,
      clarity: 0.97,
      inputLevel: 0.45,
      timestamp: 1420,
      mode: 'auto',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: tuned,
    });

    expect(f2.reading.isLockedIn).toBe(true);
    expect(f2.justLockedIn).toBe(true);
    expect(f2.lockedStringIndex).toBe(1);

    // Subsequent frame remains locked in without re-firing chime
    const f3 = engine.evaluate({
      detectedHz: 110.0,
      clarity: 0.97,
      inputLevel: 0.4,
      timestamp: 1480,
      mode: 'auto',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: tuned,
    });

    expect(f3.reading.isLockedIn).toBe(true);
    expect(f3.justLockedIn).toBe(false);

    // Brief 300ms silence dip + slight ±4¢ sustain wobble should NOT re-trigger chime
    engine.evaluate({
      detectedHz: null,
      clarity: 0,
      inputLevel: 0,
      timestamp: 1750,
      mode: 'auto',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: tuned,
    });
    const f4 = engine.evaluate({
      detectedHz: 110.25, // ~+3.9 cents wobble
      clarity: 0.92,
      inputLevel: 0.3,
      timestamp: 1800,
      mode: 'auto',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: tuned,
    });
    expect(f4.reading.isLockedIn).toBe(true);
    expect(f4.justLockedIn).toBe(false);
  });

  it('locks strictly to selected string in Manual mode even when tuning far away', () => {
    const engine = new StringMatcherEngine();
    // Selected string 6 (E2 = 82.41 Hz), but user is currently playing near A2 (110 Hz)
    const res = engine.evaluate({
      detectedHz: 110,
      clarity: 0.95,
      inputLevel: 0.5,
      timestamp: 500,
      mode: 'manual',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: new Set(),
    });

    expect(res.reading.activeStringIndex).toBe(0);
    expect(res.reading.noteName).toBe('E');
    expect(res.reading.direction).toBe('sharp');
    expect(res.reading.cents).toBeGreaterThan(400);
    expect(res.reading.clampedCents).toBe(50);
  });

  it('prefers the untuned peg when a tuning contains duplicate notes (Ukulele Slack Key G4-C4-E4-G4)', () => {
    const engine = new StringMatcherEngine();
    const tuned = new Set<number>([0]); // First G4 string already tuned

    const res = engine.evaluate({
      detectedHz: 392.0,
      clarity: 0.96,
      inputLevel: 0.5,
      timestamp: 1000,
      mode: 'auto',
      tuning: ukeSlackKey,
      a4Hz: 440,
      accidentalPref: 'auto',
      manualStringIndex: 0,
      tunedStringIndices: tuned,
    });

    expect(res.reading.activeStringIndex).toBe(3); // Moves to the other untuned G4 peg!
  });

  it('detects arbitrary notes freely in Chromatic mode', () => {
    const engine = new StringMatcherEngine();
    const res = engine.evaluate({
      detectedHz: 466.16, // A#4 / Bb4
      clarity: 0.98,
      inputLevel: 0.6,
      timestamp: 200,
      mode: 'chromatic',
      tuning: guitarStandard,
      a4Hz: 440,
      accidentalPref: 'flat',
      manualStringIndex: 0,
      tunedStringIndices: new Set(),
    });

    expect(res.reading.activeStringIndex).toBeNull();
    expect(res.reading.noteName).toBe('B♭');
    expect(res.reading.octave).toBe(4);
    expect(res.reading.isWithinTolerance).toBe(true);
  });
});
