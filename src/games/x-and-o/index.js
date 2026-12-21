import { AI_LEVELS, chooseAiMove, getLevelMeta } from './ai.js';
import { applyMove, createEmptyBoard, evaluateBoard, getOpponent } from './engine.js';

const PREFS_KEY = 'x-and-o:prefs';
const STATS_KEY = 'x-and-o:stats';

const DEFAULT_PREFS = {
  mode: 'ai', // 'ai' | 'human'
  level: 'world-class', // 'beginner' | 'amateur' | 'professional' | 'world-class'
  humanSymbol: 'X', // 'X' | 'O'
};

const CELL_CENTERS = [
  [50, 50], [150, 50], [250, 50],
  [50, 150], [150, 150], [250, 150],
  [50, 250], [150, 250], [250, 250],
];

function svgX(className = 'xo-mark xo-mark-x') {
  return `
    <svg class="${className}" viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <path d="M21 20 L79 80" stroke="#C63D2B" stroke-width="10.5" stroke-linecap="round" />
      <path d="M79 21 L21 79" stroke="#C63D2B" stroke-width="10.5" stroke-linecap="round" />
    </svg>
  `;
}

function svgO(className = 'xo-mark xo-mark-o') {
  return `
    <svg class="${className}" viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <circle cx="50" cy="50" r="30" stroke="#1E4E8C" stroke-width="10.5" />
    </svg>
  `;
}

function markSvg(mark, isGhost = false) {
  const cls = isGhost ? 'xo-cell-ghost' : `xo-mark xo-mark-${mark.toLowerCase()}`;
  return mark === 'X' ? svgX(cls) : svgO(cls);
}

function statsBucketKey(prefs) {
  return prefs.mode === 'human' ? 'human' : `ai:${prefs.level}`;
}

function createEmptyBucket() {
  return { x: 0, o: 0, draw: 0, streak: 0 };
}

function buildCellLabel(index, value) {
  const row = Math.floor(index / 3) + 1;
  const col = (index % 3) + 1;
  const state = value ? `occupied by ${value}` : 'empty';
  return `Row ${row}, Column ${col}, ${state}`;
}

