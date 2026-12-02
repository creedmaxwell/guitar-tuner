import { Check, ChevronDown, ChevronUp, Mic, Volume2 } from 'lucide-react';
import type { TunerMode, TunerReading } from '../types/tuner';
import type { MicStatus } from '../audio/audioEngine';
import { formatCents, formatFrequency } from '../core/music';

interface TuningMeterProps {
  reading: TunerReading;
  mode: TunerMode;
  micStatus: MicStatus;
  micError: string | null;
  isSuppressedForTone: boolean;
  onStartMic: () => void;
}

const TICKS = Array.from({ length: 21 }, (_, idx) => -50 + idx * 5);

export function TuningMeter({
  reading,
  mode,
  micStatus,
  micError,
  isSuppressedForTone,
  onStartMic,
}: TuningMeterProps) {
  const isMicActive = micStatus === 'active';
  const hasLivePitch = isMicActive && reading.hasSignal && !isSuppressedForTone;
  const absCents = Math.abs(reading.cents);

  // Color state driven by pitch proximity
  const toneState: 'idle' | 'in-tune' | 'close' | 'far' = !hasLivePitch
    ? 'idle'
    : reading.isWithinTolerance
      ? 'in-tune'
      : absCents <= 15
        ? 'close'
        : 'far';

  const noteColorClass =
    toneState === 'in-tune'
      ? 'text-emerald-400 drop-shadow-[0_0_24px_rgba(52,211,153,0.45)]'
      : toneState === 'close'
        ? 'text-amber-300 drop-shadow-[0_0_18px_rgba(251,191,36,0.28)]'
        : toneState === 'far'
          ? 'text-rose-400'
          : 'text-zinc-300';

  const needleColorClass =
    toneState === 'in-tune'
      ? 'bg-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.95)]'
      : toneState === 'close'
        ? 'bg-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.75)]'
        : toneState === 'far'
          ? 'bg-rose-500 shadow-[0_0_14px_rgba(244,63,94,0.75)]'
          : 'bg-zinc-600';

  const trailColorClass =
    toneState === 'in-tune'
      ? 'bg-emerald-400/35'
      : toneState === 'close'
        ? 'bg-amber-400/25'
        : 'bg-rose-500/25';

  // Position on [-50..+50] mapped cleanly onto [4%..96%]
  const needlePercent = hasLivePitch ? 50 + (reading.clampedCents / 50) * 46 : 50;
  const trailLeft = Math.min(50, needlePercent);
  const trailWidth = Math.abs(needlePercent - 50);

  return (
    <section
      aria-label="Tuning meter"
      className="mx-4 mt-2 rounded-2xl border border-white/10 bg-gradient-to-b from-[#161923] to-[#11131a] px-4 pt-3.5 pb-4 shadow-[0_12px_36px_rgba(0,0,0,0.45)]"
    >
      {/* Top status / guidance row */}
      <div className="mb-2 flex min-h-[28px] items-center justify-between gap-2">
        <span className="font-mono-num text-[11px] font-medium text-zinc-400">
          {hasLivePitch ? formatFrequency(reading.detectedHz) : isMicActive ? 'Listening…' : 'Mic paused'}
        </span>

        {/* Center guidance / status pill */}
        <div aria-live="polite" className="flex items-center justify-center">
          {isSuppressedForTone ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              <Volume2 className="h-3 w-3 animate-pulse" />
              Reference Tone
            </span>
          ) : !isMicActive ? (
            <button
              type="button"
              onClick={onStartMic}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 active:scale-95"
            >
              <Mic className="h-3.5 w-3.5" />
              {micStatus === 'requesting'
                ? 'Starting Mic…'
                : micStatus === 'interrupted'
                  ? 'Tap to Resume Mic'
                  : 'Enable Microphone'}
            </button>
          ) : !hasLivePitch ? (
            <span className="text-[11px] font-medium tracking-wide text-zinc-400">
              {mode === 'manual'
                ? 'Pluck selected string'
                : mode === 'chromatic'
                  ? 'Pluck any note'
                  : 'Pluck a string'}
            </span>
          ) : reading.isLockedIn ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-3 py-0.5 text-xs font-bold tracking-wide text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.28)]">
              <Check className="h-3.5 w-3.5 stroke-[3]" />
              IN TUNE
            </span>
          ) : reading.isWithinTolerance ? (
            <span className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-0.5 text-xs font-semibold text-emerald-300">
              <span
                className="absolute inset-y-0 left-0 bg-emerald-400/25 transition-all duration-75"
                style={{ width: `${Math.round(reading.lockProgress * 100)}%` }}
              />
              <span className="relative">Hold steady…</span>
            </span>
          ) : reading.direction === 'flat' ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
              <ChevronUp className="h-3.5 w-3.5" />
              Tune Up
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
              <ChevronDown className="h-3.5 w-3.5" />
              Tune Down
            </span>
          )}
        </div>

        <span className="font-mono-num text-right text-[11px] font-medium text-zinc-400">
          {reading.targetHz ? `Target ${reading.targetHz.toFixed(1)}` : '—'}
        </span>
      </div>

      {/* Mic error / interrupted callout */}
      {micError && !isMicActive && (
        <div
          role="alert"
          className={`mb-2.5 rounded-xl border px-3 py-2 text-center text-xs ${
            micStatus === 'interrupted'
              ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {micError}
        </div>
      )}

      {/* Big Note + Octave + Cents Center Readout */}
      <div className="my-1 flex items-baseline justify-center gap-3">
        <div className="w-16 text-right font-mono-num text-xs font-semibold text-zinc-500">
          {hasLivePitch && reading.cents < -3 ? formatCents(reading.cents) : '♭'}
        </div>

        <div className={`flex items-baseline justify-center transition-colors duration-150 ${noteColorClass}`}>
          <span className="text-[3.5rem] leading-none font-bold tracking-tight">
            {reading.noteName}
          </span>
          {reading.octave !== null && (
            <span className="ml-0.5 font-mono-num text-xl font-semibold opacity-75">
              {reading.octave}
            </span>
          )}
        </div>

        <div className="w-16 text-left font-mono-num text-xs font-semibold text-zinc-500">
          {hasLivePitch && reading.cents > 3
            ? formatCents(reading.cents)
            : hasLivePitch && reading.isWithinTolerance
              ? formatCents(reading.cents)
              : '♯'}
        </div>
      </div>

      {/* Horizontal Precision Cent Ruler (-50¢ .. +50¢) */}
      <div className="relative mt-3 pt-1 pb-2">
        {/* Sweet-spot ±3¢ center band */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-2 left-1/2 -translate-x-1/2 w-[5.6%] rounded-sm transition-colors duration-150 ${
            toneState === 'in-tune' ? 'bg-emerald-400/25' : 'bg-emerald-500/10'
          }`}
        />

        {/* Directional fill trail from center to needle */}
        {hasLivePitch && trailWidth > 0.5 && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute top-3.5 h-3 rounded-sm ${trailColorClass}`}
            style={{
              left: `${trailLeft}%`,
              width: `${trailWidth}%`,
            }}
          />
        )}

        {/* Ruler rail + ticks */}
        <div className="relative flex h-8 items-center justify-between px-[4%]">
          {TICKS.map((tick) => {
            const isCenter = tick === 0;
            const isMajor = tick % 25 === 0;
            return (
              <div key={tick} className="relative flex flex-col items-center">
                <div
                  className={`rounded-full ${
                    isCenter
                      ? toneState === 'in-tune'
                        ? 'h-7 w-[2.5px] bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]'
                        : 'h-7 w-[2px] bg-emerald-400/70'
                      : isMajor
                        ? 'h-4.5 w-[1.5px] bg-zinc-400/60'
                        : 'h-2.5 w-px bg-zinc-600/70'
                  }`}
                />
              </div>
            );
          })}
        </div>

        {/* Sliding glowing needle */}
        <div
          aria-hidden="true"
          className={`meter-needle pointer-events-none absolute top-0.5 h-9 w-[5px] -translate-x-1/2 rounded-full ${needleColorClass} ${
            hasLivePitch ? 'opacity-100' : 'opacity-35'
          }`}
          style={{ left: `${needlePercent}%` }}
        />

        {/* Numeric ruler scale */}
        <div className="mt-1 flex items-center justify-between px-[2.5%] font-mono-num text-[10px] text-zinc-500">
          <span>-50</span>
          <span>-25</span>
          <span className={toneState === 'in-tune' ? 'font-bold text-emerald-400' : 'text-zinc-300'}>
            0¢
          </span>
          <span>+25</span>
          <span>+50</span>
        </div>
      </div>

      {/* Subtle input level bar at bottom of meter card */}
      <div className="mt-1 flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/6">
          <div
            className={`h-full rounded-full transition-all duration-75 ${
              toneState === 'in-tune' ? 'bg-emerald-400' : 'bg-amber-400/70'
            }`}
            style={{ width: `${Math.round(reading.inputLevel * 100)}%` }}
          />
        </div>
      </div>
    </section>
  );
}
