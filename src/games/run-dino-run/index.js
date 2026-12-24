import { createRunnerState, setDucking, stepRunner, triggerJump } from './engine.js';

const BEST_KEY = 'run-dino-run:best';

function drawDino(ctx, x, groundY, state, timeSec) {
  const ducking = state.ducking && state.grounded;
  const y = groundY + state.dinoY;
  const legPhase = Math.sin(timeSec * 18) > 0;

  ctx.save();
  ctx.fillStyle = '#235D41';
  ctx.strokeStyle = '#1B1917';
  ctx.lineWidth = 2;

  if (ducking) {
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 28, 48, 22, 8);
    ctx.fill();
    ctx.stroke();
    // Head
    ctx.beginPath();
    ctx.roundRect(x + 28, y - 30, 18, 16, 5);
    ctx.fill();
    ctx.stroke();
  } else {
    // Tail & torso
    ctx.beginPath();
    ctx.roundRect(x - 6, y - 42, 34, 28, 7);
    ctx.fill();
    ctx.stroke();
    // Neck & head
    ctx.beginPath();
    ctx.roundRect(x + 14, y - 58, 24, 22, 6);
    ctx.fill();
    ctx.stroke();
  }

  // Eye
  ctx.fillStyle = '#FBF9F4';
  ctx.fillRect(x + (ducking ? 38 : 29), y - (ducking ? 24 : 52), 4, 4);

  // Legs
  ctx.fillStyle = '#1B1917';
  if (!state.grounded) {
    ctx.fillRect(x + 4, y - 14, 7, 14);
    ctx.fillRect(x + 17, y - 14, 7, 14);
  } else {
    ctx.fillRect(x + 4, y - (legPhase ? 14 : 9), 7, legPhase ? 14 : 9);
    ctx.fillRect(x + 17, y - (legPhase ? 9 : 14), 7, legPhase ? 9 : 14);
  }

  ctx.restore();
}

