import assert from 'node:assert/strict';
import test from 'node:test';

import { AI_LEVELS, chooseAiMove } from '../src/games/draughts/ai.js';
import {
  applyMove,
  countPieces,
  createInitialState,
  getLegalMoves,
} from '../src/games/draughts/engine.js';

function emptyBoard(size) {
  return Array.from({ length: size }, () => Array(size).fill(null));
}

test('8x8 initial setup has 12 pieces per side and 7 opening moves for Red', () => {
  const state = createInitialState({ variant: '8x8', forcedCapture: true });
  const counts = countPieces(state.board);
  assert.equal(counts.r, 12);
  assert.equal(counts.b, 12);
  assert.equal(state.turn, 'r');
  assert.equal(getLegalMoves(state).length, 7);
});

test('10x10 initial setup has 20 pieces per side and 9 opening moves for Red', () => {
  const state = createInitialState({ variant: '10x10', forcedCapture: true });
  const counts = countPieces(state.board);
  assert.equal(counts.r, 20);
  assert.equal(counts.b, 20);
  assert.equal(getLegalMoves(state).length, 9);
});

test('forced capture ON restricts legal moves to captures only; OFF allows quiet moves', () => {
  const board = emptyBoard(8);
  board[5][2] = 'r';
  board[4][3] = 'b';
  board[5][0] = 'r';

  const forcedState = {
    variant: '8x8',
    forcedCapture: true,
    board,
    turn: 'r',
    halfMoveClock: 0,
    status: 'playing',
    winner: null,
    winReason: null,
  };
  const forcedMoves = getLegalMoves(forcedState);
  assert.equal(forcedMoves.length, 1);
  assert.equal(forcedMoves[0].isCapture, true);
  assert.deepEqual(forcedMoves[0].to, [3, 4]);

  const optionalState = { ...forcedState, forcedCapture: false };
  const optionalMoves = getLegalMoves(optionalState);
  assert.ok(optionalMoves.some((m) => m.isCapture));
  assert.ok(optionalMoves.some((m) => !m.isCapture));
});

test('8x8 English multi-jump capture removes both opponent pieces', () => {
  const board = emptyBoard(8);
  board[5][0] = 'r';
  board[4][1] = 'b';
  board[2][3] = 'b';

  const state = {
    variant: '8x8',
    forcedCapture: true,
    board,
    turn: 'r',
    halfMoveClock: 0,
    status: 'playing',
    winner: null,
    winReason: null,
  };
  const moves = getLegalMoves(state);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].captures.length, 2);
  assert.deepEqual(moves[0].to, [1, 4]);

  const next = applyMove(state, moves[0]);
  assert.equal(next.status, 'win');
  assert.equal(next.winner, 'r');
  assert.equal(countPieces(next.board).b, 0);
});

test('10x10 International enforces majority capture and flying kings', () => {
  const board = emptyBoard(10);
  // Flying king at (8, 1) can slide far to capture at (5, 4) and land beyond
  board[8][1] = 'R';
  board[5][4] = 'b';
  // Another piece at (2, 1) has no captures
  board[2][1] = 'r';

  const state = {
    variant: '10x10',
    forcedCapture: true,
    board,
    turn: 'r',
    halfMoveClock: 0,
    status: 'playing',
    winner: null,
    winReason: null,
  };
  const moves = getLegalMoves(state);
  assert.ok(moves.length >= 4);
  assert.ok(moves.every((m) => m.isCapture && m.from[0] === 8 && m.from[1] === 1));
});

test('10x10 majority capture chooses longest jump sequence', () => {
  const board = emptyBoard(10);
  // Short 1-jump capture
  board[5][0] = 'r';
  board[4][1] = 'b';
  // Long 2-jump capture (forward + backward)
  board[5][4] = 'r';
  board[4][5] = 'b';
  board[4][7] = 'b';

  const state = {
    variant: '10x10',
    forcedCapture: true,
    board,
    turn: 'r',
    halfMoveClock: 0,
    status: 'playing',
    winner: null,
    winReason: null,
  };
  const moves = getLegalMoves(state);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].captures.length, 2);
  assert.deepEqual(moves[0].from, [5, 4]);
});

test('all four AI levels return valid legal moves on 8x8 and 10x10', () => {
  for (const variant of ['8x8', '10x10']) {
    const state = createInitialState({ variant, forcedCapture: true });
    const legal = getLegalMoves(state);
    for (const level of AI_LEVELS) {
      const move = chooseAiMove(state, level.id);
      assert.ok(move, `AI ${level.id} should return a move on ${variant}`);
      assert.ok(
        legal.some(
          (m) =>
            m.from[0] === move.from[0] &&
            m.from[1] === move.from[1] &&
            m.to[0] === move.to[0] &&
            m.to[1] === move.to[1]
        ),
        `AI ${level.id} returned illegal move on ${variant}`
      );
    }
  }
});

test('8x8 kings move and capture like a bishop (flying kings)', () => {
  const board = emptyBoard(8);
  board[7][0] = 'R';
  board[3][4] = 'b';

  const state = {
    variant: '8x8',
    forcedCapture: true,
    board,
    turn: 'r',
    halfMoveClock: 0,
    status: 'playing',
    winner: null,
    winReason: null,
  };
  const moves = getLegalMoves(state);
  assert.ok(moves.length >= 2);
  assert.ok(moves.every((m) => m.isCapture && m.from[0] === 7 && m.from[1] === 0));
  assert.ok(moves.some((m) => m.to[0] === 2 && m.to[1] === 5));
  assert.ok(moves.some((m) => m.to[0] === 1 && m.to[1] === 6));
  assert.ok(moves.some((m) => m.to[0] === 0 && m.to[1] === 7));

  const quietState = { ...state, board: emptyBoard(8), forcedCapture: false };
  quietState.board[7][0] = 'R';
  const quietMoves = getLegalMoves(quietState);
  assert.equal(quietMoves.length, 7);
});

test('blocked opponent with remaining pieces is called a draw', () => {
  const board = emptyBoard(8);
  board[0][1] = 'b';
  board[1][0] = 'r';
  board[1][2] = 'r';
  board[3][4] = 'r';

  const state = {
    variant: '8x8',
    forcedCapture: true,
    board,
    turn: 'r',
    halfMoveClock: 0,
    status: 'playing',
    winner: null,
    winReason: null,
  };
  const blockingMove = getLegalMoves(state).find(
    (m) => m.from[0] === 3 && m.from[1] === 4 && m.to[0] === 2 && m.to[1] === 3
  );
  assert.ok(blockingMove);
  const next = applyMove(state, blockingMove);
  assert.equal(next.status, 'draw');
  assert.equal(next.winner, null);
  assert.equal(next.winReason, 'blocked');
});

