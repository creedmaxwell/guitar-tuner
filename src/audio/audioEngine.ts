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

export class TunerAudioEngine {
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeDomainBuffer = new Float32Array(4096);
  private yinScratch = new Float32Array(2052);
  private smoother = new PitchSmoother(5, 0.36);

  private rafId: number | null = null;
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
    if (document.visibilityState === 'visible') {
      void this.handleReturnToForeground();
    } else {
      void this.releaseWakeLock();
    }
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

  private ensureAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const Ctx = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
      if (!Ctx) {
        throw new Error('Web Audio API is not supported in this browser.');
      }
      this.audioCtx = new Ctx({ latencyHint: 'interactive' });
      this.audioCtx.onstatechange = () => {
        if (
          this.status === 'active' &&
          this.audioCtx &&
          (this.audioCtx.state === 'suspended' || (this.audioCtx.state as string) === 'interrupted')
        ) {
          this.setStatus('interrupted', 'Microphone paused by system. Tap to resume.');
        }
      };
    }
    return this.audioCtx;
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

    this.setStatus('requesting', null);

    try {
      const ctx = this.ensureAudioContext();
      if (ctx.state !== 'running') {
        await ctx.resume();
      }

      // Reuse live stream if tracks are still active
      const hasLiveTrack =
        this.mediaStream?.getAudioTracks().some((t) => t.readyState === 'live') ?? false;

      if (!hasLiveTrack) {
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
              this.setStatus('interrupted', 'Microphone connection ended. Tap to resume.');
            }
          };
        }

        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0;

        source.connect(analyser);
        this.sourceNode = source;
        this.analyser = analyser;
        this.timeDomainBuffer = new Float32Array(analyser.fftSize);
      }

      this.smoother.reset();
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);

      this.setStatus('active', null);
      void this.requestWakeLock();
      this.startLoop();
      return true;
    } catch (err) {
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
    if (this.status !== 'active' && this.status !== 'interrupted') return;

    const hasLiveTrack =
      this.mediaStream?.getAudioTracks().some((t) => t.readyState === 'live') ?? false;

    if (!hasLiveTrack) {
      this.setStatus('interrupted', 'Returned to app — tap to reconnect microphone.');
      return;
    }

    try {
      if (this.audioCtx && this.audioCtx.state !== 'running') {
        await this.audioCtx.resume();
      }
      if (this.audioCtx?.state === 'running') {
        this.setStatus('active', null);
        void this.requestWakeLock();
        this.startLoop();
      } else {
        this.setStatus('interrupted', 'Tap to resume microphone listening.');
      }
    } catch {
      this.setStatus('interrupted', 'Tap to resume microphone listening.');
    }
  }

  stopMic(): void {
    this.stopLoop();
    this.teardownStream();
    this.smoother.reset();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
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
    playInTuneChime(this.audioCtx);
    // Brief suppression so the chime itself never perturbs the needle
    this.suppressMicUntilMs = Math.max(this.suppressMicUntilMs, performance.now() + 260);
  }

  private startLoop(): void {
    if (this.rafId !== null) return;

    const tick = () => {
      if (this.status !== 'active' || !this.analyser || !this.audioCtx) {
        this.rafId = null;
        return;
      }

      const nowPerf = performance.now();
      const nowEpoch = Date.now();
      this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);

      const isSuppressed = nowPerf < this.suppressMicUntilMs;

      if (isSuppressed) {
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
          minFreqOverride: this.minFreqOverride,
          scratchBuffer: this.yinScratch,
          timestamp: nowEpoch,
        });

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
    try {
      this.sourceNode?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.sourceNode = null;
    this.analyser = null;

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
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  getErrorMessage(): string | null {
    return this.errorMessage;
  }
}
