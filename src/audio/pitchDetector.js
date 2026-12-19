/**
 * High-precision YIN pitch detection algorithm with parabolic interpolation,
 * harmonic octave-error guard, and temporal median/EMA smoothing.
 *
 * Pure JS module with zero DOM dependencies so it can be unit-tested directly.
 */

/**
 * Compute root-mean-square signal amplitude of a time-domain buffer.
 */
export function computeRms(buffer) {
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    const v = buffer[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / buffer.length);
}

/**
 * Detect fundamental pitch in Hz using the YIN algorithm (de Cheveigné & Kawahara, 2002).
 *
 * @param {Float32Array} buffer Time-domain audio samples (recommended 4096 samples)
 * @param {number} sampleRate Audio sample rate in Hz (e.g. 44100 or 48000)
 * @param {object} [options]
 * @param {number} [options.minFreq=55] Lowest detectable frequency (Hz)
 * @param {number} [options.maxFreq=1100] Highest detectable frequency (Hz)
 * @param {number} [options.threshold=0.15] YIN CMNDF absolute threshold
 * @param {number} [options.minRms=0.008] Noise gate threshold
 * @returns {{ frequency: number | null, clarity: number, rms: number }}
 */
export function detectPitchYIN(buffer, sampleRate, options = {}) {
  const minFreq = options.minFreq ?? 55;
  const maxFreq = options.maxFreq ?? 1100;
  const threshold = options.threshold ?? 0.15;
  const minRms = options.minRms ?? 0.008;

  const n = buffer.length;
  if (n < 512) {
    return { frequency: null, clarity: 0, rms: 0 };
  }

  // Remove DC offset and measure RMS in one pass
  let mean = 0;
  for (let i = 0; i < n; i++) {
    mean += buffer[i];
  }
  mean /= n;

  let sumSq = 0;
  const centered = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = buffer[i] - mean;
    centered[i] = v;
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / n);

  if (rms < minRms) {
    return { frequency: null, clarity: 0, rms };
  }

  const halfLen = n >> 1;
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(halfLen - 1, Math.ceil(sampleRate / minFreq));

  if (maxTau <= minTau + 2) {
    return { frequency: null, clarity: 0, rms };
  }

  // Window size for autocorrelation difference:
  // Using halfLen guarantees at least 2+ full cycles for low guitar strings at 4096 samples.
  const windowSize = halfLen;
  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;

  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    let diffSum = 0;
    for (let i = 0; i < windowSize; i++) {
      const delta = centered[i] - centered[i + tau];
      diffSum += delta * delta;
    }
    runningSum += diffSum;
    cmndf[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }

  // Step 4: Absolute threshold search from minTau to maxTau
  let tauEstimate = -1;
  for (let tau = minTau; tau < maxTau; tau++) {
    if (cmndf[tau] < threshold) {
      while (tau + 1 < maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  // Fallback to global minimum if slightly above strict threshold (e.g., quiet acoustic sustain)
  if (tauEstimate === -1) {
    let globalMinVal = 0.28;
    for (let tau = minTau; tau < maxTau; tau++) {
      if (cmndf[tau] < globalMinVal) {
        globalMinVal = cmndf[tau];
        tauEstimate = tau;
      }
    }
  }

  if (tauEstimate === -1) {
    return { frequency: null, clarity: 0, rms };
  }

  // Conservative sub-harmonic check for strong 2nd-harmonic guitar strings (e.g. wound E2/A2):
  // If 2 * tauEstimate is within range and yields a dramatically cleaner dip than tauEstimate,
  // the first dip was likely the 2nd harmonic rather than the true fundamental.
  const doubleTau = tauEstimate * 2;
  if (doubleTau + 2 < maxTau && cmndf[tauEstimate] > 0.04) {
    let bestDouble = doubleTau;
    let bestDoubleVal = cmndf[doubleTau];
    for (let k = Math.max(minTau, doubleTau - 3); k <= Math.min(maxTau - 1, doubleTau + 3); k++) {
      if (cmndf[k] < bestDoubleVal) {
        bestDoubleVal = cmndf[k];
        bestDouble = k;
      }
    }
    if (bestDoubleVal < cmndf[tauEstimate] * 0.45 && bestDoubleVal < 0.14) {
      tauEstimate = bestDouble;
    }
  }

  // Step 5: Parabolic interpolation around tauEstimate for sub-sample precision
  const betterTau = parabolicInterpolate(cmndf, tauEstimate, maxTau);
  const frequency = sampleRate / betterTau;
  const clarity = Math.max(0, Math.min(1, 1 - cmndf[tauEstimate]));

  if (!Number.isFinite(frequency) || frequency < minFreq || frequency > maxFreq) {
    return { frequency: null, clarity: 0, rms };
  }

  return { frequency, clarity, rms };
}

function parabolicInterpolate(arr, tau, maxTau) {
  if (tau <= 1 || tau >= maxTau) return tau;
  const s0 = arr[tau - 1];
  const s1 = arr[tau];
  const s2 = arr[tau + 1];
  const denom = 2 * (2 * s1 - s2 - s0);
  if (Math.abs(denom) < 1e-12) return tau;
  const shift = (s2 - s0) / denom;
  if (Math.abs(shift) > 1) return tau;
  return tau + shift;
}

/**
 * Temporal pitch stabilizer combining a short median window (rejecting single-frame
 * pick-attack spikes and octave glitches) with adaptive exponential smoothing.
 */
export class PitchSmoother {
  constructor(options = {}) {
    this.windowSize = options.windowSize ?? 5;
    this.alpha = options.alpha ?? 0.28;
    this.maxJumpRatio = options.maxJumpRatio ?? 0.08; // ~1.3 semitones before resetting
    this.samples = [];
    this.smoothed = null;
  }

  reset() {
    this.samples.length = 0;
    this.smoothed = null;
  }

  push(freq) {
    if (freq == null || !Number.isFinite(freq)) {
      return this.smoothed;
    }

    this.samples.push(freq);
    if (this.samples.length > this.windowSize) {
      this.samples.shift();
    }

    const sorted = [...this.samples].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];

    if (this.smoothed === null) {
      this.smoothed = median;
    } else {
      const relDiff = Math.abs(median - this.smoothed) / this.smoothed;
      if (relDiff > this.maxJumpRatio) {
        // Player plucked a different string — snap immediately to new note
        this.smoothed = median;
        this.samples = [median];
      } else {
        this.smoothed = this.smoothed + this.alpha * (median - this.smoothed);
      }
    }

    return this.smoothed;
  }
}
