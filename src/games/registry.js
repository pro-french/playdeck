/**
 * PlayDeck Game Registry
 * --------------------------------------------------------------------------
 * Single source of truth for every game hosted in PlayDeck.
 * To add a new game:
 *   1. Create `src/games/<your-id>/index.js` exporting default `mount(container, ctx)`.
 *   2. Add a new object to `GAMES` below with `status: 'playable'` and a `load` function.
 *   3. Reload — the hub automatically displays and routes to `#/play/<your-id>`.
 */

function xoArtwork() {
  return `
    <svg viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Hand-drawn style X and O board illustration">
      <!-- Crisp # grid lines -->
      <line x1="78" y1="20" x2="78" y2="200" stroke="#2A2622" stroke-width="3.5" stroke-linecap="round" />
      <line x1="142" y1="20" x2="142" y2="200" stroke="#2A2622" stroke-width="3.5" stroke-linecap="round" />
      <line x1="20" y1="78" x2="200" y2="78" stroke="#2A2622" stroke-width="3.5" stroke-linecap="round" />
      <line x1="20" y1="142" x2="200" y2="142" stroke="#2A2622" stroke-width="3.5" stroke-linecap="round" />

      <!-- Diagonal win strike -->
      <line x1="30" y1="30" x2="190" y2="190" stroke="#235D41" stroke-width="5" stroke-linecap="round" stroke-opacity="0.7" />

      <!-- X marks (vermilion ink) -->
      <g stroke="#C63D2B" stroke-width="6.5" stroke-linecap="round">
        <path d="M34 34 L60 60 M60 34 L34 60" />
        <path d="M97 97 L123 123 M123 97 L97 123" />
        <path d="M160 160 L186 186 M186 160 L160 186" />
      </g>

      <!-- O marks (cobalt ink) -->
      <g stroke="#1E4E8C" stroke-width="6.5">
        <circle cx="110" cy="47" r="14" />
        <circle cx="47" cy="173" r="14" />
      </g>
    </svg>
  `;
}

export const GAMES = [
  {
    id: 'x-and-o',
    title: 'X and O',
    tagline:
      'Play a friend on the same screen or test yourself against four AI levels — from a relaxed Beginner to an unbeatable World-class engine.',
    status: 'playable',
    category: 'Classic',
    players: '1–2 players',
    modesSummary: 'vs. Human · Beginner · Amateur · Professional · World-class',
    artwork: xoArtwork,
    load: () => import('./x-and-o/index.js'),
  },
];

/**
 * Empty slots reserved for upcoming games.
 */
export const FUTURE_SLOTS = [
  {
    slot: '02',
    title: 'Empty slot',
    description: 'Ready for your next game folder in src/games/.',
  },
  {
    slot: '03',
    title: 'Empty slot',
    description: 'Works with canvas, DOM, WebGL, or audio games.',
  },
  {
    slot: '04',
    title: 'Empty slot',
    description: 'Shares the library header, sound switch, and storage.',
  },
];

export function getGameById(id) {
  return GAMES.find((game) => game.id === id) || null;
}
