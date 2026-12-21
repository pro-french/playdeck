import assert from 'node:assert/strict';
import test from 'node:test';

import { AI_LEVELS, chooseAiMove } from '../src/games/x-and-o/ai.js';
import {
  WIN_LINES,
  applyMove,
  createEmptyBoard,
  evaluateBoard,
  findImmediateWin,
  getAvailableMoves,
} from '../src/games/x-and-o/engine.js';

function createSeededRng(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function playMatch(xLevel, oLevel, rng) {
  let board = createEmptyBoard();
  let turn = 'X';
  while (true) {
    const level = turn === 'X' ? xLevel : oLevel;
    const move = chooseAiMove(board, turn, level, rng);
    board = applyMove(board, move, turn);
    const res = evaluateBoard(board);
    if (res.status !== 'playing') return res.winner || 'draw';
    turn = turn === 'X' ? 'O' : 'X';
  }
}

test('detects all 8 winning lines for both X and O', () => {
  for (const player of ['X', 'O']) {
    for (const line of WIN_LINES) {
      const board = createEmptyBoard();
      for (const idx of line) board[idx] = player;
      const res = evaluateBoard(board);
      assert.equal(res.status, 'win');
      assert.equal(res.winner, player);
      assert.deepEqual(res.line, line);
    }
  }
});

test('detects draw when board is full with no winner', () => {
  const board = ['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'];
  const res = evaluateBoard(board);
  assert.equal(res.status, 'draw');
  assert.equal(res.winner, null);
  assert.equal(res.line, null);
});

test('findImmediateWin locates winning cells and returns null otherwise', () => {
  const board = ['X', 'X', null, 'O', 'O', null, null, null, null];
  assert.equal(findImmediateWin(board, 'X'), 2);
  assert.equal(findImmediateWin(board, 'O'), 5);
  assert.equal(findImmediateWin(createEmptyBoard(), 'X'), null);
});

test('all 4 AI tiers return legal moves and never mutate board', () => {
  const expected = ['beginner', 'amateur', 'professional', 'world-class'];
  assert.deepEqual(
    AI_LEVELS.map((l) => l.id),
    expected
  );

  const sampleBoard = ['X', null, 'O', null, 'X', null, null, null, null];
  const snapshot = sampleBoard.slice();
  const rng = createSeededRng(7);

  for (const level of expected) {
    const move = chooseAiMove(sampleBoard, 'O', level, rng);
    assert.ok(getAvailableMoves(sampleBoard).includes(move));
    assert.deepEqual(sampleBoard, snapshot);
  }
});

test('world-class AI never loses against any possible human line (exhaustive check)', () => {
  // Deterministic rng returning 0 so tie-breaking is deterministic
  const fixedRng = () => 0;

  function verifyUnbeatable(board, turn, aiSymbol) {
    const res = evaluateBoard(board);
    if (res.status !== 'playing') {
      assert.notEqual(
        res.winner,
        aiSymbol === 'X' ? 'O' : 'X',
        `World-class AI (${aiSymbol}) lost on board: ${JSON.stringify(board)}`
      );
      return;
    }

    if (turn === aiSymbol) {
      const move = chooseAiMove(board, aiSymbol, 'world-class', fixedRng);
      verifyUnbeatable(applyMove(board, move, aiSymbol), turn === 'X' ? 'O' : 'X', aiSymbol);
    } else {
      for (const move of getAvailableMoves(board)) {
        verifyUnbeatable(applyMove(board, move, turn), aiSymbol, aiSymbol);
      }
    }
  }

  // Test both when AI goes first (X) and when AI goes second (O)
  verifyUnbeatable(createEmptyBoard(), 'X', 'X');
  verifyUnbeatable(createEmptyBoard(), 'X', 'O');
});

test('difficulty hierarchy holds statistically across simulated matches', () => {
  const rng = createSeededRng(2026);
  const games = 200;

  let wcWinsVsBeg = 0;
  let wcLossesVsBeg = 0;
  for (let i = 0; i < games; i++) {
    const aiIsX = i % 2 === 0;
    const winner = aiIsX
      ? playMatch('world-class', 'beginner', rng)
      : playMatch('beginner', 'world-class', rng);
    const wcMark = aiIsX ? 'X' : 'O';
    if (winner === wcMark) wcWinsVsBeg++;
    else if (winner !== 'draw') wcLossesVsBeg++;
  }
  assert.equal(wcLossesVsBeg, 0, 'World-class must never lose to Beginner');
  assert.ok(wcWinsVsBeg > games * 0.85, `Expected World-class to dominate Beginner, won ${wcWinsVsBeg}/${games}`);

  let proWinsVsBeg = 0;
  let proLossesVsBeg = 0;
  for (let i = 0; i < games; i++) {
    const proIsX = i % 2 === 0;
    const winner = proIsX
      ? playMatch('professional', 'beginner', rng)
      : playMatch('beginner', 'professional', rng);
    const proMark = proIsX ? 'X' : 'O';
    if (winner === proMark) proWinsVsBeg++;
    else if (winner !== 'draw') proLossesVsBeg++;
  }
  assert.ok(
    proWinsVsBeg > proLossesVsBeg * 5,
    `Expected Professional (${proWinsVsBeg}) to far outperform Beginner (${proLossesVsBeg})`
  );

  let amaWinsVsBeg = 0;
  let begWinsVsAma = 0;
  for (let i = 0; i < games; i++) {
    const amaIsX = i % 2 === 0;
    const winner = amaIsX
      ? playMatch('amateur', 'beginner', rng)
      : playMatch('beginner', 'amateur', rng);
    const amaMark = amaIsX ? 'X' : 'O';
    if (winner === amaMark) amaWinsVsBeg++;
    else if (winner !== 'draw') begWinsVsAma++;
  }
  assert.ok(
    amaWinsVsBeg > begWinsVsAma,
    `Expected Amateur (${amaWinsVsBeg}) to beat Beginner (${begWinsVsAma})`
  );
});

test('professional AI always takes an immediate win and blocks an immediate threat', () => {
  const rng = createSeededRng(99);
  const winBoard = ['X', 'X', null, 'O', 'O', null, null, null, null];
  assert.equal(chooseAiMove(winBoard, 'X', 'professional', rng), 2);

  const blockBoard = ['X', 'X', null, null, 'O', null, null, null, null];
  assert.equal(chooseAiMove(blockBoard, 'O', 'professional', rng), 2);
});
