import {
  evaluateBoard,
  findImmediateWin,
  getAvailableMoves,
  getOpponent,
} from './engine.js';

export const AI_LEVELS = Object.freeze([
  {
    id: 'beginner',
    label: 'Beginner',
    rank: 1,
    color: '#34D399',
    softBg: 'rgba(52, 211, 153, 0.14)',
    description: 'Relaxed & forgiving',
    delayMs: 260,
  },
  {
    id: 'amateur',
    label: 'Amateur',
    rank: 2,
    color: '#FBBF24',
    softBg: 'rgba(251, 191, 36, 0.14)',
    description: 'Spots basic threats',
    delayMs: 320,
  },
  {
    id: 'professional',
    label: 'Professional',
    rank: 3,
    color: '#FB923C',
    softBg: 'rgba(251, 146, 60, 0.14)',
    description: 'Strong tactical play',
    delayMs: 380,
  },
  {
    id: 'world-class',
    label: 'World-class',
    rank: 4,
    color: '#FF6B6B',
    softBg: 'rgba(255, 107, 107, 0.14)',
    description: 'Unbeatable minimax',
    delayMs: 420,
  },
]);

export function getLevelMeta(levelId) {
  return AI_LEVELS.find((lvl) => lvl.id === levelId) || AI_LEVELS[0];
}

function pickRandom(items, rng = Math.random) {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Minimax with alpha-beta pruning.
 * Prefers fastest win (+10 - depth) and slowest loss (depth - 10).
 */
function minimax(board, depth, isMaximizing, aiPlayer, alpha, beta) {
  const result = evaluateBoard(board);
  if (result.status === 'win') {
    return result.winner === aiPlayer ? 10 - depth : depth - 10;
  }
  if (result.status === 'draw') {
    return 0;
  }

  const moves = getAvailableMoves(board);
  const currentPlayer = isMaximizing ? aiPlayer : getOpponent(aiPlayer);

  if (isMaximizing) {
    let bestScore = -Infinity;
    for (const move of moves) {
      board[move] = currentPlayer;
      const score = minimax(board, depth + 1, false, aiPlayer, alpha, beta);
      board[move] = null;
      if (score > bestScore) bestScore = score;
      if (score > alpha) alpha = score;
      if (beta <= alpha) break;
    }
    return bestScore;
  } else {
    let bestScore = Infinity;
    for (const move of moves) {
      board[move] = currentPlayer;
      const score = minimax(board, depth + 1, true, aiPlayer, alpha, beta);
      board[move] = null;
      if (score < bestScore) bestScore = score;
      if (score < beta) beta = score;
      if (beta <= alpha) break;
    }
    return bestScore;
  }
}

/**
 * Returns all optimal moves according to exact minimax.
 */
function getOptimalMoves(board, aiPlayer) {
  const workBoard = board.slice();
  const moves = getAvailableMoves(workBoard);

  // Fast opening optimization: on completely empty board all corners and center draw
  // under optimal play; pick a corner or center for natural variety.
  if (moves.length === 9) {
    return [0, 2, 4, 6, 8];
  }

  let bestScore = -Infinity;
  let bestMoves = [];

  for (const move of moves) {
    workBoard[move] = aiPlayer;
    const score = minimax(workBoard, 0, false, aiPlayer, -Infinity, Infinity);
    workBoard[move] = null;

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [move];
    } else if (score === bestScore) {
      bestMoves.push(move);
    }
  }

  return bestMoves;
}

function chooseHeuristicMove(board, moves, rng) {
  if (moves.includes(4) && rng() < 0.7) return 4;
  const corners = moves.filter((m) => m === 0 || m === 2 || m === 6 || m === 8);
  if (corners.length > 0 && rng() < 0.75) return pickRandom(corners, rng);
  return pickRandom(moves, rng);
}

/**
 * Picks the AI's next cell index (0-8) for the given difficulty tier.
 * Never mutates `board`.
 *
 * @param {Array<'X'|'O'|null>} board
 * @param {'X'|'O'} aiPlayer
 * @param {'beginner'|'amateur'|'professional'|'world-class'} level
 * @param {() => number} [rng]
 * @returns {number}
 */
export function chooseAiMove(board, aiPlayer, level = 'amateur', rng = Math.random) {
  const moves = getAvailableMoves(board);
  if (moves.length === 0) {
    throw new Error('No legal moves available');
  }
  if (moves.length === 1) {
    return moves[0];
  }

  const humanPlayer = getOpponent(aiPlayer);

  switch (level) {
    case 'beginner': {
      // Mostly random; spots an obvious win only occasionally.
      const winMove = findImmediateWin(board, aiPlayer);
      if (winMove !== null && rng() < 0.15) return winMove;
      return pickRandom(moves, rng);
    }

    case 'amateur': {
      // Often wins when handed a chance and blocks most direct threats,
      // but misses forks and deeper traps.
      const winMove = findImmediateWin(board, aiPlayer);
      if (winMove !== null && rng() < 0.75) return winMove;

      const blockMove = findImmediateWin(board, humanPlayer);
      if (blockMove !== null && rng() < 0.65) return blockMove;

      if (moves.includes(4) && rng() < 0.45) return 4;
      return pickRandom(moves, rng);
    }

    case 'professional': {
      // Always grabs wins and blocks immediate threats.
      // Plays exact optimal minimax most of the time, with a small chance of a
      // reasonable heuristic move so strong players can out-maneuver it.
      const winMove = findImmediateWin(board, aiPlayer);
      if (winMove !== null) return winMove;

      const blockMove = findImmediateWin(board, humanPlayer);
      if (blockMove !== null) return blockMove;

      if (rng() < 0.8) {
        return pickRandom(getOptimalMoves(board, aiPlayer), rng);
      }
      return chooseHeuristicMove(board, moves, rng);
    }

    case 'world-class': {
      // Mathematically unbeatable exact minimax with random tie-breaking.
      return pickRandom(getOptimalMoves(board, aiPlayer), rng);
    }

    default:
      return pickRandom(getOptimalMoves(board, aiPlayer), rng);
  }
}
