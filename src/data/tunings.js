/**
 * Musical note math and guitar tuning presets.
 * All frequencies scale dynamically from the user's A4 reference pitch (default 440 Hz).
 */

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Guitar tuning presets.
 * Strings are ordered from lowest pitch (string 6) to highest pitch (string 1).
 * Headstock side/slot follows standard 3+3 right-handed headstock geometry:
 *   Left column (top -> bottom):  string 4 (top), string 5 (mid), string 6 (bottom)
 *   Right column (top -> bottom): string 3 (top), string 2 (mid), string 1 (bottom)
 */
export const TUNINGS = [
  {
    id: 'standard',
    name: 'Standard',
    shortLabel: 'E A D G B E',
    useFlats: false,
    strings: [
      { number: 6, midi: 40, label: 'E', octave: 2, gauge: 4.2 },
      { number: 5, midi: 45, label: 'A', octave: 2, gauge: 3.5 },
      { number: 4, midi: 50, label: 'D', octave: 3, gauge: 2.9 },
      { number: 3, midi: 55, label: 'G', octave: 3, gauge: 2.3 },
      { number: 2, midi: 59, label: 'B', octave: 3, gauge: 1.8 },
      { number: 1, midi: 64, label: 'E', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'drop-d',
    name: 'Drop D',
    shortLabel: 'D A D G B E',
    useFlats: false,
    strings: [
      { number: 6, midi: 38, label: 'D', octave: 2, gauge: 4.2 },
      { number: 5, midi: 45, label: 'A', octave: 2, gauge: 3.5 },
      { number: 4, midi: 50, label: 'D', octave: 3, gauge: 2.9 },
      { number: 3, midi: 55, label: 'G', octave: 3, gauge: 2.3 },
      { number: 2, midi: 59, label: 'B', octave: 3, gauge: 1.8 },
      { number: 1, midi: 64, label: 'E', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'eb-standard',
    name: 'Half-Step Down',
    shortLabel: 'Eb Ab Db Gb Bb Eb',
    useFlats: true,
    strings: [
      { number: 6, midi: 39, label: 'Eb', octave: 2, gauge: 4.2 },
      { number: 5, midi: 44, label: 'Ab', octave: 2, gauge: 3.5 },
      { number: 4, midi: 49, label: 'Db', octave: 3, gauge: 2.9 },
      { number: 3, midi: 54, label: 'Gb', octave: 3, gauge: 2.3 },
      { number: 2, midi: 58, label: 'Bb', octave: 3, gauge: 1.8 },
      { number: 1, midi: 63, label: 'Eb', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'd-standard',
    name: 'D Standard',
    shortLabel: 'D G C F A D',
    useFlats: false,
    strings: [
      { number: 6, midi: 38, label: 'D', octave: 2, gauge: 4.2 },
      { number: 5, midi: 43, label: 'G', octave: 2, gauge: 3.5 },
      { number: 4, midi: 48, label: 'C', octave: 3, gauge: 2.9 },
      { number: 3, midi: 53, label: 'F', octave: 3, gauge: 2.3 },
      { number: 2, midi: 57, label: 'A', octave: 3, gauge: 1.8 },
      { number: 1, midi: 62, label: 'D', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'open-g',
    name: 'Open G',
    shortLabel: 'D G D G B D',
    useFlats: false,
    strings: [
      { number: 6, midi: 38, label: 'D', octave: 2, gauge: 4.2 },
      { number: 5, midi: 43, label: 'G', octave: 2, gauge: 3.5 },
      { number: 4, midi: 50, label: 'D', octave: 3, gauge: 2.9 },
      { number: 3, midi: 55, label: 'G', octave: 3, gauge: 2.3 },
      { number: 2, midi: 59, label: 'B', octave: 3, gauge: 1.8 },
      { number: 1, midi: 62, label: 'D', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'open-d',
    name: 'Open D',
    shortLabel: 'D A D F# A D',
    useFlats: false,
    strings: [
      { number: 6, midi: 38, label: 'D', octave: 2, gauge: 4.2 },
      { number: 5, midi: 45, label: 'A', octave: 2, gauge: 3.5 },
      { number: 4, midi: 50, label: 'D', octave: 3, gauge: 2.9 },
      { number: 3, midi: 54, label: 'F#', octave: 3, gauge: 2.3 },
      { number: 2, midi: 57, label: 'A', octave: 3, gauge: 1.8 },
      { number: 1, midi: 62, label: 'D', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'dadgad',
    name: 'DADGAD',
    shortLabel: 'D A D G A D',
    useFlats: false,
    strings: [
      { number: 6, midi: 38, label: 'D', octave: 2, gauge: 4.2 },
      { number: 5, midi: 45, label: 'A', octave: 2, gauge: 3.5 },
      { number: 4, midi: 50, label: 'D', octave: 3, gauge: 2.9 },
      { number: 3, midi: 55, label: 'G', octave: 3, gauge: 2.3 },
      { number: 2, midi: 57, label: 'A', octave: 3, gauge: 1.8 },
      { number: 1, midi: 62, label: 'D', octave: 4, gauge: 1.4 },
    ],
  },
  {
    id: 'drop-c',
    name: 'Drop C',
    shortLabel: 'C G C F A D',
    useFlats: false,
    strings: [
      { number: 6, midi: 36, label: 'C', octave: 2, gauge: 4.2 },
      { number: 5, midi: 43, label: 'G', octave: 2, gauge: 3.5 },
      { number: 4, midi: 48, label: 'C', octave: 3, gauge: 2.9 },
      { number: 3, midi: 53, label: 'F', octave: 3, gauge: 2.3 },
      { number: 2, midi: 57, label: 'A', octave: 3, gauge: 1.8 },
      { number: 1, midi: 62, label: 'D', octave: 4, gauge: 1.4 },
    ],
  },
];

export function getTuningById(id) {
  return TUNINGS.find((t) => t.id === id) || TUNINGS[0];
}

/**
 * Convert MIDI note number to frequency in Hz for a given A4 reference.
 */
export function midiToFrequency(midi, a4Hz = 440) {
  return a4Hz * Math.pow(2, (midi - 69) / 12);
}

/**
 * Signed cents difference between a detected frequency and target frequency.
 * Positive = sharp, Negative = flat.
 */
export function centsBetween(freq, targetFreq) {
  if (!freq || !targetFreq || freq <= 0 || targetFreq <= 0) return 0;
  return 1200 * Math.log2(freq / targetFreq);
}

/**
 * Split a note label like "F#" or "Eb" into { letter, accidental }.
 */
export function splitNoteLabel(label) {
  if (!label) return { letter: '—', accidental: '' };
  const letter = label[0];
  const rest = label.slice(1);
  const accidental = rest === '#' ? '♯' : rest === 'b' ? '♭' : rest;
  return { letter, accidental };
}

/**
 * Map an arbitrary frequency to the nearest chromatic note.
 */
export function frequencyToChromaticNote(freq, a4Hz = 440, useFlats = false) {
  const exactMidi = 69 + 12 * Math.log2(freq / a4Hz);
  const nearestMidi = Math.round(exactMidi);
  const targetFreq = midiToFrequency(nearestMidi, a4Hz);
  const cents = centsBetween(freq, targetFreq);
  const pitchClass = ((nearestMidi % 12) + 12) % 12;
  const octave = Math.floor(nearestMidi / 12) - 1;
  const label = (useFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[pitchClass];
  const { letter, accidental } = splitNoteLabel(label);

  return {
    midi: nearestMidi,
    label,
    letter,
    accidental,
    octave,
    targetFreq,
    cents,
  };
}

/**
 * Enrich a tuning's strings with live target frequencies for the current A4 calibration.
 */
export function getTuningStrings(tuning, a4Hz = 440) {
  return tuning.strings.map((s) => ({
    ...s,
    ...splitNoteLabel(s.label),
    targetFreq: midiToFrequency(s.midi, a4Hz),
  }));
}

/**
 * Match a detected frequency to the closest string in the active tuning (using log-pitch distance).
 */
export function matchClosestString(freq, tuning, a4Hz = 440) {
  const strings = getTuningStrings(tuning, a4Hz);
  let best = null;
  let minAbsCents = Infinity;

  for (const s of strings) {
    const cents = centsBetween(freq, s.targetFreq);
    const absCents = Math.abs(cents);
    if (absCents < minAbsCents) {
      minAbsCents = absCents;
      best = {
        string: s,
        cents,
        targetFreq: s.targetFreq,
      };
    }
  }
  return best;
}
