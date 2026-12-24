import { FUTURE_SLOTS, GAMES } from '../games/registry.js';

export function renderHub(container, { openGuide, storage, profiles }) {
  let activeFilter = 'all';

  const xoStats = storage.get('x-and-o:stats', null);
  const drStats = storage.get('draughts:stats', null);
  const bdStats = storage.get('buggy-dash:stats', null);
  const wsProgress = storage.get('word-search:progress', null);
  const sumStats = (stats, keys) =>
    stats
      ? Object.values(stats).reduce(
          (sum, bucket) => sum + keys.reduce((s, k) => s + (bucket[k] || 0), 0),
          0
        )
      : 0;
  const totalMatches =
    sumStats(xoStats, ['x', 'o', 'draw']) +
    sumStats(drStats, ['r', 'b', 'draw']) +
    (bdStats && typeof bdStats.races === 'number' ? bdStats.races : 0) +
    (wsProgress && typeof wsProgress.completed === 'number' ? wsProgress.completed : 0);

  const formatMeta = () => {
    const active = profiles ? profiles.getActive() : null;
    const matchText = totalMatches === 1 ? '1 match played' : `${totalMatches} matches played`;
    return active ? `${active.name}, ${matchText}` : matchText;
  };

  container.innerHTML = `
    <section class="hub-header" aria-labelledby="hub-title">
      <div>
        <h1 class="hub-title" id="hub-title">Small games, played well.</h1>
        <p class="hub-lead">
          Classic board and strategy games, played cleanly in the browser: solo against AI or side by side.
        </p>
      </div>
      <p class="hub-meta">${formatMeta()}</p>
    </section>

    <section aria-label="Game library">
      <div class="hub-toolbar">
        <div class="filter-group" role="group" aria-label="Filter library">
          <button type="button" class="filter-btn" data-filter="all" aria-pressed="true">All</button>
          <button type="button" class="filter-btn" data-filter="playable" aria-pressed="false">Playable</button>
          <button type="button" class="filter-btn" data-filter="slots" aria-pressed="false">Open slots</button>
        </div>
        <p class="hub-count" id="hub-count" aria-live="polite"></p>
      </div>

      <div id="games-container"></div>
    </section>

    <section class="rankings-section" aria-labelledby="rankings-title">
      <div class="rankings-header">
        <h2 class="rankings-title" id="rankings-title">Rankings</h2>
        <p class="rankings-note" id="rankings-week-note">Weekly Elo season (resets every Monday UTC)</p>
      </div>
      <div id="rankings-container"></div>
    </section>
  `;

  const gamesContainer = container.querySelector('#games-container');
  const rankingsContainer = container.querySelector('#rankings-container');
  const countEl = container.querySelector('#hub-count');
  const metaEl = container.querySelector('.hub-meta');
  const filterBtns = Array.from(container.querySelectorAll('.filter-btn'));

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderRankings() {
    if (!rankingsContainer || !profiles) return;
    const weekNote = container.querySelector('#rankings-week-note');
    if (weekNote && typeof profiles.getWeekKey === 'function' && typeof profiles.getNextWeekResetUtc === 'function') {
      const wk = profiles.getWeekKey();
      const nextReset = profiles.getNextWeekResetUtc().toISOString().slice(0, 10);
      weekNote.textContent = `Season ${wk} ? resets ${nextReset} UTC`;
    }
    const rows = profiles.getLeaderboard();
    rankingsContainer.innerHTML = `
      <table class="rankings-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th class="rankings-num">Elo</th>
            <th class="rankings-num">Record</th>
            <th class="rankings-num">Win rate</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r, i) => `
            <tr>
              <td>${i + 1}</td>
              <td>
                <span class="ranking-player">
                  <span class="ranking-swatch" style="background:${r.accent};" aria-hidden="true"></span>
                  <span>${escapeHtml(r.name)}</span>
                </span>
              </td>
              <td class="rankings-num ranking-rating">${r.rating}</td>
              <td class="rankings-num">${r.wins}W ${r.losses}L ${r.draws}D</td>
              <td class="rankings-num">${r.winRate}%</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `;
  }

  function renderCards() {
    const showGames = activeFilter === 'all' || activeFilter === 'playable';
    const showSlots = activeFilter === 'all' || activeFilter === 'slots';

    const gameMarkup = showGames
      ? `<div class="games-grid">${GAMES.map(
          (game) => `
          <article class="game-card is-playable">
            <a href="#/play/${game.id}" class="game-card-art" aria-label="Play ${game.title}">
              ${game.artwork()}
            </a>
            <div class="game-card-body">
              <div class="game-card-meta">
                <span>${game.category}</span>
                <span class="meta-sep" aria-hidden="true">/</span>
                <span>${game.players}</span>
              </div>
              <h2 class="game-card-title">${game.title}</h2>
              <p class="game-card-tagline">${game.tagline}</p>
              <p class="game-card-modes">${game.modesSummary}</p>
              <div class="game-card-footer">
                <a href="#/play/${game.id}" class="btn btn-primary">Play ${game.title}</a>
              </div>
            </div>
          </article>
        `
        ).join('')}</div>`
      : '';

    const slotsMarkup = showSlots
      ? `<div class="slots-list">${FUTURE_SLOTS.map(
          (slot) => `
          <article class="slot-item">
            <span class="slot-index">No. ${slot.slot}</span>
            <h3 class="slot-title">${slot.title}</h3>
            <p class="slot-desc">${slot.description}</p>
            <button type="button" class="slot-action" data-open-guide>How to add a game</button>
          </article>
        `
        ).join('')}</div>`
      : '';

    gamesContainer.innerHTML = gameMarkup + slotsMarkup;

    const parts = [];
    if (showGames) parts.push(`${GAMES.length} playable`);
    if (showSlots) parts.push(`${FUTURE_SLOTS.length} open`);
    countEl.textContent = parts.join(', ');
  }

  const onFilterClick = (e) => {
    const btn = e.currentTarget;
    activeFilter = btn.dataset.filter;
    for (const b of filterBtns) {
      b.setAttribute('aria-pressed', String(b === btn));
    }
    renderCards();
  };

  const onContainerClick = (e) => {
    if (e.target.closest('[data-open-guide]')) {
      openGuide();
    }
  };

  filterBtns.forEach((btn) => btn.addEventListener('click', onFilterClick));
  gamesContainer.addEventListener('click', onContainerClick);

  const unsubscribeProfiles = profiles
    ? profiles.subscribe(() => {
        if (metaEl) metaEl.textContent = formatMeta();
        renderRankings();
      })
    : () => {};

  renderCards();
  renderRankings();

  return () => {
    unsubscribeProfiles();
    filterBtns.forEach((btn) => btn.removeEventListener('click', onFilterClick));
    gamesContainer.removeEventListener('click', onContainerClick);
  };
}
