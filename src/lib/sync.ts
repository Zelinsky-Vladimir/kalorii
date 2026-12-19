/*
 * Синхронизация с Supabase (offline-first).
 *
 * - Всё сначала пишется в IndexedDB с отметкой dirty = 1.
 * - push: несохранённые на сервере строки отправляются пачками (upsert).
 *   Сервер сам отбрасывает более старые версии (триггер в supabase/schema.sql).
 * - pull: докачиваем всё, что изменилось на сервере с прошлого раза (по server_updated_at),
 *   и применяем по правилу «последнее изменение побеждает».
 * - realtime: когда на другом устройстве что-то поменяли, сервер присылает сигнал → делаем pull.
 * - Запускается при входе, при появлении интернета, при возврате в приложение,
 *   после каждого локального изменения и раз в 5 минут.
 */
import { liveQuery } from 'dexie';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import type { Goals } from '../types';
import { db } from './db';
import { finishDesktopSignIn, supabase } from './supabase';
import { desktop } from './desktop';
import {
  canClearDirty,
  entryFromRemote,
  entryToRemote,
  favFromRemote,
  favToRemote,
  isMissingTable,
  foodFromRemote,
  foodToRemote,
  goalsFromRemote,
  goalsToRemote,
  pullSince,
  remoteWins,
  type RemoteCustomFood,
  type RemoteEntry,
  type RemoteFavorite,
  type RemoteGoals,
} from './syncCore';

export interface SyncUser {
  id: string;
  email: string;
  name?: string;
  avatar?: string;
}

export interface SyncStatus {
  state: 'off' | 'loading' | 'signed-out' | 'syncing' | 'idle' | 'offline' | 'error';
  user: SyncUser | null;
  lastSyncAt: number | null;
  pending: number;
  error?: string;
}

let status: SyncStatus = { state: supabase ? 'loading' : 'off', user: null, lastSyncAt: null, pending: 0 };
const listeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

/* ------------------------------------------------------------------ */

const PAGE = 1000;
const BATCH = 500;

async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined;
}
const setSetting = (key: string, value: unknown) => db.settings.put({ key, value });

/**
 * Таблица избранного на сервере есть? null — ещё не знаем, false — её не создали (supabase/schema.sql):
 * избранное тогда только на устройстве, остальное синхронизируется как обычно. Проверяем снова при каждом запуске.
 */
let favoritesOnServer: boolean | null = null;

async function pushFavorites(): Promise<void> {
  if (favoritesOnServer === false) return;
  const favs = await db.favorites.where('dirty').equals(1).toArray();
  if (!favs.length) return;
  const { error } = await supabase!.from('favorites').upsert(favs.map(favToRemote), { onConflict: 'user_id,food_id' });
  if (error) {
    if (isMissingTable(error)) {
      favoritesOnServer = false;
      return;
    }
    throw error;
  }
  favoritesOnServer = true;
  await db.transaction('rw', db.favorites, async () => {
    for (const sent of favs) {
      if (canClearDirty(await db.favorites.get(sent.id), sent)) await db.favorites.update(sent.id, { dirty: 0 });
    }
  });
}

async function pullFavorites(): Promise<void> {
  if (favoritesOnServer === false) return;
  try {
    await pullTable<RemoteFavorite>('favorites', (rows) =>
      db.transaction('rw', db.favorites, async () => {
        for (const r of rows) if (remoteWins(await db.favorites.get(r.food_id), r)) await db.favorites.put(favFromRemote(r));
      }),
    );
    favoritesOnServer = true;
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    favoritesOnServer = false;
  }
}

