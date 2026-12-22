import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMultiplayerService,
  generateRoomCode,
  normalizeRoomCode,
} from '../src/core/multiplayer.js';
import { isSupabaseConfigured } from '../src/core/supabase-config.js';

test('generateRoomCode produces unambiguous 6-character uppercase codes', () => {
  const code = generateRoomCode(6);
  assert.equal(code.length, 6);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
});

test('normalizeRoomCode strips punctuation and uppercases input', () => {
  assert.equal(normalizeRoomCode(' ab-12c! '), 'AB12C');
  assert.equal(normalizeRoomCode('k7m2p9extra'), 'K7M2P9');
});

test('isSupabaseConfigured validates url and key', () => {
  assert.equal(isSupabaseConfigured({ url: '', anonKey: '' }), false);
  assert.equal(
    isSupabaseConfigured({
      url: 'https://example.supabase.co',
      anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid',
    }),
    true
  );
});

test('multiplayer service reports availability and validates room codes', async () => {
  const mp = createMultiplayerService();
  assert.equal(typeof mp.isAvailable(), 'boolean');
  assert.equal(mp.getActiveRoom(), null);
  await assert.rejects(() => mp.joinRoom('x-and-o', 'ab', { name: 'Test' }));
});
