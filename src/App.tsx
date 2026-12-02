import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppSettings, InstrumentId, TunerMode, Tuning } from './types/tuner';
import {
  getDefaultTuningId,
  getInstrumentGroup,
  getPresetsForGroup,
} from './core/presets';
import { tunerRepository } from './core/storage';
import { useTuner } from './hooks/useTuner';
import { TopBar } from './components/TopBar';
import { ModeTabs } from './components/ModeTabs';
import { TuningMeter } from './components/TuningMeter';
import { HeadstockView } from './components/HeadstockView';
import { ChromaticView } from './components/ChromaticView';
import { BottomDock } from './components/BottomDock';
import { TuningLibraryModal } from './components/TuningLibraryModal';
import { CustomTuningModal } from './components/CustomTuningModal';
import { SongImportModal } from './components/SongImportModal';
import { SettingsModal } from './components/SettingsModal';

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() =>
    tunerRepository.loadSettings(),
  );
  const [customTunings, setCustomTunings] = useState<Tuning[]>(() =>
    tunerRepository.loadCustomTunings(),
  );
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    tunerRepository.loadFavorites(),
  );

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customEditorOpen, setCustomEditorOpen] = useState(false);
  const [songImportOpen, setSongImportOpen] = useState(false);
  const [editingTuning, setEditingTuning] = useState<Tuning | null>(null);
  const [seedTuning, setSeedTuning] = useState<Tuning | null>(null);

  const instrumentGroup = getInstrumentGroup(settings.instrument);
  const groupPresets = useMemo(
    () => getPresetsForGroup(instrumentGroup),
    [instrumentGroup],
  );

  const allGroupTunings = useMemo(
    () => [
      ...groupPresets,
      ...customTunings.filter((t) => t.instrumentGroup === instrumentGroup),
    ],
    [groupPresets, customTunings, instrumentGroup],
  );

  const activeTuning = useMemo(() => {
    const wantedId = settings.activeTuningIds[instrumentGroup];
    return (
      allGroupTunings.find((t) => t.id === wantedId) ??
      groupPresets[0]
    );
  }, [allGroupTunings, groupPresets, instrumentGroup, settings.activeTuningIds]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        ...patch,
        activeTuningIds: patch.activeTuningIds
          ? { ...prev.activeTuningIds, ...patch.activeTuningIds }
          : prev.activeTuningIds,
      };
      tunerRepository.saveSettings(next);
      return next;
    });
  }, []);

  const tuner = useTuner({
    settings,
    activeTuning,
  });

  const handleSelectInstrument = useCallback(
    (instrument: InstrumentId) => {
      updateSettings({ instrument });
    },
    [updateSettings],
  );

  const handleChangeMode = useCallback(
    (mode: TunerMode) => {
      updateSettings({ mode });
    },
    [updateSettings],
  );

  const handleSelectTuning = useCallback(
    (tuning: Tuning) => {
      updateSettings({
        activeTuningIds: {
          ...settings.activeTuningIds,
          [tuning.instrumentGroup]: tuning.id,
        },
      });
    },
    [settings.activeTuningIds, updateSettings],
  );

  const handleToggleFavorite = useCallback((tuningId: string) => {
    setFavoriteIds((prev) => {
      const next = prev.includes(tuningId)
        ? prev.filter((id) => id !== tuningId)
        : [...prev, tuningId];
      tunerRepository.saveFavorites(next);
      return next;
    });
  }, []);

  const handleSaveCustomTuning = useCallback(
    (saved: Tuning) => {
      setCustomTunings((prev) => {
        const exists = prev.some((t) => t.id === saved.id);
        const next = exists
          ? prev.map((t) => (t.id === saved.id ? saved : t))
          : [saved, ...prev];
        tunerRepository.saveCustomTunings(next);
        return next;
      });
      // Automatically activate the newly saved custom tuning if it matches the current group
      if (saved.instrumentGroup === instrumentGroup) {
        updateSettings({
          activeTuningIds: {
            ...settings.activeTuningIds,
            [saved.instrumentGroup]: saved.id,
          },
        });
      }
    },
    [instrumentGroup, settings.activeTuningIds, updateSettings],
  );

  const handleImportSongTuning = useCallback(
    (imported: Tuning, applyA4Hz?: number) => {
      setCustomTunings((prev) => {
        const next = [imported, ...prev];
        tunerRepository.saveCustomTunings(next);
        return next;
      });
      const nextInstrument: InstrumentId =
        imported.instrumentGroup === 'ukulele'
          ? 'ukulele'
          : settings.instrument === 'acoustic'
            ? 'acoustic'
            : 'electric';
      updateSettings({
        instrument: nextInstrument,
        mode: settings.mode === 'chromatic' ? 'auto' : settings.mode,
        ...(typeof applyA4Hz === 'number' ? { a4Hz: applyA4Hz } : {}),
        activeTuningIds: {
          ...settings.activeTuningIds,
          [imported.instrumentGroup]: imported.id,
        },
      });
    },
    [settings.activeTuningIds, settings.instrument, settings.mode, updateSettings],
  );

  const handleSelectImportedPreset = useCallback(
    (preset: Tuning, applyA4Hz?: number) => {
      const nextInstrument: InstrumentId =
        preset.instrumentGroup === 'ukulele'
          ? 'ukulele'
          : settings.instrument === 'acoustic'
            ? 'acoustic'
            : 'electric';
      updateSettings({
        instrument: nextInstrument,
        mode: settings.mode === 'chromatic' ? 'auto' : settings.mode,
        ...(typeof applyA4Hz === 'number' ? { a4Hz: applyA4Hz } : {}),
        activeTuningIds: {
          ...settings.activeTuningIds,
          [preset.instrumentGroup]: preset.id,
        },
      });
    },
    [settings.activeTuningIds, settings.instrument, settings.mode, updateSettings],
  );

  const handleDeleteCustomTuning = useCallback(
    (tuningId: string) => {
      setCustomTunings((prev) => {
        const next = prev.filter((t) => t.id !== tuningId);
        tunerRepository.saveCustomTunings(next);
        return next;
      });
      setFavoriteIds((prev) => {
        if (!prev.includes(tuningId)) return prev;
        const next = prev.filter((id) => id !== tuningId);
        tunerRepository.saveFavorites(next);
        return next;
      });
      if (settings.activeTuningIds.guitar === tuningId) {
        updateSettings({
          activeTuningIds: {
            ...settings.activeTuningIds,
            guitar: getDefaultTuningId('guitar'),
          },
        });
      }
      if (settings.activeTuningIds.ukulele === tuningId) {
        updateSettings({
          activeTuningIds: {
            ...settings.activeTuningIds,
            ukulele: getDefaultTuningId('ukulele'),
          },
        });
      }
    },
    [settings.activeTuningIds, updateSettings],
  );

  const handleExportBackup = useCallback(() => {
    const payload = tunerRepository.exportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `stagetune-backup-${dateStamp}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const handleImportBackup = useCallback((rawJson: string) => {
    try {
      const restored = tunerRepository.importBackup(rawJson);
      setSettings(restored.settings);
      setCustomTunings(restored.customTunings);
      setFavoriteIds(restored.favoriteIds);
      return {
        ok: true,
        message: `Restored settings, ${restored.favoriteIds.length} favorites, and ${restored.customTunings.length} custom tunings.`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to import backup.',
      };
    }
  }, []);

  // Convenient desktop keyboard shortcuts (1-6 play/select strings, Space toggles mic)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (libraryOpen || settingsOpen || customEditorOpen || songImportOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        void tuner.toggleMic();
      } else if (settings.mode !== 'chromatic' && /^[1-6]$/.test(e.key)) {
        const stringNum = Number(e.key);
        const idx = activeTuning.strings.findIndex((s) => s.stringNumber === stringNum);
        if (idx >= 0) {
          void tuner.handleStringSelect(idx, settings.mode, () =>
            handleChangeMode('manual'),
          );
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    libraryOpen,
    settingsOpen,
    customEditorOpen,
    songImportOpen,
    settings.mode,
    activeTuning.strings,
    tuner,
    handleChangeMode,
  ]);

  return (
    <div className="stage-backdrop flex min-h-dvh w-full justify-center">
      <div className="flex min-h-dvh w-full max-w-[460px] flex-col sm:my-4 sm:min-h-[820px] sm:max-h-[900px] sm:overflow-hidden sm:rounded-[32px] sm:border sm:border-white/10 sm:bg-[#0b0c0f]/95 sm:shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        <TopBar
          instrument={settings.instrument}
          micStatus={tuner.micStatus}
          onSelectInstrument={handleSelectInstrument}
          onToggleMic={() => void tuner.toggleMic()}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <ModeTabs mode={settings.mode} onChangeMode={handleChangeMode} />

        <main className="flex flex-1 flex-col justify-between overflow-y-auto">
          <TuningMeter
            reading={tuner.reading}
            mode={settings.mode}
            micStatus={tuner.micStatus}
            micError={tuner.micError}
            isSuppressedForTone={tuner.isSuppressedForTone}
            onStartMic={() => void tuner.startMic()}
          />

          {settings.mode === 'chromatic' ? (
            <ChromaticView
              reading={tuner.reading}
              accidentalPref={settings.accidentalPref}
              a4Hz={settings.a4Hz}
            />
          ) : (
            <HeadstockView
              instrument={settings.instrument}
              tuning={activeTuning}
              mode={settings.mode}
              accidentalPref={settings.accidentalPref}
              reading={tuner.reading}
              manualStringIndex={tuner.manualStringIndex}
              playingStringIndex={tuner.playingStringIndex}
              tunedStrings={tuner.tunedStrings}
              allStringsTuned={tuner.allStringsTuned}
              onSelectString={(idx) =>
                void tuner.handleStringSelect(idx, settings.mode, () =>
                  handleChangeMode('manual'),
                )
              }
              onResetTuned={tuner.resetTunedStrings}
            />
          )}
        </main>

        <BottomDock
          tuning={activeTuning}
          mode={settings.mode}
          a4Hz={settings.a4Hz}
          accidentalPref={settings.accidentalPref}
          isManualLooping={tuner.isManualLooping}
          tunedCount={tuner.tunedStrings.size}
          onOpenLibrary={() => setLibraryOpen(true)}
          onOpenSongImport={() => setSongImportOpen(true)}
          onOpenPitchSettings={() => setSettingsOpen(true)}
          onToggleLoop={tuner.toggleManualLoop}
          onResetTuned={tuner.resetTunedStrings}
        />

        {/* Tuning Library Sheet */}
        <TuningLibraryModal
          open={libraryOpen}
          instrumentGroup={instrumentGroup}
          presets={groupPresets}
          customTunings={customTunings}
          activeTuningId={activeTuning.id}
          favoriteIds={favoriteIds}
          accidentalPref={settings.accidentalPref}
          onClose={() => setLibraryOpen(false)}
          onSelectTuning={handleSelectTuning}
          onToggleFavorite={handleToggleFavorite}
          onCreateCustom={() => {
            setLibraryOpen(false);
            setEditingTuning(null);
            setSeedTuning(null);
            setCustomEditorOpen(true);
          }}
          onImportSong={() => {
            setLibraryOpen(false);
            setSongImportOpen(true);
          }}
          onEditCustom={(t) => {
            setLibraryOpen(false);
            setEditingTuning(t);
            setSeedTuning(null);
            setCustomEditorOpen(true);
          }}
          onDuplicateToCustom={(t) => {
            setLibraryOpen(false);
            setEditingTuning(null);
            setSeedTuning(t);
            setCustomEditorOpen(true);
          }}
          onDeleteCustom={handleDeleteCustomTuning}
        />

        {/* Custom Tuning Editor Sheet */}
        <CustomTuningModal
          open={customEditorOpen}
          defaultGroup={instrumentGroup}
          currentInstrument={settings.instrument}
          editingTuning={editingTuning}
          seedTuning={seedTuning}
          a4Hz={settings.a4Hz}
          accidentalPref={settings.accidentalPref}
          onClose={() => {
            setCustomEditorOpen(false);
            setEditingTuning(null);
            setSeedTuning(null);
          }}
          onSave={handleSaveCustomTuning}
          onPreviewMidi={(midi, instOverride) =>
            void tuner.previewMidiTone(midi, instOverride)
          }
        />

        {/* Song Tuning Lookup Sheet (Gemini API) */}
        <SongImportModal
          open={songImportOpen}
          defaultGroup={instrumentGroup}
          currentInstrument={settings.instrument}
          a4Hz={settings.a4Hz}
          accidentalPref={settings.accidentalPref}
          geminiApiKey={settings.geminiApiKey}
          onClose={() => setSongImportOpen(false)}
          onOpenSettings={() => setSettingsOpen(true)}
          onImportTuning={handleImportSongTuning}
          onSelectPreset={handleSelectImportedPreset}
          onPreviewMidi={(midi, instOverride) =>
            void tuner.previewMidiTone(midi, instOverride)
          }
        />

        {/* Settings Sheet */}
        <SettingsModal
          open={settingsOpen}
          settings={settings}
          micStatus={tuner.micStatus}
          inputLevel={tuner.reading.inputLevel}
          customTuningCount={customTunings.length}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={updateSettings}
          onToggleMic={() => void tuner.toggleMic()}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
        />
      </div>
    </div>
  );
}

export default App;
