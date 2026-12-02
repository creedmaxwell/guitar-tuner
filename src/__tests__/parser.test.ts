import { describe, expect, it } from 'vitest';
import { parseTuningString, ultimateApiTuningImporter } from '../core/parser';

describe('tuning string parser & ultimate-api importer', () => {
  it('parses space-separated Eb Standard guitar tunings and preserves flat spelling', () => {
    const parsed = parseTuningString('Eb Ab Db Gb Bb Eb');
    expect(parsed.instrumentGroup).toBe('guitar');
    expect(parsed.preferredAccidental).toBe('flat');
    expect(parsed.strings.map((s) => s.midi)).toEqual([39, 44, 49, 54, 58, 63]);
    expect(parsed.strings.map((s) => s.stringNumber)).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it('parses compact DADGAD notation without spaces', () => {
    const parsed = parseTuningString('DADGAD');
    expect(parsed.instrumentGroup).toBe('guitar');
    expect(parsed.strings.map((s) => s.midi)).toEqual([38, 45, 50, 55, 57, 62]);
  });

  it('parses 4-string ukulele tunings with explicit octaves', () => {
    const parsed = parseTuningString('G3-C4-E4-A4');
    expect(parsed.instrumentGroup).toBe('ukulele');
    expect(parsed.strings.map((s) => s.midi)).toEqual([55, 60, 64, 69]);
    expect(parsed.strings.map((s) => s.stringNumber)).toEqual([4, 3, 2, 1]);
  });

  it('builds a full Tuning object with song/artist/capo metadata for future ultimate-api imports', () => {
    const imported = ultimateApiTuningImporter.parse({
      tuningText: 'D A D G B E',
      songTitle: 'Everlong',
      artist: 'Foo Fighters',
      capo: 2,
    });
    expect(imported.source).toBe('ultimate-api');
    expect(imported.category).toBe('custom');
    expect(imported.songTitle).toBe('Everlong');
    expect(imported.artist).toBe('Foo Fighters');
    expect(imported.capo).toBe(2);
    expect(imported.strings[0].midi).toBe(38); // D2
  });

  it('throws clear errors on invalid tokens or wrong string counts', () => {
    expect(() => parseTuningString('E A D G B')).toThrow();
    expect(() => parseTuningString('H A D G B E')).toThrow();
  });
});
