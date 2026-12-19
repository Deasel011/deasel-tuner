import {
  TUNINGS,
  getTuningById,
  getTuningStrings,
  matchClosestString,
  frequencyToChromaticNote,
  centsBetween,
} from './data/tunings.js';
import { MicTunerEngine } from './audio/micEngine.js';
import { GuitarToneSynth } from './audio/toneSynth.js';
import { TunerGauge } from './ui/tunerGauge.js';
import { GuitarHeadstock } from './ui/headstock.js';

const STORAGE_KEY = 'deasel_tuner_prefs_v1';
const IN_TUNE_TOLERANCE_CENTS = 3.0;
const CLOSE_TOLERANCE_CENTS = 12.0;
const LOCK_HOLD_MS = 450;

class DeaselTunerApp {
  constructor() {
    this.prefs = this._loadPrefs();

    this.tuning = getTuningById(this.prefs.tuningId);
    this.a4Hz = this.prefs.a4Hz;
    this.mode = this.prefs.mode; // 'auto' | 'manual' | 'chromatic'
    this.chimeEnabled = this.prefs.chimeEnabled;

    this.lockedStringNum = this.mode === 'manual' ? 6 : null;
    this.activeStringNum = this.lockedStringNum;
    this.tunedStrings = new Set();
    this.playingStringNum = null;
    this.playingTimer = null;

    // Tracks sustained in-tune lock per string so we confirm tuned cleanly
    this.inTuneSince = null;
    this.inTuneCandidateStr = null;

    this.deferredInstallPrompt = null;

    this._bindDom();
    this.gauge = new TunerGauge(this.dom.gaugeCanvas);
    this.synth = new GuitarToneSynth();
    this.headstock = new GuitarHeadstock(this.dom.headstockContainer, {
      onSelectString: (s) => this._handleSelectString(s),
      onPlayTone: (s) => this._handlePlayTone(s),
    });
    this.micEngine = new MicTunerEngine(
      (reading) => this._handleReading(reading),
      (status) => this._handleMicStatus(status)
    );

    this._populateTunings();
    this._bindEvents();
    this._syncUI();
    this._registerServiceWorker();
  }

  _loadPrefs() {
    const defaults = {
      tuningId: 'standard',
      a4Hz: 440,
      mode: 'auto',
      chimeEnabled: true,
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return {
        tuningId: typeof parsed.tuningId === 'string' ? parsed.tuningId : defaults.tuningId,
        a4Hz:
          typeof parsed.a4Hz === 'number' && parsed.a4Hz >= 432 && parsed.a4Hz <= 446
            ? Math.round(parsed.a4Hz)
            : defaults.a4Hz,
        mode: ['auto', 'manual', 'chromatic'].includes(parsed.mode) ? parsed.mode : defaults.mode,
        chimeEnabled:
          typeof parsed.chimeEnabled === 'boolean' ? parsed.chimeEnabled : defaults.chimeEnabled,
      };
    } catch {
      return defaults;
    }
  }

