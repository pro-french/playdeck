/**
 * Zed Pool engine (9-ball billiards)
 * Pure, testable physics, racking, lowest-ball rules, fouls, and AI shot selection.
 */

export const TABLE_W = 840;
export const TABLE_H = 420;
export const BALL_R = 13;
export const POCKET_R = 24;

export const POCKETS = [
  { x: 0, y: 0 },
  { x: TABLE_W / 2, y: 0 },
  { x: TABLE_W, y: 0 },
  { x: 0, y: TABLE_H },
  { x: TABLE_W / 2, y: TABLE_H },
  { x: TABLE_W, y: TABLE_H },
];

const BALL_COLORS = {
  0: '#F8FAFC', // cue
  1: '#EAB308',
  2: '#2563EB',
  3: '#DC2626',
  4: '#7C3AED',
  5: '#EA580C',
  6: '#16A34A',
  7: '#854D0E',
  8: '#111827',
  9: '#FACC15',
};

export function getBallColor(num) {
  return BALL_COLORS[num] || '#3B82F6';
}

export function createRack() {
  const balls = [];
  // Cue ball on head spot
  balls.push({ id: 0, x: TABLE_W * 0.24, y: TABLE_H / 2, vx: 0, vy: 0, pocketed: false });

  // Diamond 9-ball rack around foot spot (1 at front, 9 at center)
  const footX = TABLE_W * 0.68;
  const centerY = TABLE_H / 2;
  const dx = BALL_R * 1.82;
  const dy = BALL_R * 1.06;

  const diamond = [
    [0, 0, 1],
    [1, -1, 2],
    [1, 1, 3],
    [2, -2, 4],
    [2, 0, 9],
    [2, 2, 5],
    [3, -1, 6],
    [3, 1, 7],
    [4, 0, 8],
  ];

  for (const [col, row, id] of diamond) {
    balls.push({
      id,
      x: footX + col * dx,
      y: centerY + row * dy,
      vx: 0,
      vy: 0,
      pocketed: false,
    });
  }
  return balls;
}

export function getLowestBallId(balls) {
  const active = balls.filter((b) => b.id > 0 && !b.pocketed).map((b) => b.id);
  return active.length ? Math.min(...active) : null;
}

export function createPoolMatch() {
  return {
    balls: createRack(),
    turn: 'a', // 'a' | 'b'
    ballInHand: false,
    status: 'playing', // 'playing' | 'won'
    winner: null, // 'a' | 'b'
    reason: null,
    lastFoul: null,
    shot: {
      firstHitId: null,
      railHit: false,
      pocketedIds: [],
      scratched: false,
    },
  };
}

export function launchCueBall(state, angleRad, power) {
  const cue = state.balls.find((b) => b.id === 0);
  if (!cue) return state;
  const speed = Math.max(120, Math.min(1350, power));
  const balls = state.balls.map((b) =>
    b.id === 0
      ? {
          ...b,
          pocketed: false,
          vx: Math.cos(angleRad) * speed,
          vy: Math.sin(angleRad) * speed,
        }
      : { ...b, vx: 0, vy: 0 }
  );
  return {
    ...state,
    balls,
    ballInHand: false,
    lastFoul: null,
    shot: {
      firstHitId: null,
      railHit: false,
      pocketedIds: [],
      scratched: false,
    },
  };
}

