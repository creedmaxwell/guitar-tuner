import { describe, expect, it } from 'vitest';
import { detectPitchYIN, PitchSmoother } from '../core/pitchDetector';
import { INSTRUMENTS } from '../core/presets';

function generateWaveform(
  sampleRate: number,
  length: number,
  harmonics: Array<{ freq: number; amp: number }>,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    let v = 0;
    for (const h of harmonics) {
      v += h.amp * Math.sin(2 * Math.PI * h.freq * t);
    }
    buf[i] = v;
  }
  return buf;
}

describe('detectPitchYIN', () => {
  const sampleRate = 48000;
  const bufferSize = 4096;

  it('detects standard guitar low E2 (82.41 Hz) within 0.5 cents', () => {
    const samples = generateWaveform(sampleRate, bufferSize, [
      { freq: 82.407, amp: 0.4 },
      { freq: 164.814, amp: 0.25 },
      { freq: 247.221, amp: 0.12 },
    ]);

    const res = detectPitchYIN(samples, {
      sampleRate,
      instrument: INSTRUMENTS.acoustic,
      sensitivity: 'normal',
    });

    expect(res.frequencyHz).not.toBeNull();
    const centsErr = Math.abs(1200 * Math.log2(res.frequencyHz! / 82.407));
    expect(centsErr).toBeLessThan(0.5);
  });

  it('detects low Drop B (B1 = 61.74 Hz) accurately', () => {
    const samples = generateWaveform(sampleRate, bufferSize, [
      { freq: 61.735, amp: 0.35 },
      { freq: 123.47, amp: 0.2 },
    ]);

    const res = detectPitchYIN(samples, {
      sampleRate,
      instrument: INSTRUMENTS.electric,
      sensitivity: 'normal',
    });

    expect(res.frequencyHz).not.toBeNull();
    const centsErr = Math.abs(1200 * Math.log2(res.frequencyHz! / 61.735));
    expect(centsErr).toBeLessThan(0.5);
  });

  it('avoids octave-high errors when 2nd harmonic is stronger than fundamental (unplugged electric E2)', () => {
    const samples = generateWaveform(sampleRate, bufferSize, [
      { freq: 82.407, amp: 0.12 },
      { freq: 164.814, amp: 0.32 }, // Strong 2nd harmonic!
      { freq: 247.221, amp: 0.1 },
    ]);

    const res = detectPitchYIN(samples, {
      sampleRate,
      instrument: INSTRUMENTS.electric,
      sensitivity: 'quiet',
    });

    expect(res.frequencyHz).not.toBeNull();
    const centsErr = Math.abs(1200 * Math.log2(res.frequencyHz! / 82.407));
    expect(centsErr).toBeLessThan(1.0);
  });

  it('does NOT falsely drop an octave on a clean A2 (110 Hz) note', () => {
    const samples = generateWaveform(sampleRate, bufferSize, [
      { freq: 110, amp: 0.45 },
    ]);

    const res = detectPitchYIN(samples, {
      sampleRate,
      instrument: INSTRUMENTS.electric,
      sensitivity: 'normal',
    });

    expect(res.frequencyHz).not.toBeNull();
    const centsErr = Math.abs(1200 * Math.log2(res.frequencyHz! / 110));
    expect(centsErr).toBeLessThan(0.5);
  });

  it('detects ukulele G4 (392 Hz) accurately while gating silence', () => {
    const ukeNote = generateWaveform(sampleRate, bufferSize, [
      { freq: 391.995, amp: 0.3 },
      { freq: 783.99, amp: 0.1 },
    ]);

    const res = detectPitchYIN(ukeNote, {
      sampleRate,
      instrument: INSTRUMENTS.ukulele,
      sensitivity: 'normal',
    });

    expect(res.frequencyHz).not.toBeNull();
    expect(Math.abs(1200 * Math.log2(res.frequencyHz! / 391.995))).toBeLessThan(0.5);

    const silence = new Float32Array(bufferSize);
    const silentRes = detectPitchYIN(silence, {
      sampleRate,
      instrument: INSTRUMENTS.ukulele,
      sensitivity: 'normal',
    });
    expect(silentRes.frequencyHz).toBeNull();
  });

  it('snaps immediately on new string plucks in PitchSmoother', () => {
    const smoother = new PitchSmoother(5, 0.35);
    expect(smoother.update(82.4, 100)).toBeCloseTo(82.4, 2);
    expect(smoother.update(82.5, 116)).toBeCloseTo(82.4, 1);
    // Sudden jump to A2 (110 Hz) should snap immediately rather than lag halfway
    expect(smoother.update(110, 132)).toBeCloseTo(110, 2);
  });
});
