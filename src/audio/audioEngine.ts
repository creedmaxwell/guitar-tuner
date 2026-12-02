import type { InstrumentConfig, InstrumentId, RawPitchFrame, SensitivityPreset } from '../types/tuner';
import { detectPitchYIN, PitchSmoother, rmsToInputLevel } from '../core/pitchDetector';
import {
  playInTuneChime,
  playPluckedReferenceTone,
  type ActiveToneHandle,
} from './pluckSynth';

export type MicStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'interrupted'
  | 'denied'
  | 'unsupported'
  | 'error';

export interface AudioFrameCallbackPayload {
  raw: RawPitchFrame;
  smoothedHz: number | null;
  inputLevel: number;
  isSuppressedForTone: boolean;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

type WebkitWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

const PREAMP_GAIN_BY_SENSITIVITY: Record<SensitivityPreset, number> = {
  quiet: 3.8,
  normal: 3.0,
  noisy: 1.8,
};

export class TunerAudioEngine {
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private highpassFilter: BiquadFilterNode | null = null;
  private lowpassFilter: BiquadFilterNode | null = null;
  private preampGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private silentSink: GainNode | null = null;
  private timeDomainBuffer = new Float32Array(4096);
  private yinScratch = new Float32Array(2052);
  private smoother = new PitchSmoother(3, 0.48);

  private rafId: number | null = null;
  private lastProcessPerfMs = 0;
  private zeroSignalSincePerfMs: number | null = null;
  private needsFreshSession = false;
  private activeTone: ActiveToneHandle | null = null;
  private suppressMicUntilMs = 0;

  private status: MicStatus = 'idle';
  private errorMessage: string | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;

  private instrument: InstrumentConfig;
  private sensitivity: SensitivityPreset;
  private minFreqOverride: number | undefined;

