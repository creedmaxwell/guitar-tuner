import { ChevronDown, Music2, Repeat, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { AccidentalPref, TunerMode, Tuning } from '../types/tuner';
import { formatTuningSequence } from '../core/music';

interface BottomDockProps {
  tuning: Tuning;
  mode: TunerMode;
  a4Hz: number;
  accidentalPref: AccidentalPref;
  isManualLooping: boolean;
  tunedCount: number;
  onOpenLibrary: () => void;
  onOpenSongImport: () => void;
  onOpenPitchSettings: () => void;
  onToggleLoop: () => void;
  onResetTuned: () => void;
}

export function BottomDock({
  tuning,
  mode,
  a4Hz,
  accidentalPref,
  isManualLooping,
  tunedCount,
  onOpenLibrary,
  onOpenSongImport,
  onOpenPitchSettings,
  onToggleLoop,
  onResetTuned,
}: BottomDockProps) {
  const sequence = formatTuningSequence(tuning, accidentalPref, false);

  return (
    <footer className="border-t border-white/8 bg-[#101218]/95 px-4 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur-md">
      <div className="flex items-center gap-2">
        {/* Tuning selector button */}
        <button
          type="button"
          onClick={onOpenLibrary}
          disabled={mode === 'chromatic'}
          className={`flex min-h-[50px] min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 text-left transition ${
            mode === 'chromatic'
              ? 'cursor-default border-white/6 bg-[#141720]/60 opacity-60'
              : 'border-white/10 bg-[#171b24] hover:border-white/20 hover:bg-[#1e2330] active:scale-[0.99]'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-zinc-100">
                {mode === 'chromatic' ? 'Chromatic (Free)' : tuning.name}
              </span>
              {tuning.capo && mode !== 'chromatic' && (
                <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  Capo {tuning.capo}
                </span>
              )}
            </div>
            <div className="truncate font-mono-num text-[11px] tracking-wide text-zinc-400">
              {mode === 'chromatic' ? 'All 12 chromatic pitches' : sequence}
            </div>
          </div>
          {mode !== 'chromatic' && (
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
        </button>

        {/* Song Tuning Import shortcut */}
        <button
          type="button"
          onClick={onOpenSongImport}
          aria-label="Import song tuning from Ultimate Guitar"
          className="flex min-h-[50px] w-[52px] shrink-0 flex-col items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300 transition hover:border-emerald-400/45 hover:bg-emerald-500/20 active:scale-95"
        >
          <Music2 className="h-4 w-4" />
          <span className="mt-0.5 text-[9px] font-semibold uppercase">Songs</span>
        </button>

        {/* Reference pitch badge (opens settings) */}
        <button
          type="button"
          onClick={onOpenPitchSettings}
          aria-label={`Reference pitch A4 equals ${a4Hz} hertz. Tap to adjust.`}
          className={`flex min-h-[50px] shrink-0 flex-col items-center justify-center rounded-2xl border px-3 transition active:scale-95 ${
            a4Hz !== 440
              ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
              : 'border-white/10 bg-[#171b24] text-zinc-300 hover:border-white/20 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-1 text-[10px] font-semibold tracking-wider uppercase opacity-75">
            <SlidersHorizontal className="h-2.5 w-2.5" />
            A4
          </span>
          <span className="font-mono-num text-xs font-bold">{a4Hz}Hz</span>
        </button>

        {/* Contextual action: Manual Loop OR Auto Reset checkmarks */}
        {mode === 'manual' ? (
          <button
            type="button"
            onClick={onToggleLoop}
            aria-label={isManualLooping ? 'Stop reference tone loop' : 'Loop reference tone'}
            aria-pressed={isManualLooping}
            className={`flex min-h-[50px] w-[52px] shrink-0 flex-col items-center justify-center rounded-2xl border transition active:scale-95 ${
              isManualLooping
                ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.22)]'
                : 'border-white/10 bg-[#171b24] text-zinc-300 hover:border-white/20 hover:text-white'
            }`}
          >
            <Repeat className={`h-4 w-4 ${isManualLooping ? 'animate-spin [animation-duration:4s]' : ''}`} />
            <span className="mt-0.5 text-[9px] font-semibold uppercase">Loop</span>
          </button>
        ) : mode === 'auto' && tunedCount > 0 ? (
          <button
            type="button"
            onClick={onResetTuned}
            aria-label="Reset tuned string checkmarks"
            className="flex min-h-[50px] w-[52px] shrink-0 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#171b24] text-zinc-300 transition hover:border-white/20 hover:text-white active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="mt-0.5 text-[9px] font-semibold uppercase">Reset</span>
          </button>
        ) : null}
      </div>
    </footer>
  );
}