export default function mountRunDinoRun(container, { storage, sound, profiles }) {
  const bestScore = Number(storage.get(BEST_KEY, 0)) || 0;
  let state = createRunnerState({ bestScore });
  let recordedRun = false;
  let rafId = null;
  let lastMs = 0;
  let startTime = performance.now();

  container.innerHTML = `
    <div class="dino-shell">
      <div class="dino-topbar">
        <div class="dino-heading">
          <a href="#/" class="back-link">&larr; Library</a>
          <h1>Run Dino Run</h1>
        </div>
        <span class="dino-mode-pill" id="dino-best-pill">Best ${bestScore}</span>
      </div>

      <div class="dino-stage-wrap">
        <canvas id="dino-canvas" class="dino-canvas" width="900" height="320" aria-label="Run Dino Run desert runner"></canvas>
        <div class="dino-hud">
          <span id="dino-score">Score 0</span>
          <span id="dino-speed">1.0x</span>
        </div>
        <div class="dino-overlay" id="dino-overlay">
          <h2 id="dino-overlay-title">Run Dino Run</h2>
          <p id="dino-overlay-sub">Click Dino or press Space / Up to jump. Down to duck.</p>
          <button type="button" class="btn btn-primary" id="dino-start-btn">Start run</button>
        </div>
      </div>

      <div class="dino-controls">
        <button type="button" class="btn btn-primary" id="dino-jump-btn">Jump (Space)</button>
        <button type="button" class="btn btn-secondary" id="dino-duck-btn">Duck (Down)</button>
        <button type="button" class="btn btn-secondary" id="dino-restart-btn">Restart (R)</button>
      </div>
    </div>
  `;

  const canvas = container.querySelector('#dino-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = container.querySelector('#dino-score');
  const speedEl = container.querySelector('#dino-speed');
  const bestPill = container.querySelector('#dino-best-pill');
  const overlayEl = container.querySelector('#dino-overlay');
  const overlayTitle = container.querySelector('#dino-overlay-title');
  const overlaySub = container.querySelector('#dino-overlay-sub');
  const startBtn = container.querySelector('#dino-start-btn');
  const jumpBtn = container.querySelector('#dino-jump-btn');
  const duckBtn = container.querySelector('#dino-duck-btn');
  const restartBtn = container.querySelector('#dino-restart-btn');

  function syncHud() {
    scoreEl.textContent = `Score ${state.score}`;
    speedEl.textContent = `${(state.speed / 390).toFixed(1)}x`;
    bestPill.textContent = `Best ${state.bestScore}`;

    if (state.status === 'playing') {
      overlayEl.classList.add('is-hidden');
    } else if (state.status === 'ready') {
      overlayEl.classList.remove('is-hidden');
      overlayTitle.textContent = 'Run Dino Run';
      overlaySub.textContent = 'Click Dino or press Space / Up to jump. Down to duck.';
      startBtn.textContent = 'Start run';
    } else {
      overlayEl.classList.remove('is-hidden');
      overlayTitle.textContent = 'Run over';
      overlaySub.textContent = `Score ${state.score} · Best ${state.bestScore}`;
      startBtn.textContent = 'Run again';
    }
  }

  function handleJump() {
    const prevStatus = state.status;
    const next = triggerJump(state);
    if (next !== state) {
      state = next;
      if (prevStatus === 'ready') recordedRun = false;
      sound.playTick();
      syncHud();
    }
  }

  function handleRestart() {
    state = createRunnerState({ bestScore: state.bestScore });
    recordedRun = false;
    sound.playTick();
    syncHud();
  }

  function drawScene(nowMs) {
    const w = canvas.width;
    const h = canvas.height;
    const groundY = h - 54;
    const timeSec = (nowMs - startTime) / 1000;

    // Warm desert sky & dunes
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, '#D9E8E5');
    sky.addColorStop(1, '#F3E4C8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, groundY);

    // Distant mesas
    ctx.fillStyle = '#C9B393';
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(110, groundY - 68);
    ctx.lineTo(240, groundY - 46);
    ctx.lineTo(410, groundY - 92);
    ctx.lineTo(590, groundY - 52);
    ctx.lineTo(760, groundY - 82);
    ctx.lineTo(w, groundY - 48);
    ctx.lineTo(w, groundY);
    ctx.closePath();
    ctx.fill();

    // Clouds
    ctx.fillStyle = 'rgba(251, 249, 244, 0.85)';
    for (const c of state.clouds) {
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, 18, 9);
      ctx.fill();
    }

    // Ground
    ctx.fillStyle = '#E0C699';
    ctx.fillRect(0, groundY, w, h - groundY);
    ctx.fillStyle = '#1B1917';
    ctx.fillRect(0, groundY, w, 3);

    // Obstacles
    for (const obs of state.obstacles) {
      if (obs.kind === 'bird') {
        const wing = Math.sin(timeSec * 14 + obs.x * 0.05) * 7;
        ctx.fillStyle = '#1E4E8C';
        ctx.beginPath();
        ctx.roundRect(obs.x, groundY + obs.y, obs.w, obs.h, 8);
        ctx.fill();
        ctx.strokeStyle = '#1B1917';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(obs.x + 8, groundY + obs.y + 8);
        ctx.lineTo(obs.x + 20, groundY + obs.y - 6 + wing);
        ctx.lineTo(obs.x + 32, groundY + obs.y + 8);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#235D41';
        ctx.strokeStyle = '#1B1917';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(obs.x, groundY + obs.y, obs.w, obs.h, 5);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Dino
    drawDino(ctx, 114, groundY, state, timeSec);
  }

  function frame(nowMs) {
    if (!lastMs) lastMs = nowMs;
    const dt = (nowMs - lastMs) / 1000;
    lastMs = nowMs;

    if (state.status === 'playing') {
      state = stepRunner(state, dt);
      if (state.bestScore > bestScore) {
        storage.set(BEST_KEY, state.bestScore);
      }
      if (state.status === 'gameover' && !recordedRun) {
        recordedRun = true;
        sound.playLose();
        if (profiles) {
          const outcome = state.score >= 25 ? 'win' : 'loss';
          profiles.recordResult(profiles.getActiveId(), 'word-search', outcome);
        }
      }
      syncHud();
    }

    drawScene(nowMs);
    rafId = window.requestAnimationFrame(frame);
  }

  const onCanvasClick = () => handleJump();
  const onKeyDown = (e) => {
    if (e.target.closest('input, textarea, select, dialog')) return;
    if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      e.preventDefault();
      handleJump();
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      e.preventDefault();
      state = setDucking(state, true);
    } else if (e.key === 'r' || e.key === 'R') {
      handleRestart();
    }
  };
  const onKeyUp = (e) => {
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      state = setDucking(state, false);
    }
  };

  canvas.addEventListener('click', onCanvasClick);
  startBtn.addEventListener('click', handleJump);
  jumpBtn.addEventListener('click', handleJump);
  restartBtn.addEventListener('click', handleRestart);
  duckBtn.addEventListener('pointerdown', () => {
    state = setDucking(state, true);
  });
  window.addEventListener('pointerup', () => {
    state = setDucking(state, false);
  });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  syncHud();
  rafId = window.requestAnimationFrame(frame);

  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    canvas.removeEventListener('click', onCanvasClick);
    startBtn.removeEventListener('click', handleJump);
    jumpBtn.removeEventListener('click', handleJump);
    restartBtn.removeEventListener('click', handleRestart);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  };
}
