import { buildTrack, findSegmentIndex, TOTAL_LAPS, wrapZ } from './tracks.js';

export const DIFFICULTY_LEVELS = [
  { id: 'beginner', label: 'Beginner', description: 'Relaxed rival pace', aiSpeedFactor: 0.72, aiSkill: 0.35 },
  { id: 'amateur', label: 'Amateur', description: 'Steady pack racing', aiSpeedFactor: 0.84, aiSkill: 0.55 },
  { id: 'professional', label: 'Professional', description: 'Fast lines and smart boosts', aiSpeedFactor: 0.94, aiSkill: 0.75 },
  { id: 'world-class', label: 'World-class', description: 'Relentless championship pace', aiSpeedFactor: 1.03, aiSkill: 0.92 },
];

export const POWER_UPS = [
  { id: 'turbo', label: 'Turbo', color: '#C63D2B' },
  { id: 'shield', label: 'Shield', color: '#1E4E8C' },
  { id: 'coconut', label: 'Coconut', color: '#8F5B1F' },
  { id: 'zap', label: 'Zap', color: '#D9A441' },
];

export const RACER_PRESETS = [
  { id: 'player', name: 'You', color: '#C63D2B', stripe: '#FBF9F4', isPlayer: true },
  { id: 'ai_1', name: 'Kai', color: '#1E4E8C', stripe: '#FFE69A', isPlayer: false },
  { id: 'ai_2', name: 'Mina', color: '#235D41', stripe: '#FBF9F4', isPlayer: false },
  { id: 'ai_3', name: 'Toby', color: '#D9822B', stripe: '#2A2622', isPlayer: false },
];

const MAX_SPEED = 11200; // world units per second
const TURBO_MAX_SPEED = 15200;
const ACCEL = 6800;
const BRAKE = 9200;
const DECEL = 3600;
const OFFROAD_MAX = 4600;
const OFFROAD_DECEL = 7800;
const STEER_RATE = 2.45;
const CENTRIFUGAL = 0.28;

export function getDifficultyMeta(levelId) {
  return DIFFICULTY_LEVELS.find((l) => l.id === levelId) || DIFFICULTY_LEVELS[1];
}

export function createRaceState({
  trackId = 'coral-cove',
  difficulty = 'amateur',
  playerName = 'You',
  totalLaps = TOTAL_LAPS,
} = {}) {
  const track = buildTrack(trackId);
  const diff = getDifficultyMeta(difficulty);

  const racers = RACER_PRESETS.map((preset, idx) => {
    const startLane = idx % 2 === 0 ? -0.35 : 0.35;
    const startZ = (4 - idx) * 260;
    return {
      id: preset.id,
      name: preset.isPlayer ? playerName : preset.name,
      color: preset.color,
      stripe: preset.stripe,
      isPlayer: preset.isPlayer,
      x: startLane,
      z: startZ,
      speed: 0,
      steer: 0,
      lap: 1,
      totalProgress: startZ,
      lapStartTime: 0,
      bestLapMs: null,
      finished: false,
      finishTimeMs: null,
      powerUp: null,
      turboTimer: 0,
      shieldTimer: 0,
      spinTimer: 0,
      zapTimer: 0,
      bumpCooldown: 0,
      aiTargetX: startLane,
      aiLaneTimer: 1 + idx * 0.5,
      aiBaseSpeed: MAX_SPEED * diff.aiSpeedFactor * (0.94 + idx * 0.025),
    };
  });

  return {
    track,
    difficulty: diff.id,
    totalLaps,
    status: 'countdown', // 'countdown' | 'racing' | 'finished'
    countdownTimer: 3.2,
    raceTimeMs: 0,
    racers,
    projectiles: [],
    events: [],
    standings: racers.map((r) => r.id),
  };
}

