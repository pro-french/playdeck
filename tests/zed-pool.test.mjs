import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPoolMatch,
  getLowestBallId,
  launchCueBall,
  resolveShotTurn,
  stepPoolPhysics,
} from '../src/games/zed-pool/engine.js';

test('createPoolMatch racks 9 object balls with 1 at front and lowest target 1', () => {
  const match = createPoolMatch();
  assert.equal(match.balls.length, 10);
  assert.equal(getLowestBallId(match.balls), 1);
  assert.equal(match.turn, 'a');
});

test('launchCueBall sets velocity and clears ballInHand', () => {
  const match = { ...createPoolMatch(), ballInHand: true };
  const launched = launchCueBall(match, 0, 750);
  const cue = launched.balls.find((b) => b.id === 0);
  assert.equal(launched.ballInHand, false);
  assert.ok(cue.vx > 0);
});

test('resolveShotTurn awards win when 9-ball is pocketed without scratch', () => {
  const match = createPoolMatch();
  const next = resolveShotTurn({
    ...match,
    turn: 'b',
    shot: { firstHitId: 1, railHit: true, pocketedIds: [9], scratched: false },
  });
  assert.equal(next.status, 'won');
  assert.equal(next.winner, 'b');
});
