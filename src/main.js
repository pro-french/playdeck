import { createAuthService } from './core/auth.js';
import { multiplayer } from './core/multiplayer.js';
import { createProfileStore, isValidEmail, normalizeEmail } from './core/profiles.js';
import { sound } from './core/sound.js';
import { storage } from './core/storage.js';
import { getGameById } from './games/registry.js';
import { navigate, startRouter } from './router.js';
import { renderCommunityView } from './views/community.js';
import { renderHub } from './views/hub.js';

const profiles = createProfileStore(storage);
const auth = createAuthService(storage);
auth.init().catch(() => {});

const THEME_KEY = 'theme:mode';
function applyTheme(mode) {
  const next = mode === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.style.colorScheme = next;
  storage.set(THEME_KEY, next);
}
applyTheme(storage.get(THEME_KEY, 'dark'));

window.addEventListener('error', (event) => {
  console.error('PlayDeck runtime error:', event.error || event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  console.error('PlayDeck unhandled rejection:', event.reason);
});

const mainEl = document.getElementById('main-content');
const navHubBtn = document.getElementById('nav-hub-btn');
const soundToggleBtn = document.getElementById('sound-toggle-btn');
const installAppBtn = document.getElementById('install-app-btn');
const guideDialog = document.getElementById('guide-dialog');
const openGuideBtn = document.getElementById('open-guide-btn');
const closeGuideBtn = document.getElementById('close-guide-btn');
const doneGuideBtn = document.getElementById('done-guide-btn');
const playersDialog = document.getElementById('players-dialog');
const openPlayersBtn = document.getElementById('open-players-btn');
const closePlayersBtn = document.getElementById('close-players-btn');
const donePlayersBtn = document.getElementById('done-players-btn');
const playersCreateForm = document.getElementById('players-create-form');
const playersNameInput = document.getElementById('players-name-input');
const playersEmailInput = document.getElementById('players-email-input');
const playersErrorEl = document.getElementById('players-error');
const playersListEl = document.getElementById('players-list');
const fullscreenToggleBtn = document.getElementById('fullscreen-toggle-btn');

let pseudoFullscreen = false;
let gameFocusBar = null;

function isFullscreenActive() {
  return Boolean(document.fullscreenElement || pseudoFullscreen);
}

async function lockLandscapeIfSupported() {
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      await screen.orientation.lock('landscape');
    }
  } catch {
    // Ignore orientation lock rejections on desktop or locked WebViews
  }
}

function unlockOrientationIfSupported() {
  try {
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
      screen.orientation.unlock();
    }
  } catch {
    // Ignore unlock errors
  }
}

function syncFullscreenUi() {
  const active = isFullscreenActive();
  document.body.classList.toggle('is-game-fullscreen', active);
  if (fullscreenToggleBtn) {
    fullscreenToggleBtn.setAttribute('aria-pressed', String(active));
    fullscreenToggleBtn.textContent = active ? 'Exit full screen' : 'Full screen';
  }
  if (active && !gameFocusBar) {
    gameFocusBar = document.createElement('div');
    gameFocusBar.className = 'game-focus-bar';
    gameFocusBar.innerHTML = `
      <button type="button" class="btn btn-secondary game-focus-back">&larr; Back</button>
      <button type="button" class="btn btn-secondary game-focus-exit">Exit full screen</button>
    `;
    gameFocusBar.querySelector('.game-focus-back')?.addEventListener('click', async () => {
      await exitGameFullscreen();
      navigate('/');
    });
    gameFocusBar.querySelector('.game-focus-exit')?.addEventListener('click', () => {
      exitGameFullscreen();
    });
    document.body.appendChild(gameFocusBar);
  } else if (!active && gameFocusBar) {
    gameFocusBar.remove();
    gameFocusBar = null;
  }
}

async function enterGameFullscreen() {
  const target = mainEl || document.documentElement;
  if (typeof target.requestFullscreen === 'function' && !document.fullscreenElement) {
    try {
      await target.requestFullscreen();
    } catch {
      pseudoFullscreen = true;
    }
  } else {
    pseudoFullscreen = true;
  }
  await lockLandscapeIfSupported();
  syncFullscreenUi();
}

