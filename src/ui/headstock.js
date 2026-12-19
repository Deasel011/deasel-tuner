/**
 * Interactive 6-string guitar headstock visual & per-string tuning peg controls.
 * Follows standard right-handed 3+3 headstock layout:
 *   Left pegs (top -> bottom):  string 4 (D3), string 5 (A2), string 6 (E2)
 *   Right pegs (top -> bottom): string 3 (G3), string 2 (B3), string 1 (E4)
 */

const SPEAKER_ICON = `
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
  </svg>
`;

const CHECK_ICON = `
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
`;

export class GuitarHeadstock {
  constructor(container, { onSelectString, onPlayTone }) {
    this.container = container;
    this.onSelectString = onSelectString;
    this.onPlayTone = onPlayTone;

    this.strings = [];
    this.activeStringNum = null;
    this.lockedStringNum = null;
    this.tunedStrings = new Set();
    this.playingStringNum = null;
    this.inTuneActive = false;

    this._pegElements = new Map();
    this._svgStringElements = new Map();
    this._svgPostElements = new Map();
  }

  render(strings) {
    this.strings = strings;
    this._pegElements.clear();
    this._svgStringElements.clear();
    this._svgPostElements.clear();

    const byNum = new Map(strings.map((s) => [s.number, s]));
    const leftOrder = [byNum.get(4), byNum.get(5), byNum.get(6)].filter(Boolean);
    const rightOrder = [byNum.get(3), byNum.get(2), byNum.get(1)].filter(Boolean);

    this.container.innerHTML = '';

    const grid = document.createElement('div');
    grid.className = 'headstock-layout';

    const leftCol = document.createElement('div');
    leftCol.className = 'peg-column peg-column-left';
    leftOrder.forEach((s) => leftCol.appendChild(this._createPegRow(s, 'left')));

    const centerWrap = document.createElement('div');
    centerWrap.className = 'headstock-svg-wrap';
    centerWrap.innerHTML = this._buildHeadstockSvg(strings);

    const rightCol = document.createElement('div');
    rightCol.className = 'peg-column peg-column-right';
    rightOrder.forEach((s) => rightCol.appendChild(this._createPegRow(s, 'right')));

    grid.appendChild(leftCol);
    grid.appendChild(centerWrap);
    grid.appendChild(rightCol);
    this.container.appendChild(grid);

    // Cache SVG references for zero-allocation frame updates
    strings.forEach((s) => {
      const line = centerWrap.querySelector(`[data-svg-string="${s.number}"]`);
      const post = centerWrap.querySelector(`[data-svg-post="${s.number}"]`);
      if (line) this._svgStringElements.set(s.number, line);
      if (post) this._svgPostElements.set(s.number, post);
    });

    this.updateState({
      activeStringNum: this.activeStringNum,
      lockedStringNum: this.lockedStringNum,
      tunedStrings: this.tunedStrings,
      playingStringNum: this.playingStringNum,
      inTuneActive: this.inTuneActive,
    });
  }

