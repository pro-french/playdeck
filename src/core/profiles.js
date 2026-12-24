const PROFILES_KEY = 'profiles';
const ACTIVE_ID_KEY = 'active-profile-id';
const LEADERBOARD_WEEK_KEY = 'leaderboard-week-key';

const ACCENTS = ['#C63D2B', '#1E4E8C', '#235D41', '#8F5B1F', '#5A4A6B', '#2A2622'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const STARTING_RATING = 1000;

function emptyGameStats() {
  return { wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0 };
}

function makeId() {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (!email) return '';
  return email;
}

export function isValidEmail(raw) {
  const email = normalizeEmail(raw);
  return email !== '' && EMAIL_RE.test(email);
}

/**
 * Standard Elo delta for player A against player B.
 * scoreA: 1 = A wins, 0.5 = draw, 0 = A loses.
 */
export function calculateEloDelta(ratingA, ratingB, scoreA, k = 32) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  return Math.round(k * (scoreA - expectedA));
}

function normalizeProfile(raw, index = 0) {
  const stats = raw && typeof raw.stats === 'object' && raw.stats ? raw.stats : {};
  const rating =
    raw && typeof raw.rating === 'number' && Number.isFinite(raw.rating)
      ? Math.round(raw.rating)
      : STARTING_RATING;
  return {
    id: raw && raw.id ? String(raw.id) : makeId(),
    name: raw && raw.name ? String(raw.name).trim() || `Player ${index + 1}` : `Player ${index + 1}`,
    email: raw && raw.email ? normalizeEmail(raw.email) : '',
    accent: raw && raw.accent ? String(raw.accent) : ACCENTS[index % ACCENTS.length],
    rating,
    createdAt: raw && raw.createdAt ? raw.createdAt : Date.now(),
    stats: {
      'x-and-o': { ...emptyGameStats(), ...(stats['x-and-o'] || {}) },
      draughts: { ...emptyGameStats(), ...(stats.draughts || {}) },
      'buggy-dash': { ...emptyGameStats(), ...(stats['buggy-dash'] || {}) },
      'word-search': { ...emptyGameStats(), ...(stats['word-search'] || {}) },
    },
  };
}

/**
 * Local player profile manager backed by PlayDeck's shared storage utility.
 */

export function getWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getNextWeekResetUtc(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const daysUntilMonday = day === 0 ? 1 : (8 - day);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + daysUntilMonday));
}

