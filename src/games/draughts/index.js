import { AI_LEVELS, chooseAiMove, getLevelMeta } from './ai.js';
import {
  applyMove,
  countPieces,
  createInitialState,
  getForcedPieceKeys,
  getLegalMoves,
  getOpponent,
  getPieceColor,
  getVariantConfig,
  isDarkSquare,
  isKing,
  VARIANT_LIST,
} from './engine.js';

const PREFS_KEY = 'draughts:prefs';
const STATS_KEY = 'draughts:stats';

const DEFAULT_PREFS = {
  mode: 'ai', // 'ai' | 'human'
  level: 'world-class', // 'beginner' | 'amateur' | 'professional' | 'world-class'
  variant: '8x8', // '8x8' | '10x10'
  forcedCapture: true,
  humanColor: 'r', // 'r' (Red, first) | 'b' (Black, second)
};

function statsBucketKey(prefs) {
  const base =
    prefs.mode === 'online' ? 'online' : prefs.mode === 'human' ? 'human' : `ai:${prefs.level}`;
  return `${prefs.variant}:${base}`;
}

function createEmptyBucket() {
  return { r: 0, b: 0, draw: 0, streak: 0 };
}

function keyOf(r, c) {
  return `${r},${c}`;
}

function crownSvg() {
  return `
    <svg class="dr-crown" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 18L4.8 7.5L9.5 12L12 5.5L14.5 12L19.2 7.5L21 18H3ZM4 19.5H20V21H4V19.5Z" />
    </svg>
  `;
}

function colorName(color) {
  return color === 'r' ? 'Red' : 'Black';
}

function playDraughtsSound(sound, kind, color) {
  if (!sound) return;
  if (kind === 'win') return sound.playWin();
  if (kind === 'lose') return sound.playLose();
  if (kind === 'draw') return sound.playDraw();
  if (kind === 'select') return sound.playTick();
  if (kind === 'capture') {
    if (typeof sound._tone === 'function') {
      sound._tone({ freq: 260, endFreq: 520, duration: 0.08, type: 'triangle', gain: 0.085 });
      sound._tone({ freq: 420, endFreq: 210, duration: 0.06, type: 'sine', gain: 0.055, delay: 0.05 });
    } else {
      sound.playPlace(color === 'r' ? 'X' : 'O');
    }
    return;
  }
  if (kind === 'king') {
    if (typeof sound._tone === 'function') {
      sound._tone({ freq: 523.25, duration: 0.11, type: 'triangle', gain: 0.075 });
      sound._tone({ freq: 783.99, duration: 0.18, type: 'triangle', gain: 0.08, delay: 0.075 });
    } else {
      sound.playWin();
    }
    return;
  }
  sound.playPlace(color === 'r' ? 'X' : 'O');
}

