import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  sanitizeTuning,
} from '../core/storage';

describe('storage sanitization & validation', () => {
  it('clamps out-of-range A4 values and falls back cleanly on invalid settings', () => {
    const clean = sanitizeSettings({
      a4Hz: 999,
      accidentalPref: 'flat',
      inTuneChime: false,
      sensitivity: 'noisy',
      instrument: 'ukulele',
      mode: 'manual',
      activeTuningIds: { guitar: 'guitar-drop-d', ukulele: 'ukulele-low-g' },
    });

    expect(clean.a4Hz).toBe(465);
    expect(clean.accidentalPref).toBe('flat');
    expect(clean.inTuneChime).toBe(false);
    expect(clean.sensitivity).toBe('noisy');
    expect(clean.instrument).toBe('ukulele');
    expect(clean.mode).toBe('manual');
    expect(clean.activeTuningIds.guitar).toBe('guitar-drop-d');
    expect(clean.activeTuningIds.ukulele).toBe('ukulele-low-g');

    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('validates custom tuning string counts and preserves song metadata', () => {
    const valid = sanitizeTuning({
      id: 'custom-1',
      name: 'Rain Song',
      instrumentGroup: 'guitar',
      source: 'gemini',
      preferredAccidental: 'sharp',
      songTitle: 'The Rain Song',
      artist: 'Led Zeppelin',
      capo: 0,
      strings: [
        { midi: 38 },
        { midi: 43 },
        { midi: 48 },
        { midi: 55 },
        { midi: 57 },
        { midi: 62 },
      ],
    });

    expect(valid).not.toBeNull();
    expect(valid!.source).toBe('gemini');
    expect(valid!.strings.map((s) => s.stringNumber)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(valid!.songTitle).toBe('The Rain Song');
    expect(valid!.artist).toBe('Led Zeppelin');

    // Wrong string count for ukulele must be rejected
    const invalid = sanitizeTuning({
      id: 'bad-1',
      name: 'Broken Uke',
      instrumentGroup: 'ukulele',
      strings: [{ midi: 67 }, { midi: 60 }, { midi: 64 }],
    });
    expect(invalid).toBeNull();
  });
});
