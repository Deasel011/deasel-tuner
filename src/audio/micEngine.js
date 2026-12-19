/**
 * Web Audio API microphone capture engine.
 * Disables browser speech DSP (echo cancellation / AGC / noise suppression) so
 * guitar fundamentals and harmonics arrive uncorrupted, applies a gentle guitar
 * bandpass (50 Hz - 1200 Hz), and manages Screen Wake Lock while tuning.
 */

import { detectPitchYIN, PitchSmoother } from './pitchDetector.js';

export class MicTunerEngine {
  constructor(onReading, onStatusChange) {
    this.onReading = onReading;
    this.onStatusChange = onStatusChange;

    this.audioContext = null;
    this.stream = null;
    this.source = null;
    this.analyser = null;
    this.buffer = null;
    this.rafId = null;
    this.running = false;

    this.smoother = new PitchSmoother({ windowSize: 5, alpha: 0.28 });
    this.lastDetectedTime = 0;
    this.holdMs = 900;
    this.wakeLock = null;

    this._handleVisibilityChange = this._handleVisibilityChange.bind(this);
  }

  get isRunning() {
    return this.running;
  }

  async start() {
    if (this.running) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Microphone access is unavailable in this browser or context. Open Deasel Tuner over HTTPS or localhost.'
      );
    }

    this.onStatusChange?.('requesting');

    // Request raw uncolored audio ideal for musical instrument pitch detection
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err) {
      if (err.name === 'OverconstrainedError') {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } else {
        this.onStatusChange?.('idle');
        throw err;
      }
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);

    // Subtle guitar-band conditioning: strip sub-50Hz rumble and >1200Hz pick transient fizz
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.value = 50;
    highpass.Q.value = 0.707;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1200;
    lowpass.Q.value = 0.707;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0;

    source.connect(highpass);
    highpass.connect(lowpass);
    lowpass.connect(analyser);
    // Intentionally NOT connected to ctx.destination to avoid acoustic feedback

    this.stream = stream;
    this.audioContext = ctx;
    this.source = source;
    this.analyser = analyser;
    this.buffer = new Float32Array(analyser.fftSize);
    this.smoother.reset();
    this.lastDetectedTime = 0;
    this.running = true;

    this.onStatusChange?.('listening');
    this._acquireWakeLock();
    document.addEventListener('visibilitychange', this._handleVisibilityChange);

    this._tick();
  }

  stop() {
    if (!this.running) return;
    this.running = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    document.removeEventListener('visibilitychange', this._handleVisibilityChange);
    this._releaseWakeLock();

    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // Ignore disconnect errors on shutdown
      }
      this.source = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }

    this.analyser = null;
    this.buffer = null;
    this.smoother.reset();
    this.onStatusChange?.('idle');
  }

  _tick() {
    if (!this.running || !this.analyser || !this.audioContext) return;

    this.analyser.getFloatTimeDomainData(this.buffer);
    const now = performance.now();

    const { frequency, clarity, rms } = detectPitchYIN(
      this.buffer,
      this.audioContext.sampleRate,
      {
        minFreq: 55,
        maxFreq: 1100,
        threshold: 0.15,
        minRms: 0.007,
      }
    );

    // Normalized input meter level (0..1) with gentle perceptual log curve
    const level = Math.min(1, Math.max(0, Math.log10(1 + rms * 45) / 1.45));

    if (frequency !== null && clarity >= 0.72) {
      const smoothedFreq = this.smoother.push(frequency);
      this.lastDetectedTime = now;
      this.onReading?.({
        active: true,
        holding: false,
        frequency: smoothedFreq,
        rawFrequency: frequency,
        clarity,
        rms,
        level,
      });
    } else if (this.smoother.smoothed !== null && now - this.lastDetectedTime < this.holdMs) {
      // Brief smooth hold while string decays
      this.onReading?.({
        active: true,
        holding: true,
        frequency: this.smoother.smoothed,
        rawFrequency: null,
        clarity: 0,
        rms,
        level,
      });
    } else {
      if (this.smoother.smoothed !== null) {
        this.smoother.reset();
      }
      this.onReading?.({
        active: false,
        holding: false,
        frequency: null,
        rawFrequency: null,
        clarity: 0,
        rms,
        level,
      });
    }

    this.rafId = requestAnimationFrame(() => this._tick());
  }

  async _acquireWakeLock() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      // Wake lock is optional; ignore if unsupported or denied
    }
  }

  async _releaseWakeLock() {
    if (this.wakeLock) {
      try {
        await this.wakeLock.release();
      } catch {
        // Ignore release errors
      }
      this.wakeLock = null;
    }
  }

  _handleVisibilityChange() {
    if (document.visibilityState === 'visible' && this.running) {
      this._acquireWakeLock();
    }
  }
}