export default function mountXAndO(container, { storage, sound, navigateHome }) {
  let prefs = { ...DEFAULT_PREFS, ...(storage.get(PREFS_KEY, {}) || {}) };
  if (!AI_LEVELS.some((l) => l.id === prefs.level)) {
    prefs.level = DEFAULT_PREFS.level;
  }
  if (prefs.mode !== 'ai' && prefs.mode !== 'human') {
    prefs.mode = 'ai';
  }
  if (prefs.humanSymbol !== 'X' && prefs.humanSymbol !== 'O') {
    prefs.humanSymbol = 'X';
  }

  let allStats = storage.get(STATS_KEY, {}) || {};

  let board = createEmptyBoard();
  let currentTurn = 'X';
  let result = evaluateBoard(board);
  let lastMoveIndex = null;
  let aiThinking = false;
  let aiTimer = null;
  let roundCount = 0;

  function savePrefs() {
    storage.set(PREFS_KEY, prefs);
  }

  function getBucket() {
    const key = statsBucketKey(prefs);
    if (!allStats[key]) {
      allStats[key] = createEmptyBucket();
    }
    return allStats[key];
  }

  function saveStats() {
    storage.set(STATS_KEY, allStats);
  }

  function getAiSymbol() {
    return getOpponent(prefs.humanSymbol);
  }

  function isAiTurn() {
    return prefs.mode === 'ai' && result.status === 'playing' && currentTurn === getAiSymbol();
  }

  function cancelAiTimer() {
    if (aiTimer !== null) {
      window.clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
  }

  container.innerHTML = `
    <div class="xo-shell">
      <div class="xo-topbar">
        <div class="xo-heading">
          <a href="#/" class="back-link" id="xo-back-btn">&larr; Library</a>
          <h1>X and O</h1>
        </div>
        <span class="xo-mode-pill" id="xo-mode-pill">AI · World-class</span>
      </div>

      <div class="xo-layout">
        <section class="xo-arena" aria-label="Game board">
          <div class="xo-status-row">
            <div class="xo-status-text" role="status" aria-live="polite" aria-atomic="true">
              <span class="status-dot turn-x" id="xo-status-dot" aria-hidden="true"></span>
              <span id="xo-status-label">Your turn (X)</span>
            </div>
          </div>

          <div class="xo-sheet">
            <div class="xo-board-wrap">
              <div class="xo-board" id="xo-board" role="grid" aria-label="X and O 3 by 3 board"></div>
              <svg class="xo-win-line is-hidden" id="xo-win-line" viewBox="0 0 300 300" aria-hidden="true">
                <line x1="0" y1="0" x2="0" y2="0" />
              </svg>
            </div>
          </div>

          <div class="xo-actions">
            <button type="button" class="btn btn-primary" id="xo-new-game-btn">New round</button>
            <button type="button" class="btn btn-secondary" id="xo-swap-btn">Play as O</button>
          </div>
          <p class="xo-kbd-hint">Arrow keys to move, Enter to place, <code>R</code> to restart.</p>
        </section>

        <aside class="xo-sidebar" aria-label="Game settings and scoreboard">
          <section class="xo-section" aria-labelledby="mode-heading">
            <div class="section-header">
              <h2 class="section-title" id="mode-heading">Opponent</h2>
            </div>
            <div class="segmented" role="group" aria-label="Choose opponent type">
              <button type="button" class="seg-btn" data-mode="ai" aria-pressed="true">vs. AI</button>
              <button type="button" class="seg-btn" data-mode="human" aria-pressed="false">vs. Human</button>
            </div>
          </section>

          <section class="xo-section" id="xo-ai-panel" aria-labelledby="difficulty-heading">
            <div class="section-header">
              <h2 class="section-title" id="difficulty-heading">Difficulty</h2>
            </div>
            <div class="difficulty-list" role="group" aria-label="Select AI difficulty">
              ${AI_LEVELS.map(
                (lvl) => `
                <button type="button" class="diff-btn" data-level="${lvl.id}" aria-pressed="false">
                  <span class="diff-name">${lvl.label}</span>
                  <span class="diff-desc">${lvl.description}</span>
                </button>
              `
              ).join('')}
            </div>

            <div class="symbol-row">
              <span class="symbol-label">You play as</span>
              <div class="symbol-switch" role="group" aria-label="Choose your mark">
                <button type="button" class="symbol-btn sym-x" data-symbol="X" aria-pressed="true">X</button>
                <button type="button" class="symbol-btn sym-o" data-symbol="O" aria-pressed="false">O</button>
              </div>
            </div>
          </section>

          <section class="xo-section is-hidden" id="xo-human-note">
            <p class="symbol-label">
              Two players on one screen. <strong style="color: var(--ink-x);">X</strong> plays first, <strong style="color: var(--ink-o);">O</strong> plays second.
            </p>
          </section>

          <section class="xo-section" aria-labelledby="score-heading">
            <div class="section-header">
              <h2 class="section-title" id="score-heading">Score</h2>
              <div style="display:flex; align-items:baseline; gap:12px;">
                <span class="streak-note is-hidden" id="xo-streak-badge">0 streak</span>
                <button type="button" class="link-btn" id="xo-reset-stats-btn">Reset</button>
              </div>
            </div>

            <div class="score-grid">
              <div class="score-item is-x">
                <div class="score-label" id="xo-score-x-label">You (X)</div>
                <div class="score-value" id="xo-score-x">0</div>
              </div>
              <div class="score-item">
                <div class="score-label">Draws</div>
                <div class="score-value" id="xo-score-draw">0</div>
              </div>
              <div class="score-item is-o">
                <div class="score-label" id="xo-score-o-label">AI (O)</div>
                <div class="score-value" id="xo-score-o">0</div>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;

  // DOM references
  const boardEl = container.querySelector('#xo-board');
  const winLineSvg = container.querySelector('#xo-win-line');
  let winLineRef = winLineSvg.querySelector('line');
  const statusDot = container.querySelector('#xo-status-dot');
  const statusLabel = container.querySelector('#xo-status-label');
  const modePill = container.querySelector('#xo-mode-pill');
  const aiPanel = container.querySelector('#xo-ai-panel');
  const humanNote = container.querySelector('#xo-human-note');
  const newGameBtn = container.querySelector('#xo-new-game-btn');
  const swapBtn = container.querySelector('#xo-swap-btn');
  const resetStatsBtn = container.querySelector('#xo-reset-stats-btn');
  const modeBtns = Array.from(container.querySelectorAll('[data-mode]'));
  const levelBtns = Array.from(container.querySelectorAll('[data-level]'));
  const symbolBtns = Array.from(container.querySelectorAll('[data-symbol]'));
  const scoreXLabel = container.querySelector('#xo-score-x-label');
  const scoreOLabel = container.querySelector('#xo-score-o-label');
  const scoreXVal = container.querySelector('#xo-score-x');
  const scoreDrawVal = container.querySelector('#xo-score-draw');
  const scoreOVal = container.querySelector('#xo-score-o');
  const streakBadge = container.querySelector('#xo-streak-badge');

  const cells = [];
  for (let i = 0; i < 9; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'xo-cell';
    btn.dataset.index = String(i);
    btn.setAttribute('role', 'gridcell');
    btn.setAttribute('aria-label', buildCellLabel(i, null));
    boardEl.appendChild(btn);
    cells.push(btn);
  }

  function updateControlsUI() {
    modeBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === prefs.mode));
    });
    levelBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.level === prefs.level));
    });
    symbolBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.symbol === prefs.humanSymbol));
    });

    if (prefs.mode === 'ai') {
      aiPanel.classList.remove('is-hidden');
      humanNote.classList.add('is-hidden');
      const level = getLevelMeta(prefs.level);
      modePill.textContent = `AI · ${level.label}`;
      swapBtn.textContent = prefs.humanSymbol === 'X' ? 'Play as O' : 'Play as X';
      scoreXLabel.textContent = prefs.humanSymbol === 'X' ? 'You (X)' : 'AI (X)';
      scoreOLabel.textContent = prefs.humanSymbol === 'O' ? 'You (O)' : 'AI (O)';
    } else {
      aiPanel.classList.add('is-hidden');
      humanNote.classList.remove('is-hidden');
      modePill.textContent = 'vs. Human';
      swapBtn.textContent = 'Swap first';
      scoreXLabel.textContent = 'Player X';
      scoreOLabel.textContent = 'Player O';
    }
  }

  function updateScoreboardUI() {
    const bucket = getBucket();
    scoreXVal.textContent = String(bucket.x);
    scoreDrawVal.textContent = String(bucket.draw);
    scoreOVal.textContent = String(bucket.o);

    if (prefs.mode === 'ai' && bucket.streak > 1) {
      streakBadge.textContent = `${bucket.streak} in a row`;
      streakBadge.classList.remove('is-hidden');
    } else {
      streakBadge.classList.add('is-hidden');
    }
  }

  function updateStatusUI() {
    statusDot.className = 'status-dot';

    if (result.status === 'win') {
      statusDot.classList.add('state-win');
      if (prefs.mode === 'ai') {
        const level = getLevelMeta(prefs.level);
        statusLabel.textContent =
          result.winner === prefs.humanSymbol
            ? `You win against ${level.label}.`
            : `${level.label} AI wins (${result.winner}).`;
      } else {
        statusLabel.textContent = `Player ${result.winner} wins.`;
      }
      newGameBtn.textContent = 'Play again';
      return;
    }

    if (result.status === 'draw') {
      statusDot.classList.add('state-draw');
      statusLabel.textContent = 'Draw.';
      newGameBtn.textContent = 'Play again';
      return;
    }

    newGameBtn.textContent = 'New round';
    statusDot.classList.add(currentTurn === 'X' ? 'turn-x' : 'turn-o');

    if (aiThinking) {
      statusDot.classList.add('is-thinking');
      statusLabel.textContent = `${getLevelMeta(prefs.level).label} AI is thinking…`;
    } else if (prefs.mode === 'ai') {
      statusLabel.textContent =
        currentTurn === prefs.humanSymbol
          ? `Your turn (${currentTurn})`
          : `AI's turn (${currentTurn})`;
    } else {
      statusLabel.textContent = `Player ${currentTurn}'s turn`;
    }
  }

  function renderFull(placedIndex = null) {
    if (result.status === 'win' && result.line) {
      const [startIdx, , endIdx] = result.line;
      const [x1, y1] = CELL_CENTERS[startIdx];
      const [x2, y2] = CELL_CENTERS[endIdx];
      winLineRef.setAttribute('x1', String(x1));
      winLineRef.setAttribute('y1', String(y1));
      winLineRef.setAttribute('x2', String(x2));
      winLineRef.setAttribute('y2', String(y2));
    }

    updateControlsUI();
    updateScoreboardUI();
    updateStatusUI();

    const winSet = result.line ? new Set(result.line) : null;
    const lockAll = result.status !== 'playing' || isAiTurn() || aiThinking;

    for (let i = 0; i < 9; i++) {
      const btn = cells[i];
      const mark = board[i];
      btn.setAttribute('aria-label', buildCellLabel(i, mark));
      btn.disabled = mark !== null || lockAll;

      btn.classList.toggle('is-winner', Boolean(winSet && winSet.has(i)));
      btn.classList.toggle('is-dimmed', Boolean(winSet && !winSet.has(i)));
      btn.classList.toggle('is-last', i === lastMoveIndex && result.status === 'playing');

      if (mark !== null) {
        if (btn.dataset.mark !== mark || i === placedIndex) {
          btn.dataset.mark = mark;
          btn.innerHTML = markSvg(mark, false);
        }
      } else {
        btn.dataset.mark = '';
        btn.innerHTML = lockAll ? '' : markSvg(currentTurn, true);
      }
    }

    if (result.status === 'win' && result.line) {
      winLineSvg.classList.remove('is-hidden');
      const cloned = winLineRef.cloneNode(true);
      winLineRef.replaceWith(cloned);
      winLineRef = cloned;
    } else {
      winLineSvg.classList.add('is-hidden');
    }
  }

  function recordOutcome() {
    const bucket = getBucket();
    if (result.status === 'win') {
      if (result.winner === 'X') bucket.x += 1;
      else bucket.o += 1;

      if (prefs.mode === 'ai') {
        if (result.winner === prefs.humanSymbol) {
          bucket.streak += 1;
          sound.playWin();
        } else {
          bucket.streak = 0;
          sound.playLose();
        }
      } else {
        sound.playWin();
      }
    } else if (result.status === 'draw') {
      bucket.draw += 1;
      if (prefs.mode === 'ai') bucket.streak = 0;
      sound.playDraw();
    }
    saveStats();
  }

  function scheduleAiMove() {
    if (!isAiTurn()) return;
    cancelAiTimer();
    aiThinking = true;
    renderFull();

    const meta = getLevelMeta(prefs.level);
    const delay = board.every((c) => c === null) ? 280 : meta.delayMs;

    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      aiThinking = false;
      if (result.status !== 'playing' || !isAiTurn()) {
        renderFull();
        return;
      }
      const aiSymbol = getAiSymbol();
      const moveIdx = chooseAiMove(board, aiSymbol, prefs.level);
      commitMove(moveIdx, aiSymbol);
    }, delay);
  }

  function commitMove(index, player) {
    if (board[index] !== null || result.status !== 'playing') return;
    board = applyMove(board, index, player);
    lastMoveIndex = index;
    result = evaluateBoard(board);
    sound.playPlace(player);

    if (result.status !== 'playing') {
      recordOutcome();
      renderFull(index);
      return;
    }

    currentTurn = getOpponent(player);
    renderFull(index);

    if (isAiTurn()) {
      scheduleAiMove();
    }
  }

  function startNewRound(starterOverride = null) {
    cancelAiTimer();
    board = createEmptyBoard();
    lastMoveIndex = null;
    result = evaluateBoard(board);
    roundCount += 1;
    currentTurn = starterOverride || 'X';

    cells.forEach((btn) => {
      btn.dataset.mark = '';
      btn.innerHTML = '';
    });

    renderFull();

    if (isAiTurn()) {
      scheduleAiMove();
    }
  }

  const onCellClick = (e) => {
    const idx = Number(e.currentTarget.dataset.index);
    if (result.status !== 'playing' || isAiTurn() || aiThinking || board[idx] !== null) return;
    commitMove(idx, currentTurn);
  };

  const onBoardKeyDown = (e) => {
    const focused = document.activeElement;
    if (!focused || !focused.classList.contains('xo-cell')) return;
    const idx = Number(focused.dataset.index);
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = idx % 3 < 2 ? idx + 1 : idx - 2;
    else if (e.key === 'ArrowLeft') nextIdx = idx % 3 > 0 ? idx - 1 : idx + 2;
    else if (e.key === 'ArrowDown') nextIdx = idx + 3 < 9 ? idx + 3 : idx - 6;
    else if (e.key === 'ArrowUp') nextIdx = idx - 3 >= 0 ? idx - 3 : idx + 6;
    if (nextIdx !== null) {
      e.preventDefault();
      cells[nextIdx].focus();
    }
  };

  const onModeClick = (e) => {
    const nextMode = e.currentTarget.dataset.mode;
    if (nextMode === prefs.mode) return;
    sound.playTick();
    prefs.mode = nextMode;
    savePrefs();
    startNewRound('X');
  };

  const onLevelClick = (e) => {
    const nextLevel = e.currentTarget.dataset.level;
    if (nextLevel === prefs.level) return;
    sound.playTick();
    prefs.level = nextLevel;
    savePrefs();
    startNewRound('X');
  };

  const onSymbolClick = (e) => {
    const nextSym = e.currentTarget.dataset.symbol;
    if (nextSym === prefs.humanSymbol) return;
    sound.playTick();
    prefs.humanSymbol = nextSym;
    savePrefs();
    startNewRound('X');
  };

  const onNewGameClick = () => {
    sound.playTick();
    startNewRound('X');
  };

  const onSwapClick = () => {
    sound.playTick();
    if (prefs.mode === 'ai') {
      prefs.humanSymbol = getOpponent(prefs.humanSymbol);
      savePrefs();
      startNewRound('X');
    } else {
      const nextStarter = roundCount % 2 === 0 ? 'O' : 'X';
      startNewRound(nextStarter);
    }
  };

  const onResetStatsClick = () => {
    sound.playTick();
    const key = statsBucketKey(prefs);
    allStats[key] = createEmptyBucket();
    saveStats();
    updateScoreboardUI();
  };

  const onWindowKeyDown = (e) => {
    if (e.target.closest('input, textarea, dialog')) return;
    if (e.key === 'r' || e.key === 'R') {
      sound.playTick();
      startNewRound('X');
    } else if (e.key === 'Escape') {
      navigateHome();
    }
  };

  cells.forEach((btn) => btn.addEventListener('click', onCellClick));
  boardEl.addEventListener('keydown', onBoardKeyDown);
  modeBtns.forEach((btn) => btn.addEventListener('click', onModeClick));
  levelBtns.forEach((btn) => btn.addEventListener('click', onLevelClick));
  symbolBtns.forEach((btn) => btn.addEventListener('click', onSymbolClick));
  newGameBtn.addEventListener('click', onNewGameClick);
  swapBtn.addEventListener('click', onSwapClick);
  resetStatsBtn.addEventListener('click', onResetStatsClick);
  window.addEventListener('keydown', onWindowKeyDown);

  renderFull();
  if (isAiTurn()) {
    scheduleAiMove();
  }

  return () => {
    cancelAiTimer();
    cells.forEach((btn) => btn.removeEventListener('click', onCellClick));
    boardEl.removeEventListener('keydown', onBoardKeyDown);
    modeBtns.forEach((btn) => btn.removeEventListener('click', onModeClick));
    levelBtns.forEach((btn) => btn.removeEventListener('click', onLevelClick));
    symbolBtns.forEach((btn) => btn.removeEventListener('click', onSymbolClick));
    newGameBtn.removeEventListener('click', onNewGameClick);
    swapBtn.removeEventListener('click', onSwapClick);
    resetStatsBtn.removeEventListener('click', onResetStatsClick);
    window.removeEventListener('keydown', onWindowKeyDown);
  };
}
