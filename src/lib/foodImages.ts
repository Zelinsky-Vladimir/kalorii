import { useEffect, useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { db } from './db';
import { normalizeBarcode, offImageOf, offImageUrl } from './barcode';

/*
 * Фото товаров из Open Food Facts для своих продуктов со штрих-кодом.
 * Хранятся только на устройстве (таблица offImages), на сервер не уходят:
 * - продукт сохранили из поиска «В мире» или сканером — фото запоминается сразу;
 * - продукт пришёл с другого устройства — фото один раз спрашиваем у Open Food Facts (по очереди, не чаще раза в секунду).
 */

/** Ключ: штрих-код в одном виде (как в «Моих продуктах») */
export function imageKey(code: string): string {
  const digits = code.replace(/\D/g, '');
  return normalizeBarcode(digits) ?? digits;
}

export async function rememberOffImage(code: string, url: string): Promise<void> {
  const key = imageKey(code);
  if (!key) return;
  await db.offImages.put({ code: key, url, t: Date.now() });
}

/* ---------------- все известные фото: одна подписка на всё приложение ---------------- */

let snapshot: Map<string, string | null> | undefined;
const listeners = new Set<() => void>();
let started = false;

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!started) {
    started = true;
    liveQuery(() => db.offImages.toArray()).subscribe({
      next: (rows) => {
        snapshot = new Map(rows.map((r) => [r.code, r.url]));
        listeners.forEach((l) => l());
      },
      error: () => {
        snapshot = new Map();
        listeners.forEach((l) => l());
      },
    });
  }
  return () => {
    listeners.delete(cb);
  };
}

const getSnapshot = () => snapshot;

/* ---------------- один раз спросить фото у Open Food Facts ---------------- */

const asked = new Set<string>();
const queue: string[] = [];
let running = false;

async function fetchImage(key: string): Promise<void> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(offImageUrl(key), { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    // «не найдено» приходит с кодом 404, но тоже в JSON
    const json = (await res.json().catch(() => null)) as { status?: unknown; product?: unknown } | null;
    if (!json) return;
    const url = Number(json.status) === 1 ? offImageOf(json.product) : undefined;
    // товара или фото нет — запоминаем и больше не спрашиваем
    await db.offImages.put({ code: key, url: url ?? null, t: Date.now() });
  } catch {
    /* нет сети — спросим при следующем запуске */
  } finally {
    clearTimeout(timer);
  }
}

async function runQueue() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queue.length = 0;
        break;
      }
      await fetchImage(queue.shift()!);
      await new Promise((r) => setTimeout(r, 1000));
    }
  } finally {
    running = false;
  }
}

function requestImage(key: string) {
  if (asked.has(key)) return;
  asked.add(key);
  queue.push(key);
  void runQueue();
}

/**
 * Фото товара по штрих-коду: адрес; null — фото нет; undefined — пока неизвестно.
 * Если о коде ещё ничего не знаем, тихо спрашиваем Open Food Facts (один раз).
 */
export function useOffImage(barcode: string | undefined): string | null | undefined {
  const map = useSyncExternalStore(subscribe, getSnapshot);
  const key = barcode ? imageKey(barcode) : '';
  const known = key && map ? map.get(key) : undefined;
  const missing = !!key && !!map && !map.has(key);
  useEffect(() => {
    if (missing) requestImage(key);
  }, [missing, key]);
  return known;
}