  private onFrame: ((payload: AudioFrameCallbackPayload) => void) | null = null;
  private onStatusChange: ((status: MicStatus, errorMessage: string | null) => void) | null = null;

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      // iOS Safari permanently detaches/interrupts the mic route when the screen locks.
      // Tear down the old stream & context cleanly so the next tap starts a fresh working session.
      if (this.status === 'active' || this.status === 'requesting') {
        this.suspendForBackground('Screen locked — tap to resume microphone.');
      }
      void this.releaseWakeLock();
    } else if (document.visibilityState === 'visible') {
      if (this.status === 'active') {
        void this.handleReturnToForeground();
      }
    }
  };

  private readonly handlePageHide = () => {
    if (this.status === 'active' || this.status === 'requesting') {
      this.suspendForBackground('App paused — tap to resume microphone.');
    }
    void this.releaseWakeLock();
  };

  constructor(instrument: InstrumentConfig, sensitivity: SensitivityPreset) {
    this.instrument = instrument;
    this.sensitivity = sensitivity;
  }

  setCallbacks(
    onFrame: (payload: AudioFrameCallbackPayload) => void,
    onStatusChange: (status: MicStatus, errorMessage: string | null) => void,
  ): void {
    this.onFrame = onFrame;
    this.onStatusChange = onStatusChange;
  }

  updateConfig(
    instrument: InstrumentConfig,
    sensitivity: SensitivityPreset,
    minFreqOverride?: number,
  ): void {
    this.instrument = instrument;
    this.sensitivity = sensitivity;
    this.minFreqOverride = minFreqOverride;
    this.applyFilterAndGainSettings();
  }

  private applyFilterAndGainSettings(immediate = false): void {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const isUke = this.instrument.group === 'ukulele';

    if (this.highpassFilter) {
      const hpHz = isUke ? 115 : 44;
      if (immediate) {
        this.highpassFilter.frequency.value = hpHz;
      } else {
        this.highpassFilter.frequency.setTargetAtTime(hpHz, now, 0.02);
      }
    }
    if (this.lowpassFilter) {
      const lpHz = isUke ? 2200 : 1650;
      if (immediate) {
        this.lowpassFilter.frequency.value = lpHz;
      } else {
        this.lowpassFilter.frequency.setTargetAtTime(lpHz, now, 0.02);
      }
    }
    if (this.preampGain) {
      const baseGain = PREAMP_GAIN_BY_SENSITIVITY[this.sensitivity];
      // Slight extra preamp boost for electric guitar (especially unplugged)
      const instBoost = this.instrument.id === 'electric' ? 1.25 : 1.0;
      const targetGain = baseGain * instBoost;
      if (immediate) {
        this.preampGain.gain.value = targetGain;
      } else {
        this.preampGain.gain.setTargetAtTime(targetGain, now, 0.02);
      }
    }
  }

  resetSmoother(): void {
    this.smoother.reset();
  }

  getStatus(): MicStatus {
    return this.status;
  }

  private setStatus(next: MicStatus, message: string | null = null): void {
    this.status = next;
    this.errorMessage = message;
    this.onStatusChange?.(next, message);
  }

  private suspendForBackground(message: string): void {
    this.stopLoop();
    this.stopReferenceTone();
    this.teardownStream();
    this.discardAudioContext();
    this.smoother.reset();
    this.needsFreshSession = true;
    this.setStatus('interrupted', message);
  }

  private discardAudioContext(): void {
    const oldCtx = this.audioCtx;
    this.audioCtx = null;
    if (oldCtx) {
      oldCtx.onstatechange = null;
      // Fire-and-forget close: awaiting close() on a wedged iOS context can hang indefinitely
      void oldCtx.close().catch(() => {});
    }
  }

  private ensureAudioContext(forceFresh = false): AudioContext {
    if (
      forceFresh ||
      (this.audioCtx &&
        (this.audioCtx.state === 'closed' ||
          (this.audioCtx.state as string) === 'interrupted'))
    ) {
      this.teardownStream();
      this.discardAudioContext();
    }

    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!Ctx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }
      this.audioCtx = new Ctx({ latencyHint: 'interactive' });
      const createdCtx = this.audioCtx;
      createdCtx.onstatechange = () => {
        if (this.audioCtx !== createdCtx) return;
        if (
          this.status === 'active' &&
          (createdCtx.state === 'suspended' || (createdCtx.state as string) === 'interrupted')
        ) {
          this.suspendForBackground('Microphone paused by system — tap to resume.');
        }
      };
    }
    return this.audioCtx;
  }

  private async resumeContextWithTimeout(ctx: AudioContext): Promise<void> {
    if (ctx.state === 'running') return;
    await Promise.race([
      ctx.resume(),
      new Promise<void>((_, reject) => {
        window.setTimeout(() => reject(new Error('AudioContext resume timed out')), 1500);
      }),
    ]);
  }

  async startMic(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true;
      const msg = isSecure
        ? 'Microphone access is not supported in this browser.'
        : 'Microphone access requires HTTPS on iPhone. Open this app over an HTTPS URL.';
      this.setStatus('unsupported', msg);
      return false;
    }

    const shouldRebuild =
      this.needsFreshSession ||
      this.status === 'interrupted' ||
      this.status === 'error' ||
      this.status === 'denied';

    this.setStatus('requesting', null);

    try {
      // Always start with a brand-new AudioContext & MediaStream after lock/interruption/error
      // (identical clean slate to a full page refresh on iOS Safari).
      let ctx = this.ensureAudioContext(shouldRebuild);
      try {
        await this.resumeContextWithTimeout(ctx);
      } catch {
        ctx = this.ensureAudioContext(true);
        await this.resumeContextWithTimeout(ctx);
      }

      const audioTracks = this.mediaStream?.getAudioTracks() ?? [];
      const hasHealthyTrack =
        !shouldRebuild &&
        audioTracks.some((t) => t.readyState === 'live' && !t.muted) &&
        this.analyser !== null;

      if (!hasHealthyTrack) {
        this.teardownStream();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 1,
          },
          video: false,
        });

        this.mediaStream = stream;
        const track = stream.getAudioTracks()[0];
        if (track) {
          track.onended = () => {
            if (this.status === 'active') {
              this.suspendForBackground('Microphone connection ended — tap to resume.');
            }
          };
          track.onmute = () => {
            if (this.status === 'active') {
              this.suspendForBackground('Microphone muted by system — tap to resume.');
            }
          };
        }

        const source = ctx.createMediaStreamSource(stream);

        // Bandpass pre-filtering strips low-end room rumble (<44Hz) and high-frequency mic hiss (>1.65kHz),
        // dramatically boosting signal-to-noise ratio during the decaying sustain tail of a plucked string.
        const highpass = ctx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.Q.value = 0.707;

        const lowpass = ctx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.Q.value = 0.707;

        // Clean linear software preamp compensates for iOS Safari's quiet raw mic gain when AGC is disabled
        const preamp = ctx.createGain();

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0;

        // Zero-gain sink keeps WebKit / iOS Safari continuously pulling audio frames
        // through BiquadFilterNode + GainNode -> AnalyserNode without outputting any sound.
        const silentSink = ctx.createGain();
        silentSink.gain.value = 0;

        source.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(preamp);
        preamp.connect(analyser);
        analyser.connect(silentSink);
        silentSink.connect(ctx.destination);

        this.sourceNode = source;
        this.highpassFilter = highpass;
        this.lowpassFilter = lowpass;
        this.preampGain = preamp;
        this.analyser = analyser;
        this.silentSink = silentSink;
        this.timeDomainBuffer = new Float32Array(analyser.fftSize);
        this.applyFilterAndGainSettings(true);
      }

      this.needsFreshSession = false;
      this.zeroSignalSincePerfMs = null;
      this.smoother.reset();
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      window.removeEventListener('pagehide', this.handlePageHide);
      window.addEventListener('pagehide', this.handlePageHide);

      this.setStatus('active', null);
      void this.requestWakeLock();
      this.startLoop();
      return true;
    } catch (err) {
      this.needsFreshSession = true;
      this.teardownStream();
      this.discardAudioContext();
      const domErr = err as DOMException | Error;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        this.setStatus(
          'denied',
          'Microphone permission was denied. Allow microphone access in Safari / iOS Settings to tune.',
        );
      } else if (domErr?.name === 'NotFoundError') {
        this.setStatus('error', 'No microphone was detected on this device.');
      } else {
        this.setStatus('error', domErr?.message || 'Unable to start microphone.');
      }
      return false;
    }
  }

  private async handleReturnToForeground(): Promise<void> {
    if (this.status !== 'active') return;

    const audioTracks = this.mediaStream?.getAudioTracks() ?? [];
    const hasHealthyTrack = audioTracks.some((t) => t.readyState === 'live' && !t.muted);

    if (!hasHealthyTrack || !this.audioCtx || this.audioCtx.state !== 'running') {
      this.suspendForBackground('Returned to app — tap to resume microphone.');
      return;
    }

    void this.requestWakeLock();
    this.startLoop();
  }

  stopMic(): void {
    this.stopLoop();
    this.teardownStream();
    this.smoother.reset();
    this.zeroSignalSincePerfMs = null;
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pagehide', this.handlePageHide);
    void this.releaseWakeLock();
    this.setStatus('idle', null);
  }

  /** Play an instrument-matched reference tone and automatically suppress mic feedback during playback. */
  async playReferenceTone(frequencyHz: number, instrumentId: InstrumentId): Promise<number> {
    const ctx = this.ensureAudioContext();
    if (ctx.state !== 'running') {
      await ctx.resume();
    }

    this.activeTone?.stop();
    const handle = playPluckedReferenceTone(ctx, frequencyHz, instrumentId);
    this.activeTone = handle;

    // Suppress mic detection while the speaker tone is loud so the iPhone speaker doesn't trick the tuner
    const suppressMs = instrumentId === 'ukulele' ? 950 : 1250;
    this.suppressMicUntilMs = performance.now() + suppressMs;
    this.smoother.reset();
    return handle.durationMs;
  }

  stopReferenceTone(): void {
    this.activeTone?.stop();
    this.activeTone = null;
    this.suppressMicUntilMs = 0;
  }

  playLockChime(): void {
    if (!this.audioCtx || this.audioCtx.state !== 'running') return;
    // The lock chime uses soft high harmonics above guitar/ukulele detection ceilings,
    // so the mic stays continuously live without cutting out or resetting pitch lock.
    playInTuneChime(this.audioCtx);
  }

  private startLoop(): void {
    if (this.rafId !== null) return;

    const tick = () => {
      if (this.status !== 'active' || !this.analyser || !this.audioCtx) {
        this.rafId = null;
        return;
      }

      const nowPerf = performance.now();
      // Cap YIN analysis at ~40 Hz (every 24ms) so 120Hz ProMotion iPhones stay silky smooth
      if (nowPerf - this.lastProcessPerfMs < 24) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }
      this.lastProcessPerfMs = nowPerf;

      const nowEpoch = Date.now();
      this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);

      const isSuppressed = nowPerf < this.suppressMicUntilMs;

      if (isSuppressed) {
        this.zeroSignalSincePerfMs = null;
        this.onFrame?.({
          raw: { frequencyHz: null, clarity: 0, rms: 0, timestamp: nowEpoch },
          smoothedHz: null,
          inputLevel: 0,
          isSuppressedForTone: true,
        });
      } else {
        const raw = detectPitchYIN(this.timeDomainBuffer, {
          sampleRate: this.audioCtx.sampleRate,
          instrument: this.instrument,
          sensitivity: this.sensitivity,
          isTracking: this.smoother.hasActivePitch(),
          minFreqOverride: this.minFreqOverride,
          scratchBuffer: this.yinScratch,
          timestamp: nowEpoch,
        });

        // Dead-stream watchdog: a real live MEMS microphone always has tiny thermal noise (>0 RMS).
        // If iOS silently detaches the capture route and feeds pure exact zeros for >2s, prompt a clean reconnect.
        if (raw.rms === 0) {
          if (this.zeroSignalSincePerfMs === null) {
            this.zeroSignalSincePerfMs = nowPerf;
          } else if (nowPerf - this.zeroSignalSincePerfMs > 2000) {
            this.suspendForBackground('Microphone disconnected by iOS — tap to reconnect.');
            return;
          }
        } else {
          this.zeroSignalSincePerfMs = null;
        }

        const smoothedHz = this.smoother.update(raw.frequencyHz, nowEpoch);
        const inputLevel = rmsToInputLevel(raw.rms);

        this.onFrame?.({
          raw,
          smoothedHz,
          inputLevel,
          isSuppressedForTone: false,
        });
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private teardownStream(): void {
    for (const node of [
      this.sourceNode,
      this.highpassFilter,
      this.lowpassFilter,
      this.preampGain,
      this.analyser,
      this.silentSink,
    ]) {
      try {
        node?.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    this.sourceNode = null;
    this.highpassFilter = null;
    this.lowpassFilter = null;
    this.preampGain = null;
    this.analyser = null;
    this.silentSink = null;

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
  }

  private async requestWakeLock(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock || (this.wakeLock && !this.wakeLock.released)) return;
      this.wakeLock = await nav.wakeLock.request('screen');
    } catch {
      // Wake Lock is best-effort (may fail in Low Power Mode on iOS)
    }
  }

  private async releaseWakeLock(): Promise<void> {
    try {
      if (this.wakeLock && !this.wakeLock.released) {
        await this.wakeLock.release();
      }
    } catch {
      // Ignore wake lock release errors
    } finally {
      this.wakeLock = null;
    }
  }

  dispose(): void {
    this.stopReferenceTone();
    this.stopMic();
    this.discardAudioContext();
  }

  getErrorMessage(): string | null {
    return this.errorMessage;
  }
}
