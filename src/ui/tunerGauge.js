/**
 * High-DPI precision analog + LED arc tuner gauge rendered on HTML5 Canvas.
 * Smoothly animates the needle with spring-like damping at 60 fps.
 */

const MIN_CENTS = -50;
const MAX_CENTS = 50;
const SWEEP_HALF_RAD = (64 * Math.PI) / 180; // -64° to +64° around 12 o'clock

export class TunerGauge {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.targetCents = 0;
    this.displayCents = 0;
    this.active = false;
    this.holding = false;
    this.inTune = false;
    this.level = 0;
    this.displayLevel = 0;

    this.rafId = null;
    this._resize = this._resize.bind(this);

    this._resizeObserver = new ResizeObserver(this._resize);
    this._resizeObserver.observe(canvas);
    this._resize();
    this._startLoop();
  }

  setState({ cents = 0, active = false, holding = false, inTune = false, level = 0 }) {
    this.targetCents = Math.max(MIN_CENTS, Math.min(MAX_CENTS, cents));
    this.active = active;
    this.holding = holding;
    this.inTune = inTune;
    this.level = Math.max(0, Math.min(1, level));
  }

  destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._resizeObserver.disconnect();
  }

  _resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const width = Math.max(260, Math.round(rect.width));
    const height = Math.max(150, Math.round(rect.height));

    if (this.canvas.width !== Math.round(width * dpr) || this.canvas.height !== Math.round(height * dpr)) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
    }
    this.width = width;
    this.height = height;
    this.dpr = dpr;
  }

  _startLoop() {
    const step = () => {
      const target = this.active ? this.targetCents : 0;
      const ease = this.active ? 0.22 : 0.1;
      this.displayCents += (target - this.displayCents) * ease;
      if (Math.abs(target - this.displayCents) < 0.02) {
        this.displayCents = target;
      }

      this.displayLevel += (this.level - this.displayLevel) * 0.25;

      this._draw();
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  _centsToAngle(cents) {
    const ratio = Math.max(-1, Math.min(1, cents / MAX_CENTS));
    // -Math.PI / 2 is straight up (12 o'clock)
    return -Math.PI / 2 + ratio * SWEEP_HALF_RAD;
  }

  _getAccentColor(absCents) {
    if (!this.active) return 'rgba(142, 150, 163, 0.55)';
    if (absCents <= 3) return '#2CD17E';
    if (absCents <= 12) return '#E2A43B';
    return '#E85D4A';
  }

  _draw() {
    const { ctx, width, height, dpr } = this;
    if (!width || !height) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const radius = Math.min(width * 0.43, height * 0.85);
    const cy = height - Math.max(16, height * 0.1);

    const startAngle = this._centsToAngle(MIN_CENTS);
    const endAngle = this._centsToAngle(MAX_CENTS);
    const centerAngle = -Math.PI / 2;

    const absCents = Math.abs(this.displayCents);
    const accent = this._getAccentColor(absCents);

    // 1. Recessed outer track arc
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 2. Center sweet-spot band (-3¢ to +3¢)
    const sweetStart = this._centsToAngle(-3.5);
    const sweetEnd = this._centsToAngle(3.5);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, sweetStart, sweetEnd);
    ctx.strokeStyle = this.active && this.inTune
      ? 'rgba(44, 209, 126, 0.95)'
      : 'rgba(44, 209, 126, 0.34)';
    ctx.lineWidth = this.active && this.inTune ? 11 : 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    // 3. Dynamic deflection ribbon from 0¢ to current needle position
    if (this.active && Math.abs(this.displayCents) > 0.6) {
      const needleAngle = this._centsToAngle(this.displayCents);
      ctx.beginPath();
      if (needleAngle > centerAngle) {
        ctx.arc(cx, cy, radius, centerAngle, needleAngle);
      } else {
        ctx.arc(cx, cy, radius, needleAngle, centerAngle);
      }
      ctx.strokeStyle = accent;
      ctx.globalAlpha = this.holding ? 0.55 : 0.9;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 4. Precision graduation ticks
    for (let c = MIN_CENTS; c <= MAX_CENTS; c += 2) {
      const angle = this._centsToAngle(c);
      const isZero = c === 0;
      const isMajor = c % 25 === 0;
      const isMed = c % 10 === 0;

      const outerR = radius - 10;
      const innerR = isZero
        ? radius - 28
        : isMajor
          ? radius - 24
          : isMed
            ? radius - 19
            : radius - 14;

      const x1 = cx + Math.cos(angle) * innerR;
      const y1 = cy + Math.sin(angle) * innerR;
      const x2 = cx + Math.cos(angle) * outerR;
      const y2 = cy + Math.sin(angle) * outerR;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);

      if (isZero) {
        ctx.strokeStyle = this.active && this.inTune ? '#2CD17E' : '#F3EFE6';
        ctx.lineWidth = 2.5;
      } else if (isMajor) {
        ctx.strokeStyle = 'rgba(243, 239, 230, 0.65)';
        ctx.lineWidth = 1.75;
      } else if (isMed) {
        ctx.strokeStyle = 'rgba(243, 239, 230, 0.35)';
        ctx.lineWidth = 1.25;
      } else {
        ctx.strokeStyle = 'rgba(243, 239, 230, 0.16)';
        ctx.lineWidth = 1;
      }
      ctx.stroke();
    }

    // 5. Numeric scale labels (-50, -25, 0, +25, +50) and ♭ / ♯ symbols
    ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelR = radius - 38;

    const marks = [
      { c: -50, text: '-50' },
      { c: -25, text: '-25' },
      { c: 0, text: '0' },
      { c: 25, text: '+25' },
      { c: 50, text: '+50' },
    ];
    for (const m of marks) {
      const a = this._centsToAngle(m.c);
      const lx = cx + Math.cos(a) * labelR;
      const ly = cy + Math.sin(a) * labelR;
      ctx.fillStyle = m.c === 0 && this.active && this.inTune
        ? '#2CD17E'
        : 'rgba(182, 189, 200, 0.72)';
      ctx.fillText(m.text, lx, ly);
    }

    // Flat & Sharp anchors outside arc ends
    ctx.font = '600 15px "Outfit", system-ui, sans-serif';
    const flatA = this._centsToAngle(-58);
    const sharpA = this._centsToAngle(58);
    ctx.fillStyle = this.active && this.displayCents < -3 ? '#E85D4A' : 'rgba(142, 150, 163, 0.72)';
    ctx.fillText('♭', cx + Math.cos(flatA) * (radius + 6), cy + Math.sin(flatA) * (radius + 6));
    ctx.fillStyle = this.active && this.displayCents > 3 ? '#E85D4A' : 'rgba(142, 150, 163, 0.72)';
    ctx.fillText('♯', cx + Math.cos(sharpA) * (radius + 6), cy + Math.sin(sharpA) * (radius + 6));

    // 6. Center lock triangle indicator above 0¢
    const triY = cy - radius - 14;
    ctx.beginPath();
    ctx.moveTo(cx, triY + 7);
    ctx.lineTo(cx - 5, triY);
    ctx.lineTo(cx + 5, triY);
    ctx.closePath();
    ctx.fillStyle = this.active && this.inTune ? '#2CD17E' : 'rgba(243, 239, 230, 0.28)';
    ctx.fill();

    // 7. Tapered precision needle
    const needleAngle = this._centsToAngle(this.displayCents);
    const needleLen = radius - 3;
    const tailLen = 14;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(needleAngle + Math.PI / 2);

    ctx.globalAlpha = this.active ? (this.holding ? 0.7 : 1) : 0.32;

    // Subtle soft shadow behind needle
    ctx.shadowColor = this.active && this.inTune
      ? 'rgba(44, 209, 126, 0.45)'
      : 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = this.active && this.inTune ? 14 : 6;
    ctx.shadowOffsetY = 2;

    // Tapered polygon needle
    ctx.beginPath();
    ctx.moveTo(-2.4, tailLen);
    ctx.lineTo(2.4, tailLen);
    ctx.lineTo(1.1, -needleLen);
    ctx.lineTo(-1.1, -needleLen);
    ctx.closePath();
    ctx.fillStyle = this.active ? accent : '#B8BFCC';
    ctx.fill();

    // Crisp needle tip dot
    ctx.beginPath();
    ctx.arc(0, -needleLen, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = this.active ? accent : '#B8BFCC';
    ctx.fill();

    ctx.restore();

    // 8. Machined pivot cap
    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#262A31';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(243, 239, 230, 0.35)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = this.active ? accent : '#8E96A3';
    ctx.fill();

    ctx.restore();
  }
}
