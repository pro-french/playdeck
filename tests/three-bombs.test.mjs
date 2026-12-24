import assert from 'node:assert/strict';
import test from 'node:test';
import { createMatchState, pickItem } from '../src/games/three-bombs/engine.js';

test('createMatchState places exact bomb count and starting lives', () => {
  const state = createMatchState({ totalItems: 12, bombs: 3, startingLives: 3 }, () => 0.1);
  assert.equal(state.board.length, 12);
  assert.equal(state.board.filter((c) => c.isBomb).length, 3);
  assert.equal(state.lives.a, 3);
  assert.equal(state.lives.b, 3);
  assert.equal(state.turn, 'a');
});

test('picking safe item advances turn and increments safePicks', () => {
  let state = createMatchState({ totalItems: 6, bombs: 1, startingLives: 2 }, () => 0.9);
  const safeIdx = state.board.findIndex((c) => !c.isBomb);
  const res = pickItem(state, safeIdx);
  assert.equal(res.event.type, 'safe');
  assert.equal(res.state.safePicks.a, 1);
  assert.equal(res.state.turn, 'b');
});

test('hitting bombs decrements lives and triggers knockout win', () => {
  let state = createMatchState({ totalItems: 6, bombs: 3, startingLives: 2 }, () => 0.2);
  const bombIndices = state.board.filter((c) => c.isBomb).map((c) => c.index);

  const r1 = pickItem(state, bombIndices[0], 'a');
  assert.equal(r1.state.lives.a, 1);
  assert.equal(r1.state.status, 'playing');

  const r2 = pickItem(r1.state, bombIndices[1], 'a');
  assert.equal(r2.state.lives.a, 0);
  assert.equal(r2.state.status, 'won');
  assert.equal(r2.state.winner, 'b');
  assert.equal(r2.state.reason, 'knockout');
});

test('clearing all safe items resolves winner by safe picks', () => {
  const state = createMatchState({ totalItems: 6, bombs: 4, startingLives: 3 }, () => 0.5);
  const safeIndices = state.board.filter((c) => !c.isBomb).map((c) => c.index);
  assert.equal(safeIndices.length, 2);

  const r1 = pickItem(state, safeIndices[0], 'a');
  const r2 = pickItem(r1.state, safeIndices[1], 'a');
  assert.equal(r2.state.status, 'won');
  assert.equal(r2.state.winner, 'a');
  assert.equal(r2.state.reason, 'cleared');
});
