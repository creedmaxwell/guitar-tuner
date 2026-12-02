import { useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AccidentalPref,
  AppSettings,
  SensitivityPreset,
} from '../types/tuner';
import type { MicStatus } from '../audio/audioEngine';
import {
  A4_QUICK_PRESETS,
  clampA4Hz,
  DEFAULT_A4_HZ,
  MAX_A4_HZ,
  MIN_A4_HZ,
} from '../core/music';
import { checkGeminiTuningHealth } from '../services/geminiSongApi';
import { SheetDialog } from './SheetDialog';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  micStatus: MicStatus;
  inputLevel: number;
  customTuningCount: number;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onToggleMic: () => void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => { ok: boolean; message: string };
}

const NOTATION_OPTIONS: { id: AccidentalPref; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'sharp', label: 'Sharps (♯)' },
  { id: 'flat', label: 'Flats (♭)' },
];

const SENSITIVITY_OPTIONS: {
  id: SensitivityPreset;
  label: string;
  desc: string;
}[] = [
  { id: 'quiet', label: 'Quiet', desc: 'Unplugged electric / quiet room' },
  { id: 'normal', label: 'Normal', desc: 'Everyday home playing' },
  { id: 'noisy', label: 'Noisy Room', desc: 'Blocks fans & ambient chatter' },
];

