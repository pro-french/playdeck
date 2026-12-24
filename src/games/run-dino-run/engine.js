/**
 * Run Dino Run engine
 * Pure, testable endless runner physics & obstacle logic.
 */

export const GRAVITY = 2150;
export const JUMP_VELOCITY = -720;
export const GROUND_Y = 0;

export function createRunnerState(options = {}) {
  return {
    status: 'ready', // 'ready' | 'playing' | 'gameover'
    dinoY: GROUND_Y,
    dinoVy: 0,
    grounded: true,
    ducking: false,
    speed: options.baseSpeed || 390,
    distance: 0,
    score: 0,
    bestScore: options.bestScore || 0,
    obstacles: [],
    spawnTimer: 1.05,
    clouds: [
      { x: 160, y: 54, w: 68 },
      { x: 460, y: 82, w: 54 },
      { x: 740, y: 46, w: 76 },
    ],
  };
}

export function triggerJump(state) {
  if (state.status === 'ready') {
    return {
      ...state,
      status: 'playing',
      dinoVy: JUMP_VELOCITY,
      grounded: false,
      ducking: false,
    };
  }
  if (state.status !== 'playing' || !state.grounded) {
    return state;
  }
  return {
    ...state,
    dinoVy: JUMP_VELOCITY,
    grounded: false,
    ducking: false,
  };
}

export function setDucking(state, ducking) {
  if (state.status !== 'playing') return state;
  return {
    ...state,
    ducking: Boolean(ducking) && state.grounded,
  };
}

export function stepRunner(state, dt, rng = Math.random) {
  if (state.status !== 'playing') return state;
  const clampedDt = Math.min(0.05, Math.max(0, dt));

  const speed = Math.min(820, state.speed + clampedDt * 14);
  const distance = state.distance + speed * clampedDt;
  const score = Math.floor(distance / 18);

  // Dino vertical physics
  let dinoY = state.dinoY;
  let dinoVy = state.dinoVy;
  let grounded = state.grounded;

  if (!grounded || dinoVy < 0) {
    dinoVy += GRAVITY * clampedDt;
    dinoY += dinoVy * clampedDt;
    if (dinoY >= GROUND_Y) {
      dinoY = GROUND_Y;
      dinoVy = 0;
      grounded = true;
    }
  }

  // Move clouds
  const clouds = state.clouds.map((c) => {
    const nextX = c.x - speed * 0.16 * clampedDt;
    return nextX + c.w < -40 ? { ...c, x: 960 + Math.random() * 140 } : { ...c, x: nextX };
  });

  // Move & prune obstacles
  let obstacles = state.obstacles
    .map((obs) => ({ ...obs, x: obs.x - speed * clampedDt }))
    .filter((obs) => obs.x + obs.w > -80);

  // Spawn new obstacles
  let spawnTimer = state.spawnTimer - clampedDt;
  if (spawnTimer <= 0) {
    const roll = rng();
    const isBird = score > 25 && roll > 0.76;
    if (isBird) {
      const high = rng() > 0.5;
      obstacles.push({
        kind: 'bird',
        x: 920,
        y: high ? -68 : -38,
        w: 44,
        h: 26,
      });
    } else {
      const tall = roll > 0.45;
      obstacles.push({
        kind: 'cactus',
        x: 920,
        y: tall ? -56 : -40,
        w: tall ? 28 : 24,
        h: tall ? 56 : 40,
      });
    }
    const minGap = Math.max(0.68, 1.35 - speed / 1100);
    spawnTimer = minGap + rng() * 0.65;
  }

  // Collision box for dino (x = 96..136)
  const dinoLeft = 100;
  const dinoRight = 132;
  const dinoH = state.ducking && grounded ? 28 : 48;
  const dinoTop = dinoY - dinoH;
  const dinoBottom = dinoY;

  let status = state.status;
  for (const obs of obstacles) {
    const obsLeft = obs.x + 4;
    const obsRight = obs.x + obs.w - 4;
    const obsTop = obs.y + 4;
    const obsBottom = obs.y + obs.h;
    const overlapX = dinoRight > obsLeft && dinoLeft < obsRight;
    const overlapY = dinoBottom > obsTop && dinoTop < obsBottom;
    if (overlapX && overlapY) {
      status = 'gameover';
      break;
    }
  }

  const bestScore = Math.max(state.bestScore, score);
  if (status === 'gameover') {
    obstacles = state.obstacles;
  }

  return {
    ...state,
    status,
    dinoY,
    dinoVy,
    grounded,
    ducking: grounded ? state.ducking : false,
    speed,
    distance,
    score,
    bestScore,
    obstacles,
    spawnTimer,
    clouds,
  };
}
