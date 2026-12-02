import type { AccidentalPref, TunerReading } from '../types/tuner';
import { formatMidiNote, resolveSpelling } from '../core/music';

interface ChromaticViewProps {
  reading: TunerReading;
  accidentalPref: AccidentalPref;
  a4Hz: number;
}

const CHROMATIC_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export function ChromaticView({ reading, accidentalPref, a4Hz }: ChromaticViewProps) {
  const spelling = resolveSpelling(accidentalPref, 'sharp');
  const activeNote = reading.hasSignal ? reading.noteName : null;

  return (
    <section
      aria-label="Chromatic note matrix"
      className="flex flex-1 flex-col items-center justify-center px-5 py-4"
    >
      <div className="w-full rounded-2xl border border-white/8 bg-[#13161f]/90 p-4 shadow-inner">
        <div className="mb-3 flex items-center justify-between text-xs text-zinc-400">
          <span className="font-semibold tracking-wider uppercase text-zinc-300">
            Chromatic Scale
          </span>
          <span className="font-mono-num text-[11px] text-zinc-400">
            Ref A4 = {a4Hz} Hz
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2.5">
          {CHROMATIC_INDICES.map((pc) => {
            const label = formatMidiNote(60 + pc, spelling).display;
            const isActive = activeNote === label;
            const isInTune = isActive && reading.isWithinTolerance;

            return (
              <div
                key={pc}
                className={`flex h-14 flex-col items-center justify-center rounded-xl border font-bold transition-all duration-150 ${
                  isInTune
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300 shadow-[0_0_16px_rgba(52,211,153,0.3)] scale-[1.03]'
                    : isActive
                      ? 'border-amber-400/70 bg-amber-500/15 text-amber-200 scale-[1.02]'
                      : 'border-white/7 bg-[#1a1e29]/80 text-zinc-400'
                }`}
              >
                <span className="text-lg leading-none">{label}</span>
                {isActive && reading.octave !== null && (
                  <span className="mt-0.5 font-mono-num text-[10px] opacity-80">
                    Oct {reading.octave}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <p className="mt-4 text-center text-xs text-zinc-500">
          Detects all 12 notes freely across every octave — ideal for capos, fret intonation, and alternate voicings.
        </p>
      </div>
    </section>
  );
}