export default function mountDraughts(container, { storage, sound, profiles, multiplayer }) {
  let prefs = { ...DEFAULT_PREFS, ...(storage.get(PREFS_KEY, {}) || {}) };
  if (!AI_LEVELS.some((l) => l.id === prefs.level)) prefs.level = DEFAULT_PREFS.level;
  if (prefs.mode !== 'ai' && prefs.mode !== 'human') prefs.mode = 'ai';
  if (prefs.variant !== '8x8' && prefs.variant !== '10x10') prefs.variant = '8x8';
  if (prefs.humanColor !== 'r' && prefs.humanColor !== 'b') prefs.humanColor = 'r';
  prefs.forcedCapture = Boolean(prefs.forcedCapture);

  let allStats = storage.get(STATS_KEY, {}) || {};

  let state = createInitialState({
    variant: prefs.variant,
    forcedCapture: prefs.forcedCapture,
  });

  let legalMoves = getLegalMoves(state);
  let forcedKeys = getForcedPieceKeys(state);

  let selectedKey = null;
  let lastMove = null;
  let promotingKey = null;
  let cursor = { r: 0, c: 1 };
  let isAnimating = false;
  let aiThinking = false;
  let timers = [];
  let roundCount = 0;
  let history = [];

  let drag = null;

  let onlineRoom = null;
  let onlineColor = 'r';
  let onlinePeer = null;
  let onlineBusy = false;
  let onlineStatusText = '';
  let onlineStatusKind = '';

  const canOnline = Boolean(
    multiplayer && typeof multiplayer.isAvailable === 'function' && multiplayer.isAvailable()
  );

  function isFlipped() {
    return (
      (prefs.mode === 'ai' && prefs.humanColor === 'b') ||
      (prefs.mode === 'online' && onlineColor === 'b')
    );
  }

  function schedule(fn, ms) {
    const id = window.setTimeout(() => {
      timers = timers.filter((t) => t !== id);
      fn();
    }, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    for (const id of timers) window.clearTimeout(id);
    timers = [];
    aiThinking = false;
    isAnimating = false;
  }

  function savePrefs() {
    const toSave = prefs.mode === 'online' ? { ...prefs, mode: 'ai' } : prefs;
    storage.set(PREFS_KEY, toSave);
  }

  function getBucket() {
    const key = statsBucketKey(prefs);
    if (!allStats[key]) allStats[key] = createEmptyBucket();
    return allStats[key];
  }

  function saveStats() {
    storage.set(STATS_KEY, allStats);
  }

  function getAiColor() {
    return getOpponent(prefs.humanColor);
  }

  function isAiTurn() {
    return prefs.mode === 'ai' && state.status === 'playing' && state.turn === getAiColor();
  }

  function canHumanInteract() {
    if (state.status !== 'playing' || isAnimating || aiThinking || isAiTurn()) return false;
    if (prefs.mode === 'online') {
      return Boolean(onlineRoom && onlinePeer && state.turn === onlineColor);
    }
    return true;
  }

  function canUndo() {
    if (prefs.mode !== 'ai') return false;
    return history.some((entry) => entry.state.turn === prefs.humanColor);
  }

  function getMovesFrom(r, c) {
    return legalMoves.filter((m) => m.from[0] === r && m.from[1] === c);
  }

  function resetCursorToMovable() {
    const cfg = getVariantConfig(state.variant);
    if (legalMoves.length > 0) {
      cursor = { r: legalMoves[0].from[0], c: legalMoves[0].from[1] };
    } else {
      cursor = { r: Math.floor(cfg.size / 2), c: 1 };
    }
  }

  container.innerHTML = `
    <div class="dr-shell">
      <div class="dr-topbar">
        <div class="dr-heading">
          <a href="#/" class="back-link">&larr; Library</a>
          <h1>Draughts</h1>
        </div>
        <span class="dr-mode-pill" id="dr-mode-pill">8×8 Classic, World-class AI</span>
      </div>

      <div class="dr-layout">
        <section class="dr-arena" aria-label="Draughts game board">
          <div class="dr-status-row">
            <div class="dr-status-text" role="status" aria-live="polite" aria-atomic="true">
              <span class="status-dot turn-r" id="dr-status-dot" aria-hidden="true"></span>
              <span id="dr-status-label">Your turn (Red)</span>
            </div>
            <div class="dr-piece-tally" aria-label="Remaining pieces">
              <span class="dr-tally-item"><span class="dr-tally-swatch is-r"></span><span id="dr-count-r">12</span></span>
              <span class="dr-tally-item"><span class="dr-tally-swatch is-b"></span><span id="dr-count-b">12</span></span>
            </div>
          </div>

          <div class="dr-sheet">
            <div class="dr-board-stage">
              <div class="dr-board-wrap" id="dr-board-wrap" style="--grid-size: 8;">
                <div class="dr-board" id="dr-board" role="grid" aria-label="Draughts board"></div>
                <div class="dr-pieces-layer" id="dr-pieces-layer"></div>
              </div>
            </div>
          </div>

          <p class="dr-hint-pill" id="dr-hint-pill" aria-live="polite"></p>

          <div class="dr-actions">
            <button type="button" class="btn btn-primary" id="dr-new-game-btn">New round</button>
            <button type="button" class="btn btn-secondary" id="dr-undo-btn" disabled>Undo</button>
            <button type="button" class="btn btn-secondary" id="dr-swap-btn">Play as Black</button>
          </div>
          <p class="dr-kbd-hint">Drag or click pieces to move. Arrow keys + Enter also work, <code>Z</code> to undo, <code>R</code> to restart.</p>
        </section>

        <aside class="dr-sidebar" aria-label="Game settings and scoreboard">
          <section class="dr-section" aria-labelledby="dr-rules-heading">
            <div class="section-header">
              <h2 class="section-title" id="dr-rules-heading">Ruleset</h2>
            </div>
            <div class="segmented" role="group" aria-label="Choose draughts ruleset">
              ${VARIANT_LIST.map(
                (v) =>
                  `<button type="button" class="seg-btn" data-variant="${v.id}" aria-pressed="${v.id === prefs.variant}">${v.label}</button>`
              ).join('')}
            </div>

            <div class="dr-toggle-row">
              <div class="dr-toggle-meta">
                <span class="dr-toggle-label">Forced captures</span>
                <span class="dr-toggle-sub" id="dr-forced-sub">Must jump when a capture is open</span>
              </div>
              <button type="button" class="dr-switch" id="dr-forced-toggle" aria-pressed="${prefs.forcedCapture}" aria-label="Toggle forced captures"></button>
            </div>
          </section>

          <section class="dr-section" aria-labelledby="dr-mode-heading">
            <div class="section-header">
              <h2 class="section-title" id="dr-mode-heading">Opponent</h2>
            </div>
            <div class="segmented" role="group" aria-label="Choose opponent type">
              <button type="button" class="seg-btn" data-mode="ai" aria-pressed="true">vs. AI</button>
              <button type="button" class="seg-btn" data-mode="human" aria-pressed="false">vs. Human</button>
              ${canOnline ? '<button type="button" class="seg-btn" data-mode="online" aria-pressed="false">Online</button>' : ''}
            </div>
          </section>

          <section class="dr-section" id="dr-ai-panel" aria-labelledby="dr-difficulty-heading">
            <div class="section-header">
              <h2 class="section-title" id="dr-difficulty-heading">Difficulty</h2>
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
              <div class="symbol-switch" role="group" aria-label="Choose your piece color">
                <button type="button" class="symbol-btn dr-color-btn sym-r" data-color="r" aria-pressed="true">Red</button>
                <button type="button" class="symbol-btn dr-color-btn sym-b" data-color="b" aria-pressed="false">Black</button>
              </div>
            </div>
          </section>

          <section class="dr-section is-hidden" id="dr-human-note">
            <p class="symbol-label">
              Two players on one screen. <strong style="color: var(--ink-x);">Red</strong> moves first, <strong style="color: var(--ink);">Black</strong> moves second.
            </p>
            <div class="versus-pickers" id="dr-versus-pickers">
              <label class="versus-row">
                <span class="versus-label" style="color: var(--ink-x);">Red</span>
                <select class="versus-select" id="dr-p1-select" aria-label="Choose Red player profile"></select>
              </label>
              <label class="versus-row">
                <span class="versus-label" style="color: var(--ink);">Black</span>
                <select class="versus-select" id="dr-p2-select" aria-label="Choose Black player profile"></select>
              </label>
              <p class="versus-note" id="dr-ranked-note">Pick two different profiles for ranked Elo matches.</p>
            </div>
          </section>

          <section class="dr-section is-hidden" id="dr-online-panel" aria-label="Online multiplayer room">
            <div class="online-panel">
              <div id="dr-online-lobby">
                <div class="online-actions">
                  <button type="button" class="btn btn-primary" id="dr-create-room-btn">Create room</button>
                </div>
                <div class="online-join-row" style="margin-top:8px;">
                  <input type="text" class="online-input" id="dr-join-code-input" maxlength="6" placeholder="CODE" autocomplete="off" aria-label="Room code" />
                  <button type="button" class="btn btn-secondary" id="dr-join-room-btn">Join</button>
                </div>
              </div>
              <div id="dr-online-active" class="is-hidden">
                <div class="online-code-row">
                  <div class="online-code-meta">
                    <span class="online-code-label">Room code</span>
                    <span class="online-code-value" id="dr-room-code-display">------</span>
                  </div>
                  <button type="button" class="btn btn-secondary" id="dr-copy-code-btn">Copy</button>
                </div>
                <div class="online-actions" style="margin-top:8px;">
                  <button type="button" class="btn btn-secondary" id="dr-leave-room-btn">Leave room</button>
                </div>
              </div>
              <p class="online-status" id="dr-online-status">Create a room or enter a friend's 6-character code to play online.</p>
            </div>
          </section>

          <section class="dr-section" aria-labelledby="dr-score-heading">
            <div class="section-header">
              <h2 class="section-title" id="dr-score-heading">Score</h2>
              <div style="display:flex; align-items:baseline; gap:12px;">
                <span class="streak-note is-hidden" id="dr-streak-badge">0 streak</span>
                <button type="button" class="link-btn" id="dr-reset-stats-btn">Reset</button>
              </div>
            </div>

            <div class="score-grid">
              <div class="score-item is-x">
                <div class="score-label" id="dr-score-r-label">You (Red)</div>
                <div class="score-value" id="dr-score-r">0</div>
              </div>
              <div class="score-item">
                <div class="score-label">Draws</div>
                <div class="score-value" id="dr-score-draw">0</div>
              </div>
              <div class="score-item is-b">
                <div class="score-label" id="dr-score-b-label">AI (Black)</div>
                <div class="score-value" id="dr-score-b">0</div>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;

  const boardWrapEl = container.querySelector('#dr-board-wrap');
  const boardEl = container.querySelector('#dr-board');
  const piecesLayerEl = container.querySelector('#dr-pieces-layer');
  const statusDotEl = container.querySelector('#dr-status-dot');
  const statusLabelEl = container.querySelector('#dr-status-label');
  const modePillEl = container.querySelector('#dr-mode-pill');
  const hintPillEl = container.querySelector('#dr-hint-pill');
  const countREl = container.querySelector('#dr-count-r');
  const countBEl = container.querySelector('#dr-count-b');
  const newGameBtn = container.querySelector('#dr-new-game-btn');
  const undoBtn = container.querySelector('#dr-undo-btn');
  const swapBtn = container.querySelector('#dr-swap-btn');
  const aiPanelEl = container.querySelector('#dr-ai-panel');
  const humanNoteEl = container.querySelector('#dr-human-note');
  const forcedToggleBtn = container.querySelector('#dr-forced-toggle');
  const forcedSubEl = container.querySelector('#dr-forced-sub');
  const resetStatsBtn = container.querySelector('#dr-reset-stats-btn');
  const scoreRLabelEl = container.querySelector('#dr-score-r-label');
  const scoreBLabelEl = container.querySelector('#dr-score-b-label');
  const scoreREl = container.querySelector('#dr-score-r');
  const scoreDrawEl = container.querySelector('#dr-score-draw');
  const scoreBEl = container.querySelector('#dr-score-b');
  const streakBadgeEl = container.querySelector('#dr-streak-badge');
  const p1SelectEl = container.querySelector('#dr-p1-select');
  const p2SelectEl = container.querySelector('#dr-p2-select');
  const rankedNoteEl = container.querySelector('#dr-ranked-note');
  const onlinePanelEl = container.querySelector('#dr-online-panel');
  const onlineLobbyEl = container.querySelector('#dr-online-lobby');
  const onlineActiveEl = container.querySelector('#dr-online-active');
  const createRoomBtn = container.querySelector('#dr-create-room-btn');
  const joinCodeInput = container.querySelector('#dr-join-code-input');
  const joinRoomBtn = container.querySelector('#dr-join-room-btn');
  const roomCodeDisplay = container.querySelector('#dr-room-code-display');
  const copyCodeBtn = container.querySelector('#dr-copy-code-btn');
  const leaveRoomBtn = container.querySelector('#dr-leave-room-btn');
  const onlineStatusEl = container.querySelector('#dr-online-status');

  let p1Id = profiles ? profiles.getActiveId() : '';
  let p2Id = '';
  if (profiles) {
    const all = profiles.list();
    const other = all.find((p) => p.id !== p1Id);
    p2Id = other ? other.id : p1Id;
  }

  function syncVersusPickers() {
    if (!profiles || !p1SelectEl || !p2SelectEl) return;
    const all = profiles.list();
    if (!all.some((p) => p.id === p1Id)) p1Id = all[0]?.id || '';
    if (!all.some((p) => p.id === p2Id)) {
      const other = all.find((p) => p.id !== p1Id);
      p2Id = other ? other.id : p1Id;
    }
    const optsHtml = (selectedId) =>
      all
        .map(
          (p) =>
            `<option value="${p.id}"${p.id === selectedId ? ' selected' : ''}>${p.name} (${p.rating})</option>`
        )
        .join('');
    p1SelectEl.innerHTML = optsHtml(p1Id);
    p2SelectEl.innerHTML = optsHtml(p2Id);
    if (rankedNoteEl) {
      rankedNoteEl.textContent =
        all.length < 2
          ? 'Register a second player in Players to unlock ranked Elo matches.'
          : p1Id === p2Id
          ? 'Pick two different profiles for ranked Elo matches.'
          : 'Ranked match: Elo updates automatically when a game ends.';
    }
  }

  if (p1SelectEl) {
    p1SelectEl.addEventListener('change', () => {
      p1Id = p1SelectEl.value;
      renderControls();
    });
  }
  if (p2SelectEl) {
    p2SelectEl.addEventListener('change', () => {
      p2Id = p2SelectEl.value;
      renderControls();
    });
  }

  const variantBtns = Array.from(container.querySelectorAll('[data-variant]'));
  const modeBtns = Array.from(container.querySelectorAll('[data-mode]'));
  const diffBtns = Array.from(container.querySelectorAll('[data-level]'));
  const colorBtns = Array.from(container.querySelectorAll('[data-color]'));

  function getPiecePositionStyle(r, c, size) {
    return {
      left: `${(c / size) * 100}%`,
      top: `${(r / size) * 100}%`,
    };
  }

  function buildSquares() {
    const cfg = getVariantConfig(state.variant);
    const { size } = cfg;
    boardWrapEl.style.setProperty('--grid-size', String(size));
    boardEl.setAttribute('aria-label', `${cfg.label} board`);

    const frag = document.createDocumentFragment();
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const sq = document.createElement('div');
        sq.className = `dr-square ${isDarkSquare(r, c) ? 'is-dark' : 'is-light'}`;
        sq.dataset.r = String(r);
        sq.dataset.c = String(c);
        sq.setAttribute('role', 'gridcell');
        sq.setAttribute('aria-label', `Row ${r + 1}, Column ${c + 1}`);
        const dot = document.createElement('span');
        dot.className = 'dr-target-dot';
        sq.appendChild(dot);
        frag.appendChild(sq);
      }
    }
    boardEl.innerHTML = '';
    boardEl.appendChild(frag);
  }

  function getSquareEl(r, c) {
    return boardEl.querySelector(`.dr-square[data-r="${r}"][data-c="${c}"]`);
  }

  function syncOrientation() {
    boardWrapEl.classList.toggle('is-flipped', isFlipped());
  }

  function renderControls() {
    const cfg = getVariantConfig(prefs.variant);
    const levelMeta = getLevelMeta(prefs.level);

    syncOrientation();

    const isRanked = prefs.mode === 'human' && Boolean(profiles && p1Id && p2Id && p1Id !== p2Id);
    modePillEl.textContent =
      prefs.mode === 'online'
        ? `${cfg.label}, ${onlineRoom ? 'Room ' + onlineRoom.code : 'Online'}`
        : prefs.mode === 'human'
        ? `${cfg.label}, ${isRanked ? 'ranked 2-player' : 'local 2-player'}`
        : `${cfg.label}, ${levelMeta.label} AI`;

    variantBtns.forEach((btn) =>
      btn.setAttribute('aria-pressed', String(btn.dataset.variant === prefs.variant))
    );
    modeBtns.forEach((btn) =>
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === prefs.mode))
    );
    diffBtns.forEach((btn) =>
      btn.setAttribute('aria-pressed', String(btn.dataset.level === prefs.level))
    );
    colorBtns.forEach((btn) =>
      btn.setAttribute('aria-pressed', String(btn.dataset.color === prefs.humanColor))
    );

    forcedToggleBtn.setAttribute('aria-pressed', String(prefs.forcedCapture));
    forcedSubEl.textContent = prefs.forcedCapture
      ? cfg.majorityCapture
        ? 'Must take the longest jump chain'
        : 'Must jump when a capture is open'
      : 'Captures are optional';

    aiPanelEl.classList.toggle('is-hidden', prefs.mode !== 'ai');
    humanNoteEl.classList.toggle('is-hidden', prefs.mode !== 'human');
    if (onlinePanelEl) onlinePanelEl.classList.toggle('is-hidden', prefs.mode !== 'online');
    if (prefs.mode === 'online') {
      if (onlineLobbyEl) onlineLobbyEl.classList.toggle('is-hidden', Boolean(onlineRoom));
      if (onlineActiveEl) onlineActiveEl.classList.toggle('is-hidden', !onlineRoom);
      if (roomCodeDisplay) roomCodeDisplay.textContent = onlineRoom ? onlineRoom.code : '------';
      if (createRoomBtn) createRoomBtn.disabled = onlineBusy;
      if (joinRoomBtn) joinRoomBtn.disabled = onlineBusy;
      if (onlineStatusEl) {
        onlineStatusEl.textContent =
          onlineStatusText || "Create a room or enter a friend's 6-character code to play online.";
        onlineStatusEl.className = 'online-status';
        if (onlineStatusKind === 'connected') onlineStatusEl.classList.add('is-connected');
        else if (onlineStatusKind === 'error') onlineStatusEl.classList.add('is-error');
      }
    }
    undoBtn.classList.toggle('is-hidden', prefs.mode !== 'ai');
    undoBtn.disabled = !canUndo();
    swapBtn.classList.toggle('is-hidden', prefs.mode !== 'ai');
    swapBtn.textContent = `Play as ${colorName(getOpponent(prefs.humanColor))}`;

    // Scoreboard
    const bucket = getBucket();
    if (prefs.mode === 'ai') {
      const playerName = profiles ? profiles.getActive().name : 'You';
      scoreRLabelEl.textContent = prefs.humanColor === 'r' ? `${playerName} (Red)` : 'AI (Red)';
      scoreBLabelEl.textContent = prefs.humanColor === 'b' ? `${playerName} (Black)` : 'AI (Black)';
    } else if (prefs.mode === 'online') {
      const myName = profiles ? profiles.getActive().name : 'You';
      const peerName = onlinePeer?.name || 'Opponent';
      scoreRLabelEl.textContent = onlineColor === 'r' ? `${myName} (Red)` : `${peerName} (Red)`;
      scoreBLabelEl.textContent = onlineColor === 'b' ? `${myName} (Black)` : `${peerName} (Black)`;
    } else {
      syncVersusPickers();
      const p1 = profiles ? profiles.getById(p1Id) : null;
      const p2 = profiles ? profiles.getById(p2Id) : null;
      scoreRLabelEl.textContent = p1 ? `${p1.name} (Red)` : 'Red';
      scoreBLabelEl.textContent = p2 ? `${p2.name} (Black)` : 'Black';
    }
    scoreREl.textContent = String(bucket.r || 0);
    scoreDrawEl.textContent = String(bucket.draw || 0);
    scoreBEl.textContent = String(bucket.b || 0);

    if (prefs.mode === 'ai' && bucket.streak >= 2) {
      streakBadgeEl.textContent = `${bucket.streak} win streak`;
      streakBadgeEl.classList.remove('is-hidden');
    } else {
      streakBadgeEl.classList.add('is-hidden');
    }
  }

  function renderStatus() {
    const counts = countPieces(state.board);
    countREl.textContent = String(counts.r);
    countBEl.textContent = String(counts.b);

    statusDotEl.className = 'status-dot';
    if (state.status === 'win') {
      statusDotEl.classList.add('state-win');
      const winnerLabel = colorName(state.winner);
      const suffix = state.winReason === 'blocked' ? ' (opponent blocked)' : '';
      if (prefs.mode === 'ai') {
        statusLabelEl.textContent =
          state.winner === prefs.humanColor
            ? `You win${suffix}!`
            : `AI wins (${winnerLabel})${suffix}`;
      } else if (prefs.mode === 'online') {
        statusLabelEl.textContent =
          state.winner === onlineColor
            ? `You win${suffix}!`
            : `${onlinePeer?.name || 'Opponent'} wins (${winnerLabel})${suffix}`;
      } else {
        statusLabelEl.textContent = `${winnerLabel} wins${suffix}!`;
      }
      hintPillEl.textContent = '';
      return;
    }

    if (state.status === 'draw') {
      statusDotEl.classList.add('state-draw');
      statusLabelEl.textContent =
        state.winReason === 'blocked'
          ? 'Draw: player blocked'
          : 'Draw game';
      hintPillEl.textContent = '';
      return;
    }

    statusDotEl.classList.add(`turn-${state.turn}`);
    if (prefs.mode === 'online') {
      if (!onlineRoom) {
        statusLabelEl.textContent = 'Create or join a room to start.';
      } else if (!onlinePeer) {
        statusLabelEl.textContent = `Waiting for opponent (${onlineRoom.code})...`;
      } else {
        statusLabelEl.textContent =
          state.turn === onlineColor
            ? `Your turn (${colorName(onlineColor)})`
            : `${onlinePeer.name}'s turn (${colorName(state.turn)})`;
      }
    } else if (isAiTurn()) {
      statusDotEl.classList.add('is-thinking');
      statusLabelEl.textContent = `AI thinking (${colorName(state.turn)})...`;
    } else if (prefs.mode === 'ai') {
      statusLabelEl.textContent = `Your turn (${colorName(state.turn)})`;
    } else {
      statusLabelEl.textContent = `${colorName(state.turn)}'s turn`;
    }

    if (canHumanInteract() && forcedKeys.size > 0) {
      const cfg = getVariantConfig(state.variant);
      hintPillEl.textContent = cfg.majorityCapture
        ? 'Capture required: take the longest jump chain.'
        : 'Capture required: jump with a highlighted piece.';
    } else {
      hintPillEl.textContent = '';
    }
  }

  function renderBoardState() {
    const squares = boardEl.querySelectorAll('.dr-square');
    const selectedMoves = selectedKey
      ? legalMoves.filter((m) => keyOf(m.from[0], m.from[1]) === selectedKey)
      : [];

    const legalTargetMap = new Map();
    for (const mv of selectedMoves) {
      const tk = keyOf(mv.to[0], mv.to[1]);
      const existing = legalTargetMap.get(tk);
      if (!existing || mv.captures.length > existing.captures.length) {
        legalTargetMap.set(tk, mv);
      }
    }

    squares.forEach((sq) => {
      const r = Number(sq.dataset.r);
      const c = Number(sq.dataset.c);
      const k = keyOf(r, c);
      const isSel = selectedKey === k;
      const targetMove = legalTargetMap.get(k);
      const isLastFrom = lastMove && lastMove.from[0] === r && lastMove.from[1] === c;
      const isLastTo = lastMove && lastMove.to[0] === r && lastMove.to[1] === c;

      sq.classList.toggle('is-selected', isSel);
      sq.classList.toggle('is-legal-target', Boolean(targetMove && !targetMove.isCapture));
      sq.classList.toggle('is-capture-target', Boolean(targetMove && targetMove.isCapture));
      sq.classList.toggle('is-last-from', Boolean(isLastFrom));
      sq.classList.toggle('is-last-to', Boolean(isLastTo));
      sq.classList.toggle(
        'is-cursor',
        canHumanInteract() && cursor.r === r && cursor.c === c
      );
      sq.classList.remove('is-drop-hover');
    });
  }

  function renderPieces() {
    const cfg = getVariantConfig(state.variant);
    const { size } = cfg;
    const interactive = canHumanInteract();
    const movablePieceKeys = new Set(legalMoves.map((m) => keyOf(m.from[0], m.from[1])));

    piecesLayerEl.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const piece = state.board[r][c];
        if (!piece) continue;

        const color = getPieceColor(piece);
        const king = isKing(piece);
        const k = keyOf(r, c);
        const canMove = interactive && color === state.turn && movablePieceKeys.has(k);
        const isForced = canMove && forcedKeys.has(k);

        const el = document.createElement('div');
        el.className = `dr-piece is-${color}`;
        if (canMove) el.classList.add('is-interactive');
        if (isForced) el.classList.add('is-forced');
        if (selectedKey === k) el.classList.add('is-selected');
        if (promotingKey === k) el.classList.add('is-promoting');

        el.dataset.r = String(r);
        el.dataset.c = String(c);
        const pos = getPiecePositionStyle(r, c, size);
        el.style.left = pos.left;
        el.style.top = pos.top;

        const disc = document.createElement('div');
        disc.className = 'dr-disc';
        if (king) disc.innerHTML = crownSvg();
        el.appendChild(disc);

        if (canMove) {
          el.addEventListener('pointerdown', onPiecePointerDown);
        }

        frag.appendChild(el);
      }
    }

    piecesLayerEl.appendChild(frag);
  }

  function renderAll() {
    renderControls();
    renderStatus();
    renderBoardState();
    renderPieces();
  }

  // End-of-game fireworks & winner/draw announcement overlay
  let celebrationEl = null;
  let fireworksCanvas = null;
  let fireworksRaf = null;
  let fireworksBurstTimer = null;
  let celebrationDismissHandler = null;

  function stopCelebration() {
    if (fireworksRaf !== null) {
      window.cancelAnimationFrame(fireworksRaf);
      fireworksRaf = null;
    }
    if (fireworksBurstTimer !== null) {
      window.clearInterval(fireworksBurstTimer);
      fireworksBurstTimer = null;
    }
    if (celebrationDismissHandler) {
      window.removeEventListener('keydown', celebrationDismissHandler, true);
      window.removeEventListener('pointerdown', celebrationDismissHandler, true);
      celebrationDismissHandler = null;
    }
    if (fireworksCanvas) {
      fireworksCanvas.remove();
      fireworksCanvas = null;
    }
    if (celebrationEl) {
      celebrationEl.remove();
      celebrationEl = null;
    }
  }

  function launchFireworks() {
    const canvas = document.createElement('canvas');
    canvas.className = 'dr-fireworks-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    fireworksCanvas = canvas;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const colors = ['#C63D2B', '#D9A441', '#235D41', '#FBF9F4', '#1B1917', '#E26956'];
    const particles = [];

    const spawnBurst = (cx, cy) => {
      const count = 42;
      const baseColor = colors[Math.floor(Math.random() * colors.length)];
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = 1.8 + Math.random() * 4.4;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.6,
          alpha: 1,
          decay: 0.012 + Math.random() * 0.012,
          radius: 2 + Math.random() * 2.4,
          color: Math.random() < 0.72 ? baseColor : colors[Math.floor(Math.random() * colors.length)],
        });
      }
    };

    const randomBurst = () => {
      const w = canvas.width || window.innerWidth;
      const h = canvas.height || window.innerHeight;
      spawnBurst(w * (0.18 + Math.random() * 0.64), h * (0.16 + Math.random() * 0.44));
    };

    randomBurst();
    schedule(randomBurst, 260);
    fireworksBurstTimer = window.setInterval(randomBurst, 680);

    const tick = () => {
      if (!fireworksCanvas) return;
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        resize();
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.075; // gentle gravity
        p.vx *= 0.985;
        p.alpha -= p.decay;

        if (p.alpha <= 0.01) {
          particles.splice(i, 1);
          continue;
        }

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      fireworksRaf = window.requestAnimationFrame(tick);
    };

    fireworksRaf = window.requestAnimationFrame(tick);
  }

  function showCelebration() {
    stopCelebration();

    let kicker = 'Round complete';
    let title = '';
    let titleClass = 'dr-announcement-title';
    let sub = '';

    if (state.status === 'win') {
      const winnerLabel = colorName(state.winner);
      const isHumanWin = prefs.mode === 'ai' && state.winner === prefs.humanColor;
      kicker = isHumanWin ? 'Victory' : 'Winner';
      if (prefs.mode === 'ai') {
        title = isHumanWin ? 'You win!' : `AI wins (${winnerLabel})`;
        titleClass += isHumanWin ? ' is-win' : state.winner === 'r' ? ' is-red' : '';
      } else {
        title = `${winnerLabel} wins!`;
        titleClass += state.winner === 'r' ? ' is-red' : '';
      }
      sub = `${winnerLabel} captured all opponent pieces.`;
      launchFireworks();
    } else {
      kicker = 'Stalemate';
      title = 'Draw game';
      sub =
        state.winReason === 'blocked'
          ? 'One side is completely blocked with no legal moves.'
          : '40 moves reached without a capture or pawn advance.';
    }

    const overlay = document.createElement('div');
    overlay.className = 'dr-celebration';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.innerHTML = `
      <div class="dr-announcement">
        <span class="dr-announcement-kicker">${kicker}</span>
        <h2 class="${titleClass}">${title}</h2>
        <p class="dr-announcement-sub">${sub}</p>
        <div class="dr-announcement-actions">
          <button type="button" class="btn btn-primary" data-celebration-new>New round</button>
          <button type="button" class="btn btn-secondary" data-celebration-close>View board</button>
        </div>
        <span class="dr-announcement-hint">Press any key or click anywhere to stop the animation.</span>
      </div>
    `;
    document.body.appendChild(overlay);
    celebrationEl = overlay;

    // Defer binding global interrupt listeners briefly so the final click/key doesn't dismiss instantly
    schedule(() => {
      if (!celebrationEl) return;
      celebrationDismissHandler = (e) => {
        const isNewBtn = e.target && e.target.closest && e.target.closest('[data-celebration-new]');
        const isCloseBtn = e.target && e.target.closest && e.target.closest('[data-celebration-close]');
        if (isNewBtn) {
          stopCelebration();
          startNewRound(false);
          return;
        }
        if (isCloseBtn) {
          stopCelebration();
          return;
        }
        stopCelebration();
      };
      window.addEventListener('keydown', celebrationDismissHandler, true);
      window.addEventListener('pointerdown', celebrationDismissHandler, true);
    }, 350);
  }

  function recordOutcome() {
    const bucket = getBucket();
    if (state.status === 'draw') {
      bucket.draw = (bucket.draw || 0) + 1;
      bucket.streak = 0;
      if ((prefs.mode === 'ai' || prefs.mode === 'online') && profiles) {
        profiles.recordResult(profiles.getActiveId(), 'draughts', 'draw');
      } else if (prefs.mode === 'human' && profiles && p1Id && p2Id && p1Id !== p2Id) {
        profiles.recordMatch(p1Id, p2Id, 'draughts', 'draw');
      }
      playDraughtsSound(sound, 'draw');
    } else if (state.status === 'win') {
      bucket[state.winner] = (bucket[state.winner] || 0) + 1;
      if (prefs.mode === 'ai') {
        if (state.winner === prefs.humanColor) {
          bucket.streak = (bucket.streak || 0) + 1;
          if (profiles) profiles.recordResult(profiles.getActiveId(), 'draughts', 'win');
          playDraughtsSound(sound, 'win');
        } else {
          bucket.streak = 0;
          if (profiles) profiles.recordResult(profiles.getActiveId(), 'draughts', 'loss');
          playDraughtsSound(sound, 'lose');
        }
      } else if (prefs.mode === 'online') {
        if (state.winner === onlineColor) {
          if (profiles) profiles.recordResult(profiles.getActiveId(), 'draughts', 'win');
          playDraughtsSound(sound, 'win');
        } else {
          if (profiles) profiles.recordResult(profiles.getActiveId(), 'draughts', 'loss');
          playDraughtsSound(sound, 'lose');
        }
      } else {
        if (profiles && p1Id && p2Id && p1Id !== p2Id) {
          profiles.recordMatch(p1Id, p2Id, 'draughts', state.winner === 'r' ? 'a' : 'b');
        }
        playDraughtsSound(sound, 'win');
      }
    }
    saveStats();
    showCelebration();
  }

  function executeMove(move, isRemote = false) {
    if (!move || isAnimating) return;

    if (prefs.mode === 'online' && !isRemote && onlineRoom && multiplayer) {
      multiplayer
        .sendMove({ from: move.from, to: move.to, captures: move.captures.length })
        .catch(() => {});
    }

    const myRound = roundCount;
    const cfg = getVariantConfig(state.variant);
    const { size } = cfg;
    const pieceColor = getPieceColor(state.board[move.from[0]][move.from[1]]);

    selectedKey = null;
    promotingKey = null;
    lastMove = move;
    isAnimating = true;
    renderBoardState();

    const pieceEl = piecesLayerEl.querySelector(
      `.dr-piece[data-r="${move.from[0]}"][data-c="${move.from[1]}"]`
    );

    const finalize = () => {
      if (myRound !== roundCount) return;
      history.push({ state, lastMove });
      state = applyMove(state, move);
      legalMoves = getLegalMoves(state);
      forcedKeys = getForcedPieceKeys(state);
      isAnimating = false;

      if (move.promotes) {
        promotingKey = keyOf(move.to[0], move.to[1]);
        playDraughtsSound(sound, 'king', pieceColor);
        schedule(() => {
          if (myRound !== roundCount) return;
          promotingKey = null;
        }, 420);
      }

      if (state.status !== 'playing') {
        recordOutcome();
      } else {
        resetCursorToMovable();
      }

      renderAll();
      maybeTriggerAi();
    };

    if (!pieceEl || move.steps.length === 0) {
      finalize();
      return;
    }

    pieceEl.classList.add('is-hop');
    let stepIndex = 0;
    const stepDuration = move.isCapture ? 210 : 185;

    function runStep() {
      if (myRound !== roundCount) return;
      const [tr, tc] = move.steps[stepIndex];
      const pos = getPiecePositionStyle(tr, tc, size);
      pieceEl.style.left = pos.left;
      pieceEl.style.top = pos.top;
      pieceEl.style.transition = `left ${stepDuration}ms cubic-bezier(0.22, 1, 0.36, 1), top ${stepDuration}ms cubic-bezier(0.22, 1, 0.36, 1)`;

      if (move.isCapture && move.captures[stepIndex]) {
        const [cr, cc] = move.captures[stepIndex];
        const capEl = piecesLayerEl.querySelector(
          `.dr-piece[data-r="${cr}"][data-c="${cc}"]`
        );
        if (capEl) capEl.classList.add('is-captured');
        playDraughtsSound(sound, 'capture', pieceColor);
      } else {
        playDraughtsSound(sound, 'move', pieceColor);
      }

      stepIndex += 1;
      if (stepIndex < move.steps.length) {
        schedule(runStep, stepDuration + 35);
      } else {
        schedule(finalize, stepDuration + 20);
      }
    }

    window.requestAnimationFrame(() => runStep());
  }

  function maybeTriggerAi(extraDelay = 0) {
    if (!isAiTurn()) return;
    const myRound = roundCount;
    aiThinking = true;
    renderStatus();

    const delay = (prefs.level === 'beginner' ? 280 : 320) + extraDelay;
    schedule(() => {
      if (myRound !== roundCount || !isAiTurn()) {
        aiThinking = false;
        return;
      }
      const move = chooseAiMove(state, prefs.level);
      aiThinking = false;
      if (move) {
        executeMove(move);
      } else {
        renderAll();
      }
    }, delay);
  }

  function undoLastMove() {
    if (!canUndo()) return;
    stopCelebration();
    clearTimers();
    roundCount += 1;

    // Pop back to the most recent snapshot where it was the human's turn
    let target = null;
    while (history.length > 0) {
      const entry = history.pop();
      if (entry.state.turn === prefs.humanColor) {
        target = entry;
        break;
      }
    }
    if (!target) return;

    state = target.state;
    lastMove = target.lastMove;
    legalMoves = getLegalMoves(state);
    forcedKeys = getForcedPieceKeys(state);
    selectedKey = null;
    promotingKey = null;
    resetCursorToMovable();
    playDraughtsSound(sound, 'select');
    renderAll();
  }

  function startNewRound(waitForFlip = false, isRemote = false) {
    stopCelebration();
    clearTimers();
    roundCount += 1;
    history = [];
    state = createInitialState({
      variant: prefs.variant,
      forcedCapture: prefs.forcedCapture,
    });
    legalMoves = getLegalMoves(state);
    forcedKeys = getForcedPieceKeys(state);
    selectedKey = null;
    lastMove = null;
    promotingKey = null;
    resetCursorToMovable();
    buildSquares();
    if (prefs.mode === 'online' && !isRemote && onlineRoom && multiplayer) {
      multiplayer
        .sendRematch({ variant: prefs.variant, forcedCapture: prefs.forcedCapture })
        .catch(() => {});
    }
    renderAll();
    // Let the 3D board rotation animation finish before the AI makes its first move
    maybeTriggerAi(waitForFlip ? 520 : 0);
  }

  function pickBestMoveTo(fromR, fromC, toR, toC) {
    const candidates = legalMoves.filter(
      (m) =>
        m.from[0] === fromR &&
        m.from[1] === fromC &&
        m.to[0] === toR &&
        m.to[1] === toC
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.captures.length - a.captures.length);
    return candidates[0];
  }

  /**
   * Uses elementsFromPoint so hit-testing stays 100% accurate under 3D perspective & 180deg flip.
   */
  function coordsFromPoint(clientX, clientY) {
    if (typeof document.elementsFromPoint === 'function') {
      const stack = document.elementsFromPoint(clientX, clientY);
      for (const node of stack) {
        if (node.classList && node.classList.contains('dr-square')) {
          return { r: Number(node.dataset.r), c: Number(node.dataset.c) };
        }
      }
    }
    const rect = boardEl.getBoundingClientRect();
    const cfg = getVariantConfig(state.variant);
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x >= rect.width || y >= rect.height) return null;
    let c = Math.floor((x / rect.width) * cfg.size);
    let r = Math.floor((y / rect.height) * cfg.size);
    if (isFlipped()) {
      r = cfg.size - 1 - r;
      c = cfg.size - 1 - c;
    }
    if (r < 0 || r >= cfg.size || c < 0 || c >= cfg.size) return null;
    return { r, c };
  }

  let dragRaf = null;

  function findCachedTarget(targets, clientX, clientY) {
    let best = null;
    let bestDist = Infinity;
    for (const t of targets) {
      const dx = clientX - t.cx;
      const dy = clientY - t.cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= t.hitRadius && dist < bestDist) {
        bestDist = dist;
        best = t;
      }
    }
    return best;
  }

  function onPiecePointerDown(e) {
    if (!canHumanInteract()) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const el = e.currentTarget;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    const moves = getMovesFrom(r, c);
    if (moves.length === 0) return;

    e.preventDefault();
    el.setPointerCapture(e.pointerId);

    const k = keyOf(r, c);
    selectedKey = k;
    cursor = { r, c };
    playDraughtsSound(sound, 'select');
    renderBoardState();
    piecesLayerEl.querySelectorAll('.dr-piece').forEach((p) => {
      p.classList.toggle('is-selected', p === el);
    });

    // Cache legal drop targets once on grab to avoid per-frame elementsFromPoint thrashing
    const targetMap = new Map();
    for (const mv of moves) {
      const tk = keyOf(mv.to[0], mv.to[1]);
      const prev = targetMap.get(tk);
      if (!prev || mv.captures.length > prev.captures.length) {
        targetMap.set(tk, mv);
      }
    }
    const targets = [];
    for (const mv of targetMap.values()) {
      const sq = getSquareEl(mv.to[0], mv.to[1]);
      if (!sq) continue;
      const rect = sq.getBoundingClientRect();
      targets.push({
        r: mv.to[0],
        c: mv.to[1],
        sq,
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        hitRadius: Math.max(rect.width, rect.height) * 0.72,
        move: mv,
      });
    }

    drag = {
      pointerId: e.pointerId,
      el,
      fromR: r,
      fromC: c,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      flipped: isFlipped(),
      targets,
      lastHoverTarget: null,
    };

    el.classList.add('is-dragging');
    document.body.classList.add('dr-is-dragging');
  }

  function applyDragFrame() {
    dragRaf = null;
    if (!drag) return;
    let dx = drag.lastX - drag.startX;
    let dy = drag.lastY - drag.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }

    if (drag.flipped) {
      dx = -dx;
      dy = -dy;
    }
    // Slight vertical compensation for the 3D tilt (rotateX(22deg))
    drag.el.style.transform = `translate3d(${dx}px, ${dy * 1.08}px, 0)`;

    const hit = findCachedTarget(drag.targets, drag.lastX, drag.lastY);
    if (drag.lastHoverTarget !== hit) {
      if (drag.lastHoverTarget) {
        drag.lastHoverTarget.sq.classList.remove('is-drop-hover');
      }
      if (hit) {
        hit.sq.classList.add('is-drop-hover');
      }
      drag.lastHoverTarget = hit;
    }
  }

  function onWindowPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    if (dragRaf === null) {
      dragRaf = window.requestAnimationFrame(applyDragFrame);
    }
  }

  function finishDrag(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (dragRaf !== null) {
      window.cancelAnimationFrame(dragRaf);
      dragRaf = null;
    }
    const current = drag;
    drag = null;

    document.body.classList.remove('dr-is-dragging');
    if (current.lastHoverTarget) {
      current.lastHoverTarget.sq.classList.remove('is-drop-hover');
    }
    current.el.classList.remove('is-dragging');

    if (current.moved) {
      const hit = findCachedTarget(current.targets, e.clientX, e.clientY);
      const move = hit ? hit.move : null;

      if (move) {
        current.el.style.transform = 'translate3d(0, 0, 0)';
        executeMove(move);
        return;
      }

      current.el.style.transition = 'transform 0.16s cubic-bezier(0.22, 1, 0.36, 1)';
      current.el.style.transform = 'translate3d(0, 0, 0)';
      schedule(() => {
        current.el.style.transition = '';
      }, 180);
    } else {
      current.el.style.transform = 'translate3d(0, 0, 0)';
    }
  }

  function onBoardClick(e) {
    if (!canHumanInteract()) return;
    const sq = e.target.closest('.dr-square');
    if (!sq || !selectedKey) return;

    const toR = Number(sq.dataset.r);
    const toC = Number(sq.dataset.c);
    const [fromR, fromC] = selectedKey.split(',').map(Number);

    const move = pickBestMoveTo(fromR, fromC, toR, toC);
    if (move) {
      executeMove(move);
    } else {
      selectedKey = null;
      renderBoardState();
      renderPieces();
    }
  }

  function onKeyDown(e) {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'r' || e.key === 'R') {
      startNewRound();
      return;
    }

    if ((e.key === 'z' || e.key === 'Z') && canUndo()) {
      e.preventDefault();
      undoLastMove();
      return;
    }

    if (e.key === 'Escape') {
      if (selectedKey) {
        selectedKey = null;
        renderBoardState();
        renderPieces();
      }
      return;
    }

    if (!canHumanInteract()) return;
    const cfg = getVariantConfig(state.variant);
    const { size } = cfg;
    const dir = isFlipped() ? -1 : 1;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      cursor.r = (cursor.r - dir + size) % size;
      renderBoardState();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      cursor.r = (cursor.r + dir + size) % size;
      renderBoardState();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      cursor.c = (cursor.c - dir + size) % size;
      renderBoardState();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      cursor.c = (cursor.c + dir + size) % size;
      renderBoardState();
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      const { r, c } = cursor;

      if (selectedKey) {
        const [fr, fc] = selectedKey.split(',').map(Number);
        const mv = pickBestMoveTo(fr, fc, r, c);
        if (mv) {
          executeMove(mv);
          return;
        }
      }

      const movesHere = getMovesFrom(r, c);
      if (movesHere.length > 0) {
        selectedKey = keyOf(r, c);
        playDraughtsSound(sound, 'select');
        renderBoardState();
        renderPieces();
      } else {
        selectedKey = null;
        renderBoardState();
        renderPieces();
      }
    }
  }

  // Control handlers
  const onVariantClick = (e) => {
    const next = e.currentTarget.dataset.variant;
    if (next === prefs.variant) return;
    prefs.variant = next;
    savePrefs();
    startNewRound();
  };

  const onForcedToggle = () => {
    prefs.forcedCapture = !prefs.forcedCapture;
    savePrefs();
    startNewRound();
  };

  function getOnlineProfile() {
    const active = profiles ? profiles.getActive() : null;
    return {
      id: active?.id || null,
      name: active?.name || 'Player',
      rating: active?.rating || 1000,
    };
  }

  function makeOnlineHandlers(myColor) {
    return {
      onPeerJoin: (payload) => {
        onlinePeer = { name: payload?.name || 'Opponent', rating: payload?.rating || 1000 };
        onlineStatusText = `Connected to ${onlinePeer.name}. You play as ${colorName(myColor)}.`;
        onlineStatusKind = 'connected';
        if (myColor === 'r' && multiplayer) {
          const me = getOnlineProfile();
          multiplayer
            .sendSync({
              name: me.name,
              rating: me.rating,
              variant: prefs.variant,
              forcedCapture: prefs.forcedCapture,
            })
            .catch(() => {});
        }
        startNewRound(false, true);
      },
      onSync: (payload) => {
        if (payload?.name) {
          onlinePeer = { name: payload.name, rating: payload.rating || 1000 };
          if (payload.variant === '8x8' || payload.variant === '10x10') prefs.variant = payload.variant;
          if (typeof payload.forcedCapture === 'boolean') prefs.forcedCapture = payload.forcedCapture;
          onlineStatusText = `Connected to ${onlinePeer.name}. You play as ${colorName(myColor)}.`;
          onlineStatusKind = 'connected';
          startNewRound(true, true);
        }
      },
      onMove: (payload) => {
        if (!Array.isArray(payload?.from) || !Array.isArray(payload?.to)) return;
        const mv = pickBestMoveTo(payload.from[0], payload.from[1], payload.to[0], payload.to[1]);
        if (mv) executeMove(mv, true);
      },
      onRematch: (payload) => {
        if (payload?.variant === '8x8' || payload?.variant === '10x10') prefs.variant = payload.variant;
        if (typeof payload?.forcedCapture === 'boolean') prefs.forcedCapture = payload.forcedCapture;
        startNewRound(false, true);
      },
      onPeerLeave: () => {
        onlinePeer = null;
        onlineStatusText = 'Opponent left the room. Waiting for someone to join.';
        onlineStatusKind = '';
        renderAll();
      },
    };
  }

  async function handleCreateRoom() {
    if (!multiplayer || onlineBusy) return;
    onlineBusy = true;
    onlineStatusText = 'Creating room...';
    onlineStatusKind = '';
    renderControls();
    try {
      onlineColor = 'r';
      onlinePeer = null;
      onlineRoom = await multiplayer.createRoom('draughts', getOnlineProfile(), makeOnlineHandlers('r'));
      onlineStatusText = `Share code ${onlineRoom.code} with a friend. You play as Red.`;
      onlineStatusKind = '';
      startNewRound(false, true);
    } catch (err) {
      onlineRoom = null;
      onlineStatusText = err?.message || 'Could not create room.';
      onlineStatusKind = 'error';
    } finally {
      onlineBusy = false;
      renderAll();
    }
  }

  async function handleJoinRoom() {
    if (!multiplayer || onlineBusy || !joinCodeInput) return;
    const code = joinCodeInput.value.trim().toUpperCase();
    if (code.length < 4) {
      onlineStatusText = 'Enter a 6-character room code.';
      onlineStatusKind = 'error';
      renderControls();
      return;
    }
    onlineBusy = true;
    onlineStatusText = `Joining room ${code}...`;
    onlineStatusKind = '';
    renderControls();
    try {
      onlineColor = 'b';
      onlinePeer = null;
      onlineRoom = await multiplayer.joinRoom('draughts', code, getOnlineProfile(), makeOnlineHandlers('b'));
      onlineStatusText = `Joined room ${onlineRoom.code}. Waiting for host...`;
      onlineStatusKind = '';
      startNewRound(true, true);
    } catch (err) {
      onlineRoom = null;
      onlineStatusText = err?.message || 'Could not join room.';
      onlineStatusKind = 'error';
    } finally {
      onlineBusy = false;
      renderAll();
    }
  }

  async function handleLeaveRoom() {
    if (multiplayer) await multiplayer.leaveRoom();
    onlineRoom = null;
    onlinePeer = null;
    onlineStatusText = "Create a room or enter a friend's 6-character code to play online.";
    onlineStatusKind = '';
    renderAll();
  }

  async function handleCopyCode() {
    if (!onlineRoom || !copyCodeBtn) return;
    try {
      await navigator.clipboard.writeText(onlineRoom.code);
      copyCodeBtn.textContent = 'Copied';
      window.setTimeout(() => {
        if (copyCodeBtn) copyCodeBtn.textContent = 'Copy';
      }, 1500);
    } catch {
      // Ignore clipboard errors
    }
  }

  const onModeClick = (e) => {
    const next = e.currentTarget.dataset.mode;
    if (next === prefs.mode) return;
    if (prefs.mode === 'online' && next !== 'online' && onlineRoom && multiplayer) {
      multiplayer.leaveRoom().catch(() => {});
      onlineRoom = null;
      onlinePeer = null;
    }
    prefs.mode = next;
    savePrefs();
    startNewRound(true, true);
  };

  const onDiffClick = (e) => {
    const next = e.currentTarget.dataset.level;
    if (next === prefs.level) return;
    prefs.level = next;
    savePrefs();
    startNewRound();
  };

  const onColorClick = (e) => {
    const next = e.currentTarget.dataset.color;
    if (next === prefs.humanColor) return;
    prefs.humanColor = next;
    savePrefs();
    startNewRound(true);
  };

  const onSwapClick = () => {
    prefs.humanColor = getOpponent(prefs.humanColor);
    savePrefs();
    startNewRound(true);
  };

  const onResetStats = () => {
    allStats[statsBucketKey(prefs)] = createEmptyBucket();
    saveStats();
    renderControls();
  };

  variantBtns.forEach((b) => b.addEventListener('click', onVariantClick));
  forcedToggleBtn.addEventListener('click', onForcedToggle);
  modeBtns.forEach((b) => b.addEventListener('click', onModeClick));
  diffBtns.forEach((b) => b.addEventListener('click', onDiffClick));
  colorBtns.forEach((b) => b.addEventListener('click', onColorClick));
  newGameBtn.addEventListener('click', () => startNewRound(false));
  undoBtn.addEventListener('click', undoLastMove);
  swapBtn.addEventListener('click', onSwapClick);
  const onJoinKeyDown = (e) => {
    if (e.key === 'Enter') handleJoinRoom();
  };

  resetStatsBtn.addEventListener('click', onResetStats);
  if (createRoomBtn) createRoomBtn.addEventListener('click', handleCreateRoom);
  if (joinRoomBtn) joinRoomBtn.addEventListener('click', handleJoinRoom);
  if (joinCodeInput) joinCodeInput.addEventListener('keydown', onJoinKeyDown);
  if (copyCodeBtn) copyCodeBtn.addEventListener('click', handleCopyCode);
  if (leaveRoomBtn) leaveRoomBtn.addEventListener('click', handleLeaveRoom);
  boardEl.addEventListener('click', onBoardClick);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);
  window.addEventListener('keydown', onKeyDown);

  // Initial mount
  buildSquares();
  resetCursorToMovable();
  renderAll();
  maybeTriggerAi(isFlipped() ? 520 : 0);

  return () => {
    stopCelebration();
    if (onlineRoom && multiplayer) multiplayer.leaveRoom().catch(() => {});
    if (createRoomBtn) createRoomBtn.removeEventListener('click', handleCreateRoom);
    if (joinRoomBtn) joinRoomBtn.removeEventListener('click', handleJoinRoom);
    if (joinCodeInput) joinCodeInput.removeEventListener('keydown', onJoinKeyDown);
    if (copyCodeBtn) copyCodeBtn.removeEventListener('click', handleCopyCode);
    if (leaveRoomBtn) leaveRoomBtn.removeEventListener('click', handleLeaveRoom);
    if (dragRaf !== null) {
      window.cancelAnimationFrame(dragRaf);
      dragRaf = null;
    }
    document.body.classList.remove('dr-is-dragging');
    clearTimers();
    variantBtns.forEach((b) => b.removeEventListener('click', onVariantClick));
    forcedToggleBtn.removeEventListener('click', onForcedToggle);
    modeBtns.forEach((b) => b.removeEventListener('click', onModeClick));
    diffBtns.forEach((b) => b.removeEventListener('click', onDiffClick));
    colorBtns.forEach((b) => b.removeEventListener('click', onColorClick));
    newGameBtn.removeEventListener('click', startNewRound);
    undoBtn.removeEventListener('click', undoLastMove);
    swapBtn.removeEventListener('click', onSwapClick);
    resetStatsBtn.removeEventListener('click', onResetStats);
    boardEl.removeEventListener('click', onBoardClick);
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', finishDrag);
    window.removeEventListener('pointercancel', finishDrag);
    window.removeEventListener('keydown', onKeyDown);
  };
}
