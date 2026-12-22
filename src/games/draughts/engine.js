/**
 * Draughts (Checkers) Pure Game Engine
 * --------------------------------------------------------------------------
 * Supports:
 *   - '8x8'   English / American Draughts (men capture forward only, 1-step kings)
 *   - '10x10' International Draughts (men capture forward & back, flying kings,
 *             longest-chain majority capture when forcedCapture is ON)
 *
 * Piece encoding:
 *   null  = empty square
 *   'r'   = Red man   (moves up, row decreasing; plays first)
 *   'R'   = Red king
 *   'b'   = Blue man  (moves down, row increasing)
 *   'B'   = Blue king
 */

export const VARIANTS = {
  '8x8': {
    id: '8x8',
    label: '8×8 Classic',
    shortLabel: '8×8',
    size: 8,
    rowsPerSide: 3,
    backwardCapture: false,
    flyingKings: true,
    majorityCapture: false,
    promoteStopsChain: true,
  },
  '10x10': {
    id: '10x10',
    label: '10×10 International',
    shortLabel: '10×10',
    size: 10,
    rowsPerSide: 4,
    backwardCapture: true,
    flyingKings: true,
    majorityCapture: true,
    promoteStopsChain: false,
  },
};

export const VARIANT_LIST = [VARIANTS['8x8'], VARIANTS['10x10']];

const ALL_DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const FORWARD_DIRS = {
  r: [
    [-1, -1],
    [-1, 1],
  ],
  b: [
    [1, -1],
    [1, 1],
  ],
};

export function getVariantConfig(variant) {
  return VARIANTS[variant] || VARIANTS['8x8'];
}

export function getPieceColor(piece) {
  if (!piece) return null;
  return piece === 'r' || piece === 'R' ? 'r' : 'b';
}

export function isKing(piece) {
  return piece === 'R' || piece === 'B';
}

export function getOpponent(color) {
  return color === 'r' ? 'b' : 'r';
}

export function isDarkSquare(r, c) {
  return (r + c) % 2 === 1;
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function createInitialBoard(variant = '8x8') {
  const cfg = getVariantConfig(variant);
  const { size, rowsPerSide } = cfg;
  const board = Array.from({ length: size }, () => Array(size).fill(null));

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!isDarkSquare(r, c)) continue;
      if (r < rowsPerSide) {
        board[r][c] = 'b';
      } else if (r >= size - rowsPerSide) {
        board[r][c] = 'r';
      }
    }
  }
  return board;
}

export function createInitialState(options = {}) {
  const variant = options.variant === '10x10' ? '10x10' : '8x8';
  const forcedCapture = options.forcedCapture !== undefined ? Boolean(options.forcedCapture) : true;
  return {
    variant,
    forcedCapture,
    board: createInitialBoard(variant),
    turn: 'r', // Red always starts
    halfMoveClock: 0, // Moves without capture or man-move (draw at 40)
    status: 'playing', // 'playing' | 'win' | 'draw'
    winner: null, // 'r' | 'b' | null
    winReason: null, // 'captured-all' | 'blocked' | 'stagnation' | null
  };
}

function inBounds(r, c, size) {
  return r >= 0 && r < size && c >= 0 && c < size;
}

function shouldPromote(color, r, size) {
  return (color === 'r' && r === 0) || (color === 'b' && r === size - 1);
}

function keyOf(r, c) {
  return `${r},${c}`;
}

/**
 * Generates all capture sequences starting from (r, c) for the given piece.
 */
function findCaptureChains(board, r, c, piece, cfg) {
  const color = getPieceColor(piece);
  const king = isKing(piece);
  const { size, backwardCapture, flyingKings, promoteStopsChain } = cfg;
  const results = [];

  function dfs(currR, currC, currPiece, steps, captures, jumpedSet) {
    const currKing = isKing(currPiece);
    const dirs = currKing || backwardCapture ? ALL_DIRS : FORWARD_DIRS[color];
    let foundContinuation = false;

    for (const [dr, dc] of dirs) {
      if (currKing && flyingKings) {
        // Flying king: scan along diagonal for first occupied square
        let nr = currR + dr;
        let nc = currC + dc;
        let enemy = null;

        while (inBounds(nr, nc, size)) {
          const cell = board[nr][nc];
          if (cell === null) {
            nr += dr;
            nc += dc;
            continue;
          }
          const cellColor = getPieceColor(cell);
          if (cellColor === color || jumpedSet.has(keyOf(nr, nc))) {
            // Blocked by friendly piece or an already-jumped piece in this chain
            break;
          }
          enemy = [nr, nc];
          nr += dr;
          nc += dc;
          break;
        }

        if (!enemy) continue;

        // Can land on any empty square beyond the captured piece
        while (inBounds(nr, nc, size) && board[nr][nc] === null) {
          foundContinuation = true;
          const nextJumped = new Set(jumpedSet);
          nextJumped.add(keyOf(enemy[0], enemy[1]));

          dfs(
            nr,
            nc,
            currPiece,
            [...steps, [nr, nc]],
            [...captures, enemy],
            nextJumped
          );

          nr += dr;
          nc += dc;
        }
      } else {
        // Standard 1-step jump (English men/kings, International men)
        const midR = currR + dr;
        const midC = currC + dc;
        const landR = currR + dr * 2;
        const landC = currC + dc * 2;

        if (!inBounds(landR, landC, size)) continue;
        const midPiece = board[midR][midC];
        if (!midPiece || getPieceColor(midPiece) === color) continue;
        if (jumpedSet.has(keyOf(midR, midC))) continue;
        if (board[landR][landC] !== null) continue;

        foundContinuation = true;
        const nextJumped = new Set(jumpedSet);
        nextJumped.add(keyOf(midR, midC));

        const promotesHere = !currKing && shouldPromote(color, landR, size);
        const nextPiece = promotesHere && promoteStopsChain ? color.toUpperCase() : currPiece;

        if (promotesHere && promoteStopsChain) {
          // English draughts: promotion immediately ends the turn
          results.push({
            from: [r, c],
            to: [landR, landC],
            steps: [...steps, [landR, landC]],
            captures: [...captures, [midR, midC]],
            isCapture: true,
            promotes: true,
          });
        } else {
          dfs(
            landR,
            landC,
            nextPiece,
            [...steps, [landR, landC]],
            [...captures, [midR, midC]],
            nextJumped
          );
        }
      }
    }

    if (!foundContinuation && captures.length > 0) {
      const endPos = steps[steps.length - 1];
      const promotes = !king && shouldPromote(color, endPos[0], size);
      results.push({
        from: [r, c],
        to: endPos,
        steps,
        captures,
        isCapture: true,
        promotes,
      });
    }
  }

  // Temporarily clear starting square so flying kings / loops can cross their origin
  const orig = board[r][c];
  board[r][c] = null;
  dfs(r, c, piece, [], [], new Set());
  board[r][c] = orig;

  return results;
}

