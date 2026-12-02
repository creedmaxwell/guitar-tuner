import { Check, RotateCcw, Volume2 } from 'lucide-react';
import type {
  AccidentalPref,
  InstrumentId,
  TunerMode,
  TunerReading,
  Tuning,
} from '../types/tuner';
import { formatStringTarget } from '../core/music';

interface HeadstockViewProps {
  instrument: InstrumentId;
  tuning: Tuning;
  mode: TunerMode;
  accidentalPref: AccidentalPref;
  reading: TunerReading;
  manualStringIndex: number;
  playingStringIndex: number | null;
  tunedStrings: ReadonlySet<number>;
  allStringsTuned: boolean;
  onSelectString: (index: number) => void;
  onResetTuned: () => void;
}

interface PegButtonProps {
  index: number;
  stringNumber: number;
  noteLabel: string;
  octave: number;
  isActive: boolean;
  isTuned: boolean;
  isPlaying: boolean;
  isInTuneNow: boolean;
  onClick: () => void;
}

function PegButton({
  stringNumber,
  noteLabel,
  octave,
  isActive,
  isTuned,
  isPlaying,
  isInTuneNow,
  onClick,
}: PegButtonProps) {
  const ringClass = isInTuneNow
    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.45)] scale-105'
    : isActive
      ? 'border-amber-400 bg-amber-500/20 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.35)] scale-105'
      : isTuned
        ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
        : 'border-white/14 bg-[#191d27]/95 text-zinc-200 hover:border-white/30 hover:bg-[#232836]';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`String ${stringNumber}, ${noteLabel}${octave}${isTuned ? ', tuned' : ''}`}
      aria-pressed={isActive}
      className={`group relative flex h-12 w-12 items-center justify-center rounded-full border-2 transition-all duration-150 active:scale-95 ${ringClass}`}
    >
      <div className="flex items-baseline leading-none">
        <span className="text-[15px] font-bold tracking-tight">{noteLabel}</span>
        <span className="ml-[1px] font-mono-num text-[10px] font-semibold opacity-70">
          {octave}
        </span>
      </div>

      {/* Small physical string number badge */}
      <span className="pointer-events-none absolute -bottom-1.5 -left-1 flex h-4 w-4 items-center justify-center rounded-full border border-white/15 bg-[#0e1016] font-mono-num text-[9px] font-bold text-zinc-400">
        {stringNumber}
      </span>

      {/* Tuned checkmark badge */}
      {isTuned && (
        <span className="pointer-events-none absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-emerald-400 text-zinc-950 shadow-sm">
          <Check className="h-3 w-3 stroke-[3]" />
        </span>
      )}

      {/* Subtle audio wave indicator when reference tone is playing */}
      {isPlaying && (
        <span className="pointer-events-none absolute -top-1.5 -left-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-amber-400 text-zinc-950 animate-pulse">
          <Volume2 className="h-2.5 w-2.5" />
        </span>
      )}
    </button>
  );
}

/**
 * Interactive Fender Tune–inspired SVG headstock selector:
 * - Electric: authentic 6-in-line Strat/Tele headstock (strings 6→1 ascending up left side)
 * - Acoustic: authentic 3+3 headstock (left bottom→top: 6, 5, 4; right top→bottom: 3, 2, 1)
 * - Ukulele: authentic 2+2 headstock (left bottom→top: 4, 3; right top→bottom: 2, 1)
 */
