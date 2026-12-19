# Deasel Tuner

A precision guitar tuner Progressive Web App (PWA) with real-time microphone pitch detection, an interactive 6-string headstock, alternate tunings, acoustic reference tones, and full offline support.

**Live App:** https://deasel011.github.io/deasel-tuner/

## Features

- **Real-Time YIN Pitch Detection** — Sub-cent parabolic interpolation with guitar bandpass filtering (50 Hz – 1200 Hz), harmonic octave-error protection, and median/EMA smoothing.
- **Interactive 6-String Headstock** — Standard 3+3 headstock layout with per-string lock, live string highlighting, and tuned checkmarks (0/6 → 6/6).
- **Three Tuning Modes** — **Auto** (detects the closest string), **Manual** (lock onto a single string), and **Chromatic** (all 12 semitones).
- **8 Guitar Tuning Presets** — Standard, Drop D, Half-Step Down (Eb), D Standard, Open G, Open D, DADGAD, and Drop C.
- **Plucked Guitar Reference Tones** — Multi-harmonic acoustic string synthesizer for ear tuning on every string.
- **Concert Pitch Calibration** — Adjustable A4 reference from 432 Hz to 446 Hz.
- **Installable Offline PWA** — Service Worker precaching, Web App Manifest, and Screen Wake Lock while tuning.

## Local Development & Testing

```bash
# Run pitch detection & tuning math unit tests
npm test

# Serve locally on http://localhost:4173
npm run dev
```

## Privacy

All microphone audio is processed 100% locally in your browser using the Web Audio API. No audio is ever recorded or transmitted.
