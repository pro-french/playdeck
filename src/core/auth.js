import { getSupabaseClient, isSupabaseConfigured } from './supabase-config.js';

const SESSION_KEY = 'auth:session';

export function createAuthService(storage) {
  let cachedSession = storage ? storage.get(SESSION_KEY, null) : null;
  let listeners = [];

  function emit() {
    for (const fn of listeners) {
      try {
        fn(cachedSession);
      } catch {
        // Ignore listener errors
      }
    }
  }

  async function init() {
    if (!isSupabaseConfigured()) return cachedSession;
    try {
      const client = await getSupabaseClient();
      if (!client || !client.auth) return cachedSession;
      const { data } = await client.auth.getSession();
      cachedSession = data?.session || null;
      if (storage) storage.set(SESSION_KEY, cachedSession);
      client.auth.onAuthStateChange((_event, session) => {
        cachedSession = session || null;
        if (storage) storage.set(SESSION_KEY, cachedSession);
        emit();
      });
    } catch {
      // Keep cached session offline
    }
    return cachedSession;
  }

  async function signIn(email, password) {
    if (!isSupabaseConfigured()) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const client = await getSupabaseClient();
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: error.message };
    cachedSession = data?.session || null;
    if (storage) storage.set(SESSION_KEY, cachedSession);
    emit();
    return { ok: true, session: cachedSession };
  }

  async function signUp(email, password, displayName = '') {
    if (!isSupabaseConfigured()) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const client = await getSupabaseClient();
    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}#/auth`
        : undefined;
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
        emailRedirectTo: redirectTo,
      },
    });
    if (error) return { ok: false, error: error.message };
    cachedSession = data?.session || null;
    if (storage) storage.set(SESSION_KEY, cachedSession);
    emit();
    return { ok: true, session: cachedSession, needsConfirmation: !data?.session };
  }

  async function signInWithProvider(provider) {
    if (!isSupabaseConfigured()) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const client = await getSupabaseClient();
    const redirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}#/auth`
        : undefined;
    const { error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  async function resetPassword(email) {
    if (!isSupabaseConfigured()) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const client = await getSupabaseClient();
    const { error } = await client.auth.resetPasswordForEmail(email);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  async function signOut() {
    if (isSupabaseConfigured()) {
      const client = await getSupabaseClient();
      await client.auth.signOut().catch(() => {});
    }
    cachedSession = null;
    if (storage) storage.set(SESSION_KEY, null);
    emit();
  }

  function getSession() {
    return cachedSession;
  }

  function subscribe(fn) {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((item) => item !== fn);
    };
  }

  return {
    init,
    signIn,
    signUp,
    resetPassword,
    signOut,
    getSession,
    subscribe,
    isAvailable: isSupabaseConfigured,
  };
}
