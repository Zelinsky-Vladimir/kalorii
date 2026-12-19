import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import baseFoods from '../data/foods.json';
import type { CustomFood, Entry, Favorite, Food, Goals, Quantity } from '../types';
import { decodeEntities, hasEntities } from './barcode';
import { db, DEFAULT_GOALS, newId } from './db';
import { fitQuantity, gramsOf } from './nutrition';
import { buildIndex } from './search';

const BASE: Food[] = baseFoods as Food[];

export function customToFood(c: CustomFood): Food {
  return { id: c.id, name: c.name, kcal: c.kcal, p: c.p, f: c.f, c: c.c, piece: c.piece, pieceName: c.pieceName, custom: true, barcode: c.barcode };
}

/** Свои продукты (без удалённых) */
export function useCustomFoods(): CustomFood[] {
  return (
    useLiveQuery(async () => (await db.customFoods.toArray()).filter((c) => c.deleted_at == null), []) ?? []
  );
}

/** Встроенная база + свои продукты и поисковый индекс по ним */
export function useFoodIndex() {
  const custom = useCustomFoods();
  return useMemo(() => {
    const foods = [...custom.map(customToFood), ...BASE];
    return { foods, index: buildIndex(foods) };
  }, [custom]);
}

export function findFood(foods: Food[], id: string | null): Food | undefined {
  return id ? foods.find((f) => f.id === id) : undefined;
}

export function useEntries(date: string): Entry[] {
  return (
    useLiveQuery(
      async () =>
        (await db.entries.where('date').equals(date).toArray())
          .filter((e) => e.deleted_at == null)
          .sort((a, b) => a.created_at - b.created_at),
      [date],
    ) ?? []
  );
}

export function useEntriesRange(from: string, to: string): Entry[] {
  return (
    useLiveQuery(
      async () =>
        (await db.entries.where('date').between(from, to, true, true).toArray()).filter((e) => e.deleted_at == null),
      [from, to],
    ) ?? []
  );
}

export function useGoals(): Goals {
  return useLiveQuery(async () => ((await db.settings.get('goals'))?.value as Goals) ?? DEFAULT_GOALS, []) ?? DEFAULT_GOALS;
}

export interface RecentItem {
  food: Food;
  quantity: Quantity;
  grams: number;
}

/** Недавние продукты с последним количеством */
export function useRecent(foods: Food[], limit = 20): RecentItem[] {
  const recent = useLiveQuery(async () => {
    const out: Entry[] = [];
    const seen = new Set<string>();
    await db.entries
      .orderBy('created_at')
      .reverse()
      .until(() => out.length >= limit)
      .each((e) => {
        if (e.deleted_at != null) return;
        const key = e.foodId ?? e.name;
        if (seen.has(key)) return;
        seen.add(key);
        out.push(e);
      });
    return out;
  }, [limit]);

  return useMemo(() => {
    const items: RecentItem[] = [];
    for (const e of recent ?? []) {
      const food: Food = findFood(foods, e.foodId) ?? {
        id: e.foodId ?? `entry:${e.id}`,
        name: e.name,
        kcal: e.kcal,
        p: e.p,
        f: e.f,
        c: e.c,
        piece: e.pieceGrams,
        pieceName: e.pieceName,
      };
      const quantity: Quantity =
        e.unit === 'piece' && e.pieces ? { unit: 'piece', value: e.pieces } : { unit: 'g', value: e.grams };
      items.push({ food, quantity, grams: e.grams });
    }
    return items;
  }, [recent, foods]);
}

/**
 * Насколько привычен продукт: по последним записям дневника, свежие весят больше
 * (запись месячной давности — вдвое меньше сегодняшней). Нужно, чтобы поиск ставил привычное выше.
 */
export function useFoodUsage(): Map<string, number> {
  const rows = useLiveQuery(async () => {
    const out: Pick<Entry, 'foodId' | 'created_at'>[] = [];
    await db.entries
      .orderBy('created_at')
      .reverse()
      .until(() => out.length >= 500)
      .each((e) => {
        if (e.deleted_at == null && e.foodId) out.push({ foodId: e.foodId, created_at: e.created_at });
      });
    return out;
  }, []);
  return useMemo(() => {
    const now = Date.now();
    const usage = new Map<string, number>();
    for (const e of rows ?? []) {
      const days = Math.max(0, (now - e.created_at) / 86400000);
      usage.set(e.foodId!, (usage.get(e.foodId!) ?? 0) + Math.pow(0.5, days / 30));
    }
    return usage;
  }, [rows]);
}

