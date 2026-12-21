# PlayDeck

An extensible, zero-build browser game hub designed to host your growing collection of web games.

## Currently Hosted Games

### X and O (Tic-Tac-Toe)
- **Human vs. Human**: Local 2-player pass-and-play with alternating starter option.
- **Human vs. AI** with 4 distinct difficulty levels:
  - **Beginner** — relaxed and forgiving (mostly random moves).
  - **Amateur** — spots most direct wins/blocks, but misses forks and traps.
  - **Professional** — strong tactical play that always takes wins/blocks threats and plays minimax most turns.
  - **World-class** — mathematically unbeatable Minimax with Alpha-Beta pruning and varied tie-breaking.
- Choose `X` or `O`, persistent per-mode scoreboards & win streaks, animated SVG marks, winning beam overlay, synthesized Web Audio sound effects (toggleable), and keyboard shortcuts (Arrow keys + Enter, `R` for rematch, `Esc` for hub).

## Running Locally

Because PlayDeck uses native ES Modules (`type="module"`), serve the folder over HTTP:

```powershell
# Using the included zero-dependency Node server
node server.mjs

# Or using Python
python -m http.server 4173
```

Then open `http://127.0.0.1:4173` (or the printed URL).

## Running Unit Tests

```powershell
node --test tests/x-and-o.test.mjs
```

## Adding a New Game

1. Create `src/games/<your-game-id>/index.js` exporting a default `mount(container, ctx)` function:
   ```js
   export default function mount(container, { storage, sound, navigateHome }) {
     container.innerHTML = `<h1>My New Game</h1>`;
     // Optional cleanup called when the user leaves the game:
     return () => {};
   }
   ```
2. Register it in `src/games/registry.js`:
   ```js
   {
     id: 'my-game',
     title: 'My Game',
     tagline: 'Short description for the hub card.',
     status: 'playable',
     category: 'Arcade',
     players: '1 Player',
     accent: '#34D399',
     tags: ['High Score'],
     artwork: () => `<svg ...></svg>`,
     load: () => import('./my-game/index.js'),
   }
   ```
3. Reload the app — PlayDeck automatically displays your game card and routes it to `#/play/my-game`.
