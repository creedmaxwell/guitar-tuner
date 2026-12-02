import type {
  AccidentalPref,
  TunerMode,
  TunerReading,
  Tuning,
  TuningDirection,
} from '../types/tuner';
import {
  centsDifference,
  clampCents,
  formatMidiNote,
  formatStringTarget,
  frequencyToMidi,
  IN_TUNE_CENTS_TOLERANCE,
  IN_TUNE_HOLD_MS,
  midiToFrequency,
  resolveSpelling,
} from './music';

export interface EvaluatePitchParams {
  detectedHz: number | null;
  clarity: number;
  inputLevel: number;
  timestamp: number;
  mode: TunerMode;
  tuning: Tuning;
  a4Hz: number;
  accidentalPref: AccidentalPref;
  manualStringIndex: number;
  tunedStringIndices: ReadonlySet<number>;
}

export interface EvaluatedTunerFrame {
  reading: TunerReading;
  /** True on the exact edge where the active target transitions into locked-in state */
  justLockedIn: boolean;
  /** String index that just locked in (for Auto/Manual tuned checkmark tracking) */
  lockedStringIndex: number | null;
}

const AUTO_HYSTERESIS_CENTS = 35;
const LOCK_GRACE_MS = 160;
const LOCK_RELEASE_CENTS = 5.5;
const REARM_SILENCE_MS = 900;
const REARM_DRIFT_CENTS = 8;
const REARM_DRIFT_MS = 450;

export class StringMatcherEngine {
  private stickyStringIndex: number | null = null;
  private lockTargetKey: string | null = null;
  private lockStartTs: number | null = null;
  private lastInToleranceTs = 0;
  private driftStartTs: number | null = null;
  private hasEmittedLockForHold = false;

  reset(): void {
    this.stickyStringIndex = null;
    this.resetLock();
  }

  resetLock(): void {
    this.lockTargetKey = null;
    this.lockStartTs = null;
    this.lastInToleranceTs = 0;
    this.driftStartTs = null;
    this.hasEmittedLockForHold = false;
  }

  private pickAutoStringIndex(
    detectedHz: number,
    tuning: Tuning,
    a4Hz: number,
    tunedStringIndices: ReadonlySet<number>,
  ): number {
    let bestIdx = 0;
    let bestAbsCents = Infinity;

    for (let i = 0; i < tuning.strings.length; i++) {
      const targetHz = midiToFrequency(tuning.strings[i].midi, a4Hz);
      const absCents = Math.abs(centsDifference(detectedHz, targetHz));

      // Tie-breaker for tunings with duplicate notes (e.g. Ukulele Slack Key G4-C4-E4-G4):
      // Prefer the string not yet tuned, or keep the current sticky string.
      const isEffectivelyTied = Math.abs(absCents - bestAbsCents) < 1;
      if (isEffectivelyTied) {
        const bestTuned = tunedStringIndices.has(bestIdx);
        const currTuned = tunedStringIndices.has(i);
        if (bestTuned && !currTuned) {
          bestIdx = i;
          bestAbsCents = absCents;
        } else if (this.stickyStringIndex === i && bestTuned === currTuned) {
          bestIdx = i;
          bestAbsCents = absCents;
        }
      } else if (absCents < bestAbsCents) {
        bestAbsCents = absCents;
        bestIdx = i;
      }
    }

    // Apply hysteresis so the active string does not flicker when near a midpoint
    if (
      this.stickyStringIndex !== null &&
      this.stickyStringIndex >= 0 &&
      this.stickyStringIndex < tuning.strings.length &&
      this.stickyStringIndex !== bestIdx
    ) {
      const stickyTargetHz = midiToFrequency(tuning.strings[this.stickyStringIndex].midi, a4Hz);
      const stickyAbsCents = Math.abs(centsDifference(detectedHz, stickyTargetHz));
      if (stickyAbsCents - bestAbsCents < AUTO_HYSTERESIS_CENTS) {
        bestIdx = this.stickyStringIndex;
      }
    }

    this.stickyStringIndex = bestIdx;
    return bestIdx;
  }

