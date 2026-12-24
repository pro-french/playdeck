import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunnerState, setDucking, stepRunner, triggerJump } from '../src/games/run-dino-run/engine.js';

test('triggerJump starts run from ready and applies upward velocity', () => {
  const initial = createRunnerState();
  assert.equal(initial.status, 'ready');
  const running = triggerJump(initial);
  assert.equal(running.status, 'playing');
  assert.equal(running.grounded, false);
  assert.ok(running.dinoVy < 0);
});

test('stepRunner lands dino back on ground and advances score', () => {
  let state = triggerJump(createRunnerState());
  for (let i = 0; i < 40; i += 1) {
    state = stepRunner(state, 0.04, () => 0.99);
  }
  assert.equal(state.grounded, true);
  assert.equal(state.dinoY, 0);
  assert.ok(state.score > 0);
});

test('setDucking only applies when grounded and playing', () => {
  const ready = createRunnerState();
  assert.equal(setDucking(ready, true).ducking, false);
  const jumping = triggerJump(ready);
  assert.equal(setDucking(jumping, true).ducking, false);
});