export function HeadstockView({
  instrument,
  tuning,
  mode,
  accidentalPref,
  reading,
  manualStringIndex,
  playingStringIndex,
  tunedStrings,
  allStringsTuned,
  onSelectString,
  onResetTuned,
}: HeadstockViewProps) {
  const activeIndex =
    mode === 'manual' ? manualStringIndex : reading.activeStringIndex;

  const formattedStrings = tuning.strings.map((s) =>
    formatStringTarget(s, accidentalPref, tuning.preferredAccidental),
  );

  const isStringInTuneNow = (idx: number) =>
    reading.hasSignal && activeIndex === idx && reading.isWithinTolerance;

  const getStringStroke = (idx: number) => {
    if (isStringInTuneNow(idx)) return '#34d399';
    if (activeIndex === idx) return '#fbbf24';
    if (tunedStrings.has(idx)) return 'rgba(52, 211, 153, 0.5)';
    return 'rgba(228, 228, 231, 0.34)';
  };

  const renderPeg = (idx: number) => {
    const target = tuning.strings[idx];
    const fmt = formattedStrings[idx];
    if (!target || !fmt) return null;
    return (
      <PegButton
        key={`${tuning.id}-${idx}`}
        index={idx}
        stringNumber={target.stringNumber}
        noteLabel={fmt.display}
        octave={fmt.octave}
        isActive={activeIndex === idx}
        isTuned={tunedStrings.has(idx)}
        isPlaying={playingStringIndex === idx}
        isInTuneNow={isStringInTuneNow(idx)}
        onClick={() => onSelectString(idx)}
      />
    );
  };

  return (
    <section
      aria-label="Interactive instrument headstock"
      className="relative flex flex-1 flex-col items-center justify-center px-4 py-2"
    >
      {/* Tuned progress banner */}
      {allStringsTuned && (
        <div className="mb-2 flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
          <Check className="h-3.5 w-3.5 stroke-[3]" />
          <span>All strings in tune</span>
          <button
            type="button"
            onClick={onResetTuned}
            className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-400/30"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            Reset
          </button>
        </div>
      )}

      {/* ELECTRIC: 6-in-line Fender-style headstock */}
      {instrument === 'electric' && (
        <div className="relative flex w-full max-w-[330px] items-center justify-center">
          {/* 6 left-side pegs ordered top-to-bottom: String 1 (top, idx 5) down to String 6 (bottom, idx 0) */}
          <div className="z-10 mr-2 flex flex-col justify-between gap-2.5 py-4">
            {[5, 4, 3, 2, 1, 0].map((idx) => renderPeg(idx))}
          </div>

          <svg
            viewBox="0 0 210 380"
            className="h-[340px] w-[195px] shrink-0 drop-shadow-[0_14px_26px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="elecWood" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#2a2f3d" />
                <stop offset="55%" stopColor="#1b1f2a" />
                <stop offset="100%" stopColor="#12151d" />
              </linearGradient>
              <linearGradient id="neckWood" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1a1d26" />
                <stop offset="50%" stopColor="#232836" />
                <stop offset="100%" stopColor="#161922" />
              </linearGradient>
            </defs>

            {/* Neck & Fingerboard base */}
            <path d="M84 316 L156 316 L160 380 L80 380 Z" fill="url(#neckWood)" />
            {/* Frets */}
            <line x1="82" y1="346" x2="158" y2="346" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
            <line x1="81" y1="374" x2="159" y2="374" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

            {/* Classic 6-in-line Fender-inspired headstock silhouette */}
            <path
              d="M84 316 C78 294, 52 268, 44 236 L26 70 C24 38, 46 14, 78 14 C108 14, 130 34, 130 62 C130 82, 114 96, 118 118 C122 142, 152 178, 156 232 L156 316 Z"
              fill="url(#elecWood)"
              stroke="rgba(255,255,255,0.15)"
              strokeWidth="2"
            />

            {/* Subtle headstock brand inlay line */}
            <path
              d="M112 195 L136 276"
              stroke="rgba(245,158,11,0.22)"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Nut */}
            <rect x="83" y="311" width="74" height="7" rx="2" fill="#d4d4d8" opacity="0.85" />

            {/* 6 strings from nut slots straight up to each tuning post */}
            {[0, 1, 2, 3, 4, 5].map((idx) => {
              // idx 0 = String 6 (leftmost nut slot -> bottom post)
              // idx 5 = String 1 (rightmost nut slot -> top post)
              const nutX = 91 + idx * 11.6;
              const postX = 62 - idx * 4.2 + (idx >= 4 ? 12 : idx * 2);
              const postY = 278 - idx * 44;
              const thickness = 2.6 - idx * 0.28;
              const isHighlighted = activeIndex === idx;

              return (
                <g key={idx}>
                  {/* Tuner key stem sticking left */}
                  <rect
                    x={postX - 30}
                    y={postY - 4}
                    width="24"
                    height="8"
                    rx="3"
                    fill="#3f4659"
                    stroke="rgba(255,255,255,0.2)"
                    strokeWidth="1"
                  />
                  {/* String line from bottom of fingerboard through nut to post */}
                  <line
                    x1={nutX}
                    y1={380}
                    x2={nutX}
                    y2={314}
                    stroke={getStringStroke(idx)}
                    strokeWidth={thickness}
                  />
                  <line
                    x1={nutX}
                    y1={314}
                    x2={postX}
                    y2={postY}
                    stroke={getStringStroke(idx)}
                    strokeWidth={isHighlighted ? thickness + 0.7 : thickness}
                  />
                  {/* Metallic post */}
                  <circle
                    cx={postX}
                    cy={postY}
                    r={isHighlighted ? 9.5 : 8}
                    fill={
                      isStringInTuneNow(idx)
                        ? '#10b981'
                        : isHighlighted
                          ? '#f59e0b'
                          : tunedStrings.has(idx)
                            ? '#065f46'
                            : '#272c3a'
                    }
                    stroke={
                      isStringInTuneNow(idx)
                        ? '#a7f3d0'
                        : isHighlighted
                          ? '#fde68a'
                          : 'rgba(255,255,255,0.35)'
                    }
                    strokeWidth="2"
                  />
                  <circle cx={postX} cy={postY} r="2.5" fill="#0b0c0f" />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      {/* ACOUSTIC: 3+3 classic headstock */}
      {instrument === 'acoustic' && (
        <div className="relative flex w-full max-w-[360px] items-center justify-center gap-2">
          {/* Left column (top to bottom): D4 (idx 2), A5 (idx 1), E6 (idx 0) */}
          <div className="z-10 flex flex-col justify-between gap-7 py-6">
            {[2, 1, 0].map((idx) => renderPeg(idx))}
          </div>

          <svg
            viewBox="0 0 200 350"
            className="h-[325px] w-[186px] shrink-0 drop-shadow-[0_14px_26px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="acousWood" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#3c281e" />
                <stop offset="50%" stopColor="#261913" />
                <stop offset="100%" stopColor="#18100c" />
              </linearGradient>
              <linearGradient id="acousNeck" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#1c1410" />
                <stop offset="50%" stopColor="#2a1e18" />
                <stop offset="100%" stopColor="#17110d" />
              </linearGradient>
            </defs>

            {/* Fingerboard */}
            <path d="M62 284 L138 284 L142 350 L58 350 Z" fill="url(#acousNeck)" />
            <line x1="60" y1="316" x2="140" y2="316" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
            <line x1="59" y1="344" x2="141" y2="344" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

            {/* Tapered 3+3 Acoustic headstock silhouette */}
            <path
              d="M62 284 C54 252, 42 232, 36 196 L28 48 C28 32, 40 24, 58 26 C78 28, 88 20, 100 20 C112 20, 122 28, 142 26 C160 24, 172 32, 172 48 L164 196 C158 232, 146 252, 138 284 Z"
              fill="url(#acousWood)"
              stroke="rgba(251,191,36,0.2)"
              strokeWidth="2"
            />

            {/* Decorative brass center truss cover */}
            <path
              d="M91 278 L100 248 L109 278 Z"
              fill="#14100d"
              stroke="rgba(251,191,36,0.25)"
              strokeWidth="1"
            />

            {/* Bone Nut */}
            <rect x="61" y="279" width="78" height="7" rx="2" fill="#e7e2d5" opacity="0.9" />

            {/* 6 strings to 3+3 posts */}
            {[
              { idx: 0, postX: 54, postY: 214, side: 'left' as const },
              { idx: 1, postX: 50, postY: 142, side: 'left' as const },
              { idx: 2, postX: 46, postY: 70, side: 'left' as const },
              { idx: 3, postX: 154, postY: 70, side: 'right' as const },
              { idx: 4, postX: 150, postY: 142, side: 'right' as const },
              { idx: 5, postX: 146, postY: 214, side: 'right' as const },
            ].map(({ idx, postX, postY, side }) => {
              const nutX = 70 + idx * 12;
              const thickness = 2.6 - idx * 0.28;
              const isHighlighted = activeIndex === idx;
              return (
                <g key={idx}>
                  {/* Peg button stem */}
                  <rect
                    x={side === 'left' ? postX - 34 : postX + 10}
                    y={postY - 4}
                    width="24"
                    height="8"
                    rx="3"
                    fill="#785c3d"
                    stroke="rgba(253,230,138,0.25)"
                    strokeWidth="1"
                  />
                  {/* String */}
                  <line
                    x1={nutX}
                    y1={350}
                    x2={nutX}
                    y2={282}
                    stroke={getStringStroke(idx)}
                    strokeWidth={thickness}
                  />
                  <line
                    x1={nutX}
                    y1={282}
                    x2={postX}
                    y2={postY}
                    stroke={getStringStroke(idx)}
                    strokeWidth={isHighlighted ? thickness + 0.7 : thickness}
                  />
                  {/* Post */}
                  <circle
                    cx={postX}
                    cy={postY}
                    r={isHighlighted ? 9.5 : 8}
                    fill={
                      isStringInTuneNow(idx)
                        ? '#10b981'
                        : isHighlighted
                          ? '#f59e0b'
                          : tunedStrings.has(idx)
                            ? '#065f46'
                            : '#2b2019'
                    }
                    stroke={
                      isStringInTuneNow(idx)
                        ? '#a7f3d0'
                        : isHighlighted
                          ? '#fde68a'
                          : 'rgba(253,230,138,0.4)'
                    }
                    strokeWidth="2"
                  />
                  <circle cx={postX} cy={postY} r="2.5" fill="#120d0a" />
                </g>
              );
            })}
          </svg>

          {/* Right column (top to bottom): G3 (idx 3), B2 (idx 4), E1 (idx 5) */}
          <div className="z-10 flex flex-col justify-between gap-7 py-6">
            {[3, 4, 5].map((idx) => renderPeg(idx))}
          </div>
        </div>
      )}

      {/* UKULELE: 2+2 warm compact headstock */}
      {instrument === 'ukulele' && (
        <div className="relative flex w-full max-w-[340px] items-center justify-center gap-3">
          {/* Left column (top to bottom): String 3 C4 (idx 1), String 4 G4 (idx 0) */}
          <div className="z-10 flex flex-col justify-between gap-14 py-8">
            {[1, 0].map((idx) => renderPeg(idx))}
          </div>

          <svg
            viewBox="0 0 180 320"
            className="h-[300px] w-[170px] shrink-0 drop-shadow-[0_14px_26px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="ukeWood" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#4f3322" />
                <stop offset="55%" stopColor="#322015" />
                <stop offset="100%" stopColor="#1e130c" />
              </linearGradient>
              <linearGradient id="ukeNeck" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#20150e" />
                <stop offset="50%" stopColor="#302016" />
                <stop offset="100%" stopColor="#1a110b" />
              </linearGradient>
            </defs>

            {/* Fingerboard */}
            <path d="M58 256 L122 256 L126 320 L54 320 Z" fill="url(#ukeNeck)" />
            <line x1="56" y1="288" x2="124" y2="288" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
            <line x1="55" y1="314" x2="125" y2="314" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

            {/* Compact 2+2 Ukulele headstock silhouette */}
            <path
              d="M58 256 C52 226, 40 206, 36 164 L32 56 C32 34, 52 22, 90 22 C128 22, 148 34, 148 56 L144 164 C140 206, 128 226, 122 256 Z"
              fill="url(#ukeWood)"
              stroke="rgba(251,191,36,0.24)"
              strokeWidth="2"
            />

            {/* Subtle crown motif */}
            <circle cx="90" cy="52" r="4" fill="rgba(253,230,138,0.28)" />

            {/* Nut */}
            <rect x="57" y="251" width="66" height="7" rx="2" fill="#f1ece1" opacity="0.9" />

            {/* 4 nylon strings to 2+2 posts */}
            {[
              { idx: 0, postX: 54, postY: 184, side: 'left' as const },
              { idx: 1, postX: 50, postY: 98, side: 'left' as const },
              { idx: 2, postX: 130, postY: 98, side: 'right' as const },
              { idx: 3, postX: 126, postY: 184, side: 'right' as const },
            ].map(({ idx, postX, postY, side }) => {
              const nutX = 67 + idx * 15.3;
              const thickness = 1.9;
              const isHighlighted = activeIndex === idx;
              return (
                <g key={idx}>
                  <rect
                    x={side === 'left' ? postX - 32 : postX + 8}
                    y={postY - 4}
                    width="24"
                    height="8"
                    rx="3"
                    fill="#9c7b53"
                    stroke="rgba(253,230,138,0.28)"
                    strokeWidth="1"
                  />
                  <line
                    x1={nutX}
                    y1={320}
                    x2={nutX}
                    y2={254}
                    stroke={getStringStroke(idx)}
                    strokeWidth={thickness}
                  />
                  <line
                    x1={nutX}
                    y1={254}
                    x2={postX}
                    y2={postY}
                    stroke={getStringStroke(idx)}
                    strokeWidth={isHighlighted ? thickness + 0.7 : thickness}
                  />
                  <circle
                    cx={postX}
                    cy={postY}
                    r={isHighlighted ? 9.5 : 8}
                    fill={
                      isStringInTuneNow(idx)
                        ? '#10b981'
                        : isHighlighted
                          ? '#f59e0b'
                          : tunedStrings.has(idx)
                            ? '#065f46'
                            : '#352216'
                    }
                    stroke={
                      isStringInTuneNow(idx)
                        ? '#a7f3d0'
                        : isHighlighted
                          ? '#fde68a'
                          : 'rgba(253,230,138,0.45)'
                    }
                    strokeWidth="2"
                  />
                  <circle cx={postX} cy={postY} r="2.5" fill="#18100a" />
                </g>
              );
            })}
          </svg>

          {/* Right column (top to bottom): String 2 E4 (idx 2), String 1 A4 (idx 3) */}
          <div className="z-10 flex flex-col justify-between gap-14 py-8">
            {[2, 3].map((idx) => renderPeg(idx))}
          </div>
        </div>
      )}

      {/* Helpful mode hint under headstock */}
      <p className="mt-1 text-center text-[11px] text-zinc-500">
        {mode === 'manual'
          ? 'Tap any peg to play its reference pitch & lock meter'
          : 'Pluck any string to auto-detect, or tap a peg for Manual pitch'}
      </p>
    </section>
  );
}