export function SettingsModal({
  open,
  settings,
  micStatus,
  inputLevel,
  customTuningCount,
  onClose,
  onUpdateSettings,
  onToggleMic,
  onExportBackup,
  onImportBackup,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupNotice, setBackupNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiTestStatus, setApiTestStatus] = useState<{
    state: 'idle' | 'testing' | 'ok' | 'error';
    text?: string;
  }>({ state: 'idle' });

  const handleTestApi = async () => {
    setApiTestStatus({ state: 'testing' });
    const res = await checkGeminiTuningHealth(settings.geminiApiKey);
    if (res.configured) {
      const sourceLabel = res.serverKeyConfigured
        ? 'server .env.local key'
        : res.mode === 'browser-direct'
          ? 'personal key (direct browser)'
          : 'personal key via local server';
      setApiTestStatus({
        state: 'ok',
        text: `Ready · ${res.model} (${sourceLabel})`,
      });
    } else {
      setApiTestStatus({
        state: 'error',
        text: 'No Gemini API key detected yet. Add GEMINI_API_KEY to .env.local or paste one below.',
      });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = onImportBackup(text);
      setBackupNotice({
        kind: result.ok ? 'success' : 'error',
        text: result.message,
      });
    } catch {
      setBackupNotice({
        kind: 'error',
        text: 'Could not read the selected file.',
      });
    }
  };

  return (
    <SheetDialog
      open={open}
      title="Tuner Settings"
      subtitle="Calibration, notation, mic sensitivity & backup"
      onClose={() => {
        setBackupNotice(null);
        onClose();
      }}
    >
      <div className="space-y-5">
        {/* Reference Pitch A4 */}
        <section className="rounded-2xl border border-white/8 bg-[#171b24] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-zinc-100">Reference Pitch (A4)</h3>
              <p className="text-xs text-zinc-400">Concert pitch calibration (415–465 Hz)</p>
            </div>
            {settings.a4Hz !== DEFAULT_A4_HZ && (
              <button
                type="button"
                onClick={() => onUpdateSettings({ a4Hz: DEFAULT_A4_HZ })}
                className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" />
                440 Hz
              </button>
            )}
          </div>

          <div className="mb-3 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={settings.a4Hz <= MIN_A4_HZ}
              onClick={() => onUpdateSettings({ a4Hz: clampA4Hz(settings.a4Hz - 1) })}
              aria-label="Decrease A4 reference pitch by 1 Hz"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#11141c] text-zinc-200 transition hover:border-white/25 active:scale-95 disabled:opacity-35"
            >
              <Minus className="h-4.5 w-4.5" />
            </button>

            <div className="text-center">
              <div className="font-mono-num text-2xl font-bold text-amber-300">
                {settings.a4Hz} <span className="text-sm font-semibold text-zinc-400">Hz</span>
              </div>
            </div>

            <button
              type="button"
              disabled={settings.a4Hz >= MAX_A4_HZ}
              onClick={() => onUpdateSettings({ a4Hz: clampA4Hz(settings.a4Hz + 1) })}
              aria-label="Increase A4 reference pitch by 1 Hz"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#11141c] text-zinc-200 transition hover:border-white/25 active:scale-95 disabled:opacity-35"
            >
              <Plus className="h-4.5 w-4.5" />
            </button>
          </div>

          <input
            type="range"
            min={MIN_A4_HZ}
            max={MAX_A4_HZ}
            step={1}
            value={settings.a4Hz}
            aria-label="A4 Reference Pitch in Hertz"
            onChange={(e) => onUpdateSettings({ a4Hz: clampA4Hz(Number(e.target.value)) })}
            className="stage-slider w-full"
          />

          <div className="mt-3 grid grid-cols-4 gap-2">
            {A4_QUICK_PRESETS.map((hz) => {
              const active = settings.a4Hz === hz;
              return (
                <button
                  key={hz}
                  type="button"
                  onClick={() => onUpdateSettings({ a4Hz: hz })}
                  className={`min-h-[36px] rounded-xl border font-mono-num text-xs font-semibold transition ${
                    active
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-white/8 bg-[#11141c] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {hz} Hz
                </button>
              );
            })}
          </div>
        </section>

        {/* Note Notation */}
        <section className="rounded-2xl border border-white/8 bg-[#171b24] p-4">
          <h3 className="text-sm font-bold text-zinc-100">Accidental Notation</h3>
          <p className="mt-0.5 mb-3 text-xs text-zinc-400">
            Auto uses each tuning&apos;s musical convention (e.g. E♭ Standard uses flats, Drop C♯ uses sharps).
          </p>
          <div className="grid grid-cols-3 gap-2">
            {NOTATION_OPTIONS.map((opt) => {
              const active = settings.accidentalPref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ accidentalPref: opt.id })}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                    active
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-white/8 bg-[#11141c] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* In-Tune Chime */}
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#171b24] p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
              {settings.inTuneChime ? (
                <Volume2 className="h-5 w-5" />
              ) : (
                <VolumeX className="h-5 w-5 text-zinc-400" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-100">In-Tune Lock Chime</h3>
              <p className="text-xs text-zinc-400">Play a soft chime when steady within ±3¢</p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.inTuneChime}
            aria-label="Toggle in-tune lock chime"
            onClick={() => onUpdateSettings({ inTuneChime: !settings.inTuneChime })}
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.inTuneChime ? 'bg-emerald-500' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`block h-5.5 w-5.5 rounded-full bg-white shadow transition-transform ${
                settings.inTuneChime ? 'translate-x-[23px]' : 'translate-x-[3px]'
              }`}
            />
          </button>
        </section>

        {/* Mic Sensitivity & Input Level */}
        <section className="rounded-2xl border border-white/8 bg-[#171b24] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-100">Mic Sensitivity &amp; Gate</h3>
              <p className="text-xs text-zinc-400">Adjust noise gate for your environment</p>
            </div>
            <button
              type="button"
              onClick={onToggleMic}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                micStatus === 'active'
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/10 bg-[#11141c] text-zinc-300 hover:text-white'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              {micStatus === 'active' ? 'Live' : 'Test Mic'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {SENSITIVITY_OPTIONS.map((opt) => {
              const active = settings.sensitivity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ sensitivity: opt.id })}
                  className={`flex min-h-[58px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition ${
                    active
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-white/8 bg-[#11141c] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span className="text-xs font-bold">{opt.label}</span>
                  <span className="mt-0.5 text-[10px] leading-tight opacity-75">{opt.desc}</span>
                </button>
              );
            })}
          </div>

          {/* Live input level meter */}
          <div className="mt-3.5">
            <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
              <span>Live Input Level</span>
              <span className="font-mono-num">
                {micStatus === 'active' ? `${Math.round(inputLevel * 100)}%` : 'Mic off'}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#11141c]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-400 transition-all duration-75"
                style={{ width: `${Math.round(inputLevel * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] leading-snug text-zinc-500">
              iPhone tip: swipe down Control Center while tuning and ensure <strong className="text-zinc-300">Mic Mode</strong> is set to <strong className="text-zinc-300">Standard</strong> (Voice Isolation filters out ringing guitar strings).
            </p>
          </div>
        </section>

        {/* Gemini API Song Lookup Config */}
        <section className="rounded-2xl border border-white/8 bg-[#171b24] p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-zinc-100">Gemini Song Lookup</h3>
            </div>
            <button
              type="button"
              onClick={() => void handleTestApi()}
              disabled={apiTestStatus.state === 'testing'}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-white/10 bg-[#11141c] px-2.5 text-[11px] font-semibold text-zinc-300 hover:border-white/25 hover:text-white disabled:opacity-50"
            >
              {apiTestStatus.state === 'testing' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                'Check'
              )}
            </button>
          </div>
          <p className="mb-2.5 text-xs text-zinc-400">
            Recommended: set <code className="text-zinc-300">GEMINI_API_KEY</code> in{' '}
            <code className="text-zinc-300">.env.local</code> on your PC. Or paste a personal key below (stored only on this device, excluded from JSON exports).
          </p>
          <div className="flex items-center gap-2">
            <input
              type={showApiKey ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              value={settings.geminiApiKey}
              onChange={(e) => {
                onUpdateSettings({ geminiApiKey: e.target.value });
                setApiTestStatus({ state: 'idle' });
              }}
              placeholder="Optional personal Gemini API key (AIza…)"
              className="min-h-[40px] flex-1 rounded-xl border border-white/10 bg-[#11141c] px-3 font-mono-num text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
            />
            <button
              type="button"
              onClick={() => setShowApiKey((v) => !v)}
              aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#11141c] text-zinc-400 hover:text-white"
            >
              {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-amber-300/90 hover:text-amber-200"
            >
              Get a free Gemini API key
              <ExternalLink className="h-3 w-3" />
            </a>
            {settings.geminiApiKey && (
              <button
                type="button"
                onClick={() => {
                  onUpdateSettings({ geminiApiKey: '' });
                  setApiTestStatus({ state: 'idle' });
                }}
                className="text-zinc-400 hover:text-rose-300"
              >
                Clear key
              </button>
            )}
          </div>
          {apiTestStatus.text && (
            <p
              className={`mt-2 rounded-xl px-3 py-1.5 text-xs font-medium ${
                apiTestStatus.state === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {apiTestStatus.text}
            </p>
          )}
        </section>

        {/* JSON Export / Import Backup */}
        <section className="rounded-2xl border border-white/8 bg-[#171b24] p-4">
          <h3 className="text-sm font-bold text-zinc-100">Backup &amp; Restore</h3>
          <p className="mt-0.5 mb-3 text-xs text-zinc-400">
            Save or restore your settings, favorites, and {customTuningCount} custom{' '}
            {customTuningCount === 1 ? 'tuning' : 'tunings'} as a portable JSON file.
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                onExportBackup();
                setBackupNotice({ kind: 'success', text: 'Backup JSON downloaded.' });
              }}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#11141c] text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white active:scale-95"
            >
              <Download className="h-4 w-4 text-amber-300" />
              Export JSON
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#11141c] text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white active:scale-95"
            >
              <Upload className="h-4 w-4 text-emerald-300" />
              Import JSON
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {backupNotice && (
            <p
              role="status"
              className={`mt-2.5 rounded-xl px-3 py-2 text-xs font-medium ${
                backupNotice.kind === 'success'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {backupNotice.text}
            </p>
          )}
        </section>
      </div>
    </SheetDialog>
  );
}
