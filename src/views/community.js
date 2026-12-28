import { GAMES } from '../games/registry.js';

const FEED_KEY = 'community:feed';
const CHALLENGES_KEY = 'community:challenges';

const DEFAULT_FEED = [
  {
    id: 'f1',
    author: 'Player 1',
    badge: 'Room',
    title: 'Hosted an X and O online room',
    detail: 'Share a 6-character code from the X and O Online tab to play live.',
    time: 'Today',
  },
  {
    id: 'f2',
    author: 'Cracker Bomb',
    badge: 'Challenge',
    title: 'Custom bomb trays are live',
    detail: 'Switch Placement to Set bombs to plant your own tray before starting.',
    time: 'Today',
  },
  {
    id: 'f3',
    author: 'Run Dino Run',
    badge: 'Arcade',
    title: 'High-speed desert runs recorded',
    detail: 'Duck under swooping birds and beat your weekly best score.',
    time: 'This week',
  },
];

const DEFAULT_CHALLENGES = [
  { id: 'c1', game: 'x-and-o', title: 'Win 3 X and O rounds', status: 'Active', reward: '+25 Elo target' },
  { id: 'c2', game: 'three-bombs', title: 'Survive a custom Set bombs tray', status: 'Active', reward: 'Party badge' },
  { id: 'c3', game: 'draughts', title: 'Promote a flying king in 8x8', status: 'Completed', reward: 'Strategy clear' },
];

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCommunityView(container, { tab, storage, profiles, auth, sound, navigate }) {
  let feedItems = storage.get(FEED_KEY, DEFAULT_FEED) || DEFAULT_FEED;
  let challenges = storage.get(CHALLENGES_KEY, DEFAULT_CHALLENGES) || DEFAULT_CHALLENGES;
  let challengeFilter = 'All'; // 'All' | 'Active' | 'Completed'
  let authMode = 'login'; // 'login' | 'signup' | 'reset'
  let authMessage = '';
  let authError = '';

  const activeProfile = profiles ? profiles.getActive() : null;
  const session = auth ? auth.getSession() : null;

  function renderFeedTab() {
    container.innerHTML = `
      <section class="cc-shell">
        <div class="cc-head">
          <div>
            <h1>Feed</h1>
            <p class="cc-sub">Local match highlights, room invites, and challenge notes.</p>
          </div>
          <button type="button" class="btn btn-primary" id="cc-post-highlight-btn">Post highlight</button>
        </div>

        <form class="cc-composer" id="cc-composer-form">
          <input type="text" class="players-input" id="cc-note-input" maxlength="120" placeholder="Share a match clip note or room code..." />
          <button type="submit" class="btn btn-secondary">Add to feed</button>
        </form>

        <div class="cc-list">
          ${feedItems
            .map(
              (item) => `
            <article class="cc-card">
              <div class="cc-card-top">
                <span class="cc-tag">${escapeHtml(item.badge)}</span>
                <span class="cc-time">${escapeHtml(item.time)}</span>
              </div>
              <h2>${escapeHtml(item.title)}</h2>
              <p>${escapeHtml(item.detail)}</p>
              <span class="cc-author">${escapeHtml(item.author)}</span>
            </article>
          `
            )
            .join('')}
        </div>
      </section>
    `;

    const form = container.querySelector('#cc-composer-form');
    const input = container.querySelector('#cc-note-input');
    const quickBtn = container.querySelector('#cc-post-highlight-btn');

    const pushNote = (text) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      const authorName = activeProfile?.name || 'Player 1';
      feedItems = [
        {
          id: `f_${Date.now()}`,
          author: authorName,
          badge: 'Highlight',
          title: clean,
          detail: `Logged on ${authorName}'s profile.`,
          time: 'Just now',
        },
        ...feedItems,
      ];
      storage.set(FEED_KEY, feedItems);
      sound.playTick();
      renderFeedTab();
    };

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        pushNote(input?.value);
      });
    }
    if (quickBtn) {
      quickBtn.addEventListener('click', () => {
        const g = GAMES[Math.floor(Math.random() * GAMES.length)];
        pushNote(`Ready for a ${g.title} match`);
      });
    }
  }

  function renderChallengesTab() {
    const visible =
      challengeFilter === 'All'
        ? challenges
        : challenges.filter((c) => c.status === challengeFilter);

    container.innerHTML = `
      <section class="cc-shell">
        <div class="cc-head">
          <div>
            <h1>Challenges</h1>
            <p class="cc-sub">Weekly objectives across your PlayDeck games.</p>
          </div>
          <div class="filter-group" role="group" aria-label="Filter challenges">
            ${['All', 'Active', 'Completed']
              .map(
                (f) =>
                  `<button type="button" class="filter-btn" data-cfilter="${f}" aria-pressed="${challengeFilter === f}">${f}</button>`
              )
              .join('')}
          </div>
        </div>

        <div class="cc-list">
          ${visible
            .map(
              (c) => `
            <article class="cc-card cc-challenge-row">
              <div>
                <span class="cc-tag">${escapeHtml(c.status)}</span>
                <h2>${escapeHtml(c.title)}</h2>
                <span class="cc-author">${escapeHtml(c.reward)}</span>
              </div>
              <div class="cc-challenge-actions">
                <a href="#/play/${escapeHtml(c.game)}" class="btn btn-secondary">Play</a>
                <button type="button" class="btn btn-primary" data-toggle-challenge="${escapeHtml(c.id)}">
                  ${c.status === 'Completed' ? 'Reopen' : 'Complete'}
                </button>
              </div>
            </article>
          `
            )
            .join('')}
        </div>
      </section>
    `;

    container.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        challengeFilter = btn.dataset.cfilter;
        renderChallengesTab();
      });
    });

    container.querySelectorAll('[data-toggle-challenge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleChallenge;
        challenges = challenges.map((c) =>
          c.id === id ? { ...c, status: c.status === 'Completed' ? 'Active' : 'Completed' } : c
        );
        storage.set(CHALLENGES_KEY, challenges);
        sound.playTick();
        renderChallengesTab();
      });
    });
  }

  function renderProfileTab() {
    const summary = activeProfile && profiles ? profiles.getSummary(activeProfile) : { wins: 0, losses: 0, draws: 0 };
    const rows = profiles ? profiles.getLeaderboard() : [];

    container.innerHTML = `
      <section class="cc-shell">
        <div class="cc-profile-card">
          <div class="cc-profile-top">
            <span class="cc-avatar" style="background:${activeProfile?.accent || '#3B82F6'};" aria-hidden="true"></span>
            <div>
              <h1>${escapeHtml(activeProfile?.name || 'Player 1')}</h1>
              <p class="cc-sub">${escapeHtml(session?.user?.email || activeProfile?.email || 'Local device profile')}</p>
            </div>
            <span class="cc-elo-pill">${activeProfile?.rating ?? 1000} Elo</span>
          </div>
          <div class="cc-stats-row">
            <span>${summary.wins}W</span>
            <span>${summary.losses}L</span>
            <span>${summary.draws}D</span>
          </div>
          <div class="cc-actions-row">
            <button type="button" class="btn btn-primary" id="cc-open-auth-btn">
              ${session?.user ? 'Account & Sign out' : 'Sign in / Sign up'}
            </button>
            <button type="button" class="btn btn-secondary" id="cc-open-players-btn">Manage profiles</button>
          </div>
        </div>

        <div class="rankings-section">
          <h2 class="rankings-title">Standings</h2>
          <table class="rankings-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th class="rankings-num">Elo</th>
                <th class="rankings-num">Record</th>
              </tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td>${escapeHtml(r.name)}</td>
                  <td class="rankings-num ranking-rating">${r.rating}</td>
                  <td class="rankings-num">${r.wins}W ${r.losses}L ${r.draws}D</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;

    const authBtn = container.querySelector('#cc-open-auth-btn');
    if (authBtn) authBtn.addEventListener('click', () => navigate('/auth'));

    const playersBtn = container.querySelector('#cc-open-players-btn');
    if (playersBtn) {
      playersBtn.addEventListener('click', () => {
        document.getElementById('open-players-btn')?.click();
      });
    }
  }

  function renderSettingsTab() {
    const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    container.innerHTML = `
      <section class="cc-shell">
        <div class="cc-head">
          <div>
            <h1>Settings</h1>
            <p class="cc-sub">Theme, audio, account session, and app preferences.</p>
          </div>
        </div>

        <div class="cc-list">
          <div class="cc-card cc-challenge-row">
            <div>
              <h2>Appearance</h2>
              <p>Switch between Dark Blue and Light paper-and-ink modes.</p>
            </div>
            <div class="filter-group" role="group" aria-label="Color theme">
              <button type="button" class="filter-btn" data-theme-choice="dark" aria-pressed="${currentTheme === 'dark'}">Dark</button>
              <button type="button" class="filter-btn" data-theme-choice="light" aria-pressed="${currentTheme === 'light'}">Light</button>
            </div>
          </div>

          <div class="cc-card cc-challenge-row">
            <div>
              <h2>Sound effects</h2>
              <p>Synthesized clicks, wins, and bomb audio cues.</p>
            </div>
            <button type="button" class="btn btn-secondary" id="cc-sound-btn">
              ${sound.enabled ? 'Sound on' : 'Sound off'}
            </button>
          </div>

          <div class="cc-card cc-challenge-row">
            <div>
              <h2>Supabase account</h2>
              <p>${session?.user ? `Signed in as ${escapeHtml(session.user.email)}` : 'Not signed in to cloud auth.'}</p>
            </div>
            <button type="button" class="btn btn-primary" id="cc-go-auth-btn">
              ${session?.user ? 'Manage account' : 'Login / Sign up'}
            </button>
          </div>
        </div>
      </section>
    `;

    container.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.themeChoice === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        document.documentElement.style.colorScheme = next;
        storage.set('theme:mode', next);
        sound.playTick();
        renderSettingsTab();
      });
    });

    container.querySelector('#cc-sound-btn')?.addEventListener('click', () => {
      sound.toggle();
      document.getElementById('sound-toggle-btn')?.setAttribute('aria-pressed', String(sound.enabled));
      renderSettingsTab();
    });

    container.querySelector('#cc-go-auth-btn')?.addEventListener('click', () => navigate('/auth'));
  }

  function renderAuthTab() {
    container.innerHTML = `
      <section class="cc-shell cc-auth-shell">
        <div class="cc-head">
          <div>
            <h1>Account</h1>
            <p class="cc-sub">Sign in, create an account, or reset your password with Supabase Auth.</p>
          </div>
        </div>

        <div class="filter-group" role="group" aria-label="Auth mode">
          <button type="button" class="filter-btn" data-amode="login" aria-pressed="${authMode === 'login'}">Login</button>
          <button type="button" class="filter-btn" data-amode="signup" aria-pressed="${authMode === 'signup'}">Sign up</button>
          <button type="button" class="filter-btn" data-amode="reset" aria-pressed="${authMode === 'reset'}">Forgot password</button>
        </div>

        ${
          session?.user
            ? `
          <div class="cc-card">
            <h2>Signed in</h2>
            <p>${escapeHtml(session.user.email)}</p>
            <div class="cc-actions-row">
              <button type="button" class="btn btn-secondary" id="cc-signout-btn">Sign out</button>
            </div>
          </div>
        `
            : `
          <form class="cc-card cc-form" id="cc-auth-form">
            ${
              authMode === 'signup'
                ? `<input type="text" class="players-input" id="cc-auth-name" placeholder="Display name" maxlength="32" />`
                : ''
            }
            <input type="email" class="players-input" id="cc-auth-email" placeholder="Email address" required />
            ${
              authMode !== 'reset'
                ? `<input type="password" class="players-input" id="cc-auth-password" placeholder="Password" required />`
                : ''
            }
            ${authError ? `<p class="players-error">${escapeHtml(authError)}</p>` : ''}
            ${authMessage ? `<p class="cc-ok">${escapeHtml(authMessage)}</p>` : ''}
            <button type="submit" class="btn btn-primary">
              ${authMode === 'login' ? 'Login' : authMode === 'signup' ? 'Register' : 'Send reset email'}
            </button>
            <div class="cc-actions-row">
              <button type="button" class="btn btn-secondary" data-oauth="google">Continue with Google</button>
              <button type="button" class="btn btn-secondary" data-oauth="github">Continue with GitHub</button>
            </div>
          </form>
        `
        }
      </section>
    `;

    container.querySelectorAll('[data-oauth]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        authError = '';
        authMessage = '';
        const provider = btn.dataset.oauth;
        if (!auth || !auth.isAvailable()) {
          authError = 'Supabase Auth is not configured.';
          renderAuthTab();
          return;
        }
        const res = await auth.signInWithProvider(provider);
        if (!res.ok) {
          authError = res.error;
          renderAuthTab();
        }
      });
    });

    container.querySelectorAll('[data-amode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        authMode = btn.dataset.amode;
        authError = '';
        authMessage = '';
        renderAuthTab();
      });
    });

    container.querySelector('#cc-signout-btn')?.addEventListener('click', async () => {
      if (auth) await auth.signOut();
      authMessage = 'Signed out.';
      renderAuthTab();
    });

    container.querySelector('#cc-auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      authError = '';
      authMessage = '';
      const email = container.querySelector('#cc-auth-email')?.value.trim() || '';
      const password = container.querySelector('#cc-auth-password')?.value || '';
      const name = container.querySelector('#cc-auth-name')?.value.trim() || '';

      if (!auth || !auth.isAvailable()) {
        authError = 'Supabase Auth is not configured.';
        renderAuthTab();
        return;
      }

      if (authMode === 'login') {
        const res = await auth.signIn(email, password);
        if (!res.ok) authError = res.error;
        else authMessage = 'Signed in.';
      } else if (authMode === 'signup') {
        const res = await auth.signUp(email, password, name);
        if (!res.ok) authError = res.error;
        else authMessage = res.needsConfirmation ? 'Check your email to confirm your account.' : 'Account created.';
      } else {
        const res = await auth.resetPassword(email);
        if (!res.ok) authError = res.error;
        else authMessage = 'Password reset email sent.';
      }
      renderAuthTab();
    });
  }

  if (tab === 'feed') renderFeedTab();
  else if (tab === 'challenges') renderChallengesTab();
  else if (tab === 'profile') renderProfileTab();
  else if (tab === 'settings') renderSettingsTab();
  else renderAuthTab();

  return () => {};
}
