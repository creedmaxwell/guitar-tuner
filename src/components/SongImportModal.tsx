import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Link2,
  Loader2,
  Music2,
  Search,
  Sparkles,
  Star,
  Volume2,
} from 'lucide-react';
import type {
  AccidentalPref,
  InstrumentGroup,
  InstrumentId,
  Tuning,
} from '../types/tuner';
import { formatStringTarget, midiToFrequency } from '../core/music';
import {
  buildTuningFromSongTab,
  fetchUltimateTabTuning,
  searchUltimateSongs,
  type SongSearchResult,
  type SongTabTuning,
} from '../services/ultimateApi';
import { SheetDialog } from './SheetDialog';

interface SongImportModalProps {
  open: boolean;
  defaultGroup: InstrumentGroup;
  currentInstrument: InstrumentId;
  a4Hz: number;
  accidentalPref: AccidentalPref;
  ultimateApiUrl: string;
  onClose: () => void;
  onImportTuning: (tuning: Tuning) => void;
  onSelectPreset: (preset: Tuning) => void;
  onPreviewMidi: (midi: number, instrumentOverride?: InstrumentId) => void;
}

type ImportTab = 'search' | 'url';
type SearchFilter = 'guitar' | 'ukulele' | 'all';

const QUICK_SEARCH_EXAMPLES: Record<InstrumentGroup, string[]> = {
  guitar: ['Everlong', 'Blackbird', 'Hotel California', 'Iris'],
  ukulele: ['Riptide', 'Somewhere Over The Rainbow', 'I Yours', 'Lava'],
};

