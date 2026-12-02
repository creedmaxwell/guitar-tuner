import type { InstrumentConfig, RawPitchFrame, SensitivityPreset } from '../types/tuner';

export const SENSITIVITY_RMS_GATE: Record<SensitivityPreset, number> = {
  quiet: 0.0012,
  normal: 0.003,
  noisy: 0.0095,
};

export interface PitchDetectOptions {
  sampleRate: number;
  instrument: InstrumentConfig;
  sensitivity: SensitivityPreset;
  /** True when already tracking an active note — lowers gate & slightly relaxes YIN dip threshold to hold sustain tails */
  isTracking?: boolean;
  /** Optional lower frequency floor override (e.g. derived from lowest string in current tuning) */
  minFreqOverride?: number;
  /** Optional reusable buffer to avoid allocations in the animation loop */
  scratchBuffer?: Float32Array;
  timestamp?: number;
}

/** Normalize raw RMS amplitude to a 0..1 logarithmic visual meter scale. */
export function rmsToInputLevel(rms: number): number {
  if (rms <= 0.0003) return 0;
  const scaled = Math.log10(1 + rms * 95) / Math.log10(96);
  return Math.max(0, Math.min(1, scaled));
}

/**
 * YIN fundamental frequency estimator with:
 * - DC-compensated RMS noise gate scaled by room sensitivity & instrument type
 * - Octave-error guarding against dominant 2nd/3rd harmonics (critical for guitars)
 * - Parabolic sub-sample interpolation (< 0.2 cents accuracy across guitar & ukulele range)
 */
export function detectPitchYIN(
  samples: Float32Array,
  options: PitchDetectOptions,
): RawPitchFrame {
  const { sampleRate, instrument, sensitivity } = options;
  const timestamp = options.timestamp ?? Date.now();
  const n = samples.length;

  if (n < 512) {
    return { frequencyHz: null, clarity: 0, rms: 0, timestamp };
  }

  // Compute mean (DC offset) and RMS energy
  let mean = 0;
  for (let i = 0; i < n; i++) {
    mean += samples[i];
  }
  mean /= n;

  let energy = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i] - mean;
    energy += v * v;
  }
  const rms = Math.sqrt(energy / n);

  const baseGate = SENSITIVITY_RMS_GATE[sensitivity] * instrument.gateMultiplier;
  // Gate hysteresis: hold decaying string sustain down to 55% of the initial attack threshold
  const effectiveGate = options.isTracking ? baseGate * 0.55 : baseGate;
  if (rms < effectiveGate) {
    return { frequencyHz: null, clarity: 0, rms, timestamp };
  }

  const minFreqHz = Math.max(
    35,
    Math.min(320, options.minFreqOverride ?? instrument.minFreqHz),
  );
  const maxFreqHz = instrument.maxFreqHz;

  const halfLen = Math.min(Math.floor(n / 2), 2048);
  const tauMin = Math.max(2, Math.floor(sampleRate / maxFreqHz));
  const tauMax = Math.min(halfLen - 2, Math.ceil(sampleRate / minFreqHz));

  if (tauMax <= tauMin + 2) {
    return { frequencyHz: null, clarity: 0, rms, timestamp };
  }

  const cmndf =
    options.scratchBuffer && options.scratchBuffer.length > tauMax + 1
      ? options.scratchBuffer
      : new Float32Array(tauMax + 2);

  cmndf[0] = 1;
  let runningSum = 0;

  // Step 1 & 2: Difference function + cumulative mean normalized difference (CMNDF)
  for (let tau = 1; tau <= tauMax; tau++) {
    let diff = 0;
    for (let j = 0; j < halfLen; j++) {
      const d = samples[j] - samples[j + tau];
      diff += d * d;
    }
    runningSum += diff;
    cmndf[tau] = runningSum > 0 ? (diff * tau) / runningSum : 1;
  }

  // Step 3: Absolute threshold search for first local minimum
  const threshold = options.isTracking
    ? Math.min(0.32, instrument.yinThreshold + 0.07)
    : instrument.yinThreshold;
  let bestTau = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 <= tauMax && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    return { frequencyHz: null, clarity: 0, rms, timestamp };
  }

  // Step 4: Octave-error guard for dominant 2nd/3rd harmonics (common on unplugged electric & low acoustic strings).
  // Only consider a longer multiple period if the current dip is noticeably imperfect (> 0.035) AND the multiple
  // period is both relatively and absolutely much cleaner (preventing false sub-octave drops on clean waveforms
  // where fractional-sample rounding causes cmndf[tau] ≈ 0.0002 vs cmndf[2*tau] ≈ 0.0001).
  const refineHarmonic = (mult: number, requiredRatio: number): void => {
    const currentDip = cmndf[bestTau];
    if (currentDip <= 0.035) return;

    const approx = bestTau * mult;
    if (approx + 2 > tauMax) return;
    let localBest = approx;
    const lo = Math.max(tauMin, approx - 3);
    const hi = Math.min(tauMax, approx + 3);
    for (let t = lo; t <= hi; t++) {
      if (cmndf[t] < cmndf[localBest]) {
        localBest = t;
      }
    }
    const candidateDip = cmndf[localBest];
    if (
      candidateDip < threshold &&
      currentDip - candidateDip > 0.035 &&
      candidateDip < currentDip * requiredRatio
    ) {
      bestTau = localBest;
    }
  };

  refineHarmonic(2, 0.65);
  refineHarmonic(3, 0.5);

  const dipVal = cmndf[bestTau];
  const clarity = Math.max(0, Math.min(1, 1 - dipVal));
  const minClarity = options.isTracking ? 0.66 : 0.72;
  if (clarity < minClarity) {
    return { frequencyHz: null, clarity, rms, timestamp };
  }

  // Step 5: Parabolic interpolation for sub-sample precision
  let refinedTau = bestTau;
  if (bestTau > 1 && bestTau < tauMax) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * (s0 - 2 * s1 + s2);
    if (Math.abs(denom) > 1e-12) {
      const delta = (s0 - s2) / denom;
      if (Math.abs(delta) <= 1) {
        refinedTau = bestTau + delta;
      }
    }
  }

  const frequencyHz = sampleRate / refinedTau;
  if (frequencyHz < minFreqHz * 0.92 || frequencyHz > maxFreqHz * 1.05) {
    return { frequencyHz: null, clarity: 0, rms, timestamp };
  }

  return {
    frequencyHz,
    clarity,
    rms,
    timestamp,
  };
}

