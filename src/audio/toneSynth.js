/**
 * Musical acoustic guitar reference tone synthesizer & subtle in-tune lock chime.
 * Uses multi-harmonic additive synthesis with a dynamic lowpass pluck envelope
 * so each reference string sounds warm and natural for ear tuning.
 */

export class GuitarToneSynth {
  constructor() {
    this.ctx = null;
    this.activeStop = null;
  }

  _ensureContext() {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  stopReference() {
    if (this.activeStop) {
      this.activeStop();
      this.activeStop = null;
    }
  }

  /**
   * Play a warm plucked guitar string tone at the given frequency.
   * @param {number} frequency Hz
   * @param {number} [durationSec=2.4]
   */
  playPluckedString(frequency, durationSec = 2.4) {
    this.stopReference();

    const ctx = this._ensureContext();
    const now = ctx.currentTime;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.28, now + 0.012);
    masterGain.gain.exponentialRampToValueAtTime(0.14, now + 0.35);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    // Acoustic body tone filter: bright on attack, warm on sustain
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4200, frequency * 9), now);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(420, frequency * 2.4),
      now + durationSec * 0.75
    );
    filter.Q.value = 1.2;

    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Rich guitar-like harmonic partial series (fundamental + warm overtones)
    const partials = [
      { ratio: 1, type: 'triangle', gain: 0.65 },
      { ratio: 2, type: 'sine', gain: 0.24 },
      { ratio: 3, type: 'sine', gain: 0.11 },
      { ratio: 4, type: 'sine', gain: 0.05 },
    ];

    const oscillators = partials.map((p) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(frequency * p.ratio, now);
      // Higher harmonics decay slightly faster like a real plucked string
      g.gain.setValueAtTime(p.gain, now);
      if (p.ratio > 1) {
        g.gain.exponentialRampToValueAtTime(0.001, now + durationSec / (p.ratio * 0.65));
      }
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      osc.stop(now + durationSec + 0.05);
      return osc;
    });

    let stopped = false;
    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      const t = ctx.currentTime;
      try {
        masterGain.gain.cancelScheduledValues(t);
        masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), t);
        masterGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
        oscillators.forEach((o) => {
          try {
            o.stop(t + 0.07);
          } catch {
            // Already stopped
          }
        });
      } catch {
        // Ignore cleanup errors
      }
    };

    this.activeStop = cleanup;
    setTimeout(() => {
      if (this.activeStop === cleanup) {
        this.activeStop = null;
      }
    }, (durationSec + 0.1) * 1000);
  }

  /**
   * Subtle, short studio chime confirming a string has locked in tune.
   */
  playInTuneChime() {
    const ctx = this._ensureContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1318.51, now + 0.08);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.35);
  }
}
