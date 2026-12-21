/**
 * Pure X and O (Tic-Tac-Toe) game rules engine.
 * Board indices:
 *   0 | 1 | 2
 *   3 | 4 | 5
 *   6 | 7 | 8
 */

export const WIN_LINES = Object.freeze([
  [0, 1, 2], // top row
  [3, 4, 5], // middle row
  [6, 7, 8], // bottom row
  [0, 3, 6], // left col
  [1, 4, 7], // middle col
  [2, 5, 8], // right col
  [0, 4, 8], // main diag
  [2, 4, 6], // anti diag
]);

export function createEmptyBoard() {
  return Array(9).fill(null);
}

export function getOpponent(player) {
  return player === 'X' ? 'O' : 'X';
}

export function getAvailableMoves(board) {
  const moves = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] === null) moves.push(i);
  }
  return moves;
}

/**
 * Evaluates a board state.
 * @returns {{ status: 'playing' | 'win' | 'draw', winner: 'X' | 'O' | null, line: number[] | null }}
 */
export function evaluateBoard(board) {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    const mark = board[a];
    if (mark && mark === board[b] && mark === board[c]) {
      return { status: 'win', winner: mark, line };
    }
  }

  if (board.every((cell) => cell !== null)) {
    return { status: 'draw', winner: null, line: null };
  }

  return { status: 'playing', winner: null, line: null };
}

/**
 * Returns a new board with the move applied, without mutating the original.
 */
export function applyMove(board, index, player) {
  if (index < 0 || index > 8 || board[index] !== null) {
    throw new Error(`Invalid move at cell ${index}`);
  }
  const next = board.slice();
  next[index] = player;
  return next;
}

/**
 * Finds an immediate winning index for `player`, or null if none exists.
 */
export function findImmediateWin(board, player) {
  for (const [a, b, c] of WIN_LINES) {
    const cells = [board[a], board[b], board[c]];
    const playerCount = cells.filter((v) => v === player).length;
    const emptyCount = cells.filter((v) => v === null).length;
    if (playerCount === 2 && emptyCount === 1) {
      if (board[a] === null) return a;
      if (board[b] === null) return b;
      return c;
    }
  }
  return null;
}
