import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  Music2,
  Search,
  Settings,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  AccidentalPref,
  InstrumentGroup,
  InstrumentId,
  Tuning,
} from '../types/tuner';
import {
  DEFAULT_A4_HZ,
  formatStringTarget,
  midiToFrequency,
} from '../core/music';
import {
  buildTuningFromGeminiResult,
  type GeminiSongTuningResult,
} from '../core/geminiTuning';
import {
  checkGeminiTuningHealth,
  GeminiLookupError,
  lookupSongTuningWithGemini,
} from '../services/geminiSongApi';
import { SheetDialog } from './SheetDialog';

interface SongImportModalProps {
  open: boolean;
  defaultGroup: InstrumentGroup;
  currentInstrument: InstrumentId;
  a4Hz: number;
  accidentalPref: AccidentalPref;
  geminiApiKey: string;
  onClose: () => void;
  onOpenSettings: () => void;
  onImportTuning: (tuning: Tuning, applyA4Hz?: number) => void;
  onSelectPreset: (preset: Tuning, applyA4Hz?: number) => void;
  onPreviewMidi: (midi: number, instrumentOverride?: InstrumentId) => void;
}

const QUICK_EXAMPLES: Record<InstrumentGroup, string[]> = {
  guitar: [
    'Everlong — Foo Fighters',
    'Iris — Goo Goo Dolls',
    'The Rain Song — Led Zeppelin',
    'Neon — John Mayer',
  ],
  ukulele: [
    'Riptide — Vance Joy',
    'Over The Rainbow — Israel Kamakawiwoʻole',
    'Lava — Kuana Torres Kahele',
    "I'm Yours — Jason Mraz",
  ],
};

