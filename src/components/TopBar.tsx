import { Mic, MicOff, Settings } from 'lucide-react';
import type { InstrumentId } from '../types/tuner';
import { INSTRUMENT_LIST } from '../core/presets';
import type { MicStatus } from '../audio/audioEngine';

interface TopBarProps {
  instrument: InstrumentId;
  micStatus: MicStatus;
  onSelectInstrument: (id: InstrumentId) => void;
  onToggleMic: () => void;
  onOpenSettings: () => void;
}

export function TopBar({
  instrument,
  micStatus,
  onSelectInstrument,
  onToggleMic,
  onOpenSettings,
}: TopBarProps) {
  const isMicActive = micStatus === 'active';

  return (
    <header className="flex items-center justify-between gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
      {/* Instrument selector pill */}
      <div
        role="radiogroup"
        aria-label="Instrument"
        className="flex flex-1 items-center rounded-full border border-white/10 bg-[#14171f]/90 p-1 shadow-inner"
      >
        {INSTRUMENT_LIST.map((inst) => {
          const active = inst.id === instrument;
          return (
            <button
              key={inst.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectInstrument(inst.id)}
              className={`min-h-[36px] flex-1 rounded-full px-2.5 text-xs font-semibold tracking-wide transition-all duration-150 ${
                active
                  ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {inst.shortName}
            </button>
          );
        })}
      </div>

      {/* Quick Mic toggle */}
      <button
        type="button"
        onClick={onToggleMic}
        aria-label={isMicActive ? 'Mute microphone' : 'Enable microphone'}
        aria-pressed={isMicActive}
        title={isMicActive ? 'Microphone active — tap to pause' : 'Tap to start microphone'}
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-all ${
          isMicActive
            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
            : 'border-white/10 bg-[#14171f] text-zinc-400 hover:border-white/20 hover:text-zinc-100'
        }`}
      >
        {isMicActive ? <Mic className="h-4.5 w-4.5" /> : <MicOff className="h-4.5 w-4.5" />}
        {isMicActive && (
          <span className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
        )}
      </button>

      {/* Settings button */}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open tuner settings"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#14171f] text-zinc-300 transition-colors hover:border-white/20 hover:bg-[#1c202b] hover:text-white"
      >
        <Settings className="h-4.5 w-4.5" />
      </button>
    </header>
  );
}
