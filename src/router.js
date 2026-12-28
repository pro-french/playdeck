/**
 * Lightweight hash router supporting mount/unmount cleanup lifecycles.
 * Routes:
 *   #/                 -> Hub library
 *   #/play/<gameId>    -> Active game
 */

export function parseRoute(hash = window.location.hash) {
  const cleaned = hash.replace(/^#/, '') || '/';
  const match = cleaned.match(/^\/play\/([a-z0-9-]+)\/?$/i);
  if (match) {
    return { view: 'game', gameId: match[1].toLowerCase() };
  }
  if (cleaned === '/feed' || cleaned === '/feed/') return { view: 'feed', gameId: null };
  if (cleaned === '/challenges' || cleaned === '/challenges/') return { view: 'challenges', gameId: null };
  if (cleaned === '/profile' || cleaned === '/profile/') return { view: 'profile', gameId: null };
  if (cleaned === '/settings' || cleaned === '/settings/') return { view: 'settings', gameId: null };
  if (cleaned === '/auth' || cleaned === '/auth/') return { view: 'auth', gameId: null };
  return { view: 'hub', gameId: null };
}

export function navigate(path) {
  const target = path.startsWith('#') ? path : `#${path}`;
  if (window.location.hash === target) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return;
  }
  window.location.hash = target;
}

export function startRouter(onRoute) {
  let cleanup = null;

  const handleChange = async () => {
    if (typeof cleanup === 'function') {
      try {
        cleanup();
      } catch (err) {
        console.error('Error during route cleanup:', err);
      }
      cleanup = null;
    }

    const route = parseRoute();
    const result = await onRoute(route);
    if (typeof result === 'function') {
      cleanup = result;
    }
  };

  window.addEventListener('hashchange', handleChange);
  handleChange();

  return () => {
    window.removeEventListener('hashchange', handleChange);
    if (typeof cleanup === 'function') cleanup();
  };
}