async function push(): Promise<void> {
  const sb = supabase!;

  // записи дневника
  const entries = await db.entries.where('dirty').equals(1).toArray();
  for (let i = 0; i < entries.length; i += BATCH) {
    const chunk = entries.slice(i, i + BATCH);
    const { error } = await sb.from('entries').upsert(chunk.map(entryToRemote), { onConflict: 'id' });
    if (error) throw error;
    await db.transaction('rw', db.entries, async () => {
      for (const sent of chunk) {
        if (canClearDirty(await db.entries.get(sent.id), sent)) await db.entries.update(sent.id, { dirty: 0 });
      }
    });
  }

  // свои продукты
  const foods = await db.customFoods.where('dirty').equals(1).toArray();
  for (let i = 0; i < foods.length; i += BATCH) {
    const chunk = foods.slice(i, i + BATCH);
    const { error } = await sb.from('custom_foods').upsert(chunk.map(foodToRemote), { onConflict: 'id' });
    if (error) throw error;
    await db.transaction('rw', db.customFoods, async () => {
      for (const sent of chunk) {
        if (canClearDirty(await db.customFoods.get(sent.id), sent)) await db.customFoods.update(sent.id, { dirty: 0 });
      }
    });
  }

  await pushFavorites();

  // цели
  const goals = await getSetting<Goals>('goals');
  if (goals?.dirty) {
    const { error } = await sb.from('goals').upsert(goalsToRemote(goals), { onConflict: 'user_id' });
    if (error) throw error;
    await db.transaction('rw', db.settings, async () => {
      const cur = await getSetting<Goals>('goals');
      if (cur && canClearDirty(cur, goals)) await setSetting('goals', { ...cur, dirty: 0 });
    });
  }
}

async function pullTable<R extends { updated_at: number; server_updated_at?: string }>(
  remote: 'entries' | 'custom_foods' | 'favorites',
  apply: (rows: R[]) => Promise<void>,
): Promise<void> {
  const key = `sync:cursor:${remote}`;
  let since = pullSince(await getSetting<string>(key));
  let first = true;
  for (;;) {
    const q = supabase!.from(remote).select('*').order('server_updated_at', { ascending: true }).limit(PAGE);
    const { data, error } = await (first ? q.gt('server_updated_at', since) : q.gte('server_updated_at', since));
    if (error) throw error;
    const rows = (data ?? []) as R[];
    if (rows.length) {
      await apply(rows);
      const max = rows[rows.length - 1].server_updated_at!;
      await setSetting(key, max);
      if (rows.length < PAGE || max === since) break;
      since = max;
      first = false;
    } else break;
  }
}

async function pull(): Promise<void> {
  await pullTable<RemoteEntry>('entries', (rows) =>
    db.transaction('rw', db.entries, async () => {
      for (const r of rows) if (remoteWins(await db.entries.get(r.id), r)) await db.entries.put(entryFromRemote(r));
    }),
  );
  await pullTable<RemoteCustomFood>('custom_foods', (rows) =>
    db.transaction('rw', db.customFoods, async () => {
      for (const r of rows) {
        const local = await db.customFoods.get(r.id);
        // origin хранится только на устройстве — версия с сервера его не затирает
        if (remoteWins(local, r)) await db.customFoods.put({ ...foodFromRemote(r), ...(local?.origin ? { origin: local.origin } : {}) });
      }
    }),
  );
  await pullFavorites();
  const { data, error } = await supabase!.from('goals').select('*').maybeSingle();
  if (error) throw error;
  if (data) {
    const r = data as RemoteGoals;
    await db.transaction('rw', db.settings, async () => {
      if (remoteWins(await getSetting<Goals>('goals'), r)) await setSetting('goals', goalsFromRemote(r));
    });
  }
}

/* ---------------------- запуск и повторы ---------------------- */

let running = false;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let pushTimer: ReturnType<typeof setTimeout> | undefined;

export async function syncNow(): Promise<void> {
  if (!supabase || !status.user) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  clearTimeout(retryTimer);
  setStatus({ state: 'syncing' });
  try {
    do {
      again = false;
      await push();
      await pull();
    } while (again);
    setStatus({ state: 'idle', lastSyncAt: Date.now(), error: undefined, pending: await countPending() });
    await setSetting('sync:last', Date.now());
  } catch (e) {
    const offline = !navigator.onLine;
    const msg = (e as { message?: string })?.message ?? String(e);
    setStatus({ state: offline ? 'offline' : 'error', error: offline ? undefined : msg });
    // повторим позже; данные при этом в безопасности на устройстве
    retryTimer = setTimeout(syncNow, offline ? 60_000 : 30_000);
  } finally {
    running = false;
  }
}

/** Небольшая задержка, чтобы несколько быстрых изменений ушли одной пачкой */
function schedule(ms = 1200) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(syncNow, ms);
}

/* ---------------------- realtime ---------------------- */

let channel: RealtimeChannel | null = null;
/** избранное — отдельным каналом: если таблицы на сервере нет, остальное всё равно приходит сразу */
let favChannel: RealtimeChannel | null = null;

