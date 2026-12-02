import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Minus, Plus, Volume2 } from 'lucide-react';
import type {
  AccidentalPref,
  InstrumentGroup,
  InstrumentId,
  StringTarget,
  Tuning,
} from '../types/tuner';
import {
  clampMidi,
  formatMidiNote,
  MAX_CUSTOM_MIDI,
  midiToFrequency,
  MIN_CUSTOM_MIDI,
  resolveSpelling,
} from '../core/music';
import { getPresetsForGroup } from '../core/presets';
import { SheetDialog } from './SheetDialog';

interface CustomTuningModalProps {
  open: boolean;
  defaultGroup: InstrumentGroup;
  currentInstrument: InstrumentId;
  editingTuning: Tuning | null;
  seedTuning: Tuning | null;
  a4Hz: number;
  accidentalPref: AccidentalPref;
  onClose: () => void;
  onSave: (tuning: Tuning) => void;
  onPreviewMidi: (midi: number, instrumentOverride?: InstrumentId) => void;
}

export function CustomTuningModal({
  open,
  defaultGroup,
  currentInstrument,
  editingTuning,
  seedTuning,
  a4Hz,
  accidentalPref,
  onClose,
  onSave,
  onPreviewMidi,
}: CustomTuningModalProps) {
  const [group, setGroup] = useState<InstrumentGroup>(defaultGroup);
  const [name, setName] = useState('');
  const [artist, setArtist] = useState('');
  const [songTitle, setSongTitle] = useState('');
  const [preferredAccidental, setPreferredAccidental] = useState<'sharp' | 'flat'>('sharp');
  const [strings, setStrings] = useState<StringTarget[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (editingTuning) {
      setGroup(editingTuning.instrumentGroup);
      setName(editingTuning.name);
      setArtist(editingTuning.artist ?? '');
      setSongTitle(editingTuning.songTitle ?? '');
      setPreferredAccidental(editingTuning.preferredAccidental ?? 'sharp');
      setStrings(editingTuning.strings.map((s) => ({ ...s })));
    } else if (seedTuning) {
      setGroup(seedTuning.instrumentGroup);
      setName(`${seedTuning.name} (Custom)`);
      setArtist(seedTuning.artist ?? '');
      setSongTitle(seedTuning.songTitle ?? '');
      setPreferredAccidental(seedTuning.preferredAccidental ?? 'sharp');
      setStrings(seedTuning.strings.map((s) => ({ ...s })));
    } else {
      const basePreset = getPresetsForGroup(defaultGroup)[0];
      setGroup(defaultGroup);
      setName('');
      setArtist('');
      setSongTitle('');
      setPreferredAccidental('sharp');
      setStrings(basePreset.strings.map((s) => ({ ...s })));
    }
  }, [open, editingTuning, seedTuning, defaultGroup]);

  const presets = getPresetsForGroup(group);
  const previewInstrument: InstrumentId =
    group === 'ukulele'
      ? 'ukulele'
      : currentInstrument === 'acoustic'
        ? 'acoustic'
        : 'electric';

  const handleGroupChange = (nextGroup: InstrumentGroup) => {
    setGroup(nextGroup);
    const base = getPresetsForGroup(nextGroup)[0];
    setStrings(base.strings.map((s) => ({ ...s })));
  };

  const handleCopyPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    if (!found) return;
    setStrings(found.strings.map((s) => ({ ...s })));
    if (found.preferredAccidental) {
      setPreferredAccidental(found.preferredAccidental);
    }
  };

  const adjustString = (idx: number, delta: number) => {
    setStrings((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const nextMidi = clampMidi(s.midi + delta);
        onPreviewMidi(nextMidi, previewInstrument);
        return { ...s, midi: nextMidi };
      }),
    );
  };

  const transposeAll = (delta: number) => {
    setStrings((prev) =>
      prev.map((s) => ({ ...s, midi: clampMidi(s.midi + delta) })),
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a name for your custom tuning.');
      return;
    }

    const now = Date.now();
    const saved: Tuning = {
      id: editingTuning?.id ?? `custom-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      instrumentGroup: group,
      category: 'custom',
      source: editingTuning?.source ?? 'custom',
      strings: strings.map((s, idx) => ({
        stringNumber: strings.length - idx,
        midi: clampMidi(s.midi),
      })),
      preferredAccidental,
      artist: artist.trim() || undefined,
      songTitle: songTitle.trim() || undefined,
      capo: editingTuning?.capo,
      createdAt: editingTuning?.createdAt ?? now,
      updatedAt: now,
    };

    onSave(saved);
    onClose();
  };

  const spelling = resolveSpelling(accidentalPref, preferredAccidental);

  return (
    <SheetDialog
      open={open}
      title={editingTuning ? 'Edit Custom Tuning' : 'New Custom Tuning'}
      subtitle="Tap any note pill to preview its reference pitch"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Instrument picker (locked while editing an existing tuning) */}
        {!editingTuning && (
          <div>
            <label className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-zinc-400">
              Instrument
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(['guitar', 'ukulele'] as InstrumentGroup[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => handleGroupChange(g)}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                    group === g
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-[#171b24] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {g === 'guitar' ? 'Guitar (6-String)' : 'Ukulele (4-String)'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Name + Start-from-preset row */}
        <div className="space-y-3">
          <div>
            <label
              htmlFor="custom-tuning-name"
              className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-zinc-400"
            >
              Tuning Name
            </label>
            <input
              id="custom-tuning-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder={group === 'guitar' ? 'e.g. Rain Song, Open C#' : 'e.g. Custom Low-G'}
              maxLength={64}
              className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#191d28] px-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
            />
            {error && <p className="mt-1 text-xs text-rose-400">{error}</p>}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="custom-song-title"
                className="mb-1 block text-[11px] font-medium text-zinc-400"
              >
                Song (optional)
              </label>
              <input
                id="custom-song-title"
                type="text"
                value={songTitle}
                onChange={(e) => setSongTitle(e.target.value)}
                placeholder="Song title"
                maxLength={80}
                className="min-h-[38px] w-full rounded-xl border border-white/10 bg-[#191d28] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
              />
            </div>
            <div>
              <label
                htmlFor="custom-artist"
                className="mb-1 block text-[11px] font-medium text-zinc-400"
              >
                Artist (optional)
              </label>
              <input
                id="custom-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Artist name"
                maxLength={80}
                className="min-h-[38px] w-full rounded-xl border border-white/10 bg-[#191d28] px-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
              />
            </div>
          </div>
        </div>

        {/* Starting template + Transpose All toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/8 bg-[#171b24] p-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <label htmlFor="preset-seed" className="shrink-0 text-[11px] font-semibold text-zinc-400">
              Start from:
            </label>
            <select
              id="preset-seed"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) handleCopyPreset(e.target.value);
              }}
              className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-white/10 bg-[#11141c] px-2 text-xs text-zinc-200 outline-none focus:border-amber-400/50"
            >
              <option value="" disabled>
                Choose preset…
              </option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-400">All:</span>
            <button
              type="button"
              onClick={() => transposeAll(-1)}
              aria-label="Transpose all strings down 1 semitone"
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-white/10 bg-[#11141c] px-2 text-xs font-semibold text-zinc-200 hover:border-white/20"
            >
              <ArrowDown className="h-3 w-3" />
              ½
            </button>
            <button
              type="button"
              onClick={() => transposeAll(1)}
              aria-label="Transpose all strings up 1 semitone"
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-white/10 bg-[#11141c] px-2 text-xs font-semibold text-zinc-200 hover:border-white/20"
            >
              <ArrowUp className="h-3 w-3" />
              ½
            </button>
          </div>
        </div>

        {/* Per-string pitch steppers */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider uppercase text-zinc-400">
              Strings ({group === 'guitar' ? '6 → 1' : '4 → 1'})
            </span>
            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => setPreferredAccidental('sharp')}
                className={`rounded-md px-2 py-0.5 font-semibold ${
                  preferredAccidental === 'sharp'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                ♯ Sharps
              </button>
              <button
                type="button"
                onClick={() => setPreferredAccidental('flat')}
                className={`rounded-md px-2 py-0.5 font-semibold ${
                  preferredAccidental === 'flat'
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                ♭ Flats
              </button>
            </div>
          </div>

          {strings.map((str, idx) => {
            const fmt = formatMidiNote(str.midi, spelling);
            const hz = midiToFrequency(str.midi, a4Hz);
            return (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#171b24] px-3 py-2"
              >
                <span className="w-16 text-xs font-semibold text-zinc-400">
                  String {str.stringNumber}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={str.midi <= MIN_CUSTOM_MIDI}
                    onClick={() => adjustString(idx, -1)}
                    aria-label={`Lower string ${str.stringNumber} by one semitone`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#11141c] text-zinc-200 transition hover:border-white/25 active:scale-95 disabled:opacity-35"
                  >
                    <Minus className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onPreviewMidi(str.midi, previewInstrument)}
                    aria-label={`Preview ${fmt.fullDisplay} reference pitch`}
                    className="flex min-h-[40px] w-28 items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 text-amber-100 transition hover:bg-amber-500/20 active:scale-95"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                    <span className="text-sm font-bold">{fmt.fullDisplay}</span>
                    <span className="font-mono-num text-[10px] text-zinc-400">
                      {hz.toFixed(0)}Hz
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={str.midi >= MAX_CUSTOM_MIDI}
                    onClick={() => adjustString(idx, 1)}
                    aria-label={`Raise string ${str.stringNumber} by one semitone`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#11141c] text-zinc-200 transition hover:border-white/25 active:scale-95 disabled:opacity-35"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Save / Cancel buttons */}
        <div className="flex gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] flex-1 rounded-xl border border-white/10 bg-[#171b24] text-sm font-semibold text-zinc-300 transition hover:bg-[#1e2330]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[46px] flex-1 rounded-xl bg-amber-400 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-[0.99]"
          >
            {editingTuning ? 'Save Changes' : 'Save Tuning'}
          </button>
        </div>
      </form>
    </SheetDialog>
  );
}