  _savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          tuningId: this.tuning.id,
          a4Hz: this.a4Hz,
          mode: this.mode,
          chimeEnabled: this.chimeEnabled,
        })
      );
    } catch {
      // Ignore storage quota / private mode issues
    }
  }

  _bindDom() {
    this.dom = {
      tuningSelect: document.getElementById('tuning-select'),
      calibrationToggle: document.getElementById('calibration-toggle'),
      calibrationPopover: document.getElementById('calibration-popover'),
      a4PillLabel: document.getElementById('a4-pill-label'),
      calHzReadout: document.getElementById('cal-hz-readout'),
      calMinusBtn: document.getElementById('cal-minus-btn'),
      calPlusBtn: document.getElementById('cal-plus-btn'),
      calResetBtn: document.getElementById('cal-reset-btn'),
      chimeToggle: document.getElementById('chime-toggle'),
      installBtn: document.getElementById('install-pwa-btn'),

      modeBtns: Array.from(document.querySelectorAll('.seg-btn')),
      signalBarFill: document.getElementById('signal-bar-fill'),
      gaugeCanvas: document.getElementById('tuner-gauge-canvas'),

      noteReadout: document.getElementById('note-readout'),
      noteLetter: document.getElementById('note-letter'),
      noteAccidental: document.getElementById('note-accidental'),
      noteOctave: document.getElementById('note-octave'),
      guidanceStatus: document.getElementById('guidance-status'),

      metricDetectedHz: document.getElementById('metric-detected-hz'),
      metricCents: document.getElementById('metric-cents'),
      metricTargetHz: document.getElementById('metric-target-hz'),

      micToggleBtn: document.getElementById('mic-toggle-btn'),
      micBtnLabel: document.getElementById('mic-btn-label'),
      micErrorBanner: document.getElementById('mic-error-banner'),

      activeTuningTitle: document.getElementById('active-tuning-title'),
      activeTuningNotes: document.getElementById('active-tuning-notes'),
      tunedCounter: document.getElementById('tuned-counter'),
      resetTunedBtn: document.getElementById('reset-tuned-btn'),
      headstockContainer: document.getElementById('headstock-container'),
      modeHelperText: document.getElementById('mode-helper-text'),
      pwaStatusText: document.getElementById('pwa-status-text'),
    };
  }

  _populateTunings() {
    this.dom.tuningSelect.innerHTML = '';
    for (const t of TUNINGS) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.name} (${t.shortLabel})`;
      if (t.id === this.tuning.id) opt.selected = true;
      this.dom.tuningSelect.appendChild(opt);
    }
  }

  _bindEvents() {
    // Tuning preset change
    this.dom.tuningSelect.addEventListener('change', (e) => {
      this.tuning = getTuningById(e.target.value);
      this.tunedStrings.clear();
      this._resetLockTimer();
      this._savePrefs();
      this._syncUI();
    });

    // Calibration popover
    this.dom.calibrationToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = this.dom.calibrationPopover.hidden;
      this.dom.calibrationPopover.hidden = !willOpen;
      this.dom.calibrationToggle.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', (e) => {
      if (
        !this.dom.calibrationPopover.hidden &&
        !this.dom.calibrationPopover.contains(e.target) &&
        !this.dom.calibrationToggle.contains(e.target)
      ) {
        this.dom.calibrationPopover.hidden = true;
        this.dom.calibrationToggle.setAttribute('aria-expanded', 'false');
      }
    });

    this.dom.calMinusBtn.addEventListener('click', () => this._setA4(this.a4Hz - 1));
    this.dom.calPlusBtn.addEventListener('click', () => this._setA4(this.a4Hz + 1));
    this.dom.calResetBtn.addEventListener('click', () => this._setA4(440));

    // Chime toggle
    this.dom.chimeToggle.addEventListener('click', () => {
      this.chimeEnabled = !this.chimeEnabled;
      this._savePrefs();
      this._syncUtilityControls();
    });

    // Mode switch
    this.dom.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        this._setMode(nextMode);
      });
    });

    // Mic start / stop
    this.dom.micToggleBtn.addEventListener('click', () => this._toggleMic());

    // Reset tuned checkmarks
    this.dom.resetTunedBtn.addEventListener('click', () => {
      this.tunedStrings.clear();
      this._syncHeadstockState(false);
      this._syncProgress();
    });

    // Keyboard shortcuts (Space = mic, 1-6 = string select / tone)
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        this._toggleMic();
      } else if (e.key >= '1' && e.key <= '6') {
        const num = Number(e.key);
        const str = this._getStrings().find((s) => s.number === num);
        if (!str) return;
        if (e.shiftKey) {
          this._handlePlayTone(str);
        } else {
          this._handleSelectString(str);
        }
      } else if (e.key === 'Escape' && !this.dom.calibrationPopover.hidden) {
        this.dom.calibrationPopover.hidden = true;
        this.dom.calibrationToggle.setAttribute('aria-expanded', 'false');
      }
    });

    // PWA Install prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredInstallPrompt = e;
      this.dom.installBtn.hidden = false;
    });

    this.dom.installBtn.addEventListener('click', async () => {
      if (!this.deferredInstallPrompt) return;
      this.deferredInstallPrompt.prompt();
      const { outcome } = await this.deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        this.dom.installBtn.hidden = true;
      }
      this.deferredInstallPrompt = null;
    });

    window.addEventListener('appinstalled', () => {
      this.dom.installBtn.hidden = true;
      this.dom.pwaStatusText.textContent = 'Installed · Ready for offline tuning';
    });
  }

  _getStrings() {
    return getTuningStrings(this.tuning, this.a4Hz);
  }

  _setA4(nextHz) {
    const clamped = Math.max(432, Math.min(446, Math.round(nextHz)));
    if (clamped === this.a4Hz) return;
    this.a4Hz = clamped;
    this._savePrefs();
    this._syncUI();
  }

  _setMode(nextMode) {
    this.mode = nextMode;
    if (nextMode === 'manual') {
      this.lockedStringNum = this.lockedStringNum ?? this.activeStringNum ?? 6;
      this.activeStringNum = this.lockedStringNum;
    } else {
      this.lockedStringNum = null;
      if (!this.micEngine.isRunning) {
        this.activeStringNum = null;
      }
    }
    this._resetLockTimer();
    this._savePrefs();
    this._syncModeUI();
    this._syncIdleReadout();
    this._syncHeadstockState(false);
  }

  _handleSelectString(stringData) {
    if (this.mode === 'manual' && this.lockedStringNum === stringData.number) {
      // Clicking the currently locked peg returns to Auto mode for fluid UX
      this._setMode('auto');
      return;
    }
    this.mode = 'manual';
    this.lockedStringNum = stringData.number;
    this.activeStringNum = stringData.number;
    this._resetLockTimer();
    this._savePrefs();
    this._syncModeUI();
    this._syncIdleReadout();
    this._syncHeadstockState(false);

    // If mic is off, also audition the string so clicking pegs feels immediately helpful
    if (!this.micEngine.isRunning) {
      this._handlePlayTone(stringData);
    }
  }

  _handlePlayTone(stringData) {
    this.synth.playPluckedString(stringData.targetFreq, 2.2);
    this.playingStringNum = stringData.number;
    this._syncHeadstockState(false);

    if (this.playingTimer) clearTimeout(this.playingTimer);
    this.playingTimer = setTimeout(() => {
      this.playingStringNum = null;
      this._syncHeadstockState(false);
    }, 2200);
  }

  async _toggleMic() {
    this._clearError();
    if (this.micEngine.isRunning) {
      this.micEngine.stop();
      return;
    }

    // Stop any playing reference tone so it doesn't bleed into the mic
    this.synth.stopReference();
    this.playingStringNum = null;

    try {
      await this.micEngine.start();
    } catch (err) {
      const msg = this._formatMicError(err);
      this._showError(msg);
    }
  }

  _formatMicError(err) {
    if (!err) return 'Unable to access microphone.';
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Allow microphone access in your browser site settings and tap Start again.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone was detected on this device. Connect a microphone or audio interface and try again.';
    }
    if (err.name === 'NotReadableError') {
      return 'Your microphone is busy in another app. Close the other audio app and try again.';
    }
    return err.message || 'Could not start the microphone tuner.';
  }

  _showError(message) {
    this.dom.micErrorBanner.textContent = message;
    this.dom.micErrorBanner.hidden = false;
  }

  _clearError() {
    this.dom.micErrorBanner.hidden = true;
    this.dom.micErrorBanner.textContent = '';
  }

  _handleMicStatus(status) {
    const isListening = status === 'listening';
    const isRequesting = status === 'requesting';

    this.dom.micToggleBtn.classList.toggle('is-listening', isListening);
    this.dom.micToggleBtn.disabled = isRequesting;

    if (isRequesting) {
      this.dom.micBtnLabel.textContent = 'Requesting Microphone…';
    } else if (isListening) {
      this.dom.micBtnLabel.textContent = 'Stop Microphone Tuner';
    } else {
      this.dom.micBtnLabel.textContent = 'Start Microphone Tuner';
      this.dom.signalBarFill.style.width = '0%';
      this.dom.signalBarFill.classList.remove('is-in-tune');
      this.gauge.setState({ active: false, cents: 0, inTune: false, level: 0 });
      this._resetLockTimer();
      if (this.mode !== 'manual') {
        this.activeStringNum = null;
      }
      this._syncIdleReadout();
      this._syncHeadstockState(false);
    }
  }

  _handleReading(reading) {
    // Update input level bar regardless of pitch lock
    const pct = Math.round(reading.level * 100);
    this.dom.signalBarFill.style.width = `${pct}%`;

    if (!reading.active || !reading.frequency) {
      this.dom.signalBarFill.classList.remove('is-in-tune');
      this.gauge.setState({ active: false, cents: 0, inTune: false, level: reading.level });
      this._resetLockTimer();
      if (this.mode !== 'manual') {
        this.activeStringNum = null;
      }
      this._syncIdleReadout();
      this._syncHeadstockState(false);
      return;
    }

    const freq = reading.frequency;
    let displayNote;
    let targetFreq;
    let cents;
    let matchedString = null;

    if (this.mode === 'chromatic') {
      const chrom = frequencyToChromaticNote(freq, this.a4Hz, this.tuning.useFlats);
      displayNote = chrom;
      targetFreq = chrom.targetFreq;
      cents = chrom.cents;
      this.activeStringNum = null;
    } else if (this.mode === 'manual' && this.lockedStringNum != null) {
      const targetStr = this._getStrings().find((s) => s.number === this.lockedStringNum);
      matchedString = targetStr;
      displayNote = targetStr;
      targetFreq = targetStr.targetFreq;
      cents = centsBetween(freq, targetFreq);
      this.activeStringNum = targetStr.number;
    } else {
      // Auto mode: match closest string in active tuning
      const match = matchClosestString(freq, this.tuning, this.a4Hz);
      matchedString = match.string;
      displayNote = match.string;
      targetFreq = match.targetFreq;
      cents = match.cents;
      this.activeStringNum = matchedString.number;
    }

    const absCents = Math.abs(cents);
    const inTune = absCents <= IN_TUNE_TOLERANCE_CENTS;
    const isClose = !inTune && absCents <= CLOSE_TOLERANCE_CENTS;

    // Update gauge
    this.gauge.setState({
      active: true,
      holding: reading.holding,
      cents,
      inTune,
      level: reading.level,
    });
    this.dom.signalBarFill.classList.toggle('is-in-tune', inTune);

    // Update primary note display
    this.dom.noteLetter.textContent = displayNote.letter;
    this.dom.noteAccidental.textContent = displayNote.accidental || '';
    this.dom.noteOctave.textContent = String(displayNote.octave);

    this.dom.noteReadout.classList.remove('is-idle', 'is-in-tune', 'is-close', 'is-off');
    this.dom.noteReadout.classList.add(inTune ? 'is-in-tune' : isClose ? 'is-close' : 'is-off');

    // Actionable tuning guidance
    this.dom.guidanceStatus.classList.remove('is-in-tune', 'is-flat', 'is-sharp', 'is-close');
    if (inTune) {
      this.dom.guidanceStatus.textContent = matchedString
        ? `String ${matchedString.number} · In Tune ✓`
        : 'In Tune ✓';
      this.dom.guidanceStatus.classList.add('is-in-tune');
    } else if (cents < 0) {
      const label = absCents > 50 ? 'Much Too Flat · Tune Up ↑' : 'Flat · Tune Up ↑';
      this.dom.guidanceStatus.textContent = label;
      this.dom.guidanceStatus.classList.add(isClose ? 'is-close' : 'is-flat');
    } else {
      const label = absCents > 50 ? 'Much Too Sharp · Tune Down ↓' : 'Sharp · Tune Down ↓';
      this.dom.guidanceStatus.textContent = label;
      this.dom.guidanceStatus.classList.add(isClose ? 'is-close' : 'is-sharp');
    }

    // Precision numeric readouts
    this.dom.metricDetectedHz.textContent = `${freq.toFixed(1)} Hz`;
    const sign = cents > 0.05 ? '+' : '';
    this.dom.metricCents.textContent = `${sign}${cents.toFixed(1)} ¢`;
    this.dom.metricTargetHz.textContent = `${targetFreq.toFixed(1)} Hz`;

    // Sustained in-tune lock tracking for per-string progress badge & subtle chime
    if (matchedString && inTune && !reading.holding) {
      const now = performance.now();
      if (this.inTuneCandidateStr !== matchedString.number) {
        this.inTuneCandidateStr = matchedString.number;
        this.inTuneSince = now;
      } else if (
        this.inTuneSince !== null &&
        now - this.inTuneSince >= LOCK_HOLD_MS &&
        !this.tunedStrings.has(matchedString.number)
      ) {
        this.tunedStrings.add(matchedString.number);
        this._syncProgress();
        if (this.chimeEnabled) {
          this.synth.playInTuneChime();
        }
        if (navigator.vibrate) {
          navigator.vibrate(22);
        }
      }
    } else if (!inTune) {
      this._resetLockTimer();
    }

    this._syncHeadstockState(inTune);
  }

  _resetLockTimer() {
    this.inTuneSince = null;
    this.inTuneCandidateStr = null;
  }

  _syncUI() {
    this._syncUtilityControls();
    this._syncModeUI();
    this.headstock.render(this._getStrings());
    this.dom.activeTuningTitle.textContent = `${this.tuning.name} Tuning`;
    this.dom.activeTuningNotes.textContent = `${this.tuning.shortLabel} · Tap peg to lock or speaker to hear`;
    this._syncProgress();
    this._syncIdleReadout();
    this._syncHeadstockState(false);
  }

  _syncUtilityControls() {
    this.dom.a4PillLabel.textContent = `A4 ${this.a4Hz}Hz`;
    this.dom.calHzReadout.textContent = `${this.a4Hz} Hz`;
    this.dom.chimeToggle.classList.toggle('is-on', this.chimeEnabled);
    this.dom.chimeToggle.setAttribute('aria-pressed', String(this.chimeEnabled));
  }

  _syncModeUI() {
    this.dom.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === this.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (this.mode === 'auto') {
      this.dom.modeHelperText.textContent = 'Auto-detects the nearest string as you pluck';
    } else if (this.mode === 'manual') {
      const s = this._getStrings().find((st) => st.number === this.lockedStringNum);
      this.dom.modeHelperText.textContent = s
        ? `Locked to string ${s.number} (${s.label}${s.octave}) · Tap again to unlock`
        : 'Tap any tuning peg to lock onto that string';
    } else {
      this.dom.modeHelperText.textContent = 'Chromatic mode · Tunes any note across all 12 semitones';
    }
  }

  _syncIdleReadout() {
    this.dom.noteReadout.classList.remove('is-in-tune', 'is-close', 'is-off');
    this.dom.noteReadout.classList.add('is-idle');
    this.dom.guidanceStatus.classList.remove('is-in-tune', 'is-flat', 'is-sharp', 'is-close');

    if (this.mode === 'manual' && this.lockedStringNum != null) {
      const s = this._getStrings().find((st) => st.number === this.lockedStringNum);
      if (s) {
        this.dom.noteLetter.textContent = s.letter;
        this.dom.noteAccidental.textContent = s.accidental || '';
        this.dom.noteOctave.textContent = String(s.octave);
        this.dom.metricTargetHz.textContent = `${s.targetFreq.toFixed(1)} Hz`;
        this.dom.metricDetectedHz.textContent = '— Hz';
        this.dom.metricCents.textContent = '0.0 ¢';
        this.dom.guidanceStatus.textContent = this.micEngine.isRunning
          ? `Pluck string ${s.number} (${s.label}${s.octave})`
          : `Ready for string ${s.number} · Start mic`;
        return;
      }
    }

    this.dom.noteLetter.textContent = '—';
    this.dom.noteAccidental.textContent = '';
    this.dom.noteOctave.textContent = '';
    this.dom.metricDetectedHz.textContent = '— Hz';
    this.dom.metricCents.textContent = '0.0 ¢';
    this.dom.metricTargetHz.textContent = '— Hz';
    this.dom.guidanceStatus.textContent = this.micEngine.isRunning
      ? 'Listening · Pluck any string'
      : 'Tap Start Mic to tune';
  }

  _syncProgress() {
    const count = this.tunedStrings.size;
    this.dom.tunedCounter.textContent = `${count} / 6`;
    this.dom.tunedCounter.classList.toggle('is-complete', count === 6);
    this.dom.resetTunedBtn.hidden = count === 0;
  }

  _syncHeadstockState(inTuneActive) {
    this.headstock.updateState({
      activeStringNum: this.activeStringNum,
      lockedStringNum: this.mode === 'manual' ? this.lockedStringNum : null,
      tunedStrings: this.tunedStrings,
      playingStringNum: this.playingStringNum,
      inTuneActive,
    });
  }

  _registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Non-fatal if SW registration fails in restricted contexts
        });
      });
    }
  }
}

function bootApp() {
  if (!window.__deaselTuner) {
    window.__deaselTuner = new DeaselTunerApp();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp, { once: true });
} else {
  bootApp();
}
