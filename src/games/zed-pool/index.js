import {
  BALL_R,
  POCKETS,
  POCKET_R,
  TABLE_H,
  TABLE_W,
  computeAiAim,
  createPoolMatch,
  getBallColor,
  getLowestBallId,
  launchCueBall,
  resolveShotTurn,
  stepPoolPhysics,
} from './engine.js';

const STATS_KEY = 'zed-pool:stats';

export default function mountZedPool(container, { storage, sound, profiles, multiplayer }) {
  let stats = {
    winsA: 0,
    winsB: 0,
    racks: 0,
    ...(storage.get(STATS_KEY, {}) || {}),
  };

  let mode = 'ai'; // 'ai' | 'pass' | 'online'
  let state = createPoolMatch();
  let moving = false;
  let aimAngle = 0;
  let aimPower = 620;
  let dragging = false;
  let recordedRack = false;
  let aiTimer = null;
  let rafId = null;
  let lastMs = 0;

  let onlineRoom = null;
  let onlineRole = 'a';
  let onlinePeer = null;

  const canOnline = Boolean(
    multiplayer && typeof multiplayer.isAvailable === 'function' && multiplayer.isAvailable()
  );

  function saveStats() {
    storage.set(STATS_KEY, stats);
  }

  function getLabels() {
    const active = profiles ? profiles.getActive() : null;
    const myName = active ? active.name : 'Player 1';
    if (mode === 'ai') return { a: myName, b: 'AI' };
    if (mode === 'online') {
      const peer = onlinePeer?.name || 'Opponent';
      return onlineRole === 'a' ? { a: myName, b: peer } : { a: peer, b: myName };
    }
    return { a: myName, b: 'Player 2' };
  }

  function canHumanShoot() {
    if (state.status !== 'playing' || moving) return false;
    if (mode === 'ai' && state.turn === 'b') return false;
    if (mode === 'online') return Boolean(onlineRoom && onlinePeer && state.turn === onlineRole);
    return true;
  }

  function resetRack(broadcast = false) {
    if (aiTimer) {
      window.clearTimeout(aiTimer);
      aiTimer = null;
    }
    moving = false;
    recordedRack = false;
    state = createPoolMatch();
    if (broadcast && mode === 'online' && onlineRoom && multiplayer) {
      multiplayer.sendRematch({ balls: state.balls, turn: state.turn }).catch(() => {});
    }
    syncHud();
  }

  function shoot(angle, power, isRemote = false) {
    if (moving || state.status !== 'playing') return;
    aimAngle = angle;
    aimPower = power;
    state = launchCueBall(state, angle, power);
    moving = true;
    sound.playTick();

    if (mode === 'online' && !isRemote && onlineRoom && multiplayer) {
      multiplayer.sendMove({ angle, power }).catch(() => {});
    }
    syncHud();
  }

  function scheduleAiIfNeeded() {
    if (mode !== 'ai' || state.status !== 'playing' || state.turn !== 'b' || moving) return;
    if (aiTimer) window.clearTimeout(aiTimer);
    aiTimer = window.setTimeout(() => {
      const aim = computeAiAim(state);
      shoot(aim.angle, aim.power, false);
    }, 650);
  }

  container.innerHTML = `
    <div class="zp-shell">
      <div class="zp-topbar">
        <div class="zp-heading">
          <a href="#/" class="back-link">&larr; Library</a>
          <h1>Zed Pool</h1>
        </div>
        <span class="zp-mode-pill" id="zp-target-pill">Target: 1-ball</span>
      </div>

      <div class="zp-layout">
        <section class="zp-arena">
          <div class="zp-status-row">
            <div class="tb-status-text" role="status" aria-live="polite">
              <span class="status-dot ${state.status === 'won' ? 'state-win' : 'turn-x'}"></span>
              <span id="zp-status-text"></span>
            </div>
            <span class="tb-meta-note" id="zp-foul-note"></span>
          </div>

          <div class="zp-table-wrap">
            <canvas id="zp-canvas" class="zp-canvas" width="${TABLE_W}" height="${TABLE_H}" aria-label="Zed Pool 9-ball table"></canvas>
          </div>

          <div class="zp-power-bar">
            <label for="zp-power-range">Power</label>
            <input type="range" id="zp-power-range" min="220" max="1250" value="${aimPower}" />
            <button type="button" class="btn btn-primary" id="zp-shoot-btn">Break / Shoot</button>
            <button type="button" class="btn btn-secondary" id="zp-rerack-btn">Re-rack</button>
          </div>
        </section>

        <aside class="zp-sidebar">
          <section class="tb-section">
            <h2 class="section-title">Mode</h2>
            <div class="segmented" role="group" aria-label="Zed Pool mode">
              <button type="button" class="seg-btn" data-zmode="ai" aria-pressed="true">vs. AI</button>
              <button type="button" class="seg-btn" data-zmode="pass" aria-pressed="false">Pass &amp; play</button>
              ${canOnline ? '<button type="button" class="seg-btn" data-zmode="online" aria-pressed="false">Online</button>' : ''}
            </div>
          </section>

          <section class="tb-section">
            <div class="section-header">
              <h2 class="section-title">Score</h2>
              <button type="button" class="link-btn" id="zp-reset-stats">Reset</button>
            </div>
            <div class="score-grid">
              <div class="score-item">
                <div class="score-label" id="zp-label-a">Player 1</div>
                <div class="score-value" id="zp-wins-a">${stats.winsA}</div>
              </div>
              <div class="score-item">
                <div class="score-label">Racks</div>
                <div class="score-value" id="zp-racks">${stats.racks}</div>
              </div>
              <div class="score-item">
                <div class="score-label" id="zp-label-b">AI</div>
                <div class="score-value" id="zp-wins-b">${stats.winsB}</div>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#zp-canvas');
  const ctx = canvas.getContext('2d');
  const statusEl = container.querySelector('#zp-status-text');
  const foulEl = container.querySelector('#zp-foul-note');
  const targetPill = container.querySelector('#zp-target-pill');
  const powerRange = container.querySelector('#zp-power-range');
  const shootBtn = container.querySelector('#zp-shoot-btn');
  const rerackBtn = container.querySelector('#zp-rerack-btn');
  const winsAEl = container.querySelector('#zp-wins-a');
  const winsBEl = container.querySelector('#zp-wins-b');
  const racksEl = container.querySelector('#zp-racks');
  const labelAEl = container.querySelector('#zp-label-a');
  const labelBEl = container.querySelector('#zp-label-b');

  function syncHud() {
    const labels = getLabels();
    const lowest = getLowestBallId(state.balls);
    targetPill.textContent = lowest ? `Target: ${lowest}-ball` : 'Rack clear';
    labelAEl.textContent = labels.a;
    labelBEl.textContent = labels.b;
    winsAEl.textContent = String(stats.winsA);
    winsBEl.textContent = String(stats.winsB);
    racksEl.textContent = String(stats.racks);
    foulEl.textContent = state.lastFoul || '';
    shootBtn.disabled = !canHumanShoot();

    if (state.status === 'won') {
      statusEl.textContent = `${state.winner === 'a' ? labels.a : labels.b} potted the 9-ball and won!`;
    } else if (moving) {
      statusEl.textContent = 'Balls in motion...';
    } else if (state.ballInHand) {
      statusEl.textContent = `${state.turn === 'a' ? labels.a : labels.b}: click table to place cue ball.`;
    } else {
      statusEl.textContent = `${state.turn === 'a' ? labels.a : labels.b}'s shot`;
    }
  }

  function canvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * TABLE_W,
      y: ((e.clientY - rect.top) / rect.height) * TABLE_H,
    };
  }

  const onPointerDown = (e) => {
    if (!canHumanShoot()) return;
    const pt = canvasCoords(e);
    const cue = state.balls.find((b) => b.id === 0);
    if (!cue) return;

    if (state.ballInHand) {
      state = {
        ...state,
        ballInHand: false,
        balls: state.balls.map((b) =>
          b.id === 0
            ? { ...b, x: Math.max(BALL_R, Math.min(TABLE_W - BALL_R, pt.x)), y: Math.max(BALL_R, Math.min(TABLE_H - BALL_R, pt.y)) }
            : b
        ),
      };
      syncHud();
      return;
    }

    dragging = true;
    aimAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    const pt = canvasCoords(e);
    const cue = state.balls.find((b) => b.id === 0);
    if (!cue) return;
    aimAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  shootBtn.addEventListener('click', () => {
    if (!canHumanShoot()) return;
    shoot(aimAngle, Number(powerRange.value) || aimPower, false);
  });

  rerackBtn.addEventListener('click', () => resetRack(true));

  container.querySelectorAll('[data-zmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      mode = btn.dataset.zmode;
      container.querySelectorAll('[data-zmode]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      resetRack(false);
    });
  });

  container.querySelector('#zp-reset-stats')?.addEventListener('click', () => {
    stats = { winsA: 0, winsB: 0, racks: 0 };
    saveStats();
    syncHud();
  });

  function drawTable() {
    ctx.clearRect(0, 0, TABLE_W, TABLE_H);
    ctx.fillStyle = '#14532D';
    ctx.fillRect(0, 0, TABLE_W, TABLE_H);

    // Center diamond markers
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(TABLE_W * 0.24, 0);
    ctx.lineTo(TABLE_W * 0.24, TABLE_H);
    ctx.stroke();

    // Pockets
    for (const p of POCKETS) {
      ctx.fillStyle = '#090D12';
      ctx.beginPath();
      ctx.arc(p.x, p.y, POCKET_R * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cue aim guide
    const cue = state.balls.find((b) => b.id === 0);
    if (cue && !cue.pocketed && canHumanShoot()) {
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(cue.x, cue.y);
      ctx.lineTo(cue.x + Math.cos(aimAngle) * 180, cue.y + Math.sin(aimAngle) * 180);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Balls
    const lowest = getLowestBallId(state.balls);
    for (const b of state.balls) {
      if (b.pocketed) continue;
      ctx.fillStyle = getBallColor(b.id);
      ctx.beginPath();
      ctx.arc(b.x, b.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = b.id === lowest ? 3 : 1.5;
      ctx.strokeStyle = b.id === lowest ? '#FACC15' : '#0B0F14';
      ctx.stroke();

      if (b.id > 0) {
        ctx.fillStyle = b.id === 8 ? '#F8FAFC' : '#0B0F14';
        ctx.font = 'bold 11px Abadi, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(b.id), b.x, b.y + 0.5);
      }
    }
  }

  function frame(nowMs) {
    if (!lastMs) lastMs = nowMs;
    const dt = (nowMs - lastMs) / 1000;
    lastMs = nowMs;

    if (moving) {
      const step = stepPoolPhysics(state, dt);
      state = step.state;
      moving = step.moving;
      if (!moving) {
        state = resolveShotTurn(state);
        if (state.status === 'won' && !recordedRack) {
          recordedRack = true;
          stats.racks += 1;
          if (state.winner === 'a') stats.winsA += 1;
          else stats.winsB += 1;
          saveStats();
          sound.playWin();
          if (profiles) {
            profiles.recordResult(
              profiles.getActiveId(),
              'zed-pool',
              mode === 'ai' ? (state.winner === 'a' ? 'win' : 'loss') : 'win'
            );
          }
        } else {
          scheduleAiIfNeeded();
        }
        syncHud();
      }
    }

    drawTable();
    rafId = window.requestAnimationFrame(frame);
  }

  syncHud();
  rafId = window.requestAnimationFrame(frame);

  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    if (aiTimer) window.clearTimeout(aiTimer);
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
  };
}
