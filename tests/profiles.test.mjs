import assert from 'node:assert/strict';
import test from 'node:test';

import { createProfileStore } from '../src/core/profiles.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get(key, fallback = null) {
      return map.has(key) ? JSON.parse(map.get(key)) : fallback;
    },
    set(key, value) {
      map.set(key, JSON.stringify(value));
    },
    remove(key) {
      map.delete(key);
    },
  };
}

test('profile store creates default player and supports create/rename/switch/remove', () => {
  const store = createProfileStore(createMemoryStorage());
  const initial = store.list();
  assert.equal(initial.length, 1);
  assert.equal(store.getActive().name, 'Player 1');

  const alex = store.create('Alex');
  assert.ok(alex);
  assert.equal(store.getActive().id, alex.id);
  assert.equal(store.list().length, 2);

  store.rename(alex.id, 'Alexa');
  assert.equal(store.getActive().name, 'Alexa');

  store.setActive(initial[0].id);
  assert.equal(store.getActive().name, 'Player 1');

  assert.equal(store.remove(alex.id), true);
  assert.equal(store.list().length, 1);
  // Cannot remove the last remaining profile
  assert.equal(store.remove(initial[0].id), false);
});

test('profile store tracks per-game stats, streaks, and combined summary', () => {
  const store = createProfileStore(createMemoryStorage());
  const p = store.create('Sam');

  store.recordResult(p.id, 'draughts', 'win');
  store.recordResult(p.id, 'draughts', 'win');
  store.recordResult(p.id, 'draughts', 'loss');
  store.recordResult(p.id, 'x-and-o', 'draw');

  const updated = store.getById(p.id);
  assert.equal(updated.stats.draughts.wins, 2);
  assert.equal(updated.stats.draughts.losses, 1);
  assert.equal(updated.stats.draughts.streak, 0);
  assert.equal(updated.stats.draughts.bestStreak, 2);
  assert.equal(updated.stats['x-and-o'].draws, 1);

  const summary = store.getSummary(updated);
  assert.equal(summary.played, 4);
  assert.equal(summary.wins, 2);
  assert.equal(summary.losses, 1);
  assert.equal(summary.draws, 1);
  assert.equal(summary.winRate, 50);
  assert.equal(summary.bestStreak, 2);
});

test('profile store validates emails and signs into existing email profile', () => {
  const store = createProfileStore(createMemoryStorage());
  assert.equal(store.create('Bad', 'not-an-email'), null);

  const p1 = store.create('Nadia', 'Nadia@Example.com');
  assert.ok(p1);
  assert.equal(p1.email, 'nadia@example.com');
  assert.equal(store.getByEmail('NADIA@example.com').id, p1.id);

  // Registering same email again switches to the existing profile instead of duplicating
  const countBefore = store.list().length;
  const p2 = store.create('Someone Else', 'nadia@example.com');
  assert.equal(p2.id, p1.id);
  assert.equal(store.list().length, countBefore);
});

test('profile store records competitive Elo matches and ranks leaderboard', () => {
  const store = createProfileStore(createMemoryStorage());
  const alice = store.create('Alice');
  const bob = store.create('Bob');
  assert.equal(alice.rating, 1000);
  assert.equal(bob.rating, 1000);

  const res = store.recordMatch(alice.id, bob.id, 'draughts', 'a');
  assert.ok(res);
  assert.ok(res.deltaA > 0);
  assert.equal(res.deltaB, -res.deltaA);

  const board = store.getLeaderboard();
  assert.equal(board[0].id, alice.id);
  assert.equal(board[0].rating, 1000 + res.deltaA);
  assert.equal(board[board.length - 1].id, bob.id);
  assert.equal(board[board.length - 1].rating, 1000 + res.deltaB);

  // Draw keeps balanced players close
  const drawRes = store.recordMatch(alice.id, bob.id, 'x-and-o', 'draw');
  assert.ok(drawRes);
  assert.ok(drawRes.deltaA < 0);
  assert.equal(store.getById(alice.id).stats['x-and-o'].draws, 1);
  assert.equal(store.getById(bob.id).stats['x-and-o'].draws, 1);
});

test('profile store resets weekly ratings and stats when UTC week changes', () => {
  const mem = createMemoryStorage();
  const store = createProfileStore(mem);
  const p1 = store.getActive();
  const p2 = store.create('Rival');
  store.recordMatch(p1.id, p2.id, 'x-and-o', 'a');
  assert.ok(store.getById(p1.id).rating > 1000);

  // Simulate a new UTC week starting
  mem.set('leaderboard-week-key', '1999-W01');
  const freshStore = createProfileStore(mem);
  const resetP1 = freshStore.getById(p1.id);
  assert.equal(resetP1.rating, 1000);
  assert.equal(resetP1.stats['x-and-o'].wins, 0);
});