  evaluate(params: EvaluatePitchParams): EvaluatedTunerFrame {
    const {
      detectedHz,
      clarity,
      inputLevel,
      timestamp,
      mode,
      tuning,
      a4Hz,
      accidentalPref,
      manualStringIndex,
      tunedStringIndices,
    } = params;

    const safeManualIdx = Math.max(
      0,
      Math.min(tuning.strings.length - 1, manualStringIndex),
    );

    // Idle state (no detected pitch)
    if (detectedHz === null) {
      // Only re-arm the lock chime after genuine silence (prevents double-dings on brief dips)
      const silenceThreshold = this.hasEmittedLockForHold ? REARM_SILENCE_MS : LOCK_GRACE_MS;
      if (timestamp - this.lastInToleranceTs > silenceThreshold) {
        this.resetLock();
      }

      if (mode === 'manual') {
        const target = tuning.strings[safeManualIdx];
        const formatted = formatStringTarget(target, accidentalPref, tuning.preferredAccidental);
        return {
          reading: {
            hasSignal: false,
            detectedHz: null,
            targetHz: midiToFrequency(target.midi, a4Hz),
            noteName: formatted.display,
            noteAscii: formatted.ascii,
            octave: formatted.octave,
            cents: 0,
            clampedCents: 0,
            activeStringIndex: safeManualIdx,
            direction: 'idle',
            isWithinTolerance: false,
            isLockedIn: false,
            lockProgress: 0,
            inputLevel,
            clarity: 0,
          },
          justLockedIn: false,
          lockedStringIndex: null,
        };
      }

      return {
        reading: {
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
          inputLevel,
          clarity: 0,
        },
        justLockedIn: false,
        lockedStringIndex: null,
      };
    }

    // Active signal evaluation
    let activeStringIndex: number | null = null;
    let targetHz: number;
    let noteName: string;
    let noteAscii: string;
    let octave: number;
    let targetKey: string;

    if (mode === 'chromatic') {
      const midiFloat = frequencyToMidi(detectedHz, a4Hz);
      const nearestMidi = Math.round(midiFloat);
      targetHz = midiToFrequency(nearestMidi, a4Hz);
      const spelling = resolveSpelling(accidentalPref, 'sharp');
      const formatted = formatMidiNote(nearestMidi, spelling);
      noteName = formatted.display;
      noteAscii = formatted.ascii;
      octave = formatted.octave;
      targetKey = `chromatic:${nearestMidi}`;
    } else {
      const idx =
        mode === 'manual'
          ? safeManualIdx
          : this.pickAutoStringIndex(detectedHz, tuning, a4Hz, tunedStringIndices);

      activeStringIndex = idx;
      const target = tuning.strings[idx];
      targetHz = midiToFrequency(target.midi, a4Hz);
      const formatted = formatStringTarget(target, accidentalPref, tuning.preferredAccidental);
      noteName = formatted.display;
      noteAscii = formatted.ascii;
      octave = formatted.octave;
      targetKey = `${mode}:${tuning.id}:${idx}:${target.midi}`;
    }

    const cents = centsDifference(detectedHz, targetHz);
    const clampedCents = clampCents(cents, 50);
    const isWithinTolerance = Math.abs(cents) <= IN_TUNE_CENTS_TOLERANCE;

    const direction: TuningDirection = isWithinTolerance
      ? 'in-tune'
      : cents < 0
        ? 'flat'
        : 'sharp';

    // Lock-in hold tracking (±3¢ sustained for ~400ms)
    let isLockedIn = false;
    let lockProgress = 0;
    let justLockedIn = false;
    let lockedStringIndex: number | null = null;

    if (this.lockTargetKey !== targetKey) {
      this.lockTargetKey = targetKey;
      this.lockStartTs = null;
      this.driftStartTs = null;
      this.hasEmittedLockForHold = false;
    }

    // Once locked in, allow a slightly wider ±5.5¢ hold band so natural string decay wobble
    // keeps the indicator steady without flickering or re-triggering the lock chime.
    const holdsLock = this.hasEmittedLockForHold && Math.abs(cents) <= LOCK_RELEASE_CENTS;

    if (isWithinTolerance || holdsLock) {
      this.driftStartTs = null;
      if (this.lockStartTs === null) {
        this.lockStartTs = timestamp;
      }
      this.lastInToleranceTs = timestamp;
      const heldMs = timestamp - this.lockStartTs;
      lockProgress = this.hasEmittedLockForHold
        ? 1
        : Math.max(0, Math.min(1, heldMs / IN_TUNE_HOLD_MS));
      if (this.hasEmittedLockForHold || heldMs >= IN_TUNE_HOLD_MS) {
        isLockedIn = true;
        if (!this.hasEmittedLockForHold) {
          this.hasEmittedLockForHold = true;
          justLockedIn = true;
          lockedStringIndex = activeStringIndex;
        }
      }
    } else if (this.hasEmittedLockForHold) {
      // Require sustained out-of-tune drift (> ±8¢ for 450ms) before re-arming the lock chime
      if (Math.abs(cents) > REARM_DRIFT_CENTS) {
        if (this.driftStartTs === null) {
          this.driftStartTs = timestamp;
        }
        if (timestamp - this.driftStartTs > REARM_DRIFT_MS) {
          this.lockStartTs = null;
          this.driftStartTs = null;
          this.hasEmittedLockForHold = false;
        }
      } else {
        this.driftStartTs = null;
      }
    } else if (timestamp - this.lastInToleranceTs > LOCK_GRACE_MS) {
      this.lockStartTs = null;
    } else if (this.lockStartTs !== null) {
      // Short grace period during tiny transient flicker while building lock progress
      const heldMs = this.lastInToleranceTs - this.lockStartTs;
      lockProgress = Math.max(0, Math.min(1, heldMs / IN_TUNE_HOLD_MS));
    }

    return {
      reading: {
        hasSignal: true,
        detectedHz,
        targetHz,
        noteName,
        noteAscii,
        octave,
        cents,
        clampedCents,
        activeStringIndex,
        direction,
        isWithinTolerance,
        isLockedIn,
        lockProgress,
        inputLevel,
        clarity,
      },
      justLockedIn,
      lockedStringIndex,
    };
  }
}
