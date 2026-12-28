/**
 * Supabase configuration for PlayDeck online multiplayer, verified email auth,
 * and cloud Elo leaderboards.
 *
 * Fill in your project's URL and anon public key from:
 * Supabase Dashboard > Project Settings > API
 *
 * PlayDeck continues to work offline with local profiles until these are set.
 */

export const SUPABASE_CONFIG = {
  url: 'https://qphbpjmosdzfoytodwou.supabase.co',
  anonKey: 'sb_publishable_TekRItvYqzYeY2ddTML_Sw_cSDb-fYz',
};

export function isSupabaseConfigured(cfg = SUPABASE_CONFIG) {
  return Boolean(
    cfg &&
      typeof cfg.url === 'string' &&
      cfg.url.startsWith('https://') &&
      typeof cfg.anonKey === 'string' &&
      cfg.anonKey.length > 20
  );
}

let supabaseClientPromise = null;

export async function getSupabaseClient(cfg = SUPABASE_CONFIG) {
  if (!isSupabaseConfigured(cfg)) return null;
  if (!supabaseClientPromise) {
    supabaseClientPromise = import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')
      .then(({ createClient }) => createClient(cfg.url, cfg.anonKey))
      .catch(() => null);
  }
  return supabaseClientPromise;
}