/** Добавить запись в дневник. Значения на 100 г копируются в запись, чтобы история не менялась. */
export async function addEntry(date: string, food: Food, quantity: Quantity): Promise<Entry> {
  // штуки без веса штуки посчитать нельзя — подстрахуемся
  // штуки без веса штуки посчитать нельзя, у порции без веса нет граммов — подстрахуемся
  const q = fitQuantity(food, quantity);
  const now = Date.now();
  const piece = q.unit === 'piece';
  const entry: Entry = {
    id: newId(),
    date,
    foodId: food.id.startsWith('entry:') ? null : food.id,
    name: food.name,
    kcal: food.kcal,
    p: food.p,
    f: food.f,
    c: food.c,
    grams: Math.round(gramsOf(q, food.piece) * 10) / 10,
    unit: q.unit,
    pieces: piece ? q.value : undefined,
    pieceGrams: food.piece,
    pieceName: food.pieceName,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.entries.put(entry);
  return entry;
}

export async function updateEntryQuantity(e: Entry, q: Quantity): Promise<void> {
  const piece = q.unit === 'piece';
  await db.entries.update(e.id, {
    unit: q.unit,
    pieces: piece ? q.value : undefined,
    grams: Math.round(gramsOf(q, e.pieceGrams) * 10) / 10,
    updated_at: Date.now(),
    dirty: 1,
  });
}

/** Мягкое удаление: запись помечается удалённой, чтобы удаление дошло до других устройств */
export async function softDeleteEntry(id: string): Promise<void> {
  const now = Date.now();
  await db.entries.update(id, { deleted_at: now, updated_at: now, dirty: 1 });
}

export async function restoreEntry(id: string): Promise<void> {
  await db.entries.update(id, { deleted_at: null, updated_at: Date.now(), dirty: 1 });
}

export async function saveCustomFood(data: Omit<CustomFood, 'id' | 'updated_at' | 'deleted_at' | 'dirty'>, id?: string) {
  const row: CustomFood = { ...data, id: id ?? newId(), updated_at: Date.now(), deleted_at: null, dirty: 1 };
  await db.customFoods.put(row);
  return row;
}

export async function softDeleteCustomFood(id: string): Promise<void> {
  const now = Date.now();
  await db.customFoods.update(id, { deleted_at: now, updated_at: now, dirty: 1 });
}

/* ---------------------- избранное ---------------------- */

/** Избранные продукты (без убранных) */
export function useFavorites(): Favorite[] {
  return useLiveQuery(async () => (await db.favorites.toArray()).filter((x) => x.deleted_at == null), []) ?? [];
}

/** id избранных продуктов — чтобы рисовать звёздочку */
export function useFavoriteIds(): Set<string> {
  const favs = useFavorites();
  return useMemo(() => new Set(favs.map((x) => x.id)), [favs]);
}

/** Можно ли продукт добавить в избранное: нужен настоящий id (не «запись без продукта») */
export const canFavorite = (food: Pick<Food, 'id'> | null | undefined) => !!food && !food.id.startsWith('entry:') && !food.id.startsWith('off:');

/** Звёздочка: добавить в избранное или убрать (мягко — чтобы дошло до других устройств) */
export async function toggleFavorite(food: Pick<Food, 'id' | 'name'>): Promise<boolean> {
  const now = Date.now();
  const cur = await db.favorites.get(food.id);
  const on = !cur || cur.deleted_at != null;
  await db.favorites.put({ id: food.id, name: food.name, updated_at: now, deleted_at: on ? null : now, dirty: 1 });
  return on;
}

/* ---------------------- починка названий ---------------------- */

/**
 * Названия, сохранённые с HTML-сущностями (из Open Food Facts до исправления): «&quot;Яготинський&quot;» →
 * «"Яготинський"». Исправляем прямо в базе (и отправляем исправление на другие устройства).
 * Проверка быстрая: ищем «&», так что можно звать после каждой синхронизации.
 */
export async function fixEscapedNames(): Promise<number> {
  const now = Date.now();
  let fixed = 0;
  await db.transaction('rw', [db.entries, db.customFoods, db.favorites], async () => {
    for (const table of [db.entries, db.customFoods, db.favorites] as const) {
      const rows = await (table as typeof db.favorites).filter((r) => r.name.includes('&') && hasEntities(r.name)).toArray();
      for (const r of rows) {
        await (table as typeof db.favorites).update(r.id, { name: decodeEntities(r.name), updated_at: now, dirty: 1 });
        fixed++;
      }
    }
  });
  return fixed;
}
