/*
 * Форма «Свой продукт»: название, калории и БЖУ на одну порцию, вес порции — по желанию.
 * Никаких проверок, кроме названия: пусто — значит 0, лишние символы просто не считаются.
 * Чистая логика (разбор чисел, что сохранить, кто добавил продукт) — отдельно, чтобы проверять тестами.
 */
import type { CustomFood } from '../types';
import { portionKind, portionToStored, storedToPortion } from './portion.ts';

export interface ProductFormValues {
  name: string;
  kcal: string;
  p: string;
  f: string;
  c: string;
  /** вес порции, г — необязательно (только в режиме «на порцию») */
  weight: string;
}

export type ProductField = keyof ProductFormValues;

/**
 * Режим формы:
 * - 'portion' — числа на одну порцию (все новые продукты);
 * - 'per100'  — числа на 100 г: продукты, сохранённые раньше на 100 г, и продукт со штрих-кодом
 *   из сканера (цифры переписывают с этикетки, а там — на 100 г).
 */
export type FormMode = 'portion' | 'per100';

export interface ProductData {
  name: string;
  /** на 100 г, как у всех продуктов */
  kcal: number;
  p: number;
  f: number;
  c: number;
  /** у продуктов «на порцию»: вес порции (или 100 без веса) и метка в названии единицы */
  piece?: number;
  pieceName?: string;
}

export type ProductCheck =
  | { ok: true; data: ProductData; /** калории посчитаны по БЖУ (поле было пустым) */ kcalAuto: boolean }
  | { ok: false; field: 'name'; message: string };

export const EMPTY_FORM: ProductFormValues = { name: '', kcal: '', p: '', f: '', c: '', weight: '' };

/**
 * Число из поля: «12», «12,5», «12.5», «,5», «1 200», «55 г». Пусто → null.
 * Всё, кроме цифр и первой запятой/точки, просто не считается. Отрицательных не бывает.
 */
export function parseAmount(s: string): number | null {
  const t = s.replace(/,/g, '.').replace(/[^\d.]/g, '');
  if (!/\d/.test(t)) return null;
  const dot = t.indexOf('.');
  const n = parseFloat(dot < 0 ? t : t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, ''));
  return Number.isFinite(n) ? n : null;
}

/** Калории по БЖУ: белки и углеводы по 4 ккал, жиры 9 ккал на грамм */
export function kcalByMacros(p: number, f: number, c: number): number {
  return Math.round(p * 4 + f * 9 + c * 4);
}

const num = (s: string) => parseAmount(s) ?? 0;

/** Сколько калорий подставим, если поле «Калории» пустое (0 — посчитать не из чего) */
export function autoKcal(v: ProductFormValues): number {
  return kcalByMacros(num(v.p), num(v.f), num(v.c));
}

/** Что сохранить. Единственное обязательное — название. */
export function checkProductForm(v: ProductFormValues, mode: FormMode = 'portion'): ProductCheck {
  const name = v.name.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, field: 'name', message: 'Введите название' };

  const p = num(v.p);
  const f = num(v.f);
  const c = num(v.c);
  const kcalIn = parseAmount(v.kcal);
  const kcalAuto = kcalIn == null;
  const kcal = kcalIn ?? kcalByMacros(p, f, c);

  if (mode === 'per100') return { ok: true, data: { name, kcal, p, f, c }, kcalAuto };
  const weight = parseAmount(v.weight);
  return { ok: true, data: { name, ...portionToStored({ kcal, p, f, c }, weight) }, kcalAuto };
}

/** Число в поле формы: 12.5 → «12,5» */
export const toField = (n?: number) => (n == null ? '' : String(n).replace('.', ','));

type FoodLike = { name?: string; kcal?: number; p?: number; f?: number; c?: number; piece?: number; pieceName?: string };

/** В каком режиме открыть продукт в форме */
export function formModeOf(x: FoodLike & { barcode?: string }, isNew: boolean): FormMode {
  if (portionKind(x.pieceName)) return 'portion';
  // новый: со штрих-кодом (сканер) — как на этикетке, иначе — на порцию; сохранённый раньше — на 100 г
  return isNew && !x.barcode ? 'portion' : 'per100';
}

/** Значения для полей формы: у продукта «на порцию» — то, что человек вписал (на порцию и вес) */
export function formFromFood(x: FoodLike): ProductFormValues {
  const name = x.name ?? '';
  if (portionKind(x.pieceName) && x.kcal != null) {
    const v = storedToPortion({ kcal: x.kcal, p: x.p ?? 0, f: x.f ?? 0, c: x.c ?? 0, piece: x.piece, pieceName: x.pieceName });
    return { name, kcal: toField(v.kcal), p: toField(v.p), f: toField(v.f), c: toField(v.c), weight: toField(v.weight) };
  }
  return { name, kcal: toField(x.kcal), p: toField(x.p), f: toField(x.f), c: toField(x.c), weight: '' };
}

/**
 * Показывать ли продукт во вкладке «Мои продукты»: только то, что человек добавил сам.
 * - origin 'user' — да, 'off' — нет (сохранён сам из Open Food Facts при выборе в поиске или скане);
 * - у старых продуктов (до этой версии) и пришедших с другого устройства origin нет. Тогда:
 *   без штрих-кода — добавлен вручную (из Open Food Facts без кода продукт не сохраняется) → да;
 *   со штрих-кодом — почти всегда автосохранение из Open Food Facts → нет (в поиске он всё равно есть).
 */
export function isOwnFood(x: Pick<CustomFood, 'origin' | 'barcode'>): boolean {
  if (x.origin) return x.origin === 'user';
  return !x.barcode;
}