/**
 * Median + logarithmic EMA pitch smoother so the meter needle feels rock-steady
 * while snapping immediately when the player plucks a different string.
 */
export class PitchSmoother {
  private readonly history: number[] = [];
  private readonly windowSize: number;
  private readonly alpha: number;
  private smoothedHz: number | null = null;
  private lastValidTs = 0;

  constructor(windowSize = 5, alpha = 0.36) {
    this.windowSize = windowSize;
    this.alpha = alpha;
  }

  reset(): void {
    this.history.length = 0;
    this.smoothedHz = null;
    this.lastValidTs = 0;
  }

  hasActivePitch(): boolean {
    return this.smoothedHz !== null;
  }

  update(frequencyHz: number | null, timestamp: number): number | null {
    if (frequencyHz === null) {
      // Allow 340ms coasting across natural guitar string beating dips
      if (this.smoothedHz !== null && timestamp - this.lastValidTs > 340) {
        this.reset();
      }
      return this.smoothedHz;
    }

    // If the pitch jumped by more than ~80 cents (player plucked a new string), snap immediately
    if (this.smoothedHz !== null) {
      const jumpCents = Math.abs(1200 * Math.log2(frequencyHz / this.smoothedHz));
      if (jumpCents > 80) {
        this.history.length = 0;
        this.smoothedHz = frequencyHz;
        this.history.push(frequencyHz);
        this.lastValidTs = timestamp;
        return this.smoothedHz;
      }
    }

    this.lastValidTs = timestamp;
    this.history.push(frequencyHz);
    if (this.history.length > this.windowSize) {
      this.history.shift();
    }

    const sorted = [...this.history].sort((a, b) => a - b);
    const medianHz = sorted[Math.floor(sorted.length / 2)];

    if (this.smoothedHz === null) {
      this.smoothedHz = medianHz;
    } else {
      // Smooth in log-frequency space (linear in cents)
      const logPrev = Math.log2(this.smoothedHz);
      const logNext = Math.log2(medianHz);
      this.smoothedHz = Math.pow(2, logPrev + this.alpha * (logNext - logPrev));
    }

    return this.smoothedHz;
  }
}