export function SongImportModal({
  open,
  defaultGroup,
  currentInstrument,
  a4Hz,
  accidentalPref,
  geminiApiKey,
  onClose,
  onOpenSettings,
  onImportTuning,
  onSelectPreset,
  onPreviewMidi,
}: SongImportModalProps) {
  const [group, setGroup] = useState<InstrumentGroup>(defaultGroup);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsApiKey, setNeedsApiKey] = useState(false);

  const [result, setResult] = useState<GeminiSongTuningResult | null>(null);
  const [selectedAltIndex, setSelectedAltIndex] = useState<number | null>(null);
  const [customName, setCustomName] = useState('');
  const [applyCustomA4, setApplyCustomA4] = useState(true);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    setGroup(defaultGroup);
    setError(null);
    void checkGeminiTuningHealth(geminiApiKey).then((h) => {
      setNeedsApiKey(!h.configured);
    });
  }, [open, defaultGroup, geminiApiKey]);

  const built =
    result && result.found
      ? buildTuningFromGeminiResult(result, {
          customName,
          alternateIndex: selectedAltIndex,
        })
      : null;

  const runLookup = async (searchText: string, targetGroup: InstrumentGroup) => {
    const trimmed = searchText.trim();
    if (trimmed.length < 2) {
      setError('Enter a song title (and artist for best accuracy).');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setIsLoading(true);
    setResult(null);
    setSelectedAltIndex(null);

    try {
      const res = await lookupSongTuningWithGemini(
        trimmed,
        targetGroup,
        geminiApiKey,
        controller.signal,
      );
      setNeedsApiKey(false);
      setResult(res);
      if (res.found) {
        const preview = buildTuningFromGeminiResult(res);
        setCustomName(preview.tuning.name);
        setApplyCustomA4(res.referencePitchHz !== DEFAULT_A4_HZ);
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      if (err instanceof GeminiLookupError && err.code === 'MISSING_API_KEY') {
        setNeedsApiKey(true);
      }
      setError(err instanceof Error ? err.message : 'Song tuning lookup failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectVersion = (altIndex: number | null) => {
    if (!result || !result.found) return;
    setSelectedAltIndex(altIndex);
    const nextBuilt = buildTuningFromGeminiResult(result, { alternateIndex: altIndex });
    setCustomName(nextBuilt.tuning.name);
  };

  const handleConfirmImport = () => {
    if (!result || !result.found || !built) return;
    const finalBuilt = buildTuningFromGeminiResult(result, {
      customName,
      alternateIndex: selectedAltIndex,
    });
    const nextA4 =
      applyCustomA4 && result.referencePitchHz !== DEFAULT_A4_HZ
        ? result.referencePitchHz
        : undefined;
    onImportTuning(finalBuilt.tuning, nextA4);
    onClose();
  };

  const handleUsePreset = () => {
    if (!result || !built?.matchingPreset) return;
    const nextA4 =
      applyCustomA4 && result.referencePitchHz !== DEFAULT_A4_HZ
        ? result.referencePitchHz
        : undefined;
    onSelectPreset(built.matchingPreset, nextA4);
    onClose();
  };

  const previewInstrument: InstrumentId =
    (result?.instrumentGroup ?? group) === 'ukulele'
      ? 'ukulele'
      : currentInstrument === 'acoustic'
        ? 'acoustic'
        : 'electric';

  const effectiveA4 =
    result && applyCustomA4 && result.referencePitchHz !== DEFAULT_A4_HZ
      ? result.referencePitchHz
      : a4Hz;

  return (
    <SheetDialog
      open={open}
      title="Find Song Tuning"
      subtitle="AI studio tuning lookup powered by Gemini"
      onClose={() => {
        abortRef.current?.abort();
        onClose();
      }}
    >
      <div className="space-y-4">
        {/* Setup notice when no Gemini API key is configured */}
        {needsApiKey && (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4">
            <div className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-300" />
              <div className="min-w-0 flex-1 space-y-2 text-xs text-amber-100">
                <p className="font-bold text-amber-200">Gemini API key required</p>
                <p className="leading-relaxed text-zinc-300">
                  Add <code className="rounded bg-black/30 px-1 py-0.5 text-amber-200">GEMINI_API_KEY=...</code> to{' '}
                  <code className="rounded bg-black/30 px-1 py-0.5 text-zinc-200">.env.local</code> (and restart{' '}
                  <code className="text-zinc-200">npm run dev</code>), or paste your personal key in Settings.
                </p>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-amber-400 px-3 text-xs font-bold text-zinc-950 hover:bg-amber-300"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Open Settings
                  </button>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                  >
                    Get Free Key
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(query, group);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Song & artist (e.g. Everlong Foo Fighters)…"
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#191d28] pr-3 pl-10 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-95 disabled:opacity-60"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Find
              </>
            )}
          </button>
        </form>

        {/* Instrument Selector Chips */}
        <div className="flex items-center gap-1.5">
          {(['guitar', 'ukulele'] as InstrumentGroup[]).map((g) => {
            const active = group === g;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGroup(g)}
                className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold transition ${
                  active
                    ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                    : 'border-white/8 bg-[#181c26] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {g === 'guitar' ? 'Guitar (6-String)' : 'Ukulele (4-String)'}
              </button>
            );
          })}
        </div>

        {/* Error Alert */}
        {error && !needsApiKey && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Loading State */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-400/20 bg-emerald-500/8 px-4 py-8 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
            <p className="text-sm font-semibold text-emerald-200">
              Looking up studio tuning with Gemini…
            </p>
            <p className="text-xs text-zinc-400">
              Verifying open-string pitches, capo, and reference pitch
            </p>
          </div>
        )}

        {/* Quick Examples (before first lookup) */}
        {!isLoading && !result && (
          <div className="rounded-2xl border border-white/8 bg-[#161a24]/70 p-4">
            <p className="text-xs font-semibold text-zinc-300">Try a famous tuning</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {QUICK_EXAMPLES[group].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQuery(sample);
                    void runLookup(sample, group);
                  }}
                  className="rounded-full border border-white/10 bg-[#1d2230] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-400/40 hover:text-amber-200"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Song Not Found */}
        {!isLoading && result && !result.found && (
          <div className="rounded-2xl border border-dashed border-white/12 bg-[#161a24]/70 px-4 py-6 text-center">
            <Music2 className="mx-auto h-6 w-6 text-zinc-500" />
            <p className="mt-2 text-sm font-semibold text-zinc-200">Song not identified</p>
            <p className="mt-1 text-xs text-zinc-400">{result.notes}</p>
          </div>
        )}

        {/* Grounded Song Tuning Result */}
        {!isLoading && result && result.found && built && (
          <div className="space-y-4">
            {/* Song & Tuning Header Card */}
            <div className="rounded-2xl border border-emerald-400/30 bg-gradient-to-b from-[#172026] to-[#141720] p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold text-zinc-100">
                    {result.songTitle}
                  </h3>
                  <p className="truncate text-xs text-zinc-400">{result.artist}</p>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      result.grounded
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-200'
                    }`}
                  >
                    {result.grounded ? 'Web Verified' : 'AI Memory Only'}
                  </span>
                </div>
              </div>

              {!result.grounded && (
                <p className="mt-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-amber-200/90">
                  Not web-verified (Gemini Free Tier disables Google Search). For obscure tunings, add a free{' '}
                  <code className="text-amber-100">SERPER_API_KEY</code> or{' '}
                  <code className="text-amber-100">TAVILY_API_KEY</code> to <code className="text-amber-100">.env</code>, or enable Gemini Paid Tier.
                </p>
              )}

              {/* Badges: Tuning Name, Capo, Key, Custom A4 */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-200">
                  {built.selectedTuningName}
                </span>
                {built.selectedCapo > 0 && (
                  <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                    Capo Fret {built.selectedCapo}
                  </span>
                )}
                {result.key && (
                  <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                    Key: {result.key}
                  </span>
                )}
                {result.referencePitchHz !== DEFAULT_A4_HZ && (
                  <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono-num text-xs font-semibold text-amber-200">
                    A4 = {result.referencePitchHz} Hz
                  </span>
                )}
              </div>

              {result.notes && (
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">
                  {result.notes}
                </p>
              )}

              {built.selectedCapo > 0 && (
                <p className="mt-2 text-[11px] text-zinc-400">
                  Tune open strings to the pitches below first, then place your capo on fret{' '}
                  <strong className="text-zinc-200">{built.selectedCapo}</strong>.
                </p>
              )}

              {/* Studio vs Alternate Version Switcher */}
              {result.alternateTunings.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/8 pt-3">
                  <button
                    type="button"
                    onClick={() => handleSelectVersion(null)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      selectedAltIndex === null
                        ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Studio ({result.tuningName})
                  </button>
                  {result.alternateTunings.map((alt, idx) => (
                    <button
                      key={`${alt.label}-${idx}`}
                      type="button"
                      onClick={() => handleSelectVersion(idx)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                        selectedAltIndex === idx
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                          : 'border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {alt.label} ({alt.tuningName}
                      {alt.capo > 0 ? ` · Capo ${alt.capo}` : ''})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Interactive String Preview Grid */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold tracking-wider uppercase text-zinc-400">
                  Open Strings (Tap to Hear)
                </span>
                <span className="font-mono-num text-[11px] text-zinc-400">
                  A4 = {effectiveA4} Hz
                </span>
              </div>

              <div
                className={`grid gap-2 ${
                  built.tuning.strings.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
                }`}
              >
                {built.tuning.strings.map((str, idx) => {
                  const fmt = formatStringTarget(
                    str,
                    accidentalPref,
                    built.tuning.preferredAccidental,
                  );
                  const hz = midiToFrequency(str.midi, effectiveA4);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onPreviewMidi(str.midi, previewInstrument)}
                      className="flex flex-col items-center justify-center rounded-xl border border-white/10 bg-[#191d28] py-2.5 transition hover:border-amber-400/40 hover:bg-amber-500/10 active:scale-95"
                    >
                      <span className="text-[10px] font-medium text-zinc-500">
                        Str {str.stringNumber}
                      </span>
                      <span className="mt-0.5 flex items-center gap-1 text-base font-bold text-amber-200">
                        <Volume2 className="h-3 w-3 opacity-70" />
                        {fmt.fullDisplay}
                      </span>
                      <span className="font-mono-num text-[10px] text-zinc-400">
                        {hz.toFixed(1)} Hz
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Non-440 A4 Calibration Toggle */}
            {result.referencePitchHz !== DEFAULT_A4_HZ && (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                <span>
                  Also set tuner reference pitch to{' '}
                  <strong className="font-mono-num text-amber-300">
                    A4 = {result.referencePitchHz} Hz
                  </strong>
                </span>
                <input
                  type="checkbox"
                  checked={applyCustomA4}
                  onChange={(e) => setApplyCustomA4(e.target.checked)}
                  className="h-4 w-4 accent-amber-400"
                />
              </label>
            )}

            {/* Matching Built-in Preset */}
            {built.matchingPreset && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2.5">
                <div className="flex items-center gap-2 text-xs text-emerald-200">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span>
                    Matches built-in <strong>{built.matchingPreset.name}</strong> preset
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleUsePreset}
                  className="shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30"
                >
                  Use Preset
                </button>
              </div>
            )}

            {/* Save As input */}
            <div>
              <label
                htmlFor="gemini-imported-name"
                className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-zinc-400"
              >
                Save As
              </label>
              <input
                id="gemini-imported-name"
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                maxLength={64}
                className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#191d28] px-3.5 text-sm text-zinc-100 outline-none focus:border-amber-400/50"
              />
            </div>

            {/* Primary Save & Tune CTA */}
            <button
              type="button"
              onClick={handleConfirmImport}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-[0.99]"
            >
              <Check className="h-4.5 w-4.5 stroke-[2.75]" />
              Save Song &amp; Tune Now
            </button>

            {/* Grounded Web Sources */}
            {result.citations.length > 0 && (
              <div className="border-t border-white/8 pt-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
                  <Globe className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Grounded Sources</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.citations.map((c) => (
                    <a
                      key={c.url}
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-white/25 hover:text-white"
                    >
                      <span className="truncate max-w-[160px]">{c.title}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-70" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </SheetDialog>
  );
}