async function exitGameFullscreen() {
  pseudoFullscreen = false;
  unlockOrientationIfSupported();
  if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
    try {
      await document.exitFullscreen();
    } catch {
      // Ignore exit errors
    }
  }
  syncFullscreenUi();
}

if (fullscreenToggleBtn) {
  fullscreenToggleBtn.addEventListener('click', () => {
    if (isFullscreenActive()) exitGameFullscreen();
    else enterGameFullscreen();
  });
}

document.addEventListener('fullscreenchange', syncFullscreenUi);

// PWA service worker registration and install prompt
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failures on unsupported origins
    });
  });
}

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installAppBtn) installAppBtn.classList.remove('is-hidden');
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (installAppBtn) installAppBtn.classList.add('is-hidden');
});

if (installAppBtn) {
  installAppBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    installAppBtn.classList.add('is-hidden');
  });
}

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

// Local player profiles modal
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setPlayersError(message) {
  if (!playersErrorEl) return;
  if (!message) {
    playersErrorEl.textContent = '';
    playersErrorEl.classList.add('is-hidden');
  } else {
    playersErrorEl.textContent = message;
    playersErrorEl.classList.remove('is-hidden');
  }
}

function syncPlayersButton() {
  if (!openPlayersBtn) return;
  const active = profiles.getActive();
  openPlayersBtn.textContent = active ? active.name : 'Players';
}

function renderPlayersList() {
  if (!playersListEl) return;
  const all = profiles.list();
  const activeId = profiles.getActiveId();

  playersListEl.innerHTML = all
    .map((p) => {
      const summary = profiles.getSummary(p);
      const isActive = p.id === activeId;
      const statsText = `${summary.wins}W ${summary.losses}L ${summary.draws}D`;
      const emailHtml = p.email ? `<span class="player-email">${escapeHtml(p.email)}</span>` : '';
      return `
        <div class="player-row${isActive ? ' is-active' : ''}" role="listitem" data-profile-id="${p.id}">
          <div class="player-main">
            <span class="player-swatch" style="background:${p.accent};" aria-hidden="true"></span>
            <div class="player-info">
              <span class="player-name">${escapeHtml(p.name)}</span>
              ${emailHtml}
              <span class="player-stats">${statsText}</span>
            </div>
          </div>
          <div class="player-actions">
            ${
              isActive
                ? '<span class="player-active-text">Active</span>'
                : `<button type="button" class="link-btn" data-action="switch" data-id="${p.id}">Use</button>`
            }
            <button type="button" class="link-btn" data-action="rename" data-id="${p.id}">Rename</button>
            ${
              all.length > 1
                ? `<button type="button" class="link-btn" data-action="delete" data-id="${p.id}">Delete</button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');
}

function openPlayers() {
  if (!playersDialog) return;
  setPlayersError('');
  renderPlayersList();
  if (typeof playersDialog.showModal === 'function') {
    playersDialog.showModal();
  } else {
    playersDialog.setAttribute('open', '');
  }
}

function closePlayers() {
  if (!playersDialog) return;
  setPlayersError('');
  if (typeof playersDialog.close === 'function') {
    playersDialog.close();
  } else {
    playersDialog.removeAttribute('open');
  }
}

if (openPlayersBtn) openPlayersBtn.addEventListener('click', openPlayers);
if (closePlayersBtn) closePlayersBtn.addEventListener('click', closePlayers);
if (donePlayersBtn) donePlayersBtn.addEventListener('click', closePlayers);
if (playersDialog) {
  playersDialog.addEventListener('click', (e) => {
    if (e.target === playersDialog) closePlayers();
  });
}

if (playersCreateForm) {
  playersCreateForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const rawName = playersNameInput.value.trim();
    const rawEmail = playersEmailInput ? normalizeEmail(playersEmailInput.value) : '';

    if (rawEmail && !isValidEmail(rawEmail)) {
      setPlayersError('Enter a valid email address or leave it blank.');
      return;
    }

    // Sign in directly if email already belongs to a saved profile
    if (rawEmail) {
      const existing = profiles.getByEmail(rawEmail);
      if (existing) {
        profiles.setActive(existing.id);
        playersNameInput.value = '';
        if (playersEmailInput) playersEmailInput.value = '';
        setPlayersError('');
        sound.playTick();
        renderPlayersList();
        return;
      }
    }

    if (!rawName) {
      setPlayersError('Enter a player name to register.');
      return;
    }

    const created = profiles.create(rawName, rawEmail);
    if (!created) {
      setPlayersError('Could not register profile.');
      return;
    }
    playersNameInput.value = '';
    if (playersEmailInput) playersEmailInput.value = '';
    setPlayersError('');
    sound.playTick();
    renderPlayersList();
  });
}

