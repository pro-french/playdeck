import {
  computeStandings,
  createRaceState,
  DIFFICULTY_LEVELS,
  getDifficultyMeta,
  getPlayerPosition,
  getPlayerRacer,
  POWER_UPS,
  stepRace,
} from './engine.js';
import { createBuggy3DRenderer } from './gl3d.js';
import {
  findSegmentIndex,
  projectPoint,
  ROAD_WIDTH,
  SEGMENT_LENGTH,
  TOTAL_LAPS,
  TRACKS,
  getTrackById,
} from './tracks.js';

const PREFS_KEY = 'buggy-dash:prefs';
const RECORDS_KEY = 'buggy-dash:records';
const DRAW_DISTANCE = 150;
const CAMERA_HEIGHT = 1050;
const CAMERA_DEPTH = 1 / Math.tan((100 / 2) * (Math.PI / 180));
const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;

const DEFAULT_PREFS = {
  trackId: 'coral-cove',
  difficulty: 'amateur',
};

function formatTime(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '--:--.--';
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((totalSec - Math.floor(totalSec)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

function powerUpMeta(id) {
  return POWER_UPS.find((p) => p.id === id) || null;
}

function playRaceSfx(sound, event) {
  if (!sound) return;
  const tone = typeof sound._tone === 'function' ? (opts) => sound._tone(opts) : null;
  if (event.type === 'countdown') {
    if (tone) tone({ freq: 440, duration: 0.12, type: 'triangle', gain: 0.08 });
    else sound.playTick();
  } else if (event.type === 'go') {
    if (tone) tone({ freq: 880, duration: 0.22, type: 'triangle', gain: 0.09 });
    else sound.playWin();
  } else if (event.type === 'pickup') {
    if (tone) {
      tone({ freq: 587, duration: 0.07, type: 'sine', gain: 0.07 });
      tone({ freq: 880, duration: 0.12, type: 'triangle', gain: 0.08, delay: 0.06 });
    } else sound.playTick();
  } else if (event.type === 'boost' || event.type === 'turbo') {
    if (tone) tone({ freq: 220, endFreq: 660, duration: 0.22, type: 'sawtooth', gain: 0.05 });
  } else if (event.type === 'coconut') {
    if (tone) tone({ freq: 380, endFreq: 190, duration: 0.1, type: 'triangle', gain: 0.08 });
  } else if (event.type === 'zap') {
    if (tone) tone({ freq: 720, endFreq: 180, duration: 0.2, type: 'sawtooth', gain: 0.055 });
  } else if (event.type === 'hit' || event.type === 'bump') {
    if (tone) tone({ freq: 140, endFreq: 70, duration: 0.12, type: 'square', gain: 0.055 });
  } else if (event.type === 'lap') {
    if (tone) {
      tone({ freq: 523, duration: 0.09, type: 'triangle', gain: 0.08 });
      tone({ freq: 659, duration: 0.12, type: 'triangle', gain: 0.08, delay: 0.08 });
    }
  } else if (event.type === 'finish') {
    if (event.position === 1) sound.playWin();
    else sound.playDraw();
  }
}

export default function mountBuggyDash(container, { storage, sound, profiles, navigateHome }) {
  let prefs = { ...DEFAULT_PREFS, ...(storage.get(PREFS_KEY, {}) || {}) };
  if (!TRACKS.some((t) => t.id === prefs.trackId)) prefs.trackId = DEFAULT_PREFS.trackId;
  if (!DIFFICULTY_LEVELS.some((d) => d.id === prefs.difficulty)) {
    prefs.difficulty = DEFAULT_PREFS.difficulty;
  }

  let records = storage.get(RECORDS_KEY, {}) || {};
  let stats = storage.get('buggy-dash:stats', { races: 0, wins: 0, podiums: 0 }) || {
    races: 0,
    wins: 0,
    podiums: 0,
  };

  let state = createRaceState({
    trackId: prefs.trackId,
    difficulty: prefs.difficulty,
    playerName: profiles ? profiles.getActive().name : 'You',
    totalLaps: TOTAL_LAPS,
  });

  let outcomeRecorded = false;
  let rafId = null;
  let lastFrameMs = 0;
  let skyOffset = 0;
  let particles = [];
  let screenShake = 0;

  const input = {
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    useItem: false,
  };

  container.innerHTML = `
    <div class="bd-shell">
      <div class="bd-topbar">
        <div class="bd-heading">
          <a href="#/" class="back-link">&larr; Library</a>
          <h1>Buggy Dash</h1>
        </div>
        <span class="bd-mode-note" id="bd-mode-note">Coral Cove, Amateur AI</span>
      </div>

      <div class="bd-layout">
        <section class="bd-arena" aria-label="Race track">
          <div class="bd-stage" id="bd-stage">
            <canvas class="bd-canvas" id="bd-canvas" width="960" height="600" aria-label="Buggy Dash race view"></canvas>

            <div class="bd-hud" aria-hidden="true">
              <div class="bd-hud-top">
                <div class="bd-hud-cluster">
                  <span class="bd-hud-pos" id="bd-hud-pos">4th</span>
                  <span class="bd-hud-sep"></span>
                  <span id="bd-hud-lap">Lap 1/${TOTAL_LAPS}</span>
                </div>
                <div class="bd-hud-cluster">
                  <span id="bd-hud-time">00:00.00</span>
                </div>
              </div>

              <div class="bd-hud-bottom">
                <div class="bd-item-slot" id="bd-item-slot">
                  <span class="bd-item-swatch" id="bd-item-swatch"></span>
                  <span id="bd-item-label">No item</span>
                </div>
                <div class="bd-speed" id="bd-hud-speed">0 km/h</div>
              </div>
            </div>

            <div class="bd-countdown" id="bd-countdown" aria-live="assertive">3</div>

            <div class="bd-finish is-hidden" id="bd-finish" role="dialog" aria-labelledby="bd-finish-title">
              <div class="bd-finish-card">
                <h2 class="bd-finish-title" id="bd-finish-title">Finished!</h2>
                <p class="bd-finish-meta" id="bd-finish-meta"></p>
                <ol class="bd-standings" id="bd-standings"></ol>
                <div class="bd-actions">
                  <button type="button" class="btn btn-primary" id="bd-finish-retry">Race again</button>
                  <button type="button" class="btn btn-secondary" id="bd-finish-next">Next track</button>
                </div>
              </div>
            </div>
          </div>

          <div class="bd-touch" aria-label="Touch driving controls">
            <div class="bd-touch-group">
              <button type="button" class="bd-touch-btn" data-touch="left" aria-label="Steer left">&larr;</button>
              <button type="button" class="bd-touch-btn" data-touch="right" aria-label="Steer right">&rarr;</button>
            </div>
            <div class="bd-touch-group">
              <button type="button" class="bd-touch-btn is-item" data-touch="useItem" aria-label="Use power-up">Item</button>
              <button type="button" class="bd-touch-btn" data-touch="brake" aria-label="Brake">Brake</button>
              <button type="button" class="bd-touch-btn" data-touch="accelerate" aria-label="Gas">Gas</button>
            </div>
          </div>

          <div class="bd-actions">
            <button type="button" class="btn btn-primary" id="bd-restart-btn">Restart race</button>
            <button type="button" class="btn btn-secondary" id="bd-use-item-btn">Use item (Space)</button>
          </div>
          <p class="bd-kbd-hint">
            Drive with <code>W A S D</code> or arrow keys, <code>Space</code> for power-ups, <code>R</code> to restart.
          </p>
        </section>

        <aside class="bd-sidebar" aria-label="Track settings and records">
          <section class="bd-section" aria-labelledby="bd-track-heading">
            <div class="section-header">
              <h2 class="section-title" id="bd-track-heading">Track</h2>
            </div>
            <div class="difficulty-list" role="group" aria-label="Select track">
              ${TRACKS.map(
                (t) => `
                <button type="button" class="diff-btn" data-track="${t.id}" aria-pressed="${t.id === prefs.trackId}">
                  <span class="diff-name">${t.name}</span>
                  <span class="diff-desc">${t.description}</span>
                </button>
              `
              ).join('')}
            </div>
          </section>

          <section class="bd-section" aria-labelledby="bd-diff-heading">
            <div class="section-header">
              <h2 class="section-title" id="bd-diff-heading">Difficulty</h2>
            </div>
            <div class="difficulty-list" role="group" aria-label="Select AI difficulty">
              ${DIFFICULTY_LEVELS.map(
                (lvl) => `
                <button type="button" class="diff-btn" data-level="${lvl.id}" aria-pressed="${lvl.id === prefs.difficulty}">
                  <span class="diff-name">${lvl.label}</span>
                  <span class="diff-desc">${lvl.description}</span>
                </button>
              `
              ).join('')}
            </div>
          </section>

          <section class="bd-section" aria-labelledby="bd-record-heading">
            <div class="section-header">
              <h2 class="section-title" id="bd-record-heading">Record</h2>
              <button type="button" class="link-btn" id="bd-reset-btn">Reset</button>
            </div>
            <div class="bd-stat-list">
              <div class="bd-stat-item">
                <span class="bd-stat-label">Races</span>
                <span class="bd-stat-value" id="bd-stat-races">0</span>
              </div>
              <div class="bd-stat-item">
                <span class="bd-stat-label">Wins</span>
                <span class="bd-stat-value" id="bd-stat-wins">0</span>
              </div>
              <div class="bd-stat-item">
                <span class="bd-stat-label">Podiums</span>
                <span class="bd-stat-value" id="bd-stat-podiums">0</span>
              </div>
            </div>
            <p class="bd-best-time" id="bd-best-time">Best time: --:--.--</p>
          </section>

          <section class="bd-section" aria-labelledby="bd-items-heading">
            <div class="section-header">
              <h2 class="section-title" id="bd-items-heading">Power-ups</h2>
            </div>
            <div class="bd-powerup-legend">
              <div class="bd-legend-row"><span class="bd-legend-dot" style="background:#C63D2B;"></span><span>Turbo: burst of speed off-road</span></div>
              <div class="bd-legend-row"><span class="bd-legend-dot" style="background:#1E4E8C;"></span><span>Shield: block one hit or crab</span></div>
              <div class="bd-legend-row"><span class="bd-legend-dot" style="background:#8F5B1F;"></span><span>Coconut: spin out rival ahead</span></div>
              <div class="bd-legend-row"><span class="bd-legend-dot" style="background:#D9A441;"></span><span>Zap: slow nearby rivals</span></div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  `;

  const stageEl = container.querySelector('#bd-stage');
  const canvas = container.querySelector('#bd-canvas');
  let renderer3d = null;
  let ctx = null;
  try {
    renderer3d = createBuggy3DRenderer(canvas);
  } catch {
    ctx = canvas.getContext('2d');
  }
  const modeNoteEl = container.querySelector('#bd-mode-note');
  const hudPosEl = container.querySelector('#bd-hud-pos');
  const hudLapEl = container.querySelector('#bd-hud-lap');
  const hudTimeEl = container.querySelector('#bd-hud-time');
  const hudSpeedEl = container.querySelector('#bd-hud-speed');
  const itemSlotEl = container.querySelector('#bd-item-slot');
  const itemSwatchEl = container.querySelector('#bd-item-swatch');
  const itemLabelEl = container.querySelector('#bd-item-label');
  const countdownEl = container.querySelector('#bd-countdown');
  const finishEl = container.querySelector('#bd-finish');
  const finishTitleEl = container.querySelector('#bd-finish-title');
  const finishMetaEl = container.querySelector('#bd-finish-meta');
  const standingsEl = container.querySelector('#bd-standings');
  const restartBtn = container.querySelector('#bd-restart-btn');
  const useItemBtn = container.querySelector('#bd-use-item-btn');
  const finishRetryBtn = container.querySelector('#bd-finish-retry');
  const finishNextBtn = container.querySelector('#bd-finish-next');
  const resetBtn = container.querySelector('#bd-reset-btn');
  const statRacesEl = container.querySelector('#bd-stat-races');
  const statWinsEl = container.querySelector('#bd-stat-wins');
  const statPodiumsEl = container.querySelector('#bd-stat-podiums');
  const bestTimeEl = container.querySelector('#bd-best-time');
  const trackBtns = Array.from(container.querySelectorAll('[data-track]'));
  const levelBtns = Array.from(container.querySelectorAll('[data-level]'));
  const touchBtns = Array.from(container.querySelectorAll('[data-touch]'));

  function resizeCanvas() {
    const rect = stageEl.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.round(rect.width * dpr));
    const h = Math.max(200, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function updateSidebarUI() {
    const trackDef = getTrackById(prefs.trackId);
    const diffDef = getDifficultyMeta(prefs.difficulty);
    modeNoteEl.textContent = `${trackDef.name}, ${diffDef.label} AI`;

    trackBtns.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.track === prefs.trackId))
    );
    levelBtns.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.level === prefs.difficulty))
    );

    statRacesEl.textContent = String(stats.races || 0);
    statWinsEl.textContent = String(stats.wins || 0);
    statPodiumsEl.textContent = String(stats.podiums || 0);
    const best = records[prefs.trackId];
    bestTimeEl.textContent = `Best time: ${formatTime(best)}`;
  }

  function restartRace() {
    state = createRaceState({
      trackId: prefs.trackId,
      difficulty: prefs.difficulty,
      playerName: profiles ? profiles.getActive().name : 'You',
      totalLaps: TOTAL_LAPS,
    });
    outcomeRecorded = false;
    particles = [];
    screenShake = 0;
    input.useItem = false;
    finishEl.classList.add('is-hidden');
    countdownEl.classList.remove('is-hidden');
    updateSidebarUI();
  }

  function recordFinish() {
    if (outcomeRecorded) return;
    outcomeRecorded = true;
    const player = getPlayerRacer(state);
    const pos = getPlayerPosition(state);
    stats.races = (stats.races || 0) + 1;
    if (pos === 1) stats.wins = (stats.wins || 0) + 1;
    if (pos <= 3) stats.podiums = (stats.podiums || 0) + 1;
    storage.set('buggy-dash:stats', stats);

    const prevBest = records[prefs.trackId];
    if (player.finishTimeMs && (!prevBest || player.finishTimeMs < prevBest)) {
      records[prefs.trackId] = player.finishTimeMs;
      storage.set(RECORDS_KEY, records);
    }

    if (profiles) {
      profiles.recordResult(profiles.getActiveId(), 'buggy-dash', pos === 1 ? 'win' : 'loss');
    }

    updateSidebarUI();

    const ordered = computeStandings(state);
    finishTitleEl.textContent = pos === 1 ? 'First place!' : `${ordinal(pos)} place`;
    finishMetaEl.textContent = `Time ${formatTime(player.finishTimeMs)}  Best lap ${formatTime(player.bestLapMs)}`;
    standingsEl.innerHTML = ordered
      .map((r, i) => {
        const right = r.finished ? formatTime(r.finishTimeMs) : `Lap ${r.lap}`;
        return `
          <li class="bd-standing-row${r.isPlayer ? ' is-player' : ''}">
            <span class="bd-standing-left">
              <span>${ordinal(i + 1)}</span>
              <span class="bd-standing-swatch" style="background:${r.color};"></span>
              <span>${r.name}</span>
            </span>
            <span>${right}</span>
          </li>
        `;
      })
      .join('');
    finishEl.classList.remove('is-hidden');
  }

  function updateHud() {
    const player = getPlayerRacer(state);
    const pos = getPlayerPosition(state);
    hudPosEl.textContent = ordinal(pos);
    hudLapEl.textContent = `Lap ${Math.min(player.lap, state.totalLaps)}/${state.totalLaps}`;
    hudTimeEl.textContent = formatTime(state.raceTimeMs);
    hudSpeedEl.textContent = `${Math.round(player.speed / 85)} km/h`;

    const meta = powerUpMeta(player.powerUp);
    if (meta) {
      itemSlotEl.classList.add('has-item');
      itemSwatchEl.style.background = meta.color;
      itemLabelEl.textContent = meta.label;
      useItemBtn.disabled = false;
    } else {
      itemSlotEl.classList.remove('has-item');
      itemSwatchEl.style.background = 'rgba(251, 249, 244, 0.22)';
      itemLabelEl.textContent = 'No item';
      useItemBtn.disabled = true;
    }

    if (state.status === 'countdown') {
      const c = Math.ceil(state.countdownTimer);
      countdownEl.textContent = c >= 1 ? String(c) : 'GO!';
      countdownEl.classList.remove('is-hidden');
    } else {
      countdownEl.classList.add('is-hidden');
    }

    if (state.status === 'finished') {
      recordFinish();
    }
  }

  // Drawing primitives
  function drawPolygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  function drawSkyAndHorizon(w, h, pal, baseSeg) {
    skyOffset += baseSeg.curve * 0.12;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.56);
    skyGrad.addColorStop(0, pal.skyTop);
    skyGrad.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h * 0.62);

    // Sun
    const sunX = w * 0.72 - ((skyOffset * 4) % (w * 0.35));
    const sunY = h * 0.19;
    const sunR = Math.min(w, h) * 0.085;
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Soft clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    for (let i = 0; i < 4; i += 1) {
      const cx = (((i * 290 - skyOffset * 2.5) % (w + 200)) + (w + 200)) % (w + 200) - 100;
      const cy = h * (0.12 + (i % 2) * 0.07);
      const cw = w * 0.11;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, cw * 0.28, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - cw * 0.4, cy + 4, cw * 0.6, cw * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant ocean band
    ctx.fillStyle = pal.ocean;
    ctx.fillRect(0, h * 0.46, w, h * 0.14);

    // Far & near silhouette hills
    ctx.fillStyle = pal.mountainFar;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.52);
    for (let x = 0; x <= w; x += w / 10) {
      const wave = Math.sin((x + skyOffset * 3) * 0.008) * h * 0.06;
      ctx.lineTo(x, h * 0.42 - Math.abs(wave));
    }
    ctx.lineTo(w, h * 0.56);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = pal.mountain;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.54);
    for (let x = 0; x <= w; x += w / 8) {
      const peak = Math.cos((x + skyOffset * 6) * 0.011) * h * 0.055;
      ctx.lineTo(x, h * 0.47 - Math.abs(peak));
    }
    ctx.lineTo(w, h * 0.58);
    ctx.closePath();
    ctx.fill();
  }

  function drawRoadSprite(type, x, y, scale, w) {
    const unit = Math.max(2, scale * w * 0.00048 * 180);
    if (type === 'palm') {
      const trunkH = unit * 1.9;
      ctx.fillStyle = '#7A5438';
      ctx.beginPath();
      ctx.moveTo(x - unit * 0.12, y);
      ctx.lineTo(x + unit * 0.12, y);
      ctx.lineTo(x + unit * 0.05, y - trunkH);
      ctx.lineTo(x - unit * 0.09, y - trunkH);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#235D41';
      for (let i = 0; i < 5; i += 1) {
        const ang = -Math.PI + (i / 4) * Math.PI + (i - 2) * 0.15;
        ctx.beginPath();
        ctx.ellipse(
          x + Math.cos(ang) * unit * 0.55,
          y - trunkH + Math.sin(ang) * unit * 0.25,
          unit * 0.62,
          unit * 0.16,
          ang * 0.4,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    } else if (type === 'umbrella') {
      ctx.fillStyle = '#7A5438';
      ctx.fillRect(x - unit * 0.05, y - unit * 1.1, unit * 0.1, unit * 1.1);
      ctx.fillStyle = '#C63D2B';
      ctx.beginPath();
      ctx.arc(x, y - unit * 1.05, unit * 0.68, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FBF9F4';
      ctx.beginPath();
      ctx.moveTo(x, y - unit * 1.73);
      ctx.lineTo(x - unit * 0.22, y - unit * 1.05);
      ctx.lineTo(x + unit * 0.22, y - unit * 1.05);
      ctx.closePath();
      ctx.fill();
    } else if (type === 'tiki') {
      ctx.fillStyle = '#5B3A29';
      ctx.fillRect(x - unit * 0.25, y - unit * 1.35, unit * 0.5, unit * 1.35);
      ctx.fillStyle = '#E07A5F';
      ctx.fillRect(x - unit * 0.16, y - unit * 1.12, unit * 0.1, unit * 0.1);
      ctx.fillRect(x + unit * 0.06, y - unit * 1.12, unit * 0.1, unit * 0.1);
      ctx.fillStyle = '#FFE69A';
      ctx.beginPath();
      ctx.arc(x, y - unit * 1.48, unit * 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'rock' || type === 'barrel') {
      ctx.fillStyle = type === 'rock' ? '#4F4944' : '#8F5B1F';
      ctx.beginPath();
      ctx.roundRect(x - unit * 0.34, y - unit * 0.6, unit * 0.68, unit * 0.6, unit * 0.12);
      ctx.fill();
      ctx.fillStyle = type === 'rock' ? '#6D655E' : '#C6924A';
      ctx.fillRect(x - unit * 0.24, y - unit * 0.45, unit * 0.48, unit * 0.12);
    } else if (type === 'crab') {
      ctx.fillStyle = '#C63D2B';
      ctx.beginPath();
      ctx.ellipse(x, y - unit * 0.22, unit * 0.34, unit * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7E1F13';
      ctx.lineWidth = Math.max(1.5, unit * 0.07);
      ctx.beginPath();
      ctx.moveTo(x - unit * 0.26, y - unit * 0.28);
      ctx.lineTo(x - unit * 0.48, y - unit * 0.48);
      ctx.moveTo(x + unit * 0.26, y - unit * 0.28);
      ctx.lineTo(x + unit * 0.48, y - unit * 0.48);
      ctx.stroke();
    } else if (type === 'sign') {
      ctx.fillStyle = '#5B3A29';
      ctx.fillRect(x - unit * 0.06, y - unit * 1.3, unit * 0.12, unit * 1.3);
      ctx.fillStyle = '#F2CC8F';
      ctx.fillRect(x - unit * 0.38, y - unit * 1.25, unit * 0.76, unit * 0.42);
      ctx.fillStyle = '#2A2622';
      ctx.fillRect(x - unit * 0.26, y - unit * 1.08, unit * 0.52, unit * 0.1);
    } else if (type === 'crate') {
      const bob = Math.sin(performance.now() * 0.005 + x) * unit * 0.1;
      const cy = y - unit * 0.38 + bob;
      ctx.fillStyle = '#FFE69A';
      ctx.strokeStyle = '#8F5B1F';
      ctx.lineWidth = Math.max(1.5, unit * 0.08);
      ctx.beginPath();
      ctx.roundRect(x - unit * 0.32, cy - unit * 0.32, unit * 0.64, unit * 0.64, unit * 0.09);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#C63D2B';
      ctx.font = `700 ${Math.max(8, Math.round(unit * 0.42))}px Abadi, 'Abadi MT', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', x, cy + 1);
    } else if (type === 'coconut') {
      ctx.fillStyle = '#5B3A29';
      ctx.beginPath();
      ctx.arc(x, y - unit * 0.24, unit * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8F5B1F';
      ctx.beginPath();
      ctx.arc(x - unit * 0.06, y - unit * 0.3, unit * 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'arch') {
      const span = unit * 2.55;
      const postH = unit * 1.85;
      ctx.fillStyle = '#2A2622';
      ctx.fillRect(x - span, y - postH, unit * 0.16, postH);
      ctx.fillRect(x + span - unit * 0.16, y - postH, unit * 0.16, postH);
      // Checkered banner
      const cols = 12;
      const cellW = (span * 2) / cols;
      const bannerH = unit * 0.36;
      for (let i = 0; i < cols; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#1B1917' : '#FBF9F4';
        ctx.fillRect(x - span + i * cellW, y - postH, cellW, bannerH * 0.5);
        ctx.fillStyle = i % 2 === 1 ? '#1B1917' : '#FBF9F4';
        ctx.fillRect(x - span + i * cellW, y - postH + bannerH * 0.5, cellW, bannerH * 0.5);
      }
    }
  }

  function drawBuggy(racer, x, y, size, isPlayer) {
    const bw = size;
    const bh = size * 0.58;
    const tilt = racer.steer * (isPlayer ? 0.11 : 0.07);
    const bounce = Math.sin(performance.now() * 0.025 + (isPlayer ? 0 : 2)) * (racer.speed > 500 ? size * 0.015 : 0);

    ctx.save();
    ctx.translate(x, y - bh * 0.36 + bounce);
    ctx.rotate(tilt);

    // Shadow
    ctx.fillStyle = 'rgba(27, 25, 23, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, bh * 0.42, bw * 0.54, bh * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Big beach wheels
    ctx.fillStyle = '#1B1917';
    ctx.beginPath();
    ctx.roundRect(-bw * 0.56, -bh * 0.02, bw * 0.24, bh * 0.46, bw * 0.06);
    ctx.roundRect(bw * 0.32, -bh * 0.02, bw * 0.24, bh * 0.46, bw * 0.06);
    ctx.fill();

    // Rear bumper & twin exhausts
    ctx.fillStyle = '#3E3A38';
    ctx.fillRect(-bw * 0.34, bh * 0.22, bw * 0.68, bh * 0.12);

    // Turbo flames
    if (racer.turboTimer > 0) {
      const f = bh * (0.28 + Math.random() * 0.22);
      ctx.fillStyle = '#FFE69A';
      ctx.beginPath();
      ctx.moveTo(-bw * 0.22, bh * 0.28);
      ctx.lineTo(-bw * 0.14, bh * 0.28 + f);
      ctx.lineTo(-bw * 0.06, bh * 0.28);
      ctx.moveTo(bw * 0.06, bh * 0.28);
      ctx.lineTo(bw * 0.14, bh * 0.28 + f);
      ctx.lineTo(bw * 0.22, bh * 0.28);
      ctx.fill();
    }

    // Buggy body chassis
    ctx.fillStyle = racer.color;
    ctx.beginPath();
    ctx.moveTo(-bw * 0.42, bh * 0.24);
    ctx.lineTo(-bw * 0.32, -bh * 0.36);
    ctx.lineTo(bw * 0.32, -bh * 0.36);
    ctx.lineTo(bw * 0.42, bh * 0.24);
    ctx.closePath();
    ctx.fill();

    // Racing stripe
    ctx.fillStyle = racer.stripe;
    ctx.fillRect(-bw * 0.09, -bh * 0.36, bw * 0.18, bh * 0.6);

    // Roll-bar & driver helmet
    ctx.strokeStyle = '#2A2622';
    ctx.lineWidth = Math.max(2, bw * 0.045);
    ctx.beginPath();
    ctx.moveTo(-bw * 0.24, -bh * 0.32);
    ctx.lineTo(-bw * 0.16, -bh * 0.72);
    ctx.lineTo(bw * 0.16, -bh * 0.72);
    ctx.lineTo(bw * 0.24, -bh * 0.32);
    ctx.stroke();

    ctx.fillStyle = '#FBF9F4';
    ctx.beginPath();
    ctx.arc(0, -bh * 0.5, bw * 0.13, 0, Math.PI * 2);
    ctx.fill();

    // Tail lights
    ctx.fillStyle = '#FF5A45';
    ctx.fillRect(-bw * 0.36, bh * 0.06, bw * 0.12, bh * 0.09);
    ctx.fillRect(bw * 0.24, bh * 0.06, bw * 0.12, bh * 0.09);

    // Shield bubble
    if (racer.shieldTimer > 0) {
      ctx.strokeStyle = 'rgba(104, 195, 255, 0.9)';
      ctx.fillStyle = 'rgba(104, 195, 255, 0.18)';
      ctx.lineWidth = Math.max(2, bw * 0.04);
      ctx.beginPath();
      ctx.ellipse(0, -bh * 0.12, bw * 0.64, bh * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  function renderFrame() {
    const w = canvas.width;
    const h = canvas.height;
    const track = state.track;
    const pal = track.palette;
    const player = getPlayerRacer(state);
    const baseIdx = findSegmentIndex(track, player.z);
    const baseSeg = track.segments[baseIdx];
    const basePercent = (player.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerY =
      baseSeg.p1.world.y + (baseSeg.p2.world.y - baseSeg.p1.world.y) * basePercent;

    ctx.save();
    if (screenShake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * screenShake,
        (Math.random() - 0.5) * screenShake
      );
      screenShake = Math.max(0, screenShake - 0.6);
    }

    drawSkyAndHorizon(w, h, pal, baseSeg);

    let maxy = h;
    let x = 0;
    let dx = -(baseSeg.curve * basePercent);

    // Draw road segments front-to-back with clipping
    const projected = [];
    for (let n = 0; n < DRAW_DISTANCE; n += 1) {
      const idx = (baseIdx + n) % track.segments.length;
      const seg = track.segments[idx];
      const looped = idx < baseIdx;
      const camZ = player.z - (looped ? track.trackLength : 0);

      projectPoint(seg.p1, player.x * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, camZ, CAMERA_DEPTH, w, h, ROAD_WIDTH);
      projectPoint(seg.p2, player.x * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, camZ, CAMERA_DEPTH, w, h, ROAD_WIDTH);

      x += dx;
      dx += seg.curve;

      if (seg.p1.camera.z <= CAMERA_DEPTH || seg.p2.screen.y >= maxy) continue;

      const s1 = seg.p1.screen;
      const s2 = seg.p2.screen;
      const isAlt = seg.colorIndex === 1;

      // Beach/shoulder ground
      ctx.fillStyle = isAlt ? pal.shoulderDark : pal.shoulderLight;
      ctx.fillRect(0, s2.y, w, s1.y - s2.y);

      // Rumble strips
      const r1 = s1.w * 0.14;
      const r2 = s2.w * 0.14;
      const rumbleColor = isAlt ? pal.rumbleDark : pal.rumbleLight;
      drawPolygon(s1.x - s1.w - r1, s1.y, s1.x - s1.w, s1.y, s2.x - s2.w, s2.y, s2.x - s2.w - r2, s2.y, rumbleColor);
      drawPolygon(s1.x + s1.w + r1, s1.y, s1.x + s1.w, s1.y, s2.x + s2.w, s2.y, s2.x + s2.w + r2, s2.y, rumbleColor);

      // Road surface
      const roadColor = idx <= 1 ? '#2A2622' : isAlt ? pal.roadDark : pal.roadLight;
      drawPolygon(s1.x - s1.w, s1.y, s1.x + s1.w, s1.y, s2.x + s2.w, s2.y, s2.x - s2.w, s2.y, roadColor);

      // Lane dashes
      if (isAlt && idx > 1) {
        const l1 = s1.w * 0.032;
        const l2 = s2.w * 0.032;
        drawPolygon(s1.x - l1, s1.y, s1.x + l1, s1.y, s2.x + l2, s2.y, s2.x - l2, s2.y, pal.stripe);
      }

      // Glowing boost pad
      if (seg.boostPadLane !== null) {
        const bx1 = s1.x + seg.boostPadLane * s1.w;
        const bx2 = s2.x + seg.boostPadLane * s2.w;
        const bw1 = s1.w * 0.2;
        const bw2 = s2.w * 0.2;
        drawPolygon(bx1 - bw1, s1.y, bx1 + bw1, s1.y, bx2 + bw2, s2.y, bx2 - bw2, s2.y, '#FFE69A');
      }

      projected.push({ seg, idx });
      maxy = s2.y;
    }

    // Collect sprites, crates, hazards, projectiles, rivals by segment index
    const drawBuckets = new Map();
    const addToBucket = (idx, item) => {
      if (!drawBuckets.has(idx)) drawBuckets.set(idx, []);
      drawBuckets.get(idx).push(item);
    };

    for (const item of track.items) {
      if (item.cooldown > 0) continue;
      addToBucket(findSegmentIndex(track, item.z), { kind: 'sprite', type: 'crate', offset: item.x });
    }
    for (const h of track.hazards) {
      addToBucket(findSegmentIndex(track, h.z), { kind: 'sprite', type: h.type, offset: h.x });
    }
    for (const p of state.projectiles) {
      addToBucket(findSegmentIndex(track, p.z), { kind: 'sprite', type: 'coconut', offset: p.x });
    }
    for (const r of state.racers) {
      if (r.isPlayer) continue;
      addToBucket(findSegmentIndex(track, r.z), { kind: 'racer', racer: r });
    }

    // Painter's algorithm back-to-front
    for (let i = projected.length - 1; i >= 0; i -= 1) {
      const { seg, idx } = projected[i];
      const sc = seg.p1.screen.scale;
      const sy = seg.p1.screen.y;
      const sx = seg.p1.screen.x;
      const sw = seg.p1.screen.w;

      for (const sp of seg.sprites) {
        drawRoadSprite(sp.type, sx + sp.offset * sw, sy, sc * (sp.scale || 1), w);
      }

      const bucket = drawBuckets.get(idx);
      if (bucket) {
        for (const obj of bucket) {
          if (obj.kind === 'sprite') {
            drawRoadSprite(obj.type, sx + obj.offset * sw, sy, sc, w);
          } else {
            const size = Math.max(14, sc * w * 0.24);
            drawBuggy(obj.racer, sx + obj.racer.x * sw, sy, size, false);
          }
        }
      }
    }

    // Sand / turbo particles behind player
    if (player.speed > 1800 && (Math.abs(player.x) > 1.0 || player.turboTimer > 0)) {
      particles.push({
        x: w / 2 + (Math.random() - 0.5) * w * 0.08,
        y: h * 0.87,
        vx: (Math.random() - 0.5) * 2.8,
        vy: 1.5 + Math.random() * 2.5,
        life: 0.35,
        color: player.turboTimer > 0 ? '#FFE69A' : pal.shoulderDark,
      });
    }
    particles = particles.filter((pt) => {
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.life -= 0.025;
      if (pt.life <= 0) return false;
      ctx.globalAlpha = pt.life;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return true;
    });

    // Draw player buggy anchored in foreground
    drawBuggy(player, w / 2, h * 0.87, Math.min(w, h) * 0.26, true);
    ctx.restore();
  }

  function loop(nowMs) {
    if (!lastFrameMs) lastFrameMs = nowMs;
    const dt = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;

    stepRace(state, dt, input);
    input.useItem = false;

    for (const ev of state.events) {
      playRaceSfx(sound, ev);
      if (ev.type === 'hit' || ev.type === 'bump') screenShake = 6;
    }

    updateHud();
    if (renderer3d) {
      renderer3d.render(state, nowMs / 1000, screenShake);
      if (screenShake > 0) screenShake = Math.max(0, screenShake - 0.6);
    } else if (ctx) {
      renderFrame();
    }
    rafId = window.requestAnimationFrame(loop);
  }

  // Keyboard handling
  const keyMap = {
    ArrowUp: 'accelerate',
    KeyW: 'accelerate',
    ArrowDown: 'brake',
    KeyS: 'brake',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
  };

  const onKeyDown = (e) => {
    if (e.target.closest('input, textarea, dialog')) return;
    if (keyMap[e.code]) {
      e.preventDefault();
      input[keyMap[e.code]] = true;
    } else if (e.code === 'Space') {
      e.preventDefault();
      input.useItem = true;
    } else if (e.key === 'r' || e.key === 'R') {
      sound.playTick();
      restartRace();
    } else if (e.key === 'Escape') {
      navigateHome();
    }
  };

  const onKeyUp = (e) => {
    if (keyMap[e.code]) {
      input[keyMap[e.code]] = false;
    }
  };

  // Touch buttons
  const onTouchBind = (btn) => {
    const action = btn.dataset.touch;
    const down = (e) => {
      e.preventDefault();
      btn.classList.add('is-pressed');
      if (action === 'useItem') input.useItem = true;
      else input[action] = true;
    };
    const up = (e) => {
      e.preventDefault();
      btn.classList.remove('is-pressed');
      if (action !== 'useItem') input[action] = false;
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    return () => {
      btn.removeEventListener('pointerdown', down);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      btn.removeEventListener('pointerleave', up);
    };
  };

  const onTrackClick = (e) => {
    const next = e.currentTarget.dataset.track;
    if (next === prefs.trackId) return;
    sound.playTick();
    prefs.trackId = next;
    storage.set(PREFS_KEY, prefs);
    restartRace();
  };

  const onLevelClick = (e) => {
    const next = e.currentTarget.dataset.level;
    if (next === prefs.difficulty) return;
    sound.playTick();
    prefs.difficulty = next;
    storage.set(PREFS_KEY, prefs);
    restartRace();
  };

  const onRestart = () => {
    sound.playTick();
    restartRace();
  };

  const onNextTrack = () => {
    sound.playTick();
    const idx = TRACKS.findIndex((t) => t.id === prefs.trackId);
    prefs.trackId = TRACKS[(idx + 1) % TRACKS.length].id;
    storage.set(PREFS_KEY, prefs);
    restartRace();
  };

  const onUseItemBtn = () => {
    input.useItem = true;
  };

  const onResetRecords = () => {
    sound.playTick();
    stats = { races: 0, wins: 0, podiums: 0 };
    records = {};
    storage.set('buggy-dash:stats', stats);
    storage.set(RECORDS_KEY, records);
    updateSidebarUI();
  };

  const touchCleanups = touchBtns.map(onTouchBind);
  trackBtns.forEach((b) => b.addEventListener('click', onTrackClick));
  levelBtns.forEach((b) => b.addEventListener('click', onLevelClick));
  restartBtn.addEventListener('click', onRestart);
  useItemBtn.addEventListener('click', onUseItemBtn);
  finishRetryBtn.addEventListener('click', onRestart);
  finishNextBtn.addEventListener('click', onNextTrack);
  resetBtn.addEventListener('click', onResetRecords);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', resizeCanvas);

  updateSidebarUI();
  resizeCanvas();
  rafId = window.requestAnimationFrame(loop);

  return () => {
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    touchCleanups.forEach((fn) => fn());
    trackBtns.forEach((b) => b.removeEventListener('click', onTrackClick));
    levelBtns.forEach((b) => b.removeEventListener('click', onLevelClick));
    restartBtn.removeEventListener('click', onRestart);
    useItemBtn.removeEventListener('click', onUseItemBtn);
    finishRetryBtn.removeEventListener('click', onRestart);
    finishNextBtn.removeEventListener('click', onNextTrack);
    resetBtn.removeEventListener('click', onResetRecords);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', resizeCanvas);
  };
}
