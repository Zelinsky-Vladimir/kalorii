import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DESKTOP_AUTH_PAGE, desktop } from './desktop';
import { cleanEnv, parseAuthLink } from './authLink';

// cleanEnv: в сборке для Windows ключи приходили с невидимым BOM в начале, и вход ломался
const url = cleanEnv(import.meta.env.VITE_SUPABASE_URL as string | undefined);
const key = cleanEnv(
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined,
);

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

/**
 * Вход через Google.
 * На сайте и в PWA страница Google открывается в этом же окне и возвращает обратно.
 * В приложении для Windows — в обычном браузере (Google не пускает во встроенные окна),
 * а код входа возвращается в приложение ссылкой kalorii://auth. Тогда функция вернёт 'external'.
 */
export async function signInWithGoogle(): Promise<'redirect' | 'external'> {
  if (!supabase) throw new Error('Синхронизация не настроена');
  if (desktop) {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: DESKTOP_AUTH_PAGE, skipBrowserRedirect: true },
    });
    if (error) throw error;
    await desktop.openExternal(data.url);
    return 'external';
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname },
  });
  if (error) throw error;
  return 'redirect';
}

/** Код входа, пришедший в приложение для Windows ссылкой kalorii://auth?code=… */
export async function finishDesktopSignIn(link: string): Promise<void> {
  if (!supabase) return;
  const parsed = parseAuthLink(link);
  if (!parsed) return;
  if ('error' in parsed) throw new Error(parsed.error);
  const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}