if (playersListEl) {
  playersListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'switch') {
      sound.playTick();
      profiles.setActive(id);
      renderPlayersList();
    } else if (action === 'rename') {
      const current = profiles.getById(id);
      if (!current) return;
      const nextName = window.prompt('Rename player:', current.name);
      if (nextName && nextName.trim()) {
        profiles.rename(id, nextName);
        sound.playTick();
        renderPlayersList();
      }
    } else if (action === 'delete') {
      const current = profiles.getById(id);
      if (!current) return;
      if (window.confirm(`Delete profile "${current.name}" and its saved stats?`)) {
        profiles.remove(id);
        sound.playTick();
        renderPlayersList();
      }
    }
  });
}

profiles.subscribe(() => {
  syncPlayersButton();
  if (playersDialog && playersDialog.open) {
    renderPlayersList();
  }
});
syncPlayersButton();

// Shared context passed to every game mounted by PlayDeck
const gameContext = {
  storage,
  sound,
  profiles,
  multiplayer,
  navigateHome: () => navigate('/'),
  openGuide,
};

startRouter(async (route) => {
  document.querySelectorAll('.app-bottom-nav a[data-nav]').forEach((a) => {
    const isMatch =
      (route.view === 'hub' && a.dataset.nav === 'hub') ||
      a.dataset.nav === route.view;
    a.classList.toggle('is-active', isMatch);
  });

  if (route.view === 'hub') {
    exitGameFullscreen();
    if (fullscreenToggleBtn) fullscreenToggleBtn.classList.add('is-hidden');
    document.title = 'PlayDeck';
    navHubBtn.classList.add('is-active');
    navHubBtn.setAttribute('aria-current', 'page');
    return renderHub(mainEl, { openGuide, storage, profiles });
  }

  if (
    route.view === 'feed' ||
    route.view === 'challenges' ||
    route.view === 'profile' ||
    route.view === 'settings' ||
    route.view === 'auth'
  ) {
    exitGameFullscreen();
    if (fullscreenToggleBtn) fullscreenToggleBtn.classList.add('is-hidden');
    navHubBtn.classList.remove('is-active');
    navHubBtn.removeAttribute('aria-current');
    const labels = {
      feed: 'Feed',
      challenges: 'Challenges',
      profile: 'Profile',
      settings: 'Settings',
      auth: 'Account',
    };
    document.title = `${labels[route.view]} | PlayDeck`;
    return renderCommunityView(mainEl, {
      tab: route.view,
      storage,
      profiles,
      auth,
      sound,
      navigate,
    });
  }

  if (fullscreenToggleBtn) fullscreenToggleBtn.classList.remove('is-hidden');
  navHubBtn.classList.remove('is-active');
  navHubBtn.removeAttribute('aria-current');

  const game = getGameById(route.gameId);
  if (!game || game.status !== 'playable') {
    document.title = 'Not found | PlayDeck';
    mainEl.innerHTML = `
      <div class="route-state">
        <h2>Game not found</h2>
        <p>Nothing is registered at <code>${route.gameId}</code>.</p>
        <a href="#/" class="btn btn-primary">Back to library</a>
      </div>
    `;
    return null;
  }

  document.title = `${game.title} | PlayDeck`;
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
        <h2>Could not load ${game.title}</h2>
        <p>${err.message}</p>
        <a href="#/" class="btn btn-primary">Back to All Games</a>
      </div>
    `;
    return null;
  }
});
