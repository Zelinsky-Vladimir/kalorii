/**
 * Значение из настроек сборки без мусора по краям.
 * Секреты, заданные из PowerShell, могут прийти с невидимым символом BOM (U+FEFF) в начале.
 * С ним ключ попадает в заголовок apikey, и браузер отказывается отправлять запрос вообще:
 * так в приложении для Windows ломался вход через Google.
 */
export function cleanEnv(value: string | undefined): string | undefined {
  const v = value?.replace(/^﻿/, '').trim();
  return v || undefined;
}

export type AuthLink = { code: string } | { error: string } | null;

/**
 * Разбор ссылки kalorii://auth?code=…, с которой браузер возвращает в приложение для Windows.
 * Windows может добавить косую черту (kalorii://auth/?code=…) — это та же ссылка.
 * null — ссылка не про вход.
 */
export function parseAuthLink(link: string): AuthLink {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'kalorii:' || url.hostname !== 'auth') return null;
  const params = url.searchParams;
  const error = params.get('error_description') ?? params.get('error');
  if (error) return { error };
  const code = params.get('code');
  return code ? { code } : null;
}
