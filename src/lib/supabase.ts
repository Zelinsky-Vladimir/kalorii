import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
  | string
  | undefined;

/** null, если ключи Supabase не заданы: тогда приложение просто работает без синхронизации */
export const supabase: SupabaseClient | null =
  url && key && !url.includes('xxxx')
    ? createClient(url, key, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export const syncConfigured = supabase !== null;

/** Вход через Google: страница Google откроется в этом же окне и вернёт обратно */
export async function signInWithGoogle(): Promise<void> {
  if (!supabase) throw new Error('Синхронизация не настроена');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}