export function stepPoolPhysics(state, dt) {
  const steps = 4;
  const subDt = Math.min(0.05, Math.max(0, dt)) / steps;
  const balls = state.balls.map((b) => ({ ...b }));
  const shot = {
    ...state.shot,
    pocketedIds: [...state.shot.pocketedIds],
  };

  let anyMoving = false;
  const damping = Math.pow(0.42, subDt);

  for (let s = 0; s < steps; s += 1) {
    for (const b of balls) {
      if (b.pocketed) continue;
      b.x += b.vx * subDt;
      b.y += b.vy * subDt;
      b.vx *= damping;
      b.vy *= damping;
      if (Math.hypot(b.vx, b.vy) < 5) {
        b.vx = 0;
        b.vy = 0;
      } else {
        anyMoving = true;
      }

      // Cushion bounces
      let hitRail = false;
      if (b.x - BALL_R < 0) {
        b.x = BALL_R;
        b.vx = Math.abs(b.vx) * 0.86;
        hitRail = true;
      } else if (b.x + BALL_R > TABLE_W) {
        b.x = TABLE_W - BALL_R;
        b.vx = -Math.abs(b.vx) * 0.86;
        hitRail = true;
      }
      if (b.y - BALL_R < 0) {
        b.y = BALL_R;
        b.vy = Math.abs(b.vy) * 0.86;
        hitRail = true;
      } else if (b.y + BALL_R > TABLE_H) {
        b.y = TABLE_H - BALL_R;
        b.vy = -Math.abs(b.vy) * 0.86;
        hitRail = true;
      }
      if (hitRail) shot.railHit = true;

      // Pocket check
      for (const p of POCKETS) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < POCKET_R) {
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          shot.pocketedIds.push(b.id);
          if (b.id === 0) shot.scratched = true;
          break;
        }
      }
    }

    // Ball-to-ball collisions
    for (let i = 0; i < balls.length; i += 1) {
      const a = balls[i];
      if (a.pocketed) continue;
      for (let j = i + 1; j < balls.length; j += 1) {
        const b = balls[j];
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = BALL_R * 2;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minDist - dist) / 2;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const impulse = -velAlongNormal * 0.94;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;

            if (a.id === 0 && shot.firstHitId === null) shot.firstHitId = b.id;
            else if (b.id === 0 && shot.firstHitId === null) shot.firstHitId = a.id;
          }
        }
      }
    }
  }

  return {
    state: { ...state, balls, shot },
    moving: anyMoving,
  };
}

export function resolveShotTurn(state) {
  const lowestBefore = getLowestBallId(state.balls.map((b) =>
    state.shot.pocketedIds.includes(b.id) ? { ...b, pocketed: true } : b
  ));
  const pocketedNine = state.shot.pocketedIds.includes(9);
  const scratched = state.shot.scratched;
  const hitLowestFirst =
    lowestBefore === null || state.shot.firstHitId === lowestBefore;
  const foul = scratched || !hitLowestFirst || (!state.shot.pocketedIds.length && !state.shot.railHit);

  const opponent = state.turn === 'a' ? 'b' : 'a';

  if (pocketedNine && !scratched) {
    return {
      ...state,
      status: 'won',
      winner: state.turn,
      reason: '9-ball pocketed',
      ballInHand: false,
      lastFoul: null,
    };
  }

  const balls = state.balls.map((b) =>
    b.id === 0 && b.pocketed
      ? { ...b, pocketed: false, x: TABLE_W * 0.24, y: TABLE_H / 2, vx: 0, vy: 0 }
      : b
  );

  if (foul) {
    const foulReason = scratched
      ? 'Scratch foul: ball in hand'
      : !hitLowestFirst
      ? 'Hit wrong ball first: ball in hand'
      : 'No rail contact: ball in hand';
    return {
      ...state,
      balls,
      turn: opponent,
      ballInHand: true,
      lastFoul: foulReason,
    };
  }

  const legalPocket = state.shot.pocketedIds.some((id) => id > 0);
  return {
    ...state,
    balls,
    turn: legalPocket ? state.turn : opponent,
    ballInHand: false,
    lastFoul: null,
  };
}

export function computeAiAim(state) {
  const cue = state.balls.find((b) => b.id === 0);
  const targetId = getLowestBallId(state.balls);
  const target = state.balls.find((b) => b.id === targetId);
  if (!cue || !target) return { angle: 0, power: 540 };
  const angle = Math.atan2(target.y - cue.y, target.x - cue.x);
  return { angle, power: 680 };
}
