/**
 * Online room multiplayer powered by Supabase Realtime Broadcast.
 * Two players on separate devices join by a shared 6-character room code
 * and exchange moves in real time with zero backend server code.
 */

import { isSupabaseConfigured, SUPABASE_CONFIG } from './supabase-config.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6, rng = Math.random) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

let cachedClientPromise = null;

async function getSupabaseClient() {
  if (!isSupabaseConfigured(SUPABASE_CONFIG)) return null;
  if (!cachedClientPromise) {
    cachedClientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
      .then((mod) => mod.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey))
      .catch(() => {
        cachedClientPromise = null;
        return null;
      });
  }
  return cachedClientPromise;
}

export function createMultiplayerService() {
  let activeChannel = null;
  let activeRoom = null;

  function isAvailable() {
    return isSupabaseConfigured(SUPABASE_CONFIG);
  }

  async function leaveRoom() {
    if (activeChannel) {
      try {
        await activeChannel.send({
          type: 'broadcast',
          event: 'leave',
          payload: { role: activeRoom?.role || 'guest' },
        });
        await activeChannel.unsubscribe();
      } catch {
        // Ignore cleanup errors
      }
      activeChannel = null;
    }
    activeRoom = null;
  }

  async function openChannel(gameId, code, role, profile, handlers = {}) {
    const client = await getSupabaseClient();
    if (!client) {
      throw new Error('Online play requires Supabase URL and anon key in src/core/supabase-config.js.');
    }

    await leaveRoom();

    const topic = `playdeck:${gameId}:${code}`;
    const channel = client.channel(topic, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'join' }, ({ payload }) => {
        if (handlers.onPeerJoin) handlers.onPeerJoin(payload);
      })
      .on('broadcast', { event: 'move' }, ({ payload }) => {
        if (handlers.onMove) handlers.onMove(payload);
      })
      .on('broadcast', { event: 'rematch' }, ({ payload }) => {
        if (handlers.onRematch) handlers.onRematch(payload);
      })
      .on('broadcast', { event: 'sync' }, ({ payload }) => {
        if (handlers.onSync) handlers.onSync(payload);
      })
      .on('broadcast', { event: 'leave' }, ({ payload }) => {
        if (handlers.onPeerLeave) handlers.onPeerLeave(payload);
      });

    await new Promise((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve();
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          reject(new Error(`Could not connect to room ${code}.`));
        }
      });
    });

    activeChannel = channel;
    activeRoom = { gameId, code, role, profile };

    if (role === 'guest') {
      await channel.send({
        type: 'broadcast',
        event: 'join',
        payload: {
          name: profile?.name || 'Guest',
          rating: profile?.rating || 1000,
          id: profile?.id || null,
        },
      });
    }

    return activeRoom;
  }

  async function createRoom(gameId, profile, handlers = {}) {
    const code = generateRoomCode(6);
    return openChannel(gameId, code, 'host', profile, handlers);
  }

  async function joinRoom(gameId, rawCode, profile, handlers = {}) {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      throw new Error('Enter a valid 6-character room code.');
    }
    return openChannel(gameId, code, 'guest', profile, handlers);
  }

  async function sendEvent(event, payload = {}) {
    if (!activeChannel) return false;
    await activeChannel.send({ type: 'broadcast', event, payload });
    return true;
  }

  return {
    isAvailable,
    getActiveRoom: () => activeRoom,
    createRoom,
    joinRoom,
    sendMove: (move) => sendEvent('move', move),
    sendRematch: (data = {}) => sendEvent('rematch', data),
    sendSync: (data = {}) => sendEvent('sync', data),
    leaveRoom,
  };
}

export const multiplayer = createMultiplayerService();
