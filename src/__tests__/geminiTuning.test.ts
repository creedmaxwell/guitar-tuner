import { describe, expect, it } from 'vitest';
import {
  buildTuningFromGeminiResult,
  extractCitationsFromSteps,
  parseGeminiSongResponse,
} from '../core/geminiTuning';

describe('Gemini song tuning parser & builder', () => {
  it('parses structured studio tuning JSON with alternate versions and builds matching StageTune preset', () => {
    const rawJson = JSON.stringify({
      found: true,
      songTitle: 'Everlong',
      artist: 'Foo Fighters',
      instrumentGroup: 'guitar',
      tuningName: 'Drop D',
      strings: ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
      capo: 0,
      referencePitchHz: 440,
      key: 'D major',
      confidence: 'high',
      notes: 'Studio recording uses Drop D tuning with no capo.',
      alternateTunings: [
        {
          label: 'Easy Chords',
          tuningName: 'Standard',
          strings: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
          capo: 2,
        },
      ],
    });

    const parsed = parseGeminiSongResponse(rawJson, 'guitar', [
      { title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Everlong' },
    ]);

    expect(parsed.found).toBe(true);
    expect(parsed.grounded).toBe(true);
    expect(parsed.tuningName).toBe('Drop D');
    expect(parsed.capo).toBe(0);
    expect(parsed.referencePitchHz).toBe(440);
    expect(parsed.alternateTunings).toHaveLength(1);
    expect(parsed.citations).toHaveLength(1);

    const studio = buildTuningFromGeminiResult(parsed);
    expect(studio.tuning.source).toBe('gemini');
    expect(studio.tuning.name).toBe('Everlong (Drop D)');
    expect(studio.tuning.strings.map((s) => s.midi)).toEqual([38, 45, 50, 55, 59, 64]);
    expect(studio.matchingPreset?.id).toBe('guitar-drop-d');

    const alt = buildTuningFromGeminiResult(parsed, { alternateIndex: 0 });
    expect(alt.tuning.name).toBe('Everlong (Easy Chords)');
    expect(alt.tuning.capo).toBe(2);
    expect(alt.matchingPreset?.id).toBe('guitar-standard');
  });

  it('handles non-440 A4 studio calibration and strips markdown code fences', () => {
    const fenced =
      '```json\n' +
      JSON.stringify({
        found: true,
        songTitle: 'Walk',
        artist: 'Pantera',
        instrumentGroup: 'guitar',
        tuningName: 'D Standard (Quarter-Step Flat)',
        strings: ['D2', 'G2', 'C3', 'F3', 'A3', 'D4'],
        capo: 0,
        referencePitchHz: 425,
        key: 'D minor',
        confidence: 'high',
        notes: 'Recorded roughly a quarter-step flat of D Standard (~A4=425Hz).',
        alternateTunings: [],
      }) +
      '\n```';

    const parsed = parseGeminiSongResponse(fenced, 'guitar');
    expect(parsed.referencePitchHz).toBe(425);
    const built = buildTuningFromGeminiResult(parsed);
    expect(built.tuning.description).toContain('A4 425Hz');
  });

  it('returns found: false cleanly when Gemini cannot identify the song', () => {
    const raw = JSON.stringify({
      found: false,
      songTitle: '',
      artist: '',
      instrumentGroup: 'guitar',
      tuningName: '',
      strings: [],
      capo: 0,
      referencePitchHz: 440,
      key: '',
      confidence: 'low',
      notes: 'Could not find a song matching that title.',
      alternateTunings: [],
    });

    const parsed = parseGeminiSongResponse(raw, 'guitar');
    expect(parsed.found).toBe(false);
    expect(parsed.notes).toContain('Could not find');
  });

  it('corrects tuningName if Gemini mislabels non-standard strings as Standard', () => {
    const mislabeled = JSON.stringify({
      found: true,
      songTitle: 'Clementine',
      artist: 'Elliott Smith',
      instrumentGroup: 'guitar',
      tuningName: 'Standard',
      strings: ['C2', 'G2', 'C3', 'E3', 'A3', 'D4'],
      capo: 0,
      referencePitchHz: 440,
      key: 'C major',
      confidence: 'medium',
      notes: 'Uses alternate CGCEAD tuning.',
      alternateTunings: [],
    });

    const parsed = parseGeminiSongResponse(mislabeled, 'guitar');
    expect(parsed.tuningName).toBe('Alternate (C G C E A D)');
    expect(parsed.grounded).toBe(false);
  });

  it('extracts and deduplicates Google Search url_citation annotations from Interaction steps', () => {
    const steps = [
      { type: 'google_search_call', arguments: { queries: ['Everlong guitar tuning'] } },
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            text: '{}',
            annotations: [
              {
                type: 'url_citation',
                title: 'Wikipedia',
                url: 'https://en.wikipedia.org/wiki/Everlong',
              },
              {
                type: 'url_citation',
                title: 'Wikipedia duplicate',
                url: 'https://en.wikipedia.org/wiki/Everlong',
              },
              {
                type: 'url_citation',
                title: '',
                url: 'https://www.guitarworld.com/lessons/everlong',
              },
            ],
          },
        ],
      },
    ];

    const citations = extractCitationsFromSteps(steps);
    expect(citations).toEqual([
      { title: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Everlong' },
      { title: 'guitarworld.com', url: 'https://www.guitarworld.com/lessons/everlong' },
    ]);
  });
});