export function createProfileStore(storage) {
  let listeners = [];

  function ensureWeeklyReset(list) {
    const currentWeek = getWeekKey();
    const savedWeek = storage.get(LEADERBOARD_WEEK_KEY, null);
    if (!savedWeek) {
      storage.set(LEADERBOARD_WEEK_KEY, currentWeek);
      return list;
    }
    if (savedWeek === currentWeek) {
      return list;
    }
    const resetList = list.map((p) => ({
      ...p,
      rating: STARTING_RATING,
      stats: {
        'x-and-o': emptyGameStats(),
        draughts: emptyGameStats(),
        'buggy-dash': emptyGameStats(),
        'word-search': emptyGameStats(),
        'three-bombs': emptyGameStats(),
      },
    }));
    storage.set(PROFILES_KEY, resetList);
    storage.set(LEADERBOARD_WEEK_KEY, currentWeek);
    return resetList;
  }

  function loadAll() {
    const raw = storage.get(PROFILES_KEY, null);
    if (!Array.isArray(raw) || raw.length === 0) {
      const starter = normalizeProfile(
        { id: 'p_default', name: 'Player 1', email: '', accent: ACCENTS[0], rating: STARTING_RATING },
        0
      );
      storage.set(PROFILES_KEY, [starter]);
      storage.set(ACTIVE_ID_KEY, starter.id);
      storage.set(LEADERBOARD_WEEK_KEY, getWeekKey());
      return [starter];
    }
    return ensureWeeklyReset(raw.map((p, i) => normalizeProfile(p, i)));
  }

  function saveAll(list) {
    storage.set(PROFILES_KEY, list);
  }

  function emit() {
    const active = getActive();
    for (const fn of listeners) {
      try {
        fn(active, loadAll());
      } catch {
        // Keep other listeners running
      }
    }
  }

  function list() {
    return loadAll();
  }

  function getById(id) {
    if (!id) return null;
    return loadAll().find((p) => p.id === id) || null;
  }

  function getByEmail(rawEmail) {
    const email = normalizeEmail(rawEmail);
    if (!email) return null;
    return loadAll().find((p) => p.email && p.email === email) || null;
  }

  function getActiveId() {
    const all = loadAll();
    const savedId = storage.get(ACTIVE_ID_KEY, null);
    if (savedId && all.some((p) => p.id === savedId)) {
      return savedId;
    }
    storage.set(ACTIVE_ID_KEY, all[0].id);
    return all[0].id;
  }

  function getActive() {
    const all = loadAll();
    const id = getActiveId();
    return all.find((p) => p.id === id) || all[0];
  }

  function setActive(id) {
    const all = loadAll();
    if (!all.some((p) => p.id === id)) return getActive();
    storage.set(ACTIVE_ID_KEY, id);
    emit();
    return getById(id);
  }

  function create(rawName, rawEmail = '') {
    const name = String(rawName || '').trim().slice(0, 24);
    if (!name) return null;
    const email = normalizeEmail(rawEmail);
    if (email && !isValidEmail(email)) return null;

    const all = loadAll();
    if (email) {
      const existing = all.find((p) => p.email && p.email === email);
      if (existing) {
        storage.set(ACTIVE_ID_KEY, existing.id);
        emit();
        return existing;
      }
    }

    const profile = normalizeProfile(
      {
        id: makeId(),
        name,
        email,
        accent: ACCENTS[all.length % ACCENTS.length],
        rating: STARTING_RATING,
        createdAt: Date.now(),
        stats: {},
      },
      all.length
    );
    all.push(profile);
    saveAll(all);
    storage.set(ACTIVE_ID_KEY, profile.id);
    emit();
    return profile;
  }

  function rename(id, rawName) {
    const name = String(rawName || '').trim().slice(0, 24);
    if (!name) return null;
    const all = loadAll();
    const target = all.find((p) => p.id === id);
    if (!target) return null;
    target.name = name;
    saveAll(all);
    emit();
    return target;
  }

  function remove(id) {
    const all = loadAll();
    if (all.length <= 1) return false;
    const next = all.filter((p) => p.id !== id);
    if (next.length === all.length) return false;
    saveAll(next);
    if (storage.get(ACTIVE_ID_KEY, null) === id) {
      storage.set(ACTIVE_ID_KEY, next[0].id);
    }
    emit();
    return true;
  }

  function applyOutcomeToBucket(profile, gameId, outcome) {
    if (!profile.stats[gameId]) {
      profile.stats[gameId] = emptyGameStats();
    }
    const bucket = profile.stats[gameId];
    if (outcome === 'win') {
      bucket.wins += 1;
      bucket.streak += 1;
      if (bucket.streak > bucket.bestStreak) {
        bucket.bestStreak = bucket.streak;
      }
    } else if (outcome === 'loss') {
      bucket.losses += 1;
      bucket.streak = 0;
    } else {
      bucket.draws += 1;
      bucket.streak = 0;
    }
  }

  function recordResult(profileId, gameId, outcome) {
    if (!profileId || (outcome !== 'win' && outcome !== 'loss' && outcome !== 'draw')) {
      return null;
    }
    const all = loadAll();
    const target = all.find((p) => p.id === profileId);
    if (!target) return null;
    applyOutcomeToBucket(target, gameId, outcome);
    saveAll(all);
    emit();
    return target;
  }

  /**
   * Records a competitive head-to-head match between two distinct player profiles.
   * Updates Elo ratings and W/L/D/streak stats atomically.
   * result: 'a' | 'b' | 'draw'
   */
  function recordMatch(playerAId, playerBId, gameId, result) {
    if (
      !playerAId ||
      !playerBId ||
      playerAId === playerBId ||
      (result !== 'a' && result !== 'b' && result !== 'draw')
    ) {
      return null;
    }
    const all = loadAll();
    const pA = all.find((p) => p.id === playerAId);
    const pB = all.find((p) => p.id === playerBId);
    if (!pA || !pB) return null;

    const scoreA = result === 'a' ? 1 : result === 'b' ? 0 : 0.5;
    const deltaA = calculateEloDelta(pA.rating, pB.rating, scoreA);
    const deltaB = -deltaA;

    pA.rating = Math.max(100, pA.rating + deltaA);
    pB.rating = Math.max(100, pB.rating + deltaB);

    applyOutcomeToBucket(pA, gameId, result === 'a' ? 'win' : result === 'b' ? 'loss' : 'draw');
    applyOutcomeToBucket(pB, gameId, result === 'b' ? 'win' : result === 'a' ? 'loss' : 'draw');

    saveAll(all);
    emit();
    return {
      playerA: pA,
      playerB: pB,
      deltaA,
      deltaB,
    };
  }

  function resetStats(profileId, gameId = null) {
    const all = loadAll();
    const target = all.find((p) => p.id === profileId);
    if (!target) return null;
    if (gameId) {
      target.stats[gameId] = emptyGameStats();
    } else {
      target.rating = STARTING_RATING;
      target.stats = {
        'x-and-o': emptyGameStats(),
        draughts: emptyGameStats(),
        'buggy-dash': emptyGameStats(),
        'word-search': emptyGameStats(),
      };
    }
    saveAll(all);
    emit();
    return target;
  }

  function getSummary(profile) {
    const buckets = Object.values(profile.stats || {});
    const wins = buckets.reduce((s, b) => s + (b.wins || 0), 0);
    const losses = buckets.reduce((s, b) => s + (b.losses || 0), 0);
    const draws = buckets.reduce((s, b) => s + (b.draws || 0), 0);
    const played = wins + losses + draws;
    const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
    const bestStreak = buckets.reduce((m, b) => Math.max(m, b.bestStreak || 0), 0);
    return { played, wins, losses, draws, winRate, bestStreak, rating: profile.rating };
  }

  function getLeaderboard(gameId = null) {
    return loadAll()
      .map((profile) => {
        const stats = gameId
          ? profile.stats[gameId] || emptyGameStats()
          : getSummary(profile);
        const played =
          gameId ? (stats.wins || 0) + (stats.losses || 0) + (stats.draws || 0) : stats.played;
        const winRate = played > 0 ? Math.round(((stats.wins || 0) / played) * 100) : 0;
        return {
          id: profile.id,
          name: profile.name,
          accent: profile.accent,
          rating: profile.rating,
          wins: stats.wins || 0,
          losses: stats.losses || 0,
          draws: stats.draws || 0,
          played,
          winRate,
        };
      })
      .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name));
  }

  function subscribe(fn) {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((l) => l !== fn);
    };
  }

  return {
    list,
    getWeekKey,
    getNextWeekResetUtc,
    getById,
    getByEmail,
    getActiveId,
    getActive,
    setActive,
    create,
    rename,
    remove,
    recordResult,
    recordMatch,
    resetStats,
    getSummary,
    getLeaderboard,
    subscribe,
  };
}
