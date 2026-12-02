import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  InstrumentId,
  TunerMode,
  TunerReading,
  Tuning,
} from '../types/tuner';
import { INSTRUMENTS } from '../core/presets';
import { midiToFrequency } from '../core/music';
import { StringMatcherEngine } from '../core/stringMatcher';
import { TunerAudioEngine, type MicStatus } from '../audio/audioEngine';

const EMPTY_READING: TunerReading = {
  hasSignal: false,
  detectedHz: null,
  targetHz: null,
  noteName: '—',
  noteAscii: '-',
  octave: null,
  cents: 0,
  clampedCents: 0,
  activeStringIndex: null,
  direction: 'idle',
  isWithinTolerance: false,
  isLockedIn: false,
  lockProgress: 0,
  inputLevel: 0,
  clarity: 0,
};

export interface UseTunerParams {
  settings: AppSettings;
  activeTuning: Tuning;
}

export function useTuner({ settings, activeTuning }: UseTunerParams) {
  const [micStatus, setMicStatus] = useState<MicStatus>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [reading, setReading] = useState<TunerReading>(EMPTY_READING);
  const [isSuppressedForTone, setIsSuppressedForTone] = useState(false);

  const [manualStringIndex, setManualStringIndex] = useState(0);
  const [isManualLooping, setIsManualLooping] = useState(false);
  const [tunedStrings, setTunedStrings] = useState<Set<number>>(() => new Set());
  const [playingStringIndex, setPlayingStringIndex] = useState<number | null>(null);

  const engineRef = useRef<TunerAudioEngine | null>(null);
  const matcherRef = useRef<StringMatcherEngine>(new StringMatcherEngine());
  const loopTimerRef = useRef<number | null>(null);
  const playingClearTimerRef = useRef<number | null>(null);

  // Latest state refs read inside the 60fps animation callback without recreating listeners
  const settingsRef = useRef(settings);
  const tuningRef = useRef(activeTuning);
  const manualIndexRef = useRef(manualStringIndex);
  const tunedStringsRef = useRef(tunedStrings);

  settingsRef.current = settings;
  tuningRef.current = activeTuning;
  manualIndexRef.current = manualStringIndex;
  tunedStringsRef.current = tunedStrings;

  // Dynamic lower frequency bound derived from the lowest string in the active tuning
  const dynamicMinFreq = useMemo(() => {
    const inst = INSTRUMENTS[settings.instrument];
    if (settings.mode === 'chromatic') return inst.minFreqHz;
    const minMidi = Math.min(...activeTuning.strings.map((s) => s.midi));
    const lowestTargetHz = midiToFrequency(minMidi, settings.a4Hz);
    // Allow tuning down up to ~5 semitones below the lowest string while still blocking rumble
    return Math.max(38, Math.min(inst.minFreqHz * 1.4, lowestTargetHz * 0.68));
  }, [activeTuning, settings.a4Hz, settings.instrument, settings.mode]);

  // Reset tuned checkmarks and selection when instrument or tuning changes
  useEffect(() => {
    setTunedStrings(new Set());
    setManualStringIndex(0);
    setIsManualLooping(false);
    matcherRef.current.reset();
    engineRef.current?.resetSmoother();
    engineRef.current?.stopReferenceTone();
  }, [activeTuning.id, settings.instrument]);

  // Stop loop if leaving manual mode
  useEffect(() => {
    if (settings.mode !== 'manual') {
      setIsManualLooping(false);
    }
    matcherRef.current.resetLock();
  }, [settings.mode]);

  // Instantiate audio engine once
  useEffect(() => {
    const inst = INSTRUMENTS[settingsRef.current.instrument];
    const engine = new TunerAudioEngine(inst, settingsRef.current.sensitivity);
    engineRef.current = engine;

    engine.setCallbacks(
      ({ raw, smoothedHz, inputLevel, isSuppressedForTone: suppressed }) => {
        setIsSuppressedForTone(suppressed);

        const s = settingsRef.current;
        const t = tuningRef.current;

        const evaluated = matcherRef.current.evaluate({
          detectedHz: suppressed ? null : smoothedHz,
          clarity: raw.clarity,
          inputLevel,
          timestamp: raw.timestamp,
          mode: s.mode,
          tuning: t,
          a4Hz: s.a4Hz,
          accidentalPref: s.accidentalPref,
          manualStringIndex: manualIndexRef.current,
          tunedStringIndices: tunedStringsRef.current,
        });

        setReading(evaluated.reading);

        if (evaluated.justLockedIn) {
          if (s.inTuneChime) {
            engine.playLockChime();
          }
          if (evaluated.lockedStringIndex !== null) {
            const idx = evaluated.lockedStringIndex;
            setTunedStrings((prev) => {
              if (prev.has(idx)) return prev;
              const next = new Set(prev);
              next.add(idx);
              return next;
            });
          }
        }
      },
      (status, errMsg) => {
        setMicStatus(status);
        setMicError(errMsg);
      },
    );

    return () => {
      if (loopTimerRef.current !== null) window.clearInterval(loopTimerRef.current);
      if (playingClearTimerRef.current !== null) window.clearTimeout(playingClearTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push config changes to audio engine
  useEffect(() => {
    engineRef.current?.updateConfig(
      INSTRUMENTS[settings.instrument],
      settings.sensitivity,
      dynamicMinFreq,
    );
  }, [settings.instrument, settings.sensitivity, dynamicMinFreq]);

  // Update idle Manual target display immediately when string/tuning/A4/notation changes
  useEffect(() => {
    if (micStatus !== 'active') {
      const evaluated = matcherRef.current.evaluate({
        detectedHz: null,
        clarity: 0,
        inputLevel: 0,
        timestamp: Date.now(),
        mode: settings.mode,
        tuning: activeTuning,
        a4Hz: settings.a4Hz,
        accidentalPref: settings.accidentalPref,
        manualStringIndex,
        tunedStringIndices: tunedStrings,
      });
      setReading(evaluated.reading);
    }
  }, [
    micStatus,
    settings.mode,
    settings.a4Hz,
    settings.accidentalPref,
    activeTuning,
    manualStringIndex,
    tunedStrings,
  ]);

  const startMic = useCallback(async () => {
    await engineRef.current?.startMic();
  }, []);

  const stopMic = useCallback(() => {
    setIsManualLooping(false);
    engineRef.current?.stopMic();
    setIsSuppressedForTone(false);
  }, []);

  const toggleMic = useCallback(async () => {
    if (micStatus === 'active') {
      stopMic();
    } else {
      await startMic();
    }
  }, [micStatus, startMic, stopMic]);

  const playStringTone = useCallback(
    async (stringIndex: number, instrumentOverride?: InstrumentId) => {
      const target = tuningRef.current.strings[stringIndex];
      if (!target || !engineRef.current) return;

      const hz = midiToFrequency(target.midi, settingsRef.current.a4Hz);
      const inst = instrumentOverride ?? settingsRef.current.instrument;
      setPlayingStringIndex(stringIndex);

      if (playingClearTimerRef.current !== null) {
        window.clearTimeout(playingClearTimerRef.current);
      }

      const durationMs = await engineRef.current.playReferenceTone(hz, inst);
      playingClearTimerRef.current = window.setTimeout(() => {
        setPlayingStringIndex((curr) => (curr === stringIndex ? null : curr));
      }, Math.min(durationMs, 1100));
    },
    [],
  );

  const previewMidiTone = useCallback(
    async (midi: number, instrumentOverride?: InstrumentId) => {
      if (!engineRef.current) return;
      const hz = midiToFrequency(midi, settingsRef.current.a4Hz);
      await engineRef.current.playReferenceTone(
        hz,
        instrumentOverride ?? settingsRef.current.instrument,
      );
    },
    [],
  );

  const handleStringSelect = useCallback(
    async (stringIndex: number, currentMode: TunerMode, onSwitchToManual?: () => void) => {
      setManualStringIndex(stringIndex);
      matcherRef.current.resetLock();

      if (currentMode === 'auto' && onSwitchToManual) {
        // Tapping a peg in Auto mode plays a quick pitch preview and switches cleanly to Manual
        onSwitchToManual();
      }
      await playStringTone(stringIndex);
    },
    [playStringTone],
  );

  // Manual loop interval
  useEffect(() => {
    if (loopTimerRef.current !== null) {
      window.clearInterval(loopTimerRef.current);
      loopTimerRef.current = null;
    }

    if (!isManualLooping || settings.mode !== 'manual') {
      return;
    }

    const intervalMs = settings.instrument === 'ukulele' ? 1450 : 1850;
    void playStringTone(manualStringIndex);
    loopTimerRef.current = window.setInterval(() => {
      void playStringTone(manualIndexRef.current);
    }, intervalMs);

    return () => {
      if (loopTimerRef.current !== null) {
        window.clearInterval(loopTimerRef.current);
        loopTimerRef.current = null;
      }
    };
  }, [isManualLooping, settings.mode, settings.instrument, manualStringIndex, playStringTone]);

  const toggleManualLoop = useCallback(() => {
    setIsManualLooping((prev) => {
      if (prev) {
        engineRef.current?.stopReferenceTone();
      }
      return !prev;
    });
  }, []);

  const resetTunedStrings = useCallback(() => {
    setTunedStrings(new Set());
    matcherRef.current.reset();
  }, []);

  const allStringsTuned =
    tunedStrings.size >= activeTuning.strings.length && activeTuning.strings.length > 0;

  return {
    micStatus,
    micError,
    reading,
    isSuppressedForTone,
    manualStringIndex,
    isManualLooping,
    tunedStrings,
    playingStringIndex,
    allStringsTuned,
    startMic,
    stopMic,
    toggleMic,
    playStringTone,
    previewMidiTone,
    handleStringSelect,
    toggleManualLoop,
    resetTunedStrings,
  };
}
