import { createMatchState, pickItem } from './engine.js';

const PREFS_KEY = 'three-bombs:prefs';
const STATS_KEY = 'three-bombs:stats';

const DEFAULT_PREFS = {
  mode: 'pass', // 'pass' | 'solo' | 'online'
  totalItems: 12,
  bombs: 3,
  startingLives: 3,
};

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHearts(current, max) {
  return Array.from({ length: max }, (_, i) => {
    const alive = i < current;
    return `<span class="tb-heart${alive ? ' is-alive' : ''}" aria-hidden="true">&#9829;</span>`;
  }).join('');
}

export default function mountThreeBombs(container, { storage, sound, profiles, multiplayer }) {
  let prefs = { ...DEFAULT_PREFS, ...(storage.get(PREFS_KEY, {}) || {}) };
  if (prefs.mode === 'online') prefs.mode = 'pass';

  let stats = {
    rounds: 0,
    winsA: 0,
    winsB: 0,
    draws: 0,
    ...(storage.get(STATS_KEY, {}) || {}),
  };

  let state = createMatchState(prefs);
  let roundRecorded = false;
  let flashIndex = null;
  let flashTimer = null;

  let onlineRoom = null;
  let onlineRole = 'a'; // 'a' (host) | 'b' (guest)
  let onlinePeer = null;
  let onlineBusy = false;
  let onlineStatusText = '';
  let onlineStatusKind = '';

  const canOnline = Boolean(
    multiplayer && typeof multiplayer.isAvailable === 'function' && multiplayer.isAvailable()
  );

  function savePrefs() {
    const toSave = prefs.mode === 'online' ? { ...prefs, mode: 'pass' } : prefs;
    storage.set(PREFS_KEY, toSave);
  }

  function saveStats() {
    storage.set(STATS_KEY, stats);
  }

  function getActiveProfile() {
    return profiles ? profiles.getActive() : null;
  }

  function getPlayerLabels() {
    const active = getActiveProfile();
    const myName = active ? active.name : 'Player 1';
    if (prefs.mode === 'solo') {
      return { a: myName, b: 'Solo' };
    }
    if (prefs.mode === 'online') {
      const peerName = onlinePeer?.name || 'Opponent';
      return onlineRole === 'a' ? { a: myName, b: peerName } : { a: peerName, b: myName };
    }
    const all = profiles ? profiles.list() : [];
    const p1 = active || all[0];
    const p2 = all.find((p) => p.id !== p1?.id);
    return {
      a: p1 ? p1.name : 'Player 1',
      b: p2 ? p2.name : 'Player 2',
    };
  }

  function canPick() {
    if (state.status !== 'playing') return false;
    if (prefs.mode === 'online') {
      return Boolean(onlineRoom && onlinePeer && state.turn === onlineRole);
    }
    return true;
  }

  function recordOutcomeIfNeeded() {
    if (roundRecorded || state.status !== 'won') return;
    roundRecorded = true;
    stats.rounds += 1;

    const active = getActiveProfile();

    if (state.winner === 'draw') {
      stats.draws += 1;
      if (active && profiles) profiles.recordResult(active.id, 'three-bombs', 'draw');
      sound.playDraw();
    } else if (state.winner === 'a') {
      stats.winsA += 1;
      if (prefs.mode === 'online') {
        if (active && profiles) {
          profiles.recordResult(active.id, 'three-bombs', onlineRole === 'a' ? 'win' : 'loss');
        }
        if (onlineRole === 'a') sound.playWin();
        else sound.playLose();
      } else {
        if (active && profiles) profiles.recordResult(active.id, 'three-bombs', 'win');
        sound.playWin();
      }
    } else {
      stats.winsB += 1;
      if (prefs.mode === 'online') {
        if (active && profiles) {
          profiles.recordResult(active.id, 'three-bombs', onlineRole === 'b' ? 'win' : 'loss');
        }
        if (onlineRole === 'b') sound.playWin();
        else sound.playLose();
      } else {
        if (active && profiles) profiles.recordResult(active.id, 'three-bombs', 'win');
        sound.playWin();
      }
    }

    saveStats();
  }

  function playPickSound(event) {
    if (!event || !sound) return;
    if (event.type === 'bomb') {
      if (typeof sound._tone === 'function') {
        sound._tone({ freq: 150, endFreq: 52, duration: 0.24, type: 'sawtooth', gain: 0.11 });
      } else {
        sound.playLose();
      }
    } else {
      sound.playTick();
    }
  }

  function triggerFlash(index) {
    flashIndex = index;
    if (flashTimer !== null) window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      flashIndex = null;
      flashTimer = null;
      render();
    }, 520);
  }

  function applyPick(index, isRemote = false) {
    const actor = prefs.mode === 'solo' ? 'a' : state.turn;
    const { state: next, event } = pickItem(state, index, actor);
    if (!event) return;

    state = next;
    playPickSound(event);
    triggerFlash(index);

    if (prefs.mode === 'online' && !isRemote && onlineRoom && multiplayer) {
      multiplayer.sendMove({ index, actor }).catch(() => {});
    }

    recordOutcomeIfNeeded();
    render();
  }

  function startNewRound(isRemote = false, customConfig = null) {
    if (flashTimer !== null) {
      window.clearTimeout(flashTimer);
      flashTimer = null;
    }
    flashIndex = null;
    roundRecorded = false;
    const cfg = customConfig || prefs;
    state = createMatchState(cfg);

    if (prefs.mode === 'online' && !isRemote && onlineRoom && multiplayer) {
      multiplayer
        .sendRematch({
          config: state.config,
          board: state.board,
        })
        .catch(() => {});
    }

    render();
  }

  function getOnlineProfile() {
    const active = getActiveProfile();
    return {
      id: active?.id || null,
      name: active?.name || 'Player',
      rating: active?.rating || 1000,
    };
  }

  function makeOnlineHandlers(myRole) {
    return {
      onPeerJoin: (payload) => {
        onlinePeer = { name: payload?.name || 'Opponent', rating: payload?.rating || 1000 };
        onlineStatusText = `Connected to ${onlinePeer.name}. You are Player ${myRole.toUpperCase()}.`;
        onlineStatusKind = 'connected';
        if (myRole === 'a' && multiplayer) {
          const me = getOnlineProfile();
          multiplayer
            .sendSync({
              name: me.name,
              rating: me.rating,
              config: state.config,
              board: state.board,
              turn: state.turn,
              lives: state.lives,
              safePicks: state.safePicks,
            })
            .catch(() => {});
        }
        render();
      },
      onSync: (payload) => {
        if (payload?.name) {
          onlinePeer = { name: payload.name, rating: payload.rating || 1000 };
          if (Array.isArray(payload.board) && payload.config) {
            state = {
              ...createMatchState(payload.config),
              board: payload.board,
              turn: payload.turn || 'a',
              lives: payload.lives || { a: payload.config.startingLives, b: payload.config.startingLives },
              safePicks: payload.safePicks || { a: 0, b: 0 },
            };
            roundRecorded = false;
          }
          onlineStatusText = `Connected to ${onlinePeer.name}. You are Player ${myRole.toUpperCase()}.`;
          onlineStatusKind = 'connected';
          render();
        }
      },
      onMove: (payload) => {
        if (typeof payload?.index !== 'number') return;
        applyPick(payload.index, true);
      },
      onRematch: (payload) => {
        roundRecorded = false;
        if (Array.isArray(payload?.board) && payload.config) {
          state = {
            ...createMatchState(payload.config),
            board: payload.board,
          };
        } else {
          state = createMatchState(payload?.config || prefs);
        }
        render();
      },
      onPeerLeave: () => {
        onlinePeer = null;
        onlineStatusText = 'Opponent left the room. Waiting for someone to join.';
        onlineStatusKind = '';
        render();
      },
    };
  }

  async function handleCreateRoom() {
    if (!multiplayer || onlineBusy) return;
    onlineBusy = true;
    onlineStatusText = 'Creating room...';
    onlineStatusKind = '';
    render();
    try {
      onlineRole = 'a';
      onlinePeer = null;
      onlineRoom = await multiplayer.createRoom(
        'three-bombs',
        getOnlineProfile(),
        makeOnlineHandlers('a')
      );
      onlineStatusText = `Share code ${onlineRoom.code} with a friend. You go first.`;
      onlineStatusKind = '';
      startNewRound(true);
    } catch (err) {
      onlineRoom = null;
      onlineStatusText = err?.message || 'Could not create room.';
      onlineStatusKind = 'error';
    } finally {
      onlineBusy = false;
      render();
    }
  }

  async function handleJoinRoom() {
    if (!multiplayer || onlineBusy) return;
    const input = container.querySelector('#tb-join-code-input');
    const code = input ? input.value.trim().toUpperCase() : '';
    if (code.length < 4) {
      onlineStatusText = 'Enter a 6-character room code.';
      onlineStatusKind = 'error';
      render();
      return;
    }
    onlineBusy = true;
    onlineStatusText = `Joining room ${code}...`;
    onlineStatusKind = '';
    render();
    try {
      onlineRole = 'b';
      onlinePeer = null;
      onlineRoom = await multiplayer.joinRoom(
        'three-bombs',
        code,
        getOnlineProfile(),
        makeOnlineHandlers('b')
      );
      onlineStatusText = `Joined room ${onlineRoom.code}. Waiting for host...`;
      onlineStatusKind = '';
      startNewRound(true);
    } catch (err) {
      onlineRoom = null;
      onlineStatusText = err?.message || 'Could not join room.';
      onlineStatusKind = 'error';
    } finally {
      onlineBusy = false;
      render();
    }
  }

  async function handleLeaveRoom() {
    if (multiplayer) await multiplayer.leaveRoom();
    onlineRoom = null;
    onlinePeer = null;
    onlineStatusText = '';
    onlineStatusKind = '';
    render();
  }

  function renderStatusText(labels) {
    if (state.status === 'won') {
      if (state.winner === 'draw') {
        return state.reason === 'knockout'
          ? 'Double knockout: draw round.'
          : 'All items cleared: tied round.';
      }
      const winnerName = state.winner === 'a' ? labels.a : labels.b;
      const reasonText =
        state.reason === 'knockout' ? 'opponent hit 3 bombs' : 'most safe picks';
      return `${winnerName} wins (${reasonText}).`;
    }

    if (prefs.mode === 'solo') {
      return `Pick safe crackers and dodge the ${state.config.bombs} bombs.`;
    }
    if (prefs.mode === 'online') {
      if (!onlineRoom) return 'Create or join a room to start.';
      if (!onlinePeer) return `Waiting for opponent in room ${onlineRoom.code}...`;
      return state.turn === onlineRole
        ? `Your turn (${labels[onlineRole]}).`
        : `${onlinePeer.name}'s turn.`;
    }
    const turnName = state.turn === 'a' ? labels.a : labels.b;
    return `${turnName}'s turn to pick.`;
  }

  function render() {
    const labels = getPlayerLabels();
    const picksEnabled = canPick();
    const remainingBombs =
      state.config.bombs - state.board.filter((c) => c.revealed && c.isBomb).length;

    container.innerHTML = `
      <div class="tb-shell">
        <div class="tb-topbar">
          <div class="tb-heading">
            <a href="#/" class="back-link">&larr; Library</a>
            <h1>3 Bombs 3 Lives</h1>
          </div>
          <span class="tb-mode-pill">${state.config.bombs} bombs left</span>
        </div>

        <div class="tb-layout">
          <section class="tb-arena" aria-label="Challenge tray">
            <div class="tb-status-row">
              <div class="tb-status-text" role="status" aria-live="polite">
                <span class="status-dot ${state.status === 'won' ? 'state-win' : 'turn-x'}"></span>
                <span>${escapeHtml(renderStatusText(labels))}</span>
              </div>
              <span class="tb-meta-note">${Math.max(0, remainingBombs)} hidden bombs</span>
            </div>

            <div class="tb-lives-bar">
              <div class="tb-life-card${prefs.mode !== 'solo' && state.turn === 'a' && state.status === 'playing' ? ' is-turn' : ''}">
                <span class="tb-life-name">${escapeHtml(labels.a)}</span>
                <div class="tb-hearts">${renderHearts(state.lives.a, state.config.startingLives)}</div>
                <span class="tb-safe-count">${state.safePicks.a} safe</span>
              </div>
              ${
                prefs.mode !== 'solo'
                  ? `
                <div class="tb-life-card${state.turn === 'b' && state.status === 'playing' ? ' is-turn' : ''}">
                  <span class="tb-life-name">${escapeHtml(labels.b)}</span>
                  <div class="tb-hearts">${renderHearts(state.lives.b, state.config.startingLives)}</div>
                  <span class="tb-safe-count">${state.safePicks.b} safe</span>
                </div>
              `
                  : ''
              }
            </div>

            <div class="tb-tray">
              <div class="tb-grid" role="grid" aria-label="Cracker tray">
                ${state.board
                  .map((cell) => {
                    const cls = ['tb-item'];
                    if (cell.revealed) {
                      cls.push('is-revealed');
                      cls.push(cell.isBomb ? 'is-bomb' : 'is-safe');
                    }
                    if (flashIndex === cell.index) cls.push('is-flash');
                    const label = !cell.revealed
                      ? `Item ${cell.index + 1}, hidden`
                      : cell.isBomb
                      ? `Item ${cell.index + 1}, bomb`
                      : `Item ${cell.index + 1}, safe`;
                    const content = !cell.revealed
                      ? `<span class="tb-num">${cell.index + 1}</span>`
                      : cell.isBomb
                      ? `<span class="tb-glyph" aria-hidden="true">&#128163;</span>`
                      : `<span class="tb-glyph" aria-hidden="true">&#10003;</span>`;
                    return `
                      <button
                        type="button"
                        class="${cls.join(' ')}"
                        data-index="${cell.index}"
                        aria-label="${label}"
                        ${cell.revealed || !picksEnabled ? 'disabled' : ''}
                      >
                        ${content}
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            </div>

            <div class="tb-actions">
              <button type="button" class="btn btn-primary" id="tb-new-round-btn">
                ${state.status === 'won' ? 'Play again' : 'New round'}
              </button>
            </div>
          </section>

          <aside class="tb-sidebar" aria-label="Game modes and score">
            <section class="tb-section">
              <div class="section-header">
                <h2 class="section-title">Mode</h2>
              </div>
              <div class="segmented" role="group" aria-label="Game mode">
                <button type="button" class="seg-btn" data-mode="pass" aria-pressed="${prefs.mode === 'pass'}">Pass &amp; play</button>
                <button type="button" class="seg-btn" data-mode="solo" aria-pressed="${prefs.mode === 'solo'}">Solo</button>
                ${
                  canOnline
                    ? `<button type="button" class="seg-btn" data-mode="online" aria-pressed="${prefs.mode === 'online'}">Online</button>`
                    : ''
                }
              </div>
            </section>

            ${
              prefs.mode === 'online'
                ? `
              <section class="tb-section">
                <div class="online-panel">
                  ${
                    !onlineRoom
                      ? `
                    <div class="online-actions">
                      <button type="button" class="btn btn-primary" id="tb-create-room-btn" ${onlineBusy ? 'disabled' : ''}>Create room</button>
                    </div>
                    <div class="online-join-row" style="margin-top:8px;">
                      <input type="text" class="online-input" id="tb-join-code-input" maxlength="6" placeholder="CODE" autocomplete="off" aria-label="Room code" />
                      <button type="button" class="btn btn-secondary" id="tb-join-room-btn" ${onlineBusy ? 'disabled' : ''}>Join</button>
                    </div>
                  `
                      : `
                    <div class="online-code-row">
                      <div class="online-code-meta">
                        <span class="online-code-label">Room code</span>
                        <span class="online-code-value">${escapeHtml(onlineRoom.code)}</span>
                      </div>
                      <button type="button" class="btn btn-secondary" id="tb-copy-code-btn">Copy</button>
                    </div>
                    <div class="online-actions" style="margin-top:8px;">
                      <button type="button" class="btn btn-secondary" id="tb-leave-room-btn">Leave room</button>
                    </div>
                  `
                  }
                  <p class="online-status${onlineStatusKind === 'connected' ? ' is-connected' : onlineStatusKind === 'error' ? ' is-error' : ''}">
                    ${escapeHtml(onlineStatusText || "Create a room or enter a friend's 6-character code.")}
                  </p>
                </div>
              </section>
            `
                : ''
            }

            <section class="tb-section">
              <div class="section-header">
                <h2 class="section-title">Tray setup</h2>
              </div>
              <div class="tb-setup-grid">
                <label class="tb-setup-row">
                  <span>Items</span>
                  <select class="versus-select" id="tb-items-select">
                    <option value="9"${prefs.totalItems === 9 ? ' selected' : ''}>9</option>
                    <option value="12"${prefs.totalItems === 12 ? ' selected' : ''}>12</option>
                    <option value="16"${prefs.totalItems === 16 ? ' selected' : ''}>16</option>
                  </select>
                </label>
                <label class="tb-setup-row">
                  <span>Bombs</span>
                  <select class="versus-select" id="tb-bombs-select">
                    <option value="2"${prefs.bombs === 2 ? ' selected' : ''}>2</option>
                    <option value="3"${prefs.bombs === 3 ? ' selected' : ''}>3</option>
                    <option value="4"${prefs.bombs === 4 ? ' selected' : ''}>4</option>
                  </select>
                </label>
                <label class="tb-setup-row">
                  <span>Lives</span>
                  <select class="versus-select" id="tb-lives-select">
                    <option value="2"${prefs.startingLives === 2 ? ' selected' : ''}>2</option>
                    <option value="3"${prefs.startingLives === 3 ? ' selected' : ''}>3</option>
                  </select>
                </label>
              </div>
            </section>

            <section class="tb-section">
              <div class="section-header">
                <h2 class="section-title">Record</h2>
                <button type="button" class="link-btn" id="tb-reset-stats-btn">Reset</button>
              </div>
              <div class="score-grid">
                <div class="score-item">
                  <div class="score-label">${escapeHtml(labels.a)}</div>
                  <div class="score-value">${stats.winsA}</div>
                </div>
                <div class="score-item">
                  <div class="score-label">Draws</div>
                  <div class="score-value">${stats.draws}</div>
                </div>
                <div class="score-item">
                  <div class="score-label">${escapeHtml(labels.b)}</div>
                  <div class="score-value">${stats.winsB}</div>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>
    `;

    // Wire events after render
    container.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.mode;
        if (next === prefs.mode) return;
        sound.playTick();
        if (prefs.mode === 'online' && next !== 'online' && onlineRoom && multiplayer) {
          multiplayer.leaveRoom().catch(() => {});
          onlineRoom = null;
          onlinePeer = null;
        }
        prefs.mode = next;
        savePrefs();
        startNewRound(true);
      });
    });

    container.querySelectorAll('.tb-item[data-index]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPick(Number(btn.dataset.index), false);
      });
    });

    const newRoundBtn = container.querySelector('#tb-new-round-btn');
    if (newRoundBtn) {
      newRoundBtn.addEventListener('click', () => {
        sound.playTick();
        startNewRound(false);
      });
    }

    const itemsSelect = container.querySelector('#tb-items-select');
    if (itemsSelect) {
      itemsSelect.addEventListener('change', () => {
        prefs.totalItems = Number(itemsSelect.value) || 12;
        savePrefs();
        startNewRound(false);
      });
    }

    const bombsSelect = container.querySelector('#tb-bombs-select');
    if (bombsSelect) {
      bombsSelect.addEventListener('change', () => {
        prefs.bombs = Number(bombsSelect.value) || 3;
        savePrefs();
        startNewRound(false);
      });
    }

    const livesSelect = container.querySelector('#tb-lives-select');
    if (livesSelect) {
      livesSelect.addEventListener('change', () => {
        prefs.startingLives = Number(livesSelect.value) || 3;
        savePrefs();
        startNewRound(false);
      });
    }

    const resetBtn = container.querySelector('#tb-reset-stats-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        sound.playTick();
        stats = { rounds: 0, winsA: 0, winsB: 0, draws: 0 };
        saveStats();
        render();
      });
    }

    const createBtn = container.querySelector('#tb-create-room-btn');
    if (createBtn) createBtn.addEventListener('click', handleCreateRoom);

    const joinBtn = container.querySelector('#tb-join-room-btn');
    if (joinBtn) joinBtn.addEventListener('click', handleJoinRoom);

    const joinInput = container.querySelector('#tb-join-code-input');
    if (joinInput) {
      joinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleJoinRoom();
      });
    }

    const copyBtn = container.querySelector('#tb-copy-code-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        if (!onlineRoom) return;
        try {
          await navigator.clipboard.writeText(onlineRoom.code);
          copyBtn.textContent = 'Copied';
          window.setTimeout(() => {
            if (copyBtn) copyBtn.textContent = 'Copy';
          }, 1500);
        } catch {
          // Ignore clipboard errors
        }
      });
    }

    const leaveBtn = container.querySelector('#tb-leave-room-btn');
    if (leaveBtn) leaveBtn.addEventListener('click', handleLeaveRoom);
  }

  render();

  return () => {
    if (flashTimer !== null) window.clearTimeout(flashTimer);
    if (onlineRoom && multiplayer) multiplayer.leaveRoom().catch(() => {});
  };
}