  _createPegRow(stringData, side) {
    const row = document.createElement('div');
    row.className = `peg-row peg-row-${side}`;
    row.dataset.stringNumber = String(stringData.number);

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.id = `peg-string-${stringData.number}`;
    selectBtn.className = 'peg-btn';
    selectBtn.setAttribute(
      'aria-label',
      `String ${stringData.number}: ${stringData.label}${stringData.octave} (${stringData.targetFreq.toFixed(1)} Hz)`
    );

    selectBtn.innerHTML = `
      <span class="peg-meta">
        <span class="peg-str-num">${stringData.number}</span>
        <span class="peg-freq">${stringData.targetFreq.toFixed(1)}</span>
      </span>
      <span class="peg-note">
        <span class="peg-letter">${stringData.letter}</span>${
          stringData.accidental ? `<sup class="peg-acc">${stringData.accidental}</sup>` : ''
        }<sub class="peg-oct">${stringData.octave}</sub>
      </span>
      <span class="peg-tuned-badge" aria-hidden="true">${CHECK_ICON}</span>
    `;

    selectBtn.addEventListener('click', () => {
      this.onSelectString?.(stringData);
    });

    const toneBtn = document.createElement('button');
    toneBtn.type = 'button';
    toneBtn.id = `tone-string-${stringData.number}`;
    toneBtn.className = 'peg-tone-btn';
    toneBtn.title = `Play ${stringData.label}${stringData.octave} reference tone`;
    toneBtn.setAttribute(
      'aria-label',
      `Play reference tone for string ${stringData.number} (${stringData.label}${stringData.octave})`
    );
    toneBtn.innerHTML = SPEAKER_ICON;

    toneBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onPlayTone?.(stringData);
    });

    if (side === 'left') {
      row.appendChild(toneBtn);
      row.appendChild(selectBtn);
    } else {
      row.appendChild(selectBtn);
      row.appendChild(toneBtn);
    }

    this._pegElements.set(stringData.number, { row, selectBtn, toneBtn });
    return row;
  }

  _buildHeadstockSvg(strings) {
    // 3+3 headstock coordinate space: viewBox 0 0 144 236
    // Nut spans x=38..106 at y=220.
    // Posts:
    //   Left:  4 -> (36, 48),  5 -> (39, 108),  6 -> (42, 168)
    //   Right: 3 -> (108, 48), 2 -> (105, 108), 1 -> (102, 168)
    const posts = {
      6: { px: 42, py: 168, nx: 45 },
      5: { px: 39, py: 108, nx: 55.8 },
      4: { px: 36, py: 48, nx: 66.6 },
      3: { px: 108, py: 48, nx: 77.4 },
      2: { px: 105, py: 108, nx: 88.2 },
      1: { px: 102, py: 168, nx: 99 },
    };

    const stringLines = strings
      .map((s) => {
        const p = posts[s.number];
        const strokeWidth = Math.max(1.15, s.gauge * 0.62).toFixed(2);
        const wound = s.number >= 4;
        const baseColor = wound ? '#A89378' : '#C6CBD4';
        return `
          <line
            data-svg-string="${s.number}"
            class="hs-string"
            x1="${p.nx}" y1="226"
            x2="${p.px}" y2="${p.py}"
            stroke="${baseColor}"
            stroke-width="${strokeWidth}"
            stroke-linecap="round"
          />
        `;
      })
      .join('');

    const postDots = strings
      .map((s) => {
        const p = posts[s.number];
        return `
          <g data-svg-post="${s.number}" class="hs-post">
            <circle cx="${p.px}" cy="${p.py}" r="9.5" fill="#23272E" stroke="#454B56" stroke-width="1.5"/>
            <circle cx="${p.px}" cy="${p.py}" r="4.2" fill="#8E96A3"/>
          </g>
        `;
      })
      .join('');

    return `
      <svg class="headstock-svg" viewBox="0 0 144 236" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="hsWood" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#22252B"/>
            <stop offset="50%" stop-color="#1A1D22"/>
            <stop offset="100%" stop-color="#14161A"/>
          </linearGradient>
          <linearGradient id="hsNut" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#E7E0D2"/>
            <stop offset="100%" stop-color="#B9B0A0"/>
          </linearGradient>
        </defs>

        <!-- Headstock body silhouette -->
        <path
          d="M28 16 C48 8, 96 8, 116 16 L124 184 C124 198, 112 206, 108 220 L36 220 C32 206, 20 198, 20 184 Z"
          fill="url(#hsWood)"
          stroke="rgba(255,255,255,0.09)"
          stroke-width="1.5"
        />

        <!-- Subtle center truss rod cover emblem -->
        <path
          d="M65 186 L79 186 L75 213 L69 213 Z"
          fill="#111317"
          stroke="rgba(255,255,255,0.08)"
          stroke-width="1"
        />
        <circle cx="72" cy="191" r="1.2" fill="#5A616E"/>
        <circle cx="72" cy="209" r="1.2" fill="#5A616E"/>

        <!-- Strings -->
        ${stringLines}

        <!-- Bone Nut -->
        <rect x="35" y="218" width="74" height="8" rx="2.5" fill="url(#hsNut)"/>
        <rect x="35" y="226" width="74" height="10" fill="#181A1F"/>

        <!-- Tuning posts -->
        ${postDots}
      </svg>
    `;
  }

  updateState({
    activeStringNum = null,
    lockedStringNum = null,
    tunedStrings = new Set(),
    playingStringNum = null,
    inTuneActive = false,
  }) {
    this.activeStringNum = activeStringNum;
    this.lockedStringNum = lockedStringNum;
    this.tunedStrings = tunedStrings;
    this.playingStringNum = playingStringNum;
    this.inTuneActive = inTuneActive;

    for (const s of this.strings) {
      const n = s.number;
      const els = this._pegElements.get(n);
      const svgLine = this._svgStringElements.get(n);
      const svgPost = this._svgPostElements.get(n);
      if (!els) continue;

      const isActive = activeStringNum === n;
      const isLocked = lockedStringNum === n;
      const isTuned = tunedStrings.has(n);
      const isPlaying = playingStringNum === n;
      const isActiveInTune = isActive && inTuneActive;

      els.selectBtn.classList.toggle('is-active', isActive);
      els.selectBtn.classList.toggle('is-locked', isLocked);
      els.selectBtn.classList.toggle('is-tuned', isTuned);
      els.selectBtn.classList.toggle('is-in-tune-live', isActiveInTune);
      els.selectBtn.setAttribute('aria-pressed', String(isLocked));

      els.toneBtn.classList.toggle('is-playing', isPlaying);

      if (svgLine) {
        svgLine.classList.toggle('is-active', isActive || isPlaying);
        svgLine.classList.toggle('is-in-tune', isActiveInTune || (isTuned && !isActive));
      }
      if (svgPost) {
        svgPost.classList.toggle('is-active', isActive || isLocked || isPlaying);
        svgPost.classList.toggle('is-in-tune', isActiveInTune || isTuned);
      }
    }
  }
}