/**
 * Generates non-capture quiet moves for a piece at (r, c).
 */
function findQuietMoves(board, r, c, piece, cfg) {
  const color = getPieceColor(piece);
  const king = isKing(piece);
  const { size, flyingKings } = cfg;
  const dirs = king ? ALL_DIRS : FORWARD_DIRS[color];
  const moves = [];

  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;

    while (inBounds(nr, nc, size) && board[nr][nc] === null) {
      moves.push({
        from: [r, c],
        to: [nr, nc],
        steps: [[nr, nc]],
        captures: [],
        isCapture: false,
        promotes: !king && shouldPromote(color, nr, size),
      });

      if (!(king && flyingKings)) break;
      nr += dr;
      nc += dc;
    }
  }

  return moves;
}

/**
 * Returns all legal moves for the current player in `state`.
 */
export function getLegalMoves(state) {
  if (state.status !== 'playing') return [];

  const cfg = getVariantConfig(state.variant);
  const { board, turn, forcedCapture } = state;
  const size = cfg.size;

  const captures = [];
  const quiets = [];

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const piece = board[r][c];
      if (!piece || getPieceColor(piece) !== turn) continue;

      const pieceCaps = findCaptureChains(board, r, c, piece, cfg);
      if (pieceCaps.length > 0) {
        captures.push(...pieceCaps);
      }

      if (!forcedCapture || captures.length === 0) {
        quiets.push(...findQuietMoves(board, r, c, piece, cfg));
      }
    }
  }

  if (forcedCapture && captures.length > 0) {
    if (cfg.majorityCapture) {
      const maxLen = captures.reduce((m, mv) => Math.max(m, mv.captures.length), 0);
      return captures.filter((mv) => mv.captures.length === maxLen);
    }
    return captures;
  }

  return [...captures, ...quiets];
}

/**
 * Returns coordinates of pieces that are forced to capture (empty if none or forcedCapture is off).
 */
export function getForcedPieceKeys(state) {
  if (!state.forcedCapture || state.status !== 'playing') return new Set();
  const moves = getLegalMoves(state);
  const forced = new Set();
  if (moves.length > 0 && moves[0].isCapture) {
    for (const mv of moves) {
      forced.add(keyOf(mv.from[0], mv.from[1]));
    }
  }
  return forced;
}

export function countPieces(board) {
  let rMen = 0;
  let rKings = 0;
  let bMen = 0;
  let bKings = 0;

  for (let r = 0; r < board.length; r += 1) {
    for (let c = 0; c < board[r].length; c += 1) {
      const p = board[r][c];
      if (p === 'r') rMen += 1;
      else if (p === 'R') rKings += 1;
      else if (p === 'b') bMen += 1;
      else if (p === 'B') bKings += 1;
    }
  }

  return {
    r: rMen + rKings,
    b: bMen + bKings,
    rMen,
    rKings,
    bMen,
    bKings,
  };
}

/**
 * Applies a legal move immutably and returns the next game state.
 */
export function applyMove(state, move) {
  const nextBoard = cloneBoard(state.board);
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = nextBoard[fr][fc];
  const color = getPieceColor(piece);
  const wasKing = isKing(piece);

  nextBoard[fr][fc] = null;
  for (const [cr, cc] of move.captures) {
    nextBoard[cr][cc] = null;
  }

  const finalPiece = move.promotes ? color.toUpperCase() : piece;
  nextBoard[tr][tc] = finalPiece;

  const nextTurn = getOpponent(color);
  const resetClock = move.isCapture || !wasKing;
  const nextClock = resetClock ? 0 : state.halfMoveClock + 1;

  const nextState = {
    variant: state.variant,
    forcedCapture: state.forcedCapture,
    board: nextBoard,
    turn: nextTurn,
    halfMoveClock: nextClock,
    status: 'playing',
    winner: null,
    winReason: null,
  };

  const counts = countPieces(nextBoard);
  if (counts[nextTurn] === 0) {
    nextState.status = 'win';
    nextState.winner = color;
    nextState.winReason = 'captured-all';
    return nextState;
  }

  const nextMoves = getLegalMoves(nextState);
  if (nextMoves.length === 0) {
    nextState.status = 'draw';
    nextState.winner = null;
    nextState.winReason = 'blocked';
    return nextState;
  }

  if (nextClock >= 40) {
    nextState.status = 'draw';
    nextState.winner = null;
    nextState.winReason = 'stagnation';
  }

  return nextState;
}
