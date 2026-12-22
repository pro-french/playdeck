import { checkSelection, generatePuzzle, getHintCell, getLineCells } from './engine.js';
import { getPackById, PACKS } from './packs.js';

const PREFS_KEY = 'word-search:prefs';
const PROGRESS_KEY = 'word-search:progress';

const HIGHLIGHT_COLORS = [
  '#C63D2B',
  '#1E4E8C',
  '#235D41',
  '#8F5B1F',
  '#5A4A6B',
  '#2A7F9E',
  '#B85D3B',
  '#3D6B59',
];

const SIZE_OPTIONS = [
  { size: 8, label: '8×8', allowDiagonal: true, allowReverse: false },
  { size: 10, label: '10×10', allowDiagonal: true, allowReverse: true },
  { size: 12, label: '12×12', allowDiagonal: true, allowReverse: true },
];

const DEFAULT_PREFS = {
  packId: PACKS[0].id,
  levelIndex: 0,
  size: 10,
};

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function mountWordSearch(container, { storage, sound, profiles }) {
  let prefs = { ...DEFAULT_PREFS, ...(storage.get(PREFS_KEY, {}) || {}) };
  if (!PACKS.some((p) => p.id === prefs.packId)) prefs.packId = DEFAULT_PREFS.packId;
  if (!SIZE_OPTIONS.some((o) => o.size === prefs.size)) prefs.size = DEFAULT_PREFS.size;
  if (typeof prefs.levelIndex !== 'number' || prefs.levelIndex < 0 || prefs.levelIndex > 2) {
    prefs.levelIndex = 0;
  }

  let progress = storage.get(PROGRESS_KEY, { cleared: {}, completed: 0, bestTimes: {} }) || {
    cleared: {},
    completed: 0,
    bestTimes: {},
  };

  let puzzle = null;
  let foundMap = new Map(); // word -> { color, placement }
  let dragStart = null;
  let activeLine = null;
  let isPointerDragging = false;
  let hintCellKey = null;
  let hintsUsed = 0;
  let elapsedSec = 0;
  let timerId = null;
  let seedOffset = 0;
  let isComplete = false;

  function levelKey(packId = prefs.packId, levelIndex = prefs.levelIndex) {
    return `${packId}:${levelIndex}`;
  }

  function getSizeConfig() {
    return SIZE_OPTIONS.find((o) => o.size === prefs.size) || SIZE_OPTIONS[1];
  }

  function savePrefs() {
    storage.set(PREFS_KEY, prefs);
  }

  function saveProgress() {
    storage.set(PROGRESS_KEY, progress);
  }

  function stopTimer() {
    if (timerId !== null) {
      window.clearInterval(timerId);
      timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    timerId = window.setInterval(() => {
      if (isComplete) return;
      elapsedSec += 1;
      timerEl.textContent = formatTime(elapsedSec);
    }, 1000);
  }

  container.innerHTML = `
    <div class="ws-shell">
      <div class="ws-topbar">
        <div class="ws-heading">
          <a href="#/" class="back-link">&larr; Library</a>
          <h1>Word Search Explorer</h1>
        </div>
        <span class="ws-mode-note" id="ws-mode-note">Safari & Savanna, Level 1</span>
      </div>

      <div class="ws-layout">
        <section class="ws-arena" aria-label="Word search grid">
          <div class="ws-status-row">
            <span class="ws-progress-text" id="ws-found-count" aria-live="polite">0 / 0 found</span>
            <span id="ws-timer" aria-label="Elapsed time">00:00</span>
          </div>

          <div class="ws-complete-banner is-hidden" id="ws-complete-banner" role="status">
            <div>
              <p class="ws-complete-title" id="ws-complete-title">Puzzle cleared</p>
              <p class="ws-complete-meta" id="ws-complete-meta"></p>
            </div>
            <div class="ws-actions">
              <button type="button" class="btn btn-primary" id="ws-next-level-btn">Next level</button>
              <button type="button" class="btn btn-secondary" id="ws-replay-btn">New shuffle</button>
            </div>
          </div>

          <div class="ws-sheet">
            <div class="ws-grid-wrap" id="ws-grid-wrap">
              <svg class="ws-highlights" id="ws-highlights" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
              <div class="ws-grid" id="ws-grid" role="grid" aria-label="Word search letter grid"></div>
            </div>
          </div>

          <div class="ws-word-bank" id="ws-word-bank" aria-label="Words to find"></div>

          <div class="ws-actions">
            <button type="button" class="btn btn-primary" id="ws-hint-btn">Hint</button>
            <button type="button" class="btn btn-secondary" id="ws-shuffle-btn">New shuffle</button>
          </div>
          <p class="ws-hint-note">Drag across letters in any straight line (horizontal, vertical, or diagonal), or click the first and last letter.</p>
        </section>

        <aside class="ws-sidebar" aria-label="Explorer packs and settings">
          <section class="ws-section" aria-labelledby="ws-pack-heading">
            <div class="section-header">
              <h2 class="section-title" id="ws-pack-heading">Explorer pack</h2>
            </div>
            <div class="difficulty-list" role="group" aria-label="Select word pack">
              ${PACKS.map(
                (p) => `
                <button type="button" class="diff-btn" data-pack="${p.id}" aria-pressed="${p.id === prefs.packId}">
                  <span class="diff-name">${p.name}</span>
                  <span class="diff-desc">${p.description}</span>
                </button>
              `
              ).join('')}
            </div>
          </section>

          <section class="ws-section" aria-labelledby="ws-level-heading">
            <div class="section-header">
              <h2 class="section-title" id="ws-level-heading">Level</h2>
            </div>
            <div class="ws-level-row" role="group" aria-label="Select level" id="ws-level-row"></div>
          </section>

          <section class="ws-section" aria-labelledby="ws-size-heading">
            <div class="section-header">
              <h2 class="section-title" id="ws-size-heading">Grid size</h2>
            </div>
            <div class="segmented" role="group" aria-label="Select grid size">
              ${SIZE_OPTIONS.map(
                (opt) =>
                  `<button type="button" class="seg-btn" data-size="${opt.size}" aria-pressed="${opt.size === prefs.size}">${opt.label}</button>`
              ).join('')}
            </div>
          </section>

          <section class="ws-section" aria-labelledby="ws-stats-heading">
            <div class="section-header">
              <h2 class="section-title" id="ws-stats-heading">Progress</h2>
              <button type="button" class="link-btn" id="ws-reset-btn">Reset</button>
            </div>
            <div class="score-grid">
              <div class="score-item">
                <div class="score-label">Cleared</div>
                <div class="score-value" id="ws-stat-cleared">0</div>
              </div>
              <div class="score-item">
                <div class="score-label">Best</div>
                <div class="score-value" id="ws-stat-best">--:--</div>
              </div>
              <div class="score-item">
                <div class="score-label">Hints</div>
                <div class="score-value" id="ws-stat-hints">0</div>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;

  const modeNoteEl = container.querySelector('#ws-mode-note');
  const foundCountEl = container.querySelector('#ws-found-count');
  const timerEl = container.querySelector('#ws-timer');
  const completeBanner = container.querySelector('#ws-complete-banner');
  const completeTitle = container.querySelector('#ws-complete-title');
  const completeMeta = container.querySelector('#ws-complete-meta');
  const nextLevelBtn = container.querySelector('#ws-next-level-btn');
  const replayBtn = container.querySelector('#ws-replay-btn');
  const gridWrapEl = container.querySelector('#ws-grid-wrap');
  const highlightsSvg = container.querySelector('#ws-highlights');
  const gridEl = container.querySelector('#ws-grid');
  const wordBankEl = container.querySelector('#ws-word-bank');
  const hintBtn = container.querySelector('#ws-hint-btn');
  const shuffleBtn = container.querySelector('#ws-shuffle-btn');
  const levelRowEl = container.querySelector('#ws-level-row');
  const resetBtn = container.querySelector('#ws-reset-btn');
  const statClearedEl = container.querySelector('#ws-stat-cleared');
  const statBestEl = container.querySelector('#ws-stat-best');
  const statHintsEl = container.querySelector('#ws-stat-hints');
  const packBtns = Array.from(container.querySelectorAll('[data-pack]'));
  const sizeBtns = Array.from(container.querySelectorAll('[data-size]'));

  function cellCenterSvg(r, c) {
    const step = 100 / puzzle.size;
    return [c * step + step / 2, r * step + step / 2];
  }

  function renderHighlights() {
    const strokeW = (100 / puzzle.size) * 0.72;
    const lines = [];

    for (const entry of foundMap.values()) {
      const [x1, y1] = cellCenterSvg(entry.placement.start[0], entry.placement.start[1]);
      const [x2, y2] = cellCenterSvg(entry.placement.end[0], entry.placement.end[1]);
      lines.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${entry.color}" stroke-opacity="0.28" stroke-width="${strokeW}" stroke-linecap="round" />`
      );
    }

    if (activeLine && activeLine.length > 0) {
      const start = activeLine[0];
      const end = activeLine[activeLine.length - 1];
      const [x1, y1] = cellCenterSvg(start[0], start[1]);
      const [x2, y2] = cellCenterSvg(end[0], end[1]);
      lines.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1B1917" stroke-opacity="0.18" stroke-width="${strokeW}" stroke-linecap="round" />`
      );
    }

    highlightsSvg.innerHTML = lines.join('');
  }

  function renderGrid() {
    gridWrapEl.style.setProperty('--ws-size', String(puzzle.size));
    const frag = document.createDocumentFragment();
    const selectedSet = new Set((activeLine || []).map(([r, c]) => `${r},${c}`));

    for (let r = 0; r < puzzle.size; r += 1) {
      for (let c = 0; c < puzzle.size; c += 1) {
        const key = `${r},${c}`;
        const cell = document.createElement('div');
        cell.className = 'ws-cell';
        if (selectedSet.has(key)) cell.classList.add('is-selected');
        if (hintCellKey === key) cell.classList.add('is-hint');
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.setAttribute('role', 'gridcell');
        cell.textContent = puzzle.grid[r][c];
        frag.appendChild(cell);
      }
    }

    gridEl.innerHTML = '';
    gridEl.appendChild(frag);
    renderHighlights();
  }

  function renderWordBank() {
    wordBankEl.innerHTML = puzzle.words
      .map((word) => {
        const found = foundMap.get(word);
        const swatchStyle = found ? `style="background:${found.color};"` : '';
        return `
          <span class="ws-word-chip${found ? ' is-found' : ''}">
            <span class="ws-word-swatch" ${swatchStyle} aria-hidden="true"></span>
            <span>${word}</span>
          </span>
        `;
      })
      .join('');
  }

  function renderSidebar() {
    const pack = getPackById(prefs.packId);
    const level = pack.levels[prefs.levelIndex] || pack.levels[0];
    modeNoteEl.textContent = `${pack.name}, ${level.title} (${prefs.size}×${prefs.size})`;

    packBtns.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.pack === prefs.packId))
    );
    sizeBtns.forEach((b) =>
      b.setAttribute('aria-pressed', String(Number(b.dataset.size) === prefs.size))
    );

    levelRowEl.innerHTML = pack.levels
      .map((lvl, idx) => {
        const cleared = Boolean(progress.cleared && progress.cleared[levelKey(pack.id, idx)]);
        return `
          <button
            type="button"
            class="ws-level-btn${cleared ? ' is-cleared' : ''}"
            data-level="${idx}"
            aria-pressed="${idx === prefs.levelIndex}"
          >${idx + 1}. ${lvl.title}</button>
        `;
      })
      .join('');

    const clearedCount = Object.keys(progress.cleared || {}).length;
    const totalLevels = PACKS.length * 3;
    statClearedEl.textContent = `${clearedCount}/${totalLevels}`;
    const best = progress.bestTimes ? progress.bestTimes[levelKey()] : null;
    statBestEl.textContent = best !== null && best !== undefined ? formatTime(best) : '--:--';
    statHintsEl.textContent = String(hintsUsed);
  }

  function updateStatus() {
    foundCountEl.textContent = `${foundMap.size} / ${puzzle.words.length} found`;
    timerEl.textContent = formatTime(elapsedSec);
    statHintsEl.textContent = String(hintsUsed);
  }

  function finishPuzzle() {
    isComplete = true;
    stopTimer();
    const key = levelKey();
    if (!progress.cleared) progress.cleared = {};
    if (!progress.bestTimes) progress.bestTimes = {};
    progress.cleared[key] = true;
    progress.completed = (progress.completed || 0) + 1;
    const prevBest = progress.bestTimes[key];
    if (prevBest === undefined || elapsedSec < prevBest) {
      progress.bestTimes[key] = elapsedSec;
    }
    saveProgress();

    if (profiles) {
      profiles.recordResult(profiles.getActiveId(), 'word-search', 'win');
    }

    if (sound) sound.playWin();

    const pack = getPackById(prefs.packId);
    const level = pack.levels[prefs.levelIndex];
    completeTitle.textContent = `${level.title} cleared`;
    completeMeta.textContent = `Time ${formatTime(elapsedSec)}, ${hintsUsed === 1 ? '1 hint used' : `${hintsUsed} hints used`}.`;
    completeBanner.classList.remove('is-hidden');
    hintBtn.disabled = true;
    renderSidebar();
  }

  function loadPuzzle({ newSeed = false } = {}) {
    if (newSeed) seedOffset += 1;
    const pack = getPackById(prefs.packId);
    const level = pack.levels[prefs.levelIndex] || pack.levels[0];
    const cfg = getSizeConfig();
    const baseSeed =
      `${pack.id}:${prefs.levelIndex}:${prefs.size}:${seedOffset}`
        .split('')
        .reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17) >>> 0;

    puzzle = generatePuzzle({
      words: level.words,
      size: cfg.size,
      allowDiagonal: cfg.allowDiagonal,
      allowReverse: cfg.allowReverse,
      seed: baseSeed,
    });

    foundMap = new Map();
    dragStart = null;
    activeLine = null;
    isPointerDragging = false;
    hintCellKey = null;
    hintsUsed = 0;
    elapsedSec = 0;
    isComplete = false;
    completeBanner.classList.add('is-hidden');
    hintBtn.disabled = false;

    renderSidebar();
    renderGrid();
    renderWordBank();
    updateStatus();
    startTimer();
  }

  function attemptSelection(cells) {
    if (!cells || cells.length < 2 || isComplete) return false;
    const foundWords = new Set(foundMap.keys());
    const result = checkSelection(puzzle, cells, foundWords);
    if (!result.matched) return false;

    const color = HIGHLIGHT_COLORS[foundMap.size % HIGHLIGHT_COLORS.length];
    foundMap.set(result.word, { color, placement: result.placement });
    if (hintCellKey) {
      const hintPlaced = result.placement.cells.some(([r, c]) => `${r},${c}` === hintCellKey);
      if (hintPlaced) hintCellKey = null;
    }

    if (sound) sound.playPlace('X');
    renderWordBank();
    renderGrid();
    updateStatus();

    if (foundMap.size === puzzle.words.length) {
      finishPuzzle();
    }
    return true;
  }

  function cellFromEvent(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const cell = el ? el.closest('.ws-cell') : null;
    if (!cell || !gridEl.contains(cell)) return null;
    return [Number(cell.dataset.r), Number(cell.dataset.c)];
  }

  const onPointerDown = (e) => {
    if (isComplete || e.button > 0) return;
    const coords = cellFromEvent(e);
    if (!coords) return;

    // Click-to-select completion if starting cell already picked
    if (dragStart && !isPointerDragging) {
      const line = getLineCells(dragStart[0], dragStart[1], coords[0], coords[1]);
      if (line && line.length >= 2) {
        const matched = attemptSelection(line);
        dragStart = null;
        activeLine = null;
        renderHighlights();
        if (matched) return;
      }
    }

    dragStart = coords;
    activeLine = [coords];
    isPointerDragging = true;
    gridEl.setPointerCapture?.(e.pointerId);
    renderHighlights();
  };

  const onPointerMove = (e) => {
    if (!isPointerDragging || !dragStart) return;
    const coords = cellFromEvent(e);
    if (!coords) return;
    const line = getLineCells(dragStart[0], dragStart[1], coords[0], coords[1]);
    if (line) {
      activeLine = line;
      renderHighlights();
    }
  };

  const onPointerUp = (e) => {
    if (!isPointerDragging) return;
    isPointerDragging = false;
    const coords = cellFromEvent(e);
    if (dragStart && coords) {
      const line = getLineCells(dragStart[0], dragStart[1], coords[0], coords[1]);
      if (line && line.length >= 2) {
        attemptSelection(line);
        dragStart = null;
        activeLine = null;
        renderHighlights();
        return;
      }
    }
    // Keep single clicked cell active briefly for click-to-select
    renderHighlights();
  };

  const onPackClick = (e) => {
    const nextPack = e.currentTarget.dataset.pack;
    if (nextPack === prefs.packId) return;
    sound?.playTick();
    prefs.packId = nextPack;
    prefs.levelIndex = 0;
    savePrefs();
    loadPuzzle();
  };

  const onLevelRowClick = (e) => {
    const btn = e.target.closest('[data-level]');
    if (!btn) return;
    const nextLevel = Number(btn.dataset.level);
    if (nextLevel === prefs.levelIndex) return;
    sound?.playTick();
    prefs.levelIndex = nextLevel;
    savePrefs();
    loadPuzzle();
  };

  const onSizeClick = (e) => {
    const nextSize = Number(e.currentTarget.dataset.size);
    if (nextSize === prefs.size) return;
    sound?.playTick();
    prefs.size = nextSize;
    savePrefs();
    loadPuzzle();
  };

  const onHintClick = () => {
    if (isComplete) return;
    const hint = getHintCell(puzzle, new Set(foundMap.keys()));
    if (!hint) return;
    sound?.playTick();
    hintsUsed += 1;
    hintCellKey = `${hint.cell[0]},${hint.cell[1]}`;
    renderGrid();
    updateStatus();
  };

  const onShuffleClick = () => {
    sound?.playTick();
    loadPuzzle({ newSeed: true });
  };

  const onNextLevelClick = () => {
    sound?.playTick();
    const packIdx = PACKS.findIndex((p) => p.id === prefs.packId);
    const pack = PACKS[packIdx];
    if (prefs.levelIndex < pack.levels.length - 1) {
      prefs.levelIndex += 1;
    } else {
      prefs.packId = PACKS[(packIdx + 1) % PACKS.length].id;
      prefs.levelIndex = 0;
    }
    savePrefs();
    loadPuzzle();
  };

  const onResetClick = () => {
    sound?.playTick();
    progress = { cleared: {}, completed: 0, bestTimes: {} };
    saveProgress();
    renderSidebar();
  };

  gridEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  packBtns.forEach((b) => b.addEventListener('click', onPackClick));
  levelRowEl.addEventListener('click', onLevelRowClick);
  sizeBtns.forEach((b) => b.addEventListener('click', onSizeClick));
  hintBtn.addEventListener('click', onHintClick);
  shuffleBtn.addEventListener('click', onShuffleClick);
  replayBtn.addEventListener('click', onShuffleClick);
  nextLevelBtn.addEventListener('click', onNextLevelClick);
  resetBtn.addEventListener('click', onResetClick);

  loadPuzzle();

  return () => {
    stopTimer();
    gridEl.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    packBtns.forEach((b) => b.removeEventListener('click', onPackClick));
    levelRowEl.removeEventListener('click', onLevelRowClick);
    sizeBtns.forEach((b) => b.removeEventListener('click', onSizeClick));
    hintBtn.removeEventListener('click', onHintClick);
    shuffleBtn.removeEventListener('click', onShuffleClick);
    replayBtn.removeEventListener('click', onShuffleClick);
    nextLevelBtn.removeEventListener('click', onNextLevelClick);
    resetBtn.removeEventListener('click', onResetClick);
  };
}
