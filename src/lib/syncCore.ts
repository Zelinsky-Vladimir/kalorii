/*
 * Чистая логика синхронизации без базы и сети: преобразование строк и правило
 * «последнее изменение побеждает». Вынесено отдельно, чтобы проверять тестами.
 */
import type { CustomFood, Entry, Favorite, Goals } from '../types';

export interface RemoteEntry {
  id: string;
  date: string;
  food_id: string | null;
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  grams: number;
  unit: 'g' | 'piece';
  pieces: number | null;
  piece_grams: number | null;
  piece_name: string | null;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
  server_updated_at?: string;
}

export interface RemoteCustomFood {
  id: string;
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  piece: number | null;
  piece_name: string | null;
  barcode: string | null;
  updated_at: number;
  deleted_at: number | null;
  server_updated_at?: string;
}

export interface RemoteFavorite {
  food_id: string;
  name: string;
  updated_at: number;
  deleted_at: number | null;
  server_updated_at?: string;
}

export interface RemoteGoals {
  kcal: number;
  p: number;
  f: number;
  c: number;
  updated_at: number;
  server_updated_at?: string;
}

const num = (x: unknown) => (typeof x === 'string' ? parseFloat(x) : (x as number));
const optNum = (x: unknown) => (x == null ? undefined : num(x));
const optStr = (x: string | null | undefined) => (x == null ? undefined : x);

export const entryToRemote = (e: Entry): RemoteEntry => ({
  id: e.id,
  date: e.date,
  food_id: e.foodId,
  name: e.name,
  kcal: e.kcal,
  p: e.p,
  f: e.f,
  c: e.c,
  grams: e.grams,
  unit: e.unit,
  pieces: e.pieces ?? null,
  piece_grams: e.pieceGrams ?? null,
  piece_name: e.pieceName ?? null,
  created_at: e.created_at,
  updated_at: e.updated_at,
  deleted_at: e.deleted_at,
});

export const entryFromRemote = (r: RemoteEntry): Entry => ({
  id: r.id,
  date: r.date,
  foodId: r.food_id,
  name: r.name,
  kcal: num(r.kcal),
  p: num(r.p),
  f: num(r.f),
  c: num(r.c),
  grams: num(r.grams),
  unit: r.unit,
  pieces: optNum(r.pieces),
  pieceGrams: optNum(r.piece_grams),
  pieceName: optStr(r.piece_name),
  created_at: num(r.created_at),
  updated_at: num(r.updated_at),
  deleted_at: r.deleted_at == null ? null : num(r.deleted_at),
  dirty: 0,
});

export const foodToRemote = (x: CustomFood): RemoteCustomFood => ({
  id: x.id,
  name: x.name,
  kcal: x.kcal,
  p: x.p,
  f: x.f,
  c: x.c,
  piece: x.piece ?? null,
  piece_name: x.pieceName ?? null,
  barcode: x.barcode || null,
  updated_at: x.updated_at,
  deleted_at: x.deleted_at,
});

export const foodFromRemote = (r: RemoteCustomFood): CustomFood => ({
  id: r.id,
  name: r.name,
  kcal: num(r.kcal),
  p: num(r.p),
  f: num(r.f),
  c: num(r.c),
  piece: optNum(r.piece),
  pieceName: optStr(r.piece_name),
  barcode: optStr(r.barcode),
  updated_at: num(r.updated_at),
  deleted_at: r.deleted_at == null ? null : num(r.deleted_at),
  dirty: 0,
});

export const favToRemote = (x: Favorite): RemoteFavorite => ({
  food_id: x.id,
  name: x.name,
  updated_at: x.updated_at,
  deleted_at: x.deleted_at,
});

export const favFromRemote = (r: RemoteFavorite): Favorite => ({
  id: r.food_id,
  name: r.name,
  updated_at: num(r.updated_at),
  deleted_at: r.deleted_at == null ? null : num(r.deleted_at),
  dirty: 0,
});

/**
 * Ошибка «такой таблицы на сервере нет» (таблицу избранного ещё не создали в Supabase).
 * Тогда избранное живёт только на устройстве, а остальная синхронизация идёт как обычно.
 */
export function isMissingTable(error: unknown): boolean {
  const e = (error ?? {}) as { code?: string; message?: string };
  if (e.code === 'PGRST205' || e.code === '42P01') return true;
  return /could not find the table|relation .* does not exist|schema cache/i.test(e.message ?? '');
}

export const goalsToRemote = (g: Goals): RemoteGoals => ({ kcal: g.kcal, p: g.p, f: g.f, c: g.c, updated_at: g.updated_at });

export const goalsFromRemote = (r: RemoteGoals): Goals => ({
  kcal: num(r.kcal),
  p: num(r.p),
  f: num(r.f),
  c: num(r.c),
  updated_at: num(r.updated_at),
  dirty: 0,
});

/**
 * Применять ли версию с сервера поверх локальной.
 * Побеждает более позднее изменение; при равенстве остаётся локальная версия.
 */
export function remoteWins(local: { updated_at: number } | undefined, remote: { updated_at: number | string }): boolean {
  return !local || num(remote.updated_at) > local.updated_at;
}

/** Можно ли снять отметку «не отправлено»: запись не менялась, пока шла отправка */
export function canClearDirty(current: { updated_at: number } | undefined, sent: { updated_at: number }): boolean {
  return !!current && current.updated_at === sent.updated_at;
}

/** С какого момента докачивать изменения: с запасом в 2 минуты на запоздавшие транзакции */
export function pullSince(cursor: string | undefined): string {
  if (!cursor) return '1970-01-01T00:00:00Z';
  return new Date(Date.parse(cursor) - 2 * 60 * 1000).toISOString();
}