export function SongImportModal({
  open,
  defaultGroup,
  currentInstrument,
  a4Hz,
  accidentalPref,
  ultimateApiUrl,
  onClose,
  onImportTuning,
  onSelectPreset,
  onPreviewMidi,
}: SongImportModalProps) {
  const [activeTab, setActiveTab] = useState<ImportTab>('search');
  const [filter, setFilter] = useState<SearchFilter>(defaultGroup);
  const [query, setQuery] = useState('');
  const [tabUrlInput, setTabUrlInput] = useState('');

  const [results, setResults] = useState<SongSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [loadingTabUrl, setLoadingTabUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Preview state once a tab is fetched
  const [fetchedTab, setFetchedTab] = useState<SongTabTuning | null>(null);
  const [parsedPreview, setParsedPreview] = useState<{
    tuning: Tuning;
    matchingPreset: Tuning | null;
  } | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setFilter(defaultGroup);
      setError(null);
    } else {
      abortRef.current?.abort();
    }
  }, [open, defaultGroup]);

  const runSearch = async (searchText: string, searchFilter: SearchFilter) => {
    const trimmed = searchText.trim();
    if (trimmed.length < 2) {
      setError('Enter at least 2 characters to search Ultimate Guitar.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setIsSearching(true);
    setHasSearched(true);

    try {
      const items = await searchUltimateSongs(
        trimmed,
        searchFilter === 'all' ? undefined : searchFilter,
        ultimateApiUrl,
        controller.signal,
      );
      setResults(items);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setResults([]);
      setError(err instanceof Error ? err.message : 'Song search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const inspectTab = async (url: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setParseError(null);
    setLoadingTabUrl(url);

    try {
      const tab = await fetchUltimateTabTuning(url, ultimateApiUrl, controller.signal);
      setFetchedTab(tab);

      try {
        const built = buildTuningFromSongTab(tab);
        setParsedPreview(built);
        setCustomName(built.tuning.name);
      } catch (pErr) {
        setParsedPreview(null);
        setParseError(
          pErr instanceof Error
            ? pErr.message
            : 'This tab uses a tuning format that cannot be imported.',
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Could not fetch tab tuning.');
    } finally {
      setLoadingTabUrl(null);
    }
  };

  const handleConfirmImport = () => {
    if (!fetchedTab || !parsedPreview) return;
    const { tuning } = buildTuningFromSongTab(fetchedTab, customName);
    onImportTuning(tuning);
    resetPreview();
    onClose();
  };

  const handleUsePreset = () => {
    if (!parsedPreview?.matchingPreset) return;
    onSelectPreset(parsedPreview.matchingPreset);
    resetPreview();
    onClose();
  };

  const resetPreview = () => {
    setFetchedTab(null);
    setParsedPreview(null);
    setParseError(null);
    setCustomName('');
  };

  const previewInstrument: InstrumentId =
    fetchedTab?.instrumentGroup === 'ukulele'
      ? 'ukulele'
      : currentInstrument === 'acoustic'
        ? 'acoustic'
        : 'electric';

  return (
    <SheetDialog
      open={open}
      title={fetchedTab ? 'Confirm Song Tuning' : 'Import Song Tuning'}
      subtitle={
        fetchedTab
          ? `${fetchedTab.songTitle} · ${fetchedTab.artist}`
          : 'Fetch tuning & capo directly from Ultimate Guitar'
      }
      onClose={() => {
        abortRef.current?.abort();
        resetPreview();
        onClose();
      }}
    >
      {/* PREVIEW VIEW after selecting a tab or fetching a URL */}
      {fetchedTab ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={resetPreview}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition hover:text-zinc-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {activeTab === 'search' ? 'search results' : 'URL input'}
          </button>

          {/* Song summary card */}
          <div className="rounded-2xl border border-white/10 bg-[#171b24] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-zinc-100">
                  {fetchedTab.songTitle}
                </h3>
                <p className="truncate text-xs text-zinc-400">{fetchedTab.artist}</p>
              </div>
              <a
                href={fetchedTab.tabUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:text-white"
              >
                UG Tab
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {/* Metadata badges */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                {fetchedTab.tuningName}
                {fetchedTab.inferredStandard ? ' (default)' : ''}
              </span>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                {fetchedTab.tabType}
              </span>
              {fetchedTab.capo && (
                <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                  Capo Fret {fetchedTab.capo}
                </span>
              )}
              {fetchedTab.tonality && (
                <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
                  Key: {fetchedTab.tonality}
                </span>
              )}
            </div>

            {fetchedTab.capo && (
              <p className="mt-2.5 text-[11px] text-zinc-400">
                Tip: Tune your open strings to the notes below first, then place your capo on fret{' '}
                <strong className="text-zinc-200">{fetchedTab.capo}</strong>.
              </p>
            )}
          </div>

          {parseError || !parsedPreview ? (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
              <p className="font-semibold">Unable to import this tuning</p>
              <p className="mt-1 opacity-90">
                Raw tuning on tab: <code className="font-mono-num">{fetchedTab.tuningValue}</code>
              </p>
              <p className="mt-1 opacity-80">{parseError}</p>
            </div>
          ) : (
            <>
              {/* Interactive string pills with pluck preview */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider uppercase text-zinc-400">
                    Detected Strings (Tap to Hear)
                  </span>
                  <span className="font-mono-num text-[11px] text-zinc-400">
                    {fetchedTab.tuningValue}
                  </span>
                </div>

                <div
                  className={`grid gap-2 ${
                    parsedPreview.tuning.strings.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
                  }`}
                >
                  {parsedPreview.tuning.strings.map((str, idx) => {
                    const fmt = formatStringTarget(
                      str,
                      accidentalPref,
                      parsedPreview.tuning.preferredAccidental,
                    );
                    const hz = midiToFrequency(str.midi, a4Hz);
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

              {/* Matching preset callout */}
              {parsedPreview.matchingPreset && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-emerald-200">
                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>
                      Matches built-in{' '}
                      <strong>{parsedPreview.matchingPreset.name}</strong> preset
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

              {/* Custom saved name */}
              <div>
                <label
                  htmlFor="imported-tuning-name"
                  className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-zinc-400"
                >
                  Save As
                </label>
                <input
                  id="imported-tuning-name"
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  maxLength={64}
                  className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#191d28] px-3.5 text-sm text-zinc-100 outline-none focus:border-amber-400/50"
                />
              </div>

              {/* Primary CTA */}
              <button
                type="button"
                onClick={handleConfirmImport}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-[0.99]"
              >
                <Check className="h-4.5 w-4.5 stroke-[2.75]" />
                Save Song &amp; Tune Now
              </button>
            </>
          )}
        </div>
      ) : (
        /* SEARCH / URL INPUT VIEW */
        <div className="space-y-4">
          {/* Sub-tabs: Search Song vs Paste URL */}
          <div className="grid grid-cols-2 rounded-xl border border-white/8 bg-[#171b24] p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('search');
                setError(null);
              }}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'search'
                  ? 'bg-[#252b3b] text-amber-300 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              Search Song
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('url');
                setError(null);
              }}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'url'
                  ? 'bg-[#252b3b] text-amber-300 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              Paste UG URL
            </button>
          </div>

          {activeTab === 'search' ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch(query, filter);
                }}
                className="flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Song or artist (e.g. Everlong, Iris)…"
                    className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#191d28] pr-3 pl-10 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-amber-400 px-4 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-95 disabled:opacity-60"
                >
                  {isSearching ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Search'
                  )}
                </button>
              </form>

              {/* Instrument filter pills */}
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'guitar', label: 'Guitar' },
                    { id: 'ukulele', label: 'Ukulele' },
                    { id: 'all', label: 'All' },
                  ] as { id: SearchFilter; label: string }[]
                ).map((chip) => {
                  const active = filter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        setFilter(chip.id);
                        if (query.trim().length >= 2) {
                          void runSearch(query, chip.id);
                        }
                      }}
                      className={`min-h-[32px] rounded-full border px-3 text-xs font-semibold transition ${
                        active
                          ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                          : 'border-white/8 bg-[#181c26] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {error}
                </div>
              )}

              {/* Quick suggestion chips before first search */}
              {!hasSearched && !isSearching && (
                <div className="rounded-2xl border border-white/8 bg-[#161a24]/70 p-4">
                  <p className="text-xs font-semibold text-zinc-300">Try a quick search</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {QUICK_SEARCH_EXAMPLES[defaultGroup].map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => {
                          setQuery(sample);
                          void runSearch(sample, filter);
                        }}
                        className="rounded-full border border-white/10 bg-[#1d2230] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-400/40 hover:text-amber-200"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Results list */}
              {hasSearched && !isSearching && results.length === 0 && !error && (
                <div className="rounded-2xl border border-dashed border-white/10 bg-[#161a24]/60 px-4 py-8 text-center">
                  <Music2 className="mx-auto h-6 w-6 text-zinc-500" />
                  <p className="mt-2 text-sm font-medium text-zinc-300">No tabs found</p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Try another song name, switch the instrument filter to All, or paste a tab URL directly.
                  </p>
                </div>
              )}

              {results.length > 0 && (
                <ul className="space-y-2">
                  {results.map((item) => {
                    const isLoadingThis = loadingTabUrl === item.tabUrl;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          disabled={loadingTabUrl !== null}
                          onClick={() => void inspectTab(item.tabUrl)}
                          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/8 bg-[#171b24] p-3 text-left transition hover:border-amber-400/35 hover:bg-[#1c212e] active:scale-[0.99] disabled:opacity-60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-zinc-100">
                                {item.songName}
                              </span>
                              <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                                {item.type === 'Ukulele Chords' ? 'Uke' : item.type}
                              </span>
                              {item.isAcoustic && (
                                <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                  Acoustic
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-zinc-400">
                              {item.artistName}
                              {item.version > 1 ? ` · ver ${item.version}` : ''}
                              {item.tonality ? ` · Key ${item.tonality}` : ''}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {isLoadingThis ? (
                              <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                            ) : (
                              <div className="text-right">
                                {item.rating > 0 && (
                                  <div className="flex items-center justify-end gap-0.5 font-mono-num text-xs font-semibold text-amber-300">
                                    <Star className="h-3 w-3 fill-current" />
                                    {item.rating.toFixed(1)}
                                  </div>
                                )}
                                <div className="font-mono-num text-[10px] text-zinc-500">
                                  {item.votes.toLocaleString()} votes
                                </div>
                              </div>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            /* PASTE TAB URL TAB */
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!tabUrlInput.trim()) {
                  setError('Paste an Ultimate Guitar tab URL first.');
                  return;
                }
                void inspectTab(tabUrlInput);
              }}
              className="space-y-3"
            >
              <div>
                <label
                  htmlFor="ug-tab-url"
                  className="mb-1.5 block text-xs font-semibold tracking-wider uppercase text-zinc-400"
                >
                  Ultimate Guitar Tab URL
                </label>
                <input
                  id="ug-tab-url"
                  type="url"
                  value={tabUrlInput}
                  onChange={(e) => {
                    setTabUrlInput(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="https://tabs.ultimate-guitar.com/tab/..."
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#191d28] px-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
                />
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  Works with any free Guitar Chords, Guitar Tabs, or Ukulele Chords URL from{' '}
                  <code className="text-zinc-300">tabs.ultimate-guitar.com</code>.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loadingTabUrl !== null}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 text-sm font-bold text-zinc-950 transition hover:bg-amber-300 active:scale-[0.99] disabled:opacity-60"
              >
                {loadingTabUrl !== null ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Fetching Tuning…
                  </>
                ) : (
                  'Fetch Song Tuning'
                )}
              </button>
            </form>
          )}
        </div>
      )}
    </SheetDialog>
  );
}
