import { sound } from './core/sound.js';
import { storage } from './core/storage.js';
import { getGameById } from './games/registry.js';
import { navigate, startRouter } from './router.js';
import { renderHub } from './views/hub.js';

const mainEl = document.getElementById('main-content');
const navHubBtn = document.getElementById('nav-hub-btn');
const soundToggleBtn = document.getElementById('sound-toggle-btn');
const guideDialog = document.getElementById('guide-dialog');
const openGuideBtn = document.getElementById('open-guide-btn');
const closeGuideBtn = document.getElementById('close-guide-btn');
const doneGuideBtn = document.getElementById('done-guide-btn');

// Sound toggle setup
function syncSoundButton() {
  soundToggleBtn.setAttribute('aria-pressed', String(sound.enabled));
  soundToggleBtn.setAttribute(
    'aria-label',
    sound.enabled ? 'Mute sound effects' : 'Enable sound effects'
  );
}

soundToggleBtn.addEventListener('click', () => {
  sound.toggle();
  syncSoundButton();
});
syncSoundButton();

// Add-a-Game developer guide modal
function openGuide() {
  if (typeof guideDialog.showModal === 'function') {
    guideDialog.showModal();
  } else {
    guideDialog.setAttribute('open', '');
  }
}

function closeGuide() {
  if (typeof guideDialog.close === 'function') {
    guideDialog.close();
  } else {
    guideDialog.removeAttribute('open');
  }
}

openGuideBtn.addEventListener('click', openGuide);
closeGuideBtn.addEventListener('click', closeGuide);
doneGuideBtn.addEventListener('click', closeGuide);
guideDialog.addEventListener('click', (e) => {
  if (e.target === guideDialog) closeGuide();
});

// Shared context passed to every game mounted by PlayDeck
const gameContext = {
  storage,
  sound,
  navigateHome: () => navigate('/'),
  openGuide,
};

startRouter(async (route) => {
  if (route.view === 'hub') {
    document.title = 'PlayDeck';
    navHubBtn.classList.add('is-active');
    navHubBtn.setAttribute('aria-current', 'page');
    return renderHub(mainEl, { openGuide, storage });
  }

  navHubBtn.classList.remove('is-active');
  navHubBtn.removeAttribute('aria-current');

  const game = getGameById(route.gameId);
  if (!game || game.status !== 'playable') {
    document.title = 'Not found — PlayDeck';
    mainEl.innerHTML = `
      <div class="route-state">
        <h2>Game not found</h2>
        <p>Nothing is registered at <code>${route.gameId}</code>.</p>
        <a href="#/" class="btn btn-primary">Back to library</a>
      </div>
    `;
    return null;
  }

  document.title = `${game.title} — PlayDeck`;
  mainEl.innerHTML = `
    <div class="route-state">
      <h2>Opening ${game.title}…</h2>
    </div>
  `;

  try {
    const mod = await game.load();
    if (typeof mod.default !== 'function') {
      throw new Error(`Game "${game.id}" must export a default mount(container, ctx) function.`);
    }
    return mod.default(mainEl, gameContext);
  } catch (err) {
    console.error(`Failed to load game "${game.id}":`, err);
    mainEl.innerHTML = `
      <div class="route-state">
        <p class="eyebrow">Error</p>
        <h2>Could not load ${game.title}</h2>
        <p>${err.message}</p>
        <a href="#/" class="btn btn-primary">Back to All Games</a>
      </div>
    `;
    return null;
  }
});