function startRealtime(userId: string) {
  stopRealtime();
  const sb = supabase!;
  channel = sb.channel(`kalorii-${userId}`);
  for (const table of ['entries', 'custom_foods', 'goals']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${userId}` }, () =>
      schedule(400),
    );
  }
  channel.subscribe((s) => {
    if (s === 'SUBSCRIBED') schedule(200); // догоняем то, что пропустили, пока не было связи
  });
  favChannel = sb
    .channel(`kalorii-fav-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'favorites', filter: `user_id=eq.${userId}` }, () =>
      schedule(400),
    )
    .subscribe();
}

function stopRealtime() {
  if (channel) supabase?.removeChannel(channel);
  if (favChannel) supabase?.removeChannel(favChannel);
  channel = null;
  favChannel = null;
}

/* ---------------------- вход и смена аккаунта ---------------------- */

function toUser(s: Session): SyncUser {
  const m = s.user.user_metadata ?? {};
  return { id: s.user.id, email: s.user.email ?? '', name: m.full_name ?? m.name, avatar: m.avatar_url };
}

let signingIn: string | null = null;

async function onSignedIn(session: Session) {
  const user = toUser(session);
  if (status.user?.id === user.id || signingIn === user.id) return;
  signingIn = user.id;
  try {
    await switchTo(user);
  } finally {
    signingIn = null;
  }
}

async function switchTo(user: SyncUser) {
  const prev = await getSetting<string>('sync:user');
  if (prev && prev !== user.id) {
    // на устройстве данные другого аккаунта
    const ok = confirm(
      'На этом устройстве сохранены данные другого аккаунта. Заменить их данными аккаунта ' + user.email + '?',
    );
    if (!ok) {
      await supabase!.auth.signOut();
      return;
    }
    await db.transaction('rw', [db.entries, db.customFoods, db.favorites, db.settings], async () => {
      await db.entries.clear();
      await db.customFoods.clear();
      await db.favorites.clear();
      await db.settings.clear();
    });
  }
  await setSetting('sync:user', user.id);
  setStatus({ user, state: 'idle', lastSyncAt: (await getSetting<number>('sync:last')) ?? null });
  startRealtime(user.id);
  syncNow();
}

/** Сколько изменений ждёт отправки */
async function countPending(): Promise<number> {
  const [e, f, fav, g] = await Promise.all([
    db.entries.where('dirty').equals(1).count(),
    db.customFoods.where('dirty').equals(1).count(),
    db.favorites.where('dirty').equals(1).count(),
    getSetting<Goals>('goals'),
  ]);
  // избранное, которое некуда отправить (таблицы на сервере нет), не считаем «ждущим отправки»
  return e + f + (favoritesOnServer === false ? 0 : fav) + (g?.dirty ? 1 : 0);
}

let started = false;

export async function startSync(): Promise<void> {
  if (!supabase || started) return;
  started = true;

  // ошибка входа после возврата со страницы Google
  const params = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  const oauthError = params.get('error_description');
  const cleanUrl = () => {
    if (oauthError || params.has('code')) history.replaceState(null, '', location.pathname);
  };

  supabase.auth.onAuthStateChange((event, session) => {
    // не делаем запросы к базе прямо внутри обработчика (рекомендация Supabase)
    setTimeout(() => {
      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') cleanUrl();
      if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED')) {
        onSignedIn(session);
      } else if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session)) {
        stopRealtime();
        setStatus({ user: null, state: 'signed-out', error: oauthError ?? undefined });
      }
    }, 0);
  });

  // приложение для Windows: код входа приходит из браузера ссылкой kalorii://auth?code=…
  if (desktop) {
    const finish = (link: string) => {
      // сбрасываем прошлую ошибку, чтобы экран входа заметил новую, даже если текст тот же
      setStatus({ error: undefined });
      return finishDesktopSignIn(link).catch((e) => {
        console.error('desktop sign-in failed', e);
        setStatus({ error: (e as Error).message || 'Не удалось войти', state: status.user ? status.state : 'signed-out' });
      });
    };
    desktop.onAuthCallback(finish);
    desktop.takePendingAuth().then((links) => links.forEach(finish));
  }

  // сколько изменений ждёт отправки; любое новое изменение запускает отправку
  liveQuery(countPending).subscribe((pending) => {
    setStatus({ pending });
    if (pending > 0 && status.user) schedule();
  });

  window.addEventListener('online', () => syncNow());
  window.addEventListener('offline', () => status.user && setStatus({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow();
  });
  setInterval(() => document.visibilityState === 'visible' && syncNow(), 5 * 60_000);
}
