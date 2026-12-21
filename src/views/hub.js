import { FUTURE_SLOTS, GAMES } from '../games/registry.js';

export function renderHub(container, { openGuide, storage }) {
  let activeFilter = 'all';

  const stats = storage.get('x-and-o:stats', null);
  const totalMatches = stats
    ? Object.values(stats).reduce(
        (sum, bucket) => sum + (bucket.x || 0) + (bucket.o || 0) + (bucket.draw || 0),
        0
      )
    : 0;

  container.innerHTML = `
    <section class="hub-header" aria-labelledby="hub-title">
      <div>
        <h1 class="hub-title" id="hub-title">Small games, played well.</h1>
        <p class="hub-lead">
          A shelf for the browser games you make. X and O is ready today; the next three slots are waiting.
        </p>
      </div>
      <p class="hub-meta">${totalMatches === 1 ? '1 match played' : `${totalMatches} matches played`}</p>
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
  `;

  const gamesContainer = container.querySelector('#games-container');
  const countEl = container.querySelector('#hub-count');
  const filterBtns = Array.from(container.querySelectorAll('.filter-btn'));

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
                <a href="#/play/${game.id}" class="btn btn-primary">Play X and O</a>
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

  renderCards();

  return () => {
    filterBtns.forEach((btn) => btn.removeEventListener('click', onFilterClick));
    gamesContainer.removeEventListener('click', onContainerClick);
  };
}
