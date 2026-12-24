/**
 * PlayDeck Game Registry
 * --------------------------------------------------------------------------
 * Single source of truth for every game hosted in PlayDeck.
 * To add a new game:
 *   1. Create `src/games/<your-id>/index.js` exporting default `mount(container, ctx)`.
 *   2. Add a new object to `GAMES` below with `status: 'playable'` and a `load` function.
 *   3. Reload. The hub automatically displays and routes to `#/play/<your-id>`.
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

function draughtsArtwork() {
  return `
    <svg viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Draughts board illustration with vermilion and black pieces">
      <rect x="24" y="24" width="172" height="172" rx="4" stroke="#2A2622" stroke-width="3" fill="#F4F0E7" />
      <!-- 4x4 preview corner of dark squares -->
      <rect x="67" y="24" width="43" height="43" fill="#D0C5B2" />
      <rect x="153" y="24" width="43" height="43" fill="#D0C5B2" />
      <rect x="24" y="67" width="43" height="43" fill="#D0C5B2" />
      <rect x="110" y="67" width="43" height="43" fill="#D0C5B2" />
      <rect x="67" y="110" width="43" height="43" fill="#D0C5B2" />
      <rect x="153" y="110" width="43" height="43" fill="#D0C5B2" />
      <rect x="24" y="153" width="43" height="43" fill="#D0C5B2" />
      <rect x="110" y="153" width="43" height="43" fill="#D0C5B2" />

      <!-- Jump arrow cue -->
      <path d="M132 132 L46 46" stroke="#235D41" stroke-width="3.5" stroke-dasharray="6 5" stroke-linecap="round" opacity="0.7" />

      <!-- Black pieces -->
      <circle cx="88.5" cy="45.5" r="14.5" fill="#24211E" stroke="#090807" stroke-width="2" />
      <circle cx="88.5" cy="45.5" r="9.5" stroke="#FBF9F4" stroke-width="1.4" stroke-opacity="0.32" />
      <circle cx="174.5" cy="45.5" r="14.5" fill="#24211E" stroke="#090807" stroke-width="2" />
      <circle cx="174.5" cy="45.5" r="9.5" stroke="#FBF9F4" stroke-width="1.4" stroke-opacity="0.32" />

      <!-- Vermilion piece & King -->
      <circle cx="88.5" cy="131.5" r="14.5" fill="#C63D2B" stroke="#7E1F13" stroke-width="2" />
      <circle cx="88.5" cy="131.5" r="9.5" stroke="#FBF9F4" stroke-width="1.4" stroke-opacity="0.4" />
      <circle cx="131.5" cy="174.5" r="14.5" fill="#C63D2B" stroke="#7E1F13" stroke-width="2" />
      <circle cx="131.5" cy="174.5" r="9.5" stroke="#FBF9F4" stroke-width="1.4" stroke-opacity="0.4" />
      <path d="M124 179 L125.5 170 L129.5 173.5 L131.5 168 L133.5 173.5 L137.5 170 L139 179 H124 Z" fill="#FBF9F4" />
    </svg>
  `;
}

function buggyArtwork() {
  return `
    <svg viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Beach buggy racing down a sunlit coastal road">
      <!-- Sky & sun -->
      <rect x="20" y="20" width="180" height="180" rx="4" fill="#A8DADC" stroke="#2A2622" stroke-width="3" />
      <circle cx="152" cy="64" r="22" fill="#FFE69A" />
      <!-- Hills & ocean -->
      <rect x="20" y="106" width="180" height="18" fill="#2A7F9E" />
      <path d="M20 112 Q65 82 110 108 Q155 88 200 112 V124 H20 Z" fill="#5E8C8E" />
      <!-- Sand & perspective road -->
      <rect x="20" y="124" width="180" height="76" fill="#E8D1A7" />
      <path d="M96 124 H124 L176 200 H44 Z" fill="#504C47" />
      <path d="M108 124 H112 L117 200 H103 Z" fill="#FBF9F4" fill-opacity="0.7" />
      <!-- Checkered start stripe -->
      <rect x="66" y="176" width="88" height="6" fill="#C63D2B" fill-opacity="0.85" />
      <!-- Beach buggy -->
      <rect x="83" y="149" width="12" height="20" rx="3" fill="#1B1917" />
      <rect x="125" y="149" width="12" height="20" rx="3" fill="#1B1917" />
      <path d="M90 162 L94 140 H126 L130 162 Z" fill="#C63D2B" stroke="#2A2622" stroke-width="2" />
      <rect x="106" y="140" width="8" height="22" fill="#FBF9F4" />
      <path d="M97 140 L101 126 H119 L123 140" stroke="#2A2622" stroke-width="2.5" stroke-linecap="round" />
      <circle cx="110" cy="134" r="5" fill="#FBF9F4" stroke="#2A2622" stroke-width="1.5" />
      <!-- Palm silhouette -->
      <line x1="46" y1="126" x2="50" y2="96" stroke="#7A5438" stroke-width="4" stroke-linecap="round" />
      <path d="M50 96 Q36 90 30 100 M50 96 Q48 80 60 82 M50 96 Q64 90 70 100" stroke="#235D41" stroke-width="4" stroke-linecap="round" />
    </svg>
  `;
}

function wordSearchArtwork() {
  return `
    <svg viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Word search grid with highlighted words">
      <rect x="24" y="24" width="172" height="172" rx="4" fill="#FBF9F4" stroke="#2A2622" stroke-width="3" />
      <!-- Subtle grid lines -->
      <g stroke="#D6CFC1" stroke-width="1.5">
        <line x1="67" y1="24" x2="67" y2="196" />
        <line x1="110" y1="24" x2="110" y2="196" />
        <line x1="153" y1="24" x2="153" y2="196" />
        <line x1="24" y1="67" x2="196" y2="67" />
        <line x1="24" y1="110" x2="196" y2="110" />
        <line x1="24" y1="153" x2="196" y2="153" />
      </g>
      <!-- Highlighter strokes -->
      <line x1="45" y1="45" x2="175" y2="175" stroke="#C63D2B" stroke-opacity="0.28" stroke-width="26" stroke-linecap="round" />
      <line x1="45" y1="131" x2="131" y2="131" stroke="#235D41" stroke-opacity="0.28" stroke-width="24" stroke-linecap="round" />
      <!-- Letters -->
      <g fill="#2A2622" font-family="Abadi, 'Abadi MT', system-ui, sans-serif" font-size="22" font-weight="600" text-anchor="middle" dominant-baseline="central">
        <text x="45.5" y="45.5">F</text>
        <text x="88.5" y="45.5">K</text>
        <text x="131.5" y="45.5">P</text>
        <text x="174.5" y="45.5">M</text>

        <text x="45.5" y="88.5">R</text>
        <text x="88.5" y="88.5">I</text>
        <text x="131.5" y="88.5">L</text>
        <text x="174.5" y="88.5">A</text>

        <text x="45.5" y="131.5">S</text>
        <text x="88.5" y="131.5">E</text>
        <text x="131.5" y="131.5">N</text>
        <text x="174.5" y="131.5">O</text>

        <text x="45.5" y="174.5">T</text>
        <text x="88.5" y="174.5">U</text>
        <text x="131.5" y="174.5">B</text>
        <text x="174.5" y="174.5">D</text>
      </g>
    </svg>
  `;
}

export const GAMES = [
  {
    id: 'x-and-o',
    title: 'X and O',
    tagline:
      'Play a friend on the same screen or test yourself against four AI levels, from a relaxed Beginner to an unbeatable World-class engine.',
    status: 'playable',
    category: 'Classic',
    players: '1–2 players',
    modesSummary: 'Local 2-player or 4 AI levels',
    artwork: xoArtwork,
    load: () => import('./x-and-o/index.js'),
  },
  {
    id: 'draughts',
    title: 'Draughts',
    tagline:
      'Interactive 3D board with 8×8 Classic and 10×10 International rules, bishop-style flying kings, forced-capture toggle, and four AI levels.',
    status: 'playable',
    category: 'Strategy',
    players: '1–2 players',
    modesSummary: '8×8 & 10×10, local or 4 AI levels',
    artwork: draughtsArtwork,
    load: () => import('./draughts/index.js'),
  },
  {
    id: 'buggy-dash',
    title: 'Buggy Dash',
    tagline:
      '3D beach kart racer with three coastal tracks, power-up crates, boost pads, and four AI difficulty tiers.',
    status: 'playable',
    category: 'Arcade',
    players: '1 player',
    modesSummary: '3 tracks, power-ups, 4 AI tiers',
    artwork: buggyArtwork,
    load: () => import('./buggy-dash/index.js'),
  },
  {
    id: 'word-search',
    title: 'Word Search Explorer',
    tagline:
      'Five themed explorer packs across 15 levels, with draggable highlighter strokes, hints, and 8×8 to 12×12 grids.',
    status: 'playable',
    category: 'Puzzle',
    players: '1 player',
    modesSummary: '5 packs, 15 levels, 3 grid sizes',
    artwork: wordSearchArtwork,
    load: () => import('./word-search/index.js'),
  },
  {
    id: 'three-bombs',
    title: '3 Bombs 3 Lives',
    tagline:
      'Couples and party challenge from TikTok: pick safe items from the tray, dodge hidden bombs, and outlast three lives.',
    status: 'playable',
    category: 'Party',
    players: '1–2 players',
    modesSummary: 'Pass & play, Solo, or Online room',
    artwork: () => `
      <svg viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="3 Bombs 3 Lives tray">
        <rect x="24" y="24" width="172" height="172" rx="8" fill="#FBF9F4" stroke="#2A2622" stroke-width="3" />
        <circle cx="72" cy="76" r="20" fill="#E1ECE6" stroke="#235D41" stroke-width="2.5" />
        <circle cx="110" cy="76" r="20" fill="#F7E5E2" stroke="#C63D2B" stroke-width="2.5" />
        <circle cx="148" cy="76" r="20" fill="#EBE6DA" stroke="#2A2622" stroke-width="2.5" />
        <circle cx="72" cy="126" r="20" fill="#EBE6DA" stroke="#2A2622" stroke-width="2.5" />
        <circle cx="110" cy="126" r="20" fill="#E1ECE6" stroke="#235D41" stroke-width="2.5" />
        <circle cx="148" cy="126" r="20" fill="#F7E5E2" stroke="#C63D2B" stroke-width="2.5" />
        <text x="110" y="176" fill="#C63D2B" font-family="Abadi, system-ui, sans-serif" font-size="18" font-weight="700" text-anchor="middle">3 BOMBS · 3 LIVES</text>
      </svg>
    `,
    load: () => import('./three-bombs/index.js'),
  },
  {
    id: 'run-dino-run',
    title: 'Run Dino Run',
    tagline:
      'Desert endless runner inspired by GDevelop: tap or press Space to jump cacti and duck under swooping birds.',
    status: 'playable',
    category: 'Arcade',
    players: '1 player',
    modesSummary: 'Jump, duck, speed scaling, best score',
    artwork: () => `
      <svg viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Run Dino Run desert runner">
        <rect x="20" y="20" width="180" height="180" rx="6" fill="#F3E4C8" stroke="#2A2622" stroke-width="3" />
        <path d="M20 156 H200" stroke="#2A2622" stroke-width="3" />
        <rect x="52" y="104" width="44" height="52" rx="8" fill="#235D41" stroke="#2A2622" stroke-width="2.5" />
        <rect x="144" y="122" width="24" height="34" rx="5" fill="#235D41" stroke="#2A2622" stroke-width="2.5" />
        <text x="110" y="64" fill="#1B1917" font-family="Abadi, system-ui, sans-serif" font-size="22" font-weight="700" text-anchor="middle">RUN DINO RUN</text>
      </svg>
    `,
    load: () => import('./run-dino-run/index.js'),
  },
];

/**
 * Empty slots reserved for upcoming games.
 */
export const FUTURE_SLOTS = [];

export function getGameById(id) {
  return GAMES.find((game) => game.id === id) || null;
}
