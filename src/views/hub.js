import { FUTURE_SLOTS, GAMES } from '../games/registry.js';

export function renderHub(container, { openGuide, storage, profiles }) {
  let activeFilter = 'all';
  let activeCategory = 'All';
  let rankingsTab = 'elo'; // 'elo' | 'recent'

  const xoStats = storage.get('x-and-o:stats', null);
  const drStats = storage.get('draughts:stats', null);
  const tbStats = storage.get('three-bombs:stats', null);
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
    (tbStats && typeof tbStats.rounds === 'number' ? tbStats.rounds : 0) +
    (wsProgress && typeof wsProgress.completed === 'number' ? wsProgress.completed : 0);

  const categories = ['All', ...Array.from(new Set(GAMES.map((g) => g.category)))];
  const featuredGame = GAMES[GAMES.length - 1] || GAMES[0];

  const formatMeta = () => {
    const active = profiles ? profiles.getActive() : null;
    const matchText = totalMatches === 1 ? '1 match played' : `${totalMatches} matches played`;
    return active ? `${active.name}, ${matchText}` : matchText;
  };

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const activeProfile = profiles ? profiles.getActive() : null;

  container.innerHTML = `
    <section class="hub-header" aria-labelledby="hub-title">
      <div>
        <h1 class="hub-title" id="hub-title">Small games, played well.</h1>
        <p class="hub-lead">
          Board, party, and arcade games for solo runs, pass-and-play, or live rooms.
        </p>
      </div>
      <div class="player-strip">
        <span class="player-strip-dot" style="background:${activeProfile?.accent || '#C63D2B'};" aria-hidden="true"></span>
        <span class="player-strip-name">${escapeHtml(activeProfile?.name || 'Player 1')}</span>
        <span class="player-strip-elo">${activeProfile?.rating ?? 1000} Elo</span>
      </div>
    </section>

    <section class="hub-spotlight" aria-label="Featured challenge and quick actions">
      <div class="spotlight-card">
        <div class="spotlight-copy">
          <span class="spotlight-eyebrow">Featured challenge</span>
          <h2 class="spotlight-title">${escapeHtml(featuredGame.title)}</h2>
          <p class="spotlight-desc">${escapeHtml(featuredGame.tagline)}</p>
          <a href="#/play/${featuredGame.id}" class="btn btn-primary">Play now</a>
        </div>
        <div class="spotlight-art" aria-hidden="true">${featuredGame.artwork()}</div>
      </div>

      <div class="quick-actions-grid" aria-label="Quick actions">
        <a href="#/play/x-and-o" class="quick-action-tile">
          <span class="quick-action-label">Quick room</span>
          <span class="quick-action-sub">X and O online</span>
        </a>
        <a href="#/play/three-bombs" class="quick-action-tile">
          <span class="quick-action-label">Set bombs</span>
          <span class="quick-action-sub">Cracker Bomb tray</span>
        </a>
        <button type="button" class="quick-action-tile" data-open-players>
          <span class="quick-action-label">Profiles</span>
          <span class="quick-action-sub">Switch or register</span>
        </button>
        <button type="button" class="quick-action-tile" data-open-guide>
          <span class="quick-action-label">Add a game</span>
          <span class="quick-action-sub">Registry guide</span>
        </button>
      </div>
    </section>

    <section class="category-shelf" aria-label="Browse categories">
      <div class="category-grid">
        ${categories
          .map((cat) => {
            const count =
              cat === 'All' ? GAMES.length : GAMES.filter((g) => g.category === cat).length;
            return `
              <button
                type="button"
                class="category-tile"
                data-category="${escapeHtml(cat)}"
                aria-pressed="${activeCategory === cat}"
              >
                <span class="category-tile-name">${escapeHtml(cat)}</span>
                <span class="category-tile-count">${count} ${count === 1 ? 'game' : 'games'}</span>
              </button>
            `;
          })
          .join('')}
      </div>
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
        <div>
          <h2 class="rankings-title" id="rankings-title">Rankings</h2>
          <p class="rankings-note" id="rankings-week-note">Weekly Elo season (resets every Monday UTC)</p>
        </div>
        <div class="filter-group" role="group" aria-label="Rankings view">
          <button type="button" class="filter-btn" data-rank-tab="elo" aria-pressed="true">Standings</button>
          <button type="button" class="filter-btn" data-rank-tab="recent" aria-pressed="false">Activity</button>
        </div>
      </div>
      <div id="rankings-container"></div>
    </section>
  `;

  const gamesContainer = container.querySelector('#games-container');
  const rankingsContainer = container.querySelector('#rankings-container');
  const countEl = container.querySelector('#hub-count');
  const stripNameEl = container.querySelector('.player-strip-name');
  const stripEloEl = container.querySelector('.player-strip-elo');
  const stripDotEl = container.querySelector('.player-strip-dot');
  const filterBtns = Array.from(container.querySelectorAll('.filter-btn[data-filter]'));
  const categoryBtns = Array.from(container.querySelectorAll('.category-tile[data-category]'));
  const rankTabBtns = Array.from(container.querySelectorAll('.filter-btn[data-rank-tab]'));

  function syncPlayerStrip() {
    const active = profiles ? profiles.getActive() : null;
    if (stripNameEl) stripNameEl.textContent = active?.name || 'Player 1';
    if (stripEloEl) stripEloEl.textContent = `${active?.rating ?? 1000} Elo`;
    if (stripDotEl) stripDotEl.style.background = active?.accent || '#C63D2B';
  }

  function renderRankings() {
    if (!rankingsContainer || !profiles) return;
    const weekNote = container.querySelector('#rankings-week-note');
    if (
      weekNote &&
      typeof profiles.getWeekKey === 'function' &&
      typeof profiles.getNextWeekResetUtc === 'function'
    ) {
      const wk = profiles.getWeekKey();
      const nextReset = profiles.getNextWeekResetUtc().toISOString().slice(0, 10);
      weekNote.textContent = `Season ${wk} · resets ${nextReset} UTC`;
    }
    const rows = profiles.getLeaderboard();

    if (rankingsTab === 'recent') {
      rankingsContainer.innerHTML = `
        <div class="activity-list">
          <div class="activity-row">
            <span class="activity-label">Total recorded rounds</span>
            <span class="activity-val">${totalMatches}</span>
          </div>
          <div class="activity-row">
            <span class="activity-label">Cracker Bomb rounds</span>
            <span class="activity-val">${tbStats?.rounds ?? 0}</span>
          </div>
          <div class="activity-row">
            <span class="activity-label">Word Search packs cleared</span>
            <span class="activity-val">${wsProgress?.completed ?? 0}</span>
          </div>
        </div>
      `;
      return;
    }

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

    const visibleGames =
      activeCategory === 'All' ? GAMES : GAMES.filter((g) => g.category === activeCategory);

    const gameMarkup = showGames
      ? `<div class="games-grid">${visibleGames
          .map(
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
          )
          .join('')}</div>`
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
    if (showGames) parts.push(`${visibleGames.length} playable`);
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

  const onCategoryClick = (e) => {
    const btn = e.currentTarget;
    activeCategory = btn.dataset.category;
    for (const b of categoryBtns) {
      b.setAttribute('aria-pressed', String(b === btn));
    }
    renderCards();
  };

  const onRankTabClick = (e) => {
    const btn = e.currentTarget;
    rankingsTab = btn.dataset.rankTab;
    for (const b of rankTabBtns) {
      b.setAttribute('aria-pressed', String(b === btn));
    }
    renderRankings();
  };

  const onActionClick = (e) => {
    if (e.target.closest('[data-open-guide]')) {
      openGuide();
    } else if (e.target.closest('[data-open-players]')) {
      const playersBtn = document.getElementById('open-players-btn');
      if (playersBtn) playersBtn.click();
    }
  };

  filterBtns.forEach((btn) => btn.addEventListener('click', onFilterClick));
  categoryBtns.forEach((btn) => btn.addEventListener('click', onCategoryClick));
  rankTabBtns.forEach((btn) => btn.addEventListener('click', onRankTabClick));
  container.addEventListener('click', onActionClick);

  const unsubscribeProfiles = profiles
    ? profiles.subscribe(() => {
        syncPlayerStrip();
        renderRankings();
      })
    : () => {};

  renderCards();
  renderRankings();

  return () => {
    unsubscribeProfiles();
    filterBtns.forEach((btn) => btn.removeEventListener('click', onFilterClick));
    categoryBtns.forEach((btn) => btn.removeEventListener('click', onCategoryClick));
    rankTabBtns.forEach((btn) => btn.removeEventListener('click', onRankTabClick));
    container.removeEventListener('click', onActionClick);
  };
}
