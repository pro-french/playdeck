import {
  applyMove,
  getLegalMoves,
  getPieceColor,
  getVariantConfig,
  isKing,
} from './engine.js';

export const AI_LEVELS = [
  {
    id: 'beginner',
    label: 'Beginner',
    description: 'Relaxed, makes casual slips',
  },
  {
    id: 'amateur',
    label: 'Amateur',
    description: 'Spots jumps & simple traps',
  },
  {
    id: 'professional',
    label: 'Professional',
    description: 'Looks several moves ahead',
  },
  {
    id: 'world-class',
    label: 'World-class',
    description: 'Deep tactical alpha-beta',
  },
];

export function getLevelMeta(levelId) {
  return AI_LEVELS.find((l) => l.id === levelId) || AI_LEVELS[AI_LEVELS.length - 1];
}

const INF = 1_000_000;

/**
 * Heuristic evaluation from `perspective`'s point of view.
 */
function evaluate(state, perspective) {
  if (state.status === 'win') {
    return state.winner === perspective ? INF : -INF;
  }
  if (state.status === 'draw') {
    return 0;
  }

  const cfg = getVariantConfig(state.variant);
  const { board } = state;
  const size = cfg.size;
  const kingValue = cfg.flyingKings ? 360 : 300;
  const centerLow = size / 2 - 2;
  const centerHigh = size / 2 + 1;

  let score = 0;

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;

      const color = getPieceColor(piece);
      const king = isKing(piece);
      let val = 0;

      if (king) {
        val = kingValue;
        // Central kings control more diagonals
        if (r >= centerLow && r <= centerHigh && c >= centerLow && c <= centerHigh) {
          val += 18;
        }
      } else {
        val = 100;
        // Advancement toward promotion
        const advancement = color === 'r' ? size - 1 - r : r;
        val += advancement * (cfg.flyingKings ? 6 : 8);

        // Keep back row slightly protected early
        if ((color === 'r' && r === size - 1) || (color === 'b' && r === 0)) {
          val += 14;
        }

        // Edge safety bonus
        if (c === 0 || c === size - 1) {
          val += 7;
        }

        // Center control bonus
        if (r >= centerLow && r <= centerHigh && c >= centerLow && c <= centerHigh) {
          val += 12;
        }
      }

      score += color === perspective ? val : -val;
    }
  }

  return score;
}

/**
 * Simple move ordering so alpha-beta prunes aggressively.
 */
function orderMoves(moves) {
  return moves.slice().sort((a, b) => {
    const scoreA = a.captures.length * 100 + (a.promotes ? 60 : 0);
    const scoreB = b.captures.length * 100 + (b.promotes ? 60 : 0);
    return scoreB - scoreA;
  });
}

function negamax(state, depth, alpha, beta, perspective, deadline) {
  if (Date.now() > deadline) {
    return { score: evaluate(state, state.turn), timedOut: true };
  }

  if (state.status !== 'playing') {
    const winScore =
      state.status === 'draw' ? 0 : state.winner === state.turn ? INF + depth : -(INF + depth);
    return { score: winScore, timedOut: false };
  }

  if (depth === 0) {
    return { score: evaluate(state, state.turn), timedOut: false };
  }

  const moves = orderMoves(getLegalMoves(state));
  if (moves.length === 0) {
    return { score: -(INF + depth), timedOut: false };
  }

  let bestScore = -INF * 2;
  for (const move of moves) {
    const next = applyMove(state, move);
    const res = negamax(next, depth - 1, -beta, -alpha, perspective, deadline);
    if (res.timedOut) {
      return { score: bestScore > -INF ? bestScore : evaluate(state, state.turn), timedOut: true };
    }
    const score = -res.score;
    if (score > bestScore) bestScore = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }

  return { score: bestScore, timedOut: false };
}

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Selects the AI's move for the current state and difficulty level.
 */
export function chooseAiMove(state, level = 'world-class') {
  const moves = getLegalMoves(state);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0];

  const is10 = state.variant === '10x10';

  if (level === 'beginner') {
    const captures = moves.filter((m) => m.isCapture);
    if (captures.length > 0 && Math.random() < 0.65) {
      return pickRandom(captures);
    }
    return pickRandom(moves);
  }

  let maxDepth;
  let timeBudgetMs;
  let jitter = 0;

  if (level === 'amateur') {
    maxDepth = 2;
    timeBudgetMs = 200;
    jitter = 35;
  } else if (level === 'professional') {
    maxDepth = is10 ? 3 : 4;
    timeBudgetMs = 320;
    jitter = 10;
  } else {
    // world-class: iterative deepening with a responsive budget
    maxDepth = is10 ? 5 : 7;
    timeBudgetMs = 460;
    jitter = 0;
  }

  const ordered = orderMoves(moves);
  const deadline = Date.now() + timeBudgetMs;
  let bestMove = ordered[0];

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    let alpha = -INF * 2;
    const beta = INF * 2;
    let currentBest = ordered[0];
    let currentBestScore = -INF * 2;
    let aborted = false;

    const scored = [];

    for (const move of ordered) {
      if (Date.now() > deadline && depth > 1) {
        aborted = true;
        break;
      }
      const next = applyMove(state, move);
      const res = negamax(next, depth - 1, -beta, -alpha, state.turn, deadline);
      if (res.timedOut && depth > 1) {
        aborted = true;
        break;
      }
      const score = -res.score + (jitter ? (Math.random() * 2 - 1) * jitter : 0);
      scored.push({ move, score });

      if (score > currentBestScore) {
        currentBestScore = score;
        currentBest = move;
      }
      if (score > alpha) alpha = score;
    }

    if (!aborted && scored.length > 0) {
      // Pick randomly among exact ties for slight variety
      const topScore = currentBestScore;
      const ties = scored.filter((s) => Math.abs(s.score - topScore) < 0.001);
      bestMove = ties.length > 1 ? pickRandom(ties).move : currentBest;

      // Put best move first on next iteration
      ordered.sort((a, b) => (a === bestMove ? -1 : b === bestMove ? 1 : 0));

      // Early exit if forced win found
      if (topScore >= INF - 20) break;
    } else {
      break;
    }
  }

  return bestMove;
}