export function computeStandings(state) {
  return [...state.racers].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTimeMs || 0) - (b.finishTimeMs || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

export function getPlayerRacer(state) {
  return state.racers.find((r) => r.isPlayer) || state.racers[0];
}

export function getPlayerPosition(state) {
  const ordered = computeStandings(state);
  return ordered.findIndex((r) => r.isPlayer) + 1;
}

function pushEvent(state, type, payload = {}) {
  state.events.push({ type, ...payload });
}

export function activatePowerUp(state, racer, rng = Math.random) {
  if (!racer || !racer.powerUp || state.status !== 'racing') return false;
  const kind = racer.powerUp;
  racer.powerUp = null;

  if (kind === 'turbo') {
    racer.turboTimer = 2.6;
    racer.speed = Math.max(racer.speed + 2600, MAX_SPEED * 1.15);
    pushEvent(state, 'turbo', { racerId: racer.id });
    return true;
  }

  if (kind === 'shield') {
    racer.shieldTimer = 5.0;
    pushEvent(state, 'shield', { racerId: racer.id });
    return true;
  }

  if (kind === 'coconut') {
    state.projectiles.push({
      id: `proj_${Date.now()}_${Math.floor(rng() * 10000)}`,
      ownerId: racer.id,
      x: racer.x,
      z: wrapZ(racer.z + 280, state.track.trackLength),
      speed: Math.max(racer.speed + 6800, 15500),
      life: 3.2,
    });
    pushEvent(state, 'coconut', { racerId: racer.id });
    return true;
  }

  if (kind === 'zap') {
    for (const other of state.racers) {
      if (other.id === racer.id || other.finished) continue;
      if (other.shieldTimer > 0) {
        other.shieldTimer = 0;
        continue;
      }
      const dist = Math.abs(other.totalProgress - racer.totalProgress);
      if (dist < 14000) {
        other.zapTimer = 2.0;
        other.speed *= 0.62;
      }
    }
    pushEvent(state, 'zap', { racerId: racer.id });
    return true;
  }

  return false;
}

function advanceRacerProgress(state, racer, dz) {
  const prevZ = racer.z;
  const len = state.track.trackLength;
  const nextRaw = prevZ + dz;
  racer.totalProgress += dz;

  if (nextRaw >= len) {
    const lapTime = state.raceTimeMs - racer.lapStartTime;
    if (racer.lap >= 1 && state.raceTimeMs > 3000) {
      if (racer.bestLapMs === null || lapTime < racer.bestLapMs) {
        racer.bestLapMs = lapTime;
      }
    }
    racer.lapStartTime = state.raceTimeMs;
    racer.lap += 1;

    if (racer.lap > state.totalLaps && !racer.finished) {
      racer.finished = true;
      racer.finishTimeMs = state.raceTimeMs;
      racer.lap = state.totalLaps;
      if (racer.isPlayer) {
        pushEvent(state, 'finish', { position: getPlayerPosition(state) });
      }
    } else if (racer.isPlayer) {
      pushEvent(state, 'lap', { lap: racer.lap });
    }
  }

  racer.z = wrapZ(nextRaw, len);
}

function pickRandomPowerUp(rng) {
  const idx = Math.floor(rng() * POWER_UPS.length);
  return POWER_UPS[idx].id;
}

export function stepRace(state, dt, input = {}, rng = Math.random) {
  state.events = [];
  const safeDt = Math.min(Math.max(dt, 0), 0.05);

  if (state.status === 'countdown') {
    const prevInt = Math.ceil(state.countdownTimer);
    state.countdownTimer -= safeDt;
    const nextInt = Math.ceil(state.countdownTimer);
    if (nextInt < prevInt && nextInt >= 1) {
      pushEvent(state, 'countdown', { value: nextInt });
    }
    if (state.countdownTimer <= 0) {
      state.countdownTimer = 0;
      state.status = 'racing';
      pushEvent(state, 'go');
    }
    return state;
  }

  if (state.status === 'finished') {
    // Coast smoothly after finish
    for (const r of state.racers) {
      r.speed = Math.max(0, r.speed - DECEL * 0.6 * safeDt);
      advanceRacerProgress(state, r, r.speed * safeDt);
    }
    return state;
  }

  state.raceTimeMs += safeDt * 1000;
  const track = state.track;
  const diff = getDifficultyMeta(state.difficulty);
  const player = getPlayerRacer(state);

  // Respawn item crates
  for (const item of track.items) {
    if (item.cooldown > 0) item.cooldown = Math.max(0, item.cooldown - safeDt);
  }

  // Step each racer
  for (const r of state.racers) {
    if (r.turboTimer > 0) r.turboTimer = Math.max(0, r.turboTimer - safeDt);
    if (r.shieldTimer > 0) r.shieldTimer = Math.max(0, r.shieldTimer - safeDt);
    if (r.spinTimer > 0) r.spinTimer = Math.max(0, r.spinTimer - safeDt);
    if (r.zapTimer > 0) r.zapTimer = Math.max(0, r.zapTimer - safeDt);
    if (r.bumpCooldown > 0) r.bumpCooldown = Math.max(0, r.bumpCooldown - safeDt);

    const segIdx = findSegmentIndex(track, r.z);
    const seg = track.segments[segIdx];
    const speedRatio = Math.min(1, r.speed / MAX_SPEED);

    let accelInput = 0;
    let steerInput = 0;

    if (r.isPlayer && !r.finished) {
      if (input.accelerate) accelInput += 1;
      if (input.brake) accelInput -= 1;
      if (input.left) steerInput -= 1;
      if (input.right) steerInput += 1;
      if (input.useItem) {
        activatePowerUp(state, r, rng);
      }
    } else if (!r.finished) {
      // AI driving logic with gentle rubber-banding
      const gap = player.totalProgress - r.totalProgress;
      const rubber = Math.max(-0.1, Math.min(0.14, gap / 65000));
      const targetSpeed = r.aiBaseSpeed * (1 + rubber);
      accelInput = r.speed < targetSpeed ? 1 : -0.15;

      r.aiLaneTimer -= safeDt;
      if (r.aiLaneTimer <= 0) {
        r.aiLaneTimer = 1.4 + rng() * 1.8;
        r.aiTargetX = (rng() - 0.5) * 1.2;
      }

      // Steer gently to avoid hazards
      let dodgeX = r.aiTargetX;
      for (const h of track.hazards) {
        const dz = wrapZ(h.z - r.z, track.trackLength);
        if (dz > 0 && dz < 2200 && Math.abs(h.x - r.x) < 0.35) {
          dodgeX = h.x > 0 ? -0.55 : 0.55;
        }
      }
      const dx = dodgeX - r.x;
      steerInput = Math.max(-1, Math.min(1, dx * 2.2));

      // AI uses power-ups occasionally
      if (r.powerUp && rng() < diff.aiSkill * safeDt * 0.45) {
        activatePowerUp(state, r, rng);
      }
    }

    if (r.spinTimer > 0) {
      r.speed = Math.max(1200, r.speed - BRAKE * 0.65 * safeDt);
      r.steer = Math.sin(r.spinTimer * 18) * 0.9;
    } else {
      const cap =
        r.turboTimer > 0
          ? TURBO_MAX_SPEED
          : r.zapTimer > 0
          ? MAX_SPEED * 0.65
          : MAX_SPEED;

      if (accelInput > 0) {
        r.speed += (r.turboTimer > 0 ? ACCEL * 1.65 : ACCEL) * safeDt;
      } else if (accelInput < 0) {
        r.speed -= BRAKE * safeDt;
      } else {
        r.speed -= DECEL * safeDt;
      }

      if (r.turboTimer > 0) {
        r.speed = Math.max(r.speed, MAX_SPEED * 1.12);
      }

      // Off-road slowdown unless turbo or shielded
      const isOffRoad = Math.abs(r.x) > 1.04;
      if (isOffRoad && r.turboTimer <= 0 && r.shieldTimer <= 0 && r.speed > OFFROAD_MAX) {
        r.speed -= OFFROAD_DECEL * safeDt;
      }

      r.speed = Math.max(0, Math.min(cap, r.speed));
      r.steer = steerInput;
    }

    // Steering + centrifugal curve push
    const effectiveSteer = steerInput * STEER_RATE * (0.28 + 0.72 * speedRatio) * safeDt;
    const curvePush = seg.curve * speedRatio * CENTRIFUGAL * safeDt;
    r.x += effectiveSteer - curvePush;
    r.x = Math.max(-2.1, Math.min(2.1, r.x));

    // Boost pads
    if (seg.boostPadLane !== null && Math.abs(r.x - seg.boostPadLane) < 0.28) {
      if (r.turboTimer < 0.6) {
        r.turboTimer = 0.85;
        r.speed = Math.max(r.speed + 2200, MAX_SPEED * 1.15);
        if (r.isPlayer) pushEvent(state, 'boost', { racerId: r.id });
      }
    }

    // Power-up crates
    for (const item of track.items) {
      if (item.cooldown > 0) continue;
      const dz = Math.abs(r.z - item.z);
      if (dz < 220 && Math.abs(r.x - item.x) < 0.28) {
        item.cooldown = 6.0;
        if (!r.powerUp) {
          r.powerUp = pickRandomPowerUp(rng);
          if (r.isPlayer) pushEvent(state, 'pickup', { powerUp: r.powerUp });
        }
      }
    }

    // Hazards
    for (const h of track.hazards) {
      const dz = Math.abs(r.z - h.z);
      if (dz < 180 && Math.abs(r.x - h.x) < 0.22 && r.bumpCooldown <= 0) {
        r.bumpCooldown = 0.9;
        if (r.shieldTimer > 0) {
          r.shieldTimer = 0;
          if (r.isPlayer) pushEvent(state, 'shieldBreak');
        } else {
          r.spinTimer = 0.65;
          r.speed *= 0.52;
          if (r.isPlayer) pushEvent(state, 'hit', { hazard: h.type });
        }
      }
    }

    advanceRacerProgress(state, r, r.speed * safeDt);
  }

  // Racer-to-racer bump collisions
  for (let i = 0; i < state.racers.length; i += 1) {
    for (let j = i + 1; j < state.racers.length; j += 1) {
      const a = state.racers[i];
      const b = state.racers[j];
      const dz = Math.abs(a.z - b.z);
      const dx = a.x - b.x;
      if (dz < 210 && Math.abs(dx) < 0.24) {
        const push = dx >= 0 ? 0.08 : -0.08;
        a.x = Math.max(-2.0, Math.min(2.0, a.x + push));
        b.x = Math.max(-2.0, Math.min(2.0, b.x - push));
        if ((a.isPlayer || b.isPlayer) && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
          a.bumpCooldown = 0.35;
          b.bumpCooldown = 0.35;
          pushEvent(state, 'bump');
        }
      }
    }
  }

  // Update coconut projectiles
  const nextProjectiles = [];
  for (const p of state.projectiles) {
    p.life -= safeDt;
    if (p.life <= 0) continue;
    p.z = wrapZ(p.z + p.speed * safeDt, track.trackLength);
    let hit = false;
    for (const r of state.racers) {
      if (r.id === p.ownerId) continue;
      if (Math.abs(r.z - p.z) < 250 && Math.abs(r.x - p.x) < 0.32) {
        hit = true;
        if (r.shieldTimer > 0) {
          r.shieldTimer = 0;
        } else {
          r.spinTimer = 0.95;
          r.speed *= 0.45;
        }
        pushEvent(state, 'coconutHit', { targetId: r.id });
        break;
      }
    }
    if (!hit) nextProjectiles.push(p);
  }
  state.projectiles = nextProjectiles;

  // Check finish condition for the player
  state.standings = computeStandings(state).map((r) => r.id);
  if (player.finished) {
    state.status = 'finished';
  }

  return state;
}
