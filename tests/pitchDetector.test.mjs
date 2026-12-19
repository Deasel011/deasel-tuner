import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPitchYIN, PitchSmoother } from '../src/audio/pitchDetector.js';
import {
  getTuningById,
  getTuningStrings,
  midiToFrequency,
  centsBetween,
  matchClosestString,
  frequencyToChromaticNote,
} from '../src/data/tunings.js';

function synthWave(freq, sampleRate, length, harmonics = [1]) {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    let sum = 0;
    for (let h = 0; h < harmonics.length; h++) {
      sum += harmonics[h] * Math.sin(2 * Math.PI * freq * (h + 1) * t);
    }
    buf[i] = sum * 0.25;
  }
  return buf;
}

test('YIN detects all 6 standard guitar strings + Drop C within 1 cent', () => {
  const sampleRate = 48000;
  const standard = getTuningStrings(getTuningById('standard'), 440);
  const targets = [
    ...standard.map((s) => ({ name: `${s.label}${s.octave}`, freq: s.targetFreq })),
    { name: 'C2 (Drop C)', freq: midiToFrequency(36, 440) },
  ];

  for (const target of targets) {
    // Rich guitar-like harmonic profile
    const buf = synthWave(target.freq, sampleRate, 4096, [1.0, 0.7, 0.45, 0.25, 0.12]);
    const res = detectPitchYIN(buf, sampleRate);
    assert.ok(res.frequency !== null, `Expected pitch for ${target.name}`);
    const errCents = Math.abs(centsBetween(res.frequency, target.freq));
    assert.ok(
      errCents < 1.0,
      `${target.name}: expected ${target.freq.toFixed(2)} Hz, got ${res.frequency.toFixed(2)} Hz (err ${errCents.toFixed(2)} cents)`
    );
    assert.ok(res.clarity > 0.9, `Expected high clarity for ${target.name}, got ${res.clarity}`);
  }
});

test('YIN resists octave jump when 2nd harmonic is stronger than fundamental on low E2', () => {
  const sampleRate = 48000;
  const e2 = 82.406889;
  // 2nd harmonic louder than fundamental, plus 3rd harmonic (typical wound acoustic E2)
  const buf = synthWave(e2, sampleRate, 4096, [0.55, 1.0, 0.6, 0.3]);
  const res = detectPitchYIN(buf, sampleRate);
  assert.ok(res.frequency !== null, 'Expected pitch detection');
  const errCents = Math.abs(centsBetween(res.frequency, e2));
  assert.ok(
    errCents < 1.5,
    `Expected fundamental ~82.41 Hz, got ${res.frequency.toFixed(2)} Hz (err ${errCents.toFixed(2)} cents)`
  );
});

test('YIN noise gate rejects silence and quiet noise', () => {
  const sampleRate = 48000;
  const silence = new Float32Array(4096);
  const res = detectPitchYIN(silence, sampleRate);
  assert.equal(res.frequency, null);

  const quiet = new Float32Array(4096);
  for (let i = 0; i < quiet.length; i++) quiet[i] = (Math.random() - 0.5) * 0.002;
  const resQuiet = detectPitchYIN(quiet, sampleRate);
  assert.equal(resQuiet.frequency, null);
});

test('PitchSmoother rejects single-frame spike and snaps on string change', () => {
  const smoother = new PitchSmoother({ windowSize: 5, alpha: 0.3 });
  smoother.push(110.0);
  smoother.push(110.1);
  smoother.push(220.0); // transient octave spike
  const afterSpike = smoother.push(109.9);
  assert.ok(Math.abs(afterSpike - 110.0) < 0.5, `Spike leaked into smoothed pitch: ${afterSpike}`);

  // Switch cleanly to D3 (146.83 Hz)
  smoother.push(146.83);
  smoother.push(146.83);
  const snapped = smoother.push(146.83);
  assert.ok(Math.abs(snapped - 146.83) < 0.5, `Expected snap to 146.83 Hz, got ${snapped}`);
});

test('Tuning presets, A4 calibration, and string matching are accurate', () => {
  const std = getTuningById('standard');
  const match = matchClosestString(108.5, std, 440);
  assert.equal(match.string.number, 5);
  assert.equal(match.string.label, 'A');
  assert.ok(match.cents < -20 && match.cents > -26);

  const a432Strings = getTuningStrings(std, 432);
  const a2 = a432Strings.find((s) => s.number === 5);
  assert.ok(Math.abs(a2.targetFreq - 108.0) < 0.01);

  const chrom = frequencyToChromaticNote(329.63, 440, false);
  assert.equal(chrom.label, 'E');
  assert.equal(chrom.octave, 4);
  assert.ok(Math.abs(chrom.cents) < 0.2);
});
