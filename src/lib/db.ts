import Dexie, { type EntityTable } from 'dexie';
import type { CustomFood, Entry, Goals } from '../types';

/** Одна строка таблицы settings: цели, служебные отметки синхронизации и т. п. */
export interface SettingRow {
  key: string;
  value: unknown;
}

/**
 * Локальная база в IndexedDB. Всё сохраняется сюда сразу,
 * а на сервер уходит потом (этап 2), поэтому приложение работает без интернета.
 */
/**
 * Фото товара из Open Food Facts по штрих-коду. Хранится только на устройстве (на сервер не уходит):
 * url — адрес картинки, null — у товара фото нет (второй раз не спрашиваем).
 */
export interface OffImageRow {
  code: string;
  url: string | null;
  /** когда узнали, мс */
  t: number;
}

export const db = new Dexie('kalorii') as Dexie & {
  entries: EntityTable<Entry, 'id'>;
  customFoods: EntityTable<CustomFood, 'id'>;
  settings: EntityTable<SettingRow, 'key'>;
  offImages: EntityTable<OffImageRow, 'code'>;
};

db.version(1).stores({
  entries: 'id, date, created_at, updated_at, dirty',
  customFoods: 'id, updated_at, dirty',
  settings: 'key',
});

// v2: штрих-код у своих продуктов (индекс для мгновенного поиска при сканировании)
db.version(2).stores({
  customFoods: 'id, updated_at, dirty, barcode',
});

// v3: фото товаров из Open Food Facts (по штрих-коду), только на этом устройстве
db.version(3).stores({
  offImages: 'code',
});

export const DEFAULT_GOALS: Goals = { kcal: 2200, p: 140, f: 70, c: 250, updated_at: 0, dirty: 0 };

export async function getGoals(): Promise<Goals> {
  const row = await db.settings.get('goals');
  return (row?.value as Goals | undefined) ?? DEFAULT_GOALS;
}

export async function saveGoals(g: Omit<Goals, 'updated_at' | 'dirty'>): Promise<void> {
  await db.settings.put({ key: 'goals', value: { ...g, updated_at: Date.now(), dirty: 1 } });
}

/** UUID; на iPhone по http (тест по локальной сети) randomUUID недоступен — есть запасной вариант */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Попросить браузер не удалять наши данные при нехватке места */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    /* не критично */
  }
}
