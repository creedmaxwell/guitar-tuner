import { describe, expect, it } from 'vitest';
import {
  parseUgSearchHtml,
  parseUgTabHtml,
  validateUltimateGuitarTabUrl,
} from '../../server/ugParser';
import { buildTuningFromSongTab } from '../services/ultimateApi';

function wrapJsStore(payload: unknown): string {
  const escaped = JSON.stringify(payload)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<html><body><div class="js-store" data-content="${escaped}"></div></body></html>`;
}

describe('Ultimate Guitar parser & security checks', () => {
  it('validates tab URLs strictly and rejects non-UG or non-tab hosts (SSRF protection)', () => {
    expect(
      validateUltimateGuitarTabUrl(
        'http://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-chords-827500#top',
      ),
    ).toBe('https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-chords-827500');

    expect(() => validateUltimateGuitarTabUrl('http://127.0.0.1:8080/tab/test')).toThrow();
    expect(() => validateUltimateGuitarTabUrl('https://evil.example.com/tab/foo')).toThrow();
    expect(() => validateUltimateGuitarTabUrl('https://tabs.ultimate-guitar.com/search.php')).toThrow();
  });

  it('parses search results, skips marketing/Pro/Bass entries, and ranks by rating & votes', () => {
    const html = wrapJsStore({
      store: {
        page: {
          data: {
            results: [
              {
                marketing_type: 'official',
                song_name: 'Everlong',
                artist_name: 'Foo Fighters',
                tab_url: 'https://www.ultimate-guitar.com/pro/?tab_id=1',
              },
              {
                id: 10,
                song_name: 'Everlong',
                artist_name: 'Foo Fighters',
                type: 'Bass Tabs',
                tab_url: 'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-bass-10',
                rating: 4.9,
                votes: 500,
              },
              {
                id: 11,
                song_name: 'Everlong',
                artist_name: 'Foo Fighters',
                type: 'Chords',
                tab_url: 'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-chords-11',
                rating: 4.7,
                votes: 120,
                recording: { is_acoustic: 1 },
              },
              {
                id: 12,
                song_name: 'Everlong',
                artist_name: 'Foo Fighters',
                type: 'Tabs',
                tab_url: 'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-tabs-12',
                rating: 4.9,
                votes: 3000,
                recording: { is_acoustic: 0 },
              },
              {
                id: 13,
                song_name: 'Everlong',
                artist_name: 'Foo Fighters',
                type: 'Ukulele Chords',
                tab_url: 'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-ukulele-13',
                rating: 4.8,
                votes: 85,
              },
            ],
          },
        },
      },
    });

    const guitarResults = parseUgSearchHtml(html, 'guitar');
    expect(guitarResults).toHaveLength(2);
    expect(guitarResults[0].id).toBe(12); // Higher votes & rating ranked first
    expect(guitarResults[1].isAcoustic).toBe(true);

    const ukeResults = parseUgSearchHtml(html, 'ukulele');
    expect(ukeResults).toHaveLength(1);
    expect(ukeResults[0].type).toBe('Ukulele Chords');
  });

  it('extracts explicit tuning + capo from a tab page and detects matching built-in presets', () => {
    const html = wrapJsStore({
      store: {
        page: {
          data: {
            tab: {
              id: 827500,
              song_name: 'Everlong',
              artist_name: 'Foo Fighters',
              type: 'Chords',
              rating: 4.84,
              votes: 495,
              tab_url: 'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-chords-827500',
            },
            tab_view: {
              meta: {
                capo: 2,
                tonality: 'F#',
                tuning: { name: 'Drop D', value: 'D A D G B E', index: 12 },
              },
            },
          },
        },
      },
    });

    const parsed = parseUgTabHtml(
      html,
      'https://tabs.ultimate-guitar.com/tab/foo-fighters/everlong-chords-827500',
    );
    expect(parsed.tuningName).toBe('Drop D');
    expect(parsed.tuningValue).toBe('D A D G B E');
    expect(parsed.inferredStandard).toBe(false);
    expect(parsed.capo).toBe(2);

    const built = buildTuningFromSongTab(parsed);
    expect(built.tuning.source).toBe('ultimate-api');
    expect(built.tuning.name).toBe('Everlong (Drop D)');
    expect(built.tuning.strings.map((s) => s.midi)).toEqual([38, 45, 50, 55, 59, 64]);
    expect(built.matchingPreset?.id).toBe('guitar-drop-d');
  });

  it('infers Standard tuning gracefully when meta.tuning is omitted on ukulele tabs', () => {
    const html = wrapJsStore({
      store: {
        page: {
          data: {
            tab: {
              id: 99,
              song_name: 'Riptide',
              artist_name: 'Vance Joy',
              type: 'Ukulele Chords',
            },
            tab_view: {
              meta: {},
            },
          },
        },
      },
    });

    const parsed = parseUgTabHtml(
      html,
      'https://tabs.ultimate-guitar.com/tab/vance-joy/riptide-ukulele-99',
    );
    expect(parsed.instrumentGroup).toBe('ukulele');
    expect(parsed.inferredStandard).toBe(true);
    expect(parsed.tuningValue).toBe('G4 C4 E4 A4');
  });
});
