import type { TunerMode } from '../types/tuner';

interface ModeTabsProps {
  mode: TunerMode;
  onChangeMode: (mode: TunerMode) => void;
}

const MODES: { id: TunerMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'manual', label: 'Manual' },
  { id: 'chromatic', label: 'Chromatic' },
];

export function ModeTabs({ mode, onChangeMode }: ModeTabsProps) {
  return (
    <div className="px-4 py-1">
      <div
        role="tablist"
        aria-label="Tuning mode"
        className="grid grid-cols-3 rounded-xl border border-white/8 bg-[#12151c] p-1"
      >
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangeMode(m.id)}
              className={`min-h-[36px] rounded-lg text-xs font-semibold tracking-wider uppercase transition-all ${
                active
                  ? 'bg-[#222736] text-amber-300 shadow-sm ring-1 ring-amber-400/25'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
