/**
 * 3 Bombs 3 Lives engine
 * Pure, testable game logic for the party & online challenge.
 */

export const DEFAULT_CONFIG = {
  totalItems: 12,
  bombs: 3,
  startingLives: 3,
};

export function shuffleArray(list, rng = Math.random) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createBoard(config = DEFAULT_CONFIG, rng = Math.random) {
  const total = Math.max(6, Math.min(20, Number(config.totalItems) || DEFAULT_CONFIG.totalItems));
  const bombs = Math.max(1, Math.min(total - 2, Number(config.bombs) || DEFAULT_CONFIG.bombs));

  const indices = Array.from({ length: total }, (_, i) => i);
  const shuffled = shuffleArray(indices, rng);
  const bombSet = new Set(shuffled.slice(0, bombs));

  return Array.from({ length: total }, (_, index) => ({
    index,
    isBomb: bombSet.has(index),
    revealed: false,
    revealedBy: null, // 'a' | 'b'
  }));
}

export function createBoardFromBombIndices(totalItems, bombIndices = []) {
  const total = Math.max(6, Math.min(20, Number(totalItems) || DEFAULT_CONFIG.totalItems));
  const bombSet = new Set(
    (Array.isArray(bombIndices) ? bombIndices : [])
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n >= 0 && n < total)
  );
  return Array.from({ length: total }, (_, index) => ({
    index,
    isBomb: bombSet.has(index),
    revealed: false,
    revealedBy: null,
  }));
}

export function createMatchState(config = DEFAULT_CONFIG, rng = Math.random, customBombIndices = null) {
  const totalItems = Math.max(6, Math.min(20, Number(config.totalItems) || DEFAULT_CONFIG.totalItems));
  const lives = Math.max(1, Math.min(5, Number(config.startingLives) || DEFAULT_CONFIG.startingLives));
  const hasCustomBombs = Array.isArray(customBombIndices) && customBombIndices.length > 0;
  const board = hasCustomBombs
    ? createBoardFromBombIndices(totalItems, customBombIndices)
    : createBoard({ ...config, totalItems }, rng);
  const bombCount = hasCustomBombs
    ? board.filter((c) => c.isBomb).length
    : Math.max(1, Math.min(totalItems - 2, Number(config.bombs) || DEFAULT_CONFIG.bombs));

  return {
    config: {
      totalItems,
      bombs: bombCount,
      startingLives: lives,
    },
    board,
    turn: 'a', // 'a' | 'b'
    lives: { a: lives, b: lives },
    safePicks: { a: 0, b: 0 },
    status: 'playing', // 'playing' | 'won'
    winner: null, // 'a' | 'b' | 'draw'
    reason: null, // 'knockout' | 'cleared' | 'tie'
    lastPick: null,
  };
}

export function pickItem(state, index, actor = null) {
  if (state.status !== 'playing') {
    return { state, event: null };
  }
  if (index < 0 || index >= state.board.length) {
    return { state, event: null };
  }
  const target = state.board[index];
  if (target.revealed) {
    return { state, event: null };
  }

  const player = actor || state.turn;
  const opponent = player === 'a' ? 'b' : 'a';

  const board = state.board.map((cell, i) =>
    i === index ? { ...cell, revealed: true, revealedBy: player } : cell
  );

  const lives = { ...state.lives };
  const safePicks = { ...state.safePicks };
  let eventType = 'safe';

  if (target.isBomb) {
    lives[player] = Math.max(0, lives[player] - 1);
    eventType = 'bomb';
  } else {
    safePicks[player] += 1;
  }

  let status = 'playing';
  let winner = null;
  let reason = null;

  if (lives[player] === 0 && lives[opponent] === 0) {
    status = 'won';
    winner = 'draw';
    reason = 'knockout';
  } else if (lives[player] === 0) {
    status = 'won';
    winner = opponent;
    reason = 'knockout';
  } else if (lives[opponent] === 0) {
    status = 'won';
    winner = player;
    reason = 'knockout';
  } else {
    const remainingSafe = board.filter((c) => !c.revealed && !c.isBomb).length;
    if (remainingSafe === 0) {
      status = 'won';
      if (safePicks.a > safePicks.b) winner = 'a';
      else if (safePicks.b > safePicks.a) winner = 'b';
      else if (lives.a > lives.b) winner = 'a';
      else if (lives.b > lives.a) winner = 'b';
      else winner = 'draw';
      reason = winner === 'draw' ? 'tie' : 'cleared';
    }
  }

  const nextState = {
    ...state,
    board,
    lives,
    safePicks,
    turn: status === 'playing' ? opponent : state.turn,
    status,
    winner,
    reason,
    lastPick: { index, player, isBomb: target.isBomb },
  };

  return {
    state: nextState,
    event: {
      type: eventType,
      index,
      player,
      isBomb: target.isBomb,
      livesRemaining: lives[player],
    },
  };
}
