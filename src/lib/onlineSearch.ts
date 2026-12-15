import { useEffect, useState } from 'react';
import { offSearchUrl, parseOffSearch, type OnlineFood } from './offSearch';

/*
 * Поиск продуктов в интернете.
 * Источник — бесплатная открытая база Open Food Facts, без ключей.
 * Источники описаны одним интерфейсом OnlineSource: другой (например, подбор КБЖУ по описанию)
 * можно добавить, не трогая экран поиска.
 *
 * Бережём сервис и батарею: запрос уходит, когда человек перестал печатать (~380 мс),
 * старые запросы отменяются, ответы кэшируются, а запросы идут не чаще раза в секунду.
 */

export interface OnlineSource {
  id: string;
  /** подпись раздела в результатах */
  label: string;
  search(text: string, signal: AbortSignal): Promise<OnlineFood[]>;
}

export type OnlineState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; results: OnlineFood[] }
  /** нет интернета — это не ошибка, ищем только у себя */
  | { status: 'offline' }
  | { status: 'error' };

export const MIN_QUERY = 2;
const DEBOUNCE_MS = 380;
const MIN_GAP_MS = 1000;
const TIMEOUT_MS = 9000;

/* ---------------- очередь: не чаще раза в секунду ---------------- */

let nextSlot = 0;

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });
}

async function throttled(url: string, signal: AbortSignal): Promise<unknown> {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_GAP_MS;
  try {
    await wait(at - now, signal);
  } catch (e) {
    // запрос отменили, пока он ждал очереди: освобождаем его место
    if (nextSlot === at + MIN_GAP_MS) nextSlot = at;
    throw e;
  }

  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
  }
}

/* ---------------- Open Food Facts ---------------- */

export const offSource: OnlineSource = {
  id: 'off',
  label: 'Open Food Facts',
  async search(text, signal) {
    const exact = parseOffSearch(await throttled(offSearchUrl(text), signal));
    if (exact.length) return exact;
    // ничего не нашлось — возможно, опечатка: второй запрос с допуском ошибок
    if (!text.split(/\s+/).some((w) => w.length >= 4)) return exact;
    return parseOffSearch(await throttled(offSearchUrl(text, true), signal));
  },
};

/* ---------------- кэш: в памяти и на время сессии ---------------- */

const SESSION_KEY = 'kcalm.online.v1';
const SESSION_TTL = 30 * 60 * 1000;
const MAX_ENTRIES = 40;
type CacheEntry = { t: number; r: OnlineFood[] };
const memory = new Map<string, CacheEntry>();

function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, CacheEntry>)) {
      if (Date.now() - v.t < SESSION_TTL) memory.set(k, v);
    }
  } catch {
    /* нет sessionStorage — живём с кэшем в памяти */
  }
}
let sessionLoaded = false;

function cacheGet(key: string): OnlineFood[] | undefined {
  if (!sessionLoaded) {
    sessionLoaded = true;
    loadSession();
  }
  const e = memory.get(key);
  if (!e || Date.now() - e.t > SESSION_TTL) return undefined;
  return e.r;
}

function cachePut(key: string, r: OnlineFood[]) {
  memory.delete(key);
  memory.set(key, { t: Date.now(), r });
  while (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value as string);
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(Object.fromEntries(memory)));
  } catch {
    /* переполнено или недоступно — не страшно */
  }
}

/** Ключ запроса: регистр, «ё» и лишние пробелы не важны */
export function queryKey(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

/* ---------------- есть ли интернет ---------------- */

function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/* ---------------- хук для экрана поиска ---------------- */

export function useOnlineSearch(text: string, source: OnlineSource = offSource): OnlineState {
  const key = queryKey(text);
  const online = useOnline();
  const [state, setState] = useState<{ key: string; st: OnlineState }>({ key: '', st: { status: 'idle' } });
  const enough = key.replace(/\s/g, '').length >= MIN_QUERY;
  const cacheKey = `${source.id}:${key}`;

  useEffect(() => {
    if (!enough || !online) return;
    if (cacheGet(cacheKey)) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const results = await source.search(key, ctrl.signal);
        cachePut(cacheKey, results);
        setState({ key: cacheKey, st: { status: 'done', results } });
      } catch {
        if (ctrl.signal.aborted) return;
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setState({ key: cacheKey, st: { status: offline ? 'offline' : 'error' } });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [cacheKey, key, enough, online, source]);

  if (!enough) return { status: 'idle' };
  if (!online) return { status: 'offline' };
  const cached = cacheGet(cacheKey);
  if (cached) return { status: 'done', results: cached };
  return state.key === cacheKey ? state.st : { status: 'loading' };
}
