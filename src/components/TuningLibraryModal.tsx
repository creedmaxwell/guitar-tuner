import { useMemo, useState } from 'react';
import { Check, Copy, Music2, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import type {
  AccidentalPref,
  InstrumentGroup,
  Tuning,
  TuningCategory,
} from '../types/tuner';
import { formatTuningSequence } from '../core/music';
import { SheetDialog } from './SheetDialog';

type FilterTab = 'all' | 'favorites' | TuningCategory;

interface TuningLibraryModalProps {
  open: boolean;
  instrumentGroup: InstrumentGroup;
  presets: Tuning[];
  customTunings: Tuning[];
  activeTuningId: string;
  favoriteIds: string[];
  accidentalPref: AccidentalPref;
  onClose: () => void;
  onSelectTuning: (tuning: Tuning) => void;
  onToggleFavorite: (tuningId: string) => void;
  onCreateCustom: () => void;
  onImportSong: () => void;
  onEditCustom: (tuning: Tuning) => void;
  onDuplicateToCustom: (tuning: Tuning) => void;
  onDeleteCustom: (tuningId: string) => void;
}

export function TuningLibraryModal({
  open,
  instrumentGroup,
  presets,
  customTunings,
  activeTuningId,
  favoriteIds,
  accidentalPref,
  onClose,
  onSelectTuning,
  onToggleFavorite,
  onCreateCustom,
  onImportSong,
  onEditCustom,
  onDuplicateToCustom,
  onDeleteCustom,
}: TuningLibraryModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const groupCustomTunings = useMemo(
    () => customTunings.filter((t) => t.instrumentGroup === instrumentGroup),
    [customTunings, instrumentGroup],
  );

  const allGroupTunings = useMemo(
    () => [...presets, ...groupCustomTunings],
    [presets, groupCustomTunings],
  );

  const filterTabs: { id: FilterTab; label: string }[] = useMemo(() => {
    const base: { id: FilterTab; label: string }[] = [
      { id: 'all', label: 'All' },
      { id: 'favorites', label: 'Favorites' },
      { id: 'standard', label: 'Standard' },
    ];
    if (instrumentGroup === 'guitar') {
      base.push({ id: 'drop', label: 'Drop' });
    }
    base.push(
      { id: 'open', label: 'Open' },
      { id: 'alternate', label: 'Alternate' },
      { id: 'custom', label: `Custom (${groupCustomTunings.length})` },
    );
    return base;
  }, [instrumentGroup, groupCustomTunings.length]);

  const filteredTunings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = allGroupTunings.filter((t) => {
      if (filter === 'favorites' && !favoriteSet.has(t.id)) return false;
      if (filter !== 'all' && filter !== 'favorites' && t.category !== filter) return false;

      if (!q) return true;
      const notes = formatTuningSequence(t, accidentalPref, false).toLowerCase();
      const notesAscii = notes.replace(/♯/g, '#').replace(/♭/g, 'b');
      const compactNotes = notesAscii.replace(/\s+/g, '');
      const haystack = [
        t.name,
        t.description ?? '',
        t.artist ?? '',
        t.songTitle ?? '',
        notes,
        notesAscii,
        compactNotes,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    // Pin favorites to top in 'all' view while preserving relative ordering
    if (filter === 'all' && !q) {
      return [...list].sort((a, b) => {
        const aFav = favoriteSet.has(a.id) ? 0 : 1;
        const bFav = favoriteSet.has(b.id) ? 0 : 1;
        return aFav - bFav;
      });
    }

    return list;
  }, [allGroupTunings, filter, searchQuery, favoriteSet, accidentalPref]);

  const title = instrumentGroup === 'guitar' ? 'Guitar Tunings' : 'Ukulele Tunings';

  return (
    <SheetDialog
      open={open}
      title={title}
      subtitle={`${allGroupTunings.length} presets & custom tunings`}
      onClose={() => {
        setPendingDeleteId(null);
        onClose();
      }}
      headerAction={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setPendingDeleteId(null);
              onImportSong();
            }}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 active:scale-95"
          >
            <Music2 className="h-3.5 w-3.5" />
            Songs
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingDeleteId(null);
              onCreateCustom();
            }}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-amber-400 px-3 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-95"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.75]" />
            Custom
          </button>
        </div>
      }
    >
      {/* Search input */}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search tunings, notes (e.g. DADGAD, Drop C)…"
          className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#191d28] pr-3 pl-10 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
        />
      </div>

      {/* Category filter chips */}
      <div className="mb-3.5 flex gap-1.5 overflow-x-auto pb-1">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[34px] shrink-0 rounded-full border px-3 text-xs font-semibold transition ${
                active
                  ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                  : 'border-white/8 bg-[#181c26] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tuning list */}
      {filteredTunings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#161a24]/60 px-4 py-8 text-center">
          <p className="text-sm font-medium text-zinc-300">No matching tunings</p>
          <p className="mt-1 text-xs text-zinc-500">
            {filter === 'custom'
              ? 'Create your first custom tuning with the + Custom button above.'
              : 'Try a different search term or filter category.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {filteredTunings.map((tuning) => {
            const isSelected = tuning.id === activeTuningId;
            const isFav = favoriteSet.has(tuning.id);
            const isCustom = tuning.source !== 'preset';
            const notes = formatTuningSequence(tuning, accidentalPref, false);
            const isConfirmingDelete = pendingDeleteId === tuning.id;

            return (
              <li
                key={tuning.id}
                className={`rounded-2xl border transition ${
                  isSelected
                    ? 'border-emerald-400/45 bg-emerald-500/10'
                    : 'border-white/8 bg-[#171b24] hover:border-white/16'
                }`}
              >
                <div className="flex items-center gap-2 p-3">
                  {/* Selectable main area */}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTuning(tuning);
                      onClose();
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 shrink-0 stroke-[3] text-emerald-400" />
                      )}
                      <span className="truncate text-sm font-bold text-zinc-100">
                        {tuning.name}
                      </span>
                      {isCustom && (
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            tuning.source === 'ultimate-api'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {tuning.source === 'ultimate-api' ? 'Song' : 'Custom'}
                        </span>
                      )}
                      {tuning.capo && (
                        <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                          Capo {tuning.capo}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 font-mono-num text-xs font-semibold tracking-wider text-amber-200/90">
                      {notes}
                    </div>

                    {(tuning.artist || tuning.songTitle || tuning.description) && (
                      <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                        {tuning.songTitle || tuning.artist
                          ? [tuning.songTitle, tuning.artist].filter(Boolean).join(' · ')
                          : tuning.description}
                      </p>
                    )}
                  </button>

                  {/* Action icon buttons */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(tuning.id)}
                      aria-label={isFav ? `Unfavorite ${tuning.name}` : `Favorite ${tuning.name}`}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                        isFav
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'text-zinc-500 hover:bg-white/6 hover:text-zinc-200'
                      }`}
                    >
                      <Star className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicateToCustom(tuning)}
                      aria-label={`Duplicate ${tuning.name} as custom tuning`}
                      title="Duplicate as custom tuning"
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-white/6 hover:text-zinc-200"
                    >
                      <Copy className="h-4 w-4" />
                    </button>

                    {isCustom && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditCustom(tuning)}
                          aria-label={`Edit ${tuning.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-white/6 hover:text-white"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>

                        {isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCustom(tuning.id);
                              setPendingDeleteId(null);
                            }}
                            className="min-h-[36px] rounded-xl bg-rose-500 px-2.5 text-xs font-bold text-white transition hover:bg-rose-400"
                          >
                            Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(tuning.id)}
                            aria-label={`Delete ${tuning.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </SheetDialog>
  );
}
