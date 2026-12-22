import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activatePowerUp,
  computeStandings,
  createRaceState,
  getPlayerRacer,
  stepRace,
} from '../src/games/buggy-dash/engine.js';
import { buildTrack, findSegmentIndex, TRACKS } from '../src/games/buggy-dash/tracks.js';

test('all three tracks build valid looping segments, crates, and hazards', () => {
  for (const def of TRACKS) {
    const track = buildTrack(def.id);
    assert.ok(track.segments.length > 200);
    assert.ok(track.items.length > 0);
    assert.ok(track.hazards.length > 0);
    assert.equal(findSegmentIndex(track, track.trackLength + 10), 0);
  }
});

test('countdown transitions cleanly into racing state', () => {
  const state = createRaceState({ trackId: 'coral-cove', difficulty: 'amateur' });
  assert.equal(state.status, 'countdown');
  for (let i = 0; i < 80; i += 1) {
    stepRace(state, 0.05, {});
  }
  assert.equal(state.status, 'racing');
});

test('accelerating increases player speed and totalProgress', () => {
  const state = createRaceState({ trackId: 'coral-cove', difficulty: 'beginner' });
  state.status = 'racing';
  const player = getPlayerRacer(state);
  const startProgress = player.totalProgress;
  for (let i = 0; i < 30; i += 1) {
    stepRace(state, 0.05, { accelerate: true });
  }
  assert.ok(player.speed > 5000);
  assert.ok(player.totalProgress > startProgress + 2000);
});

test('turbo power-up boosts speed and coconut spawns a projectile', () => {
  const state = createRaceState({ trackId: 'coral-cove', difficulty: 'amateur' });
  state.status = 'racing';
  const player = getPlayerRacer(state);

  player.powerUp = 'turbo';
  assert.equal(activatePowerUp(state, player), true);
  assert.ok(player.turboTimer > 2);
  assert.ok(player.speed > 10000);

  player.powerUp = 'coconut';
  assert.equal(activatePowerUp(state, player), true);
  assert.equal(state.projectiles.length, 1);
});

test('finishing all laps marks player finished and orders standings', () => {
  const state = createRaceState({ trackId: 'coral-cove', difficulty: 'beginner', totalLaps: 1 });
  state.status = 'racing';
  const player = getPlayerRacer(state);
  player.z = state.track.trackLength - 100;
  player.speed = 9000;
  stepRace(state, 0.05, { accelerate: true });
  assert.equal(player.finished, true);
  assert.equal(state.status, 'finished');
  const standings = computeStandings(state);
  assert.equal(standings[0].id, player.id);
});
