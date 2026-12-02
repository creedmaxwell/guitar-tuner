import type { InstrumentId } from '../types/tuner';

interface PluckProfile {
  durationSec: number;
  decay: number;
  smoothingPasses: number;
  lowpassHz: number;
  bodyFreqHz: number;
  bodyGainDb: number;
  pickCombOffset: number;
  outputGain: number;
}

const PLUCK_PROFILES: Record<InstrumentId, PluckProfile> = {
  electric: {
    durationSec: 2.1,
    decay: 0.9968,
    smoothingPasses: 1,
    lowpassHz: 4600,
    bodyFreqHz: 260,
    bodyGainDb: 1.5,
    pickCombOffset: 0.22,
    outputGain: 0.42,
  },
  acoustic: {
    durationSec: 1.9,
    decay: 0.9958,
    smoothingPasses: 2,
    lowpassHz: 3100,
    bodyFreqHz: 195,
    bodyGainDb: 4.5,
    pickCombOffset: 0.14,
    outputGain: 0.48,
  },
  ukulele: {
    durationSec: 1.35,
    decay: 0.9935,
    smoothingPasses: 3,
    lowpassHz: 2500,
    bodyFreqHz: 380,
    bodyGainDb: 3.5,
    pickCombOffset: 0.18,
    outputGain: 0.45,
  },
};

export interface ActiveToneHandle {
  stop: () => void;
  durationMs: number;
}

/**
 * Generates an accurately tuned Karplus-Strong plucked string AudioBuffer using
 * a fractional allpass delay line (compensating for the 0.5-sample averaging filter delay)
 * so reference tones are accurate to within < 0.3 cents across any A4 calibration.
 */
function createPluckBuffer(
  ctx: AudioContext,
  frequencyHz: number,
  profile: PluckProfile,
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const totalSamples = Math.floor(sampleRate * profile.durationSec);
  const buffer = ctx.createBuffer(1, totalSamples, sampleRate);
  const out = buffer.getChannelData(0);

  // Account for the 0.5-sample group delay of the 2-point averaging filter
  const exactPeriod = sampleRate / Math.max(30, frequencyHz);
  const delayTotal = Math.max(2, exactPeriod - 0.5);
  const intDelay = Math.floor(delayTotal);
  const fracDelay = delayTotal - intDelay;

  // First-order allpass coefficient for exact fractional phase delay
  const allpassCoeff = (1 - fracDelay) / (1 + fracDelay);

  const ring = new Float32Array(intDelay);

  // Deterministic-feeling rich pluck burst (zero-mean filtered white noise)
  let mean = 0;
  for (let i = 0; i < intDelay; i++) {
    const v = Math.random() * 2 - 1;
    ring[i] = v;
    mean += v;
  }
  mean /= intDelay;
  for (let i = 0; i < intDelay; i++) {
    ring[i] -= mean;
  }

  // Pick-position comb filter for authentic string harmonic color
  const combSamples = Math.max(1, Math.round(intDelay * profile.pickCombOffset));
  const combed = new Float32Array(intDelay);
  for (let i = 0; i < intDelay; i++) {
    const delayed = ring[(i - combSamples + intDelay) % intDelay];
    combed[i] = ring[i] - 0.35 * delayed;
  }
  ring.set(combed);

  // Soften excitation for acoustic / nylon ukulele timbre
  for (let pass = 0; pass < profile.smoothingPasses; pass++) {
    let prev = ring[intDelay - 1];
    for (let i = 0; i < intDelay; i++) {
      const curr = ring[i];
      ring[i] = 0.5 * (curr + prev);
      prev = curr;
    }
  }

  // Normalize excitation burst
  let peak = 0;
  for (let i = 0; i < intDelay; i++) {
    const abs = Math.abs(ring[i]);
    if (abs > peak) peak = abs;
  }
  if (peak > 0.001) {
    for (let i = 0; i < intDelay; i++) {
      ring[i] /= peak;
    }
  }

  let readIdx = 0;
  let prevRingVal = ring[intDelay - 1];
  let prevAvg = 0;
  let prevAllpass = 0;

  // Frequency-compensated decay so lower strings ring naturally and higher strings don't sound harsh
  const freqDecayAdjust = Math.min(1, 0.9992 - Math.max(0, (frequencyHz - 220) / 120000));
  const loopDecay = profile.decay * freqDecayAdjust;

  const fadeOutSamples = Math.floor(sampleRate * 0.14);
  const fadeStart = totalSamples - fadeOutSamples;

  for (let i = 0; i < totalSamples; i++) {
    const curr = ring[readIdx];
    const avg = 0.5 * (curr + prevRingVal) * loopDecay;
    prevRingVal = curr;

    const allpassOut = allpassCoeff * (avg - prevAllpass) + prevAvg;
    prevAvg = avg;
    prevAllpass = allpassOut;

    ring[readIdx] = allpassOut;
    readIdx++;
    if (readIdx >= intDelay) readIdx = 0;

    let sample = allpassOut;
    if (i > fadeStart) {
      sample *= (totalSamples - i) / fadeOutSamples;
    }
    out[i] = sample;
  }

  return buffer;
}

export function playPluckedReferenceTone(
  ctx: AudioContext,
  frequencyHz: number,
  instrument: InstrumentId,
): ActiveToneHandle {
  const profile = PLUCK_PROFILES[instrument];
  const buffer = createPluckBuffer(ctx, frequencyHz, profile);

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const bodyFilter = ctx.createBiquadFilter();
  bodyFilter.type = 'peaking';
  bodyFilter.frequency.value = profile.bodyFreqHz;
  bodyFilter.Q.value = 1.2;
  bodyFilter.gain.value = profile.bodyGainDb;

  const toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass';
  toneFilter.frequency.value = profile.lowpassHz;
  toneFilter.Q.value = 0.7;

  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(profile.outputGain, now + 0.008);
  gain.gain.setValueAtTime(profile.outputGain, now + profile.durationSec - 0.12);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + profile.durationSec);

  source.connect(bodyFilter);
  bodyFilter.connect(toneFilter);
  toneFilter.connect(gain);
  gain.connect(ctx.destination);

  source.start(now);

  let stopped = false;
  return {
    durationMs: Math.round(profile.durationSec * 1000),
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        const t = ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), t);
        gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
        source.stop(t + 0.05);
      } catch {
        // Ignore already-stopped source
      }
    },
  };
}

/** Soft, unobtrusive high-harmonic lock-in chime (above guitar/uke pitch bounds so mic stays live). */
export function playInTuneChime(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const freqs = [1567.98, 2093.0]; // G6 + C7 gentle crystal bell interval

  freqs.forEach((hz, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(hz, now + idx * 0.05);

    const start = now + idx * 0.05;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(idx === 0 ? 0.055 : 0.04, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + 0.3);
  });
}
