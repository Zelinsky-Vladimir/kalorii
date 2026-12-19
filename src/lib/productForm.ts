/*
 * Форма «Свой продукт»: только название, калории и БЖУ на 100 г.
 * Чистая логика (разбор чисел, проверка, кто добавил продукт) — отдельно, чтобы проверять тестами.
 */
import type { CustomFood } from '../types';

export interface ProductFormValues {
  name: string;
  kcal: string;
  p: string;
  f: string;
  c: string;
}

export type ProductField = keyof ProductFormValues;

export interface ProductData {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
}

export type ProductCheck =
  | { ok: true; data: ProductData; /** калории посчитаны по БЖУ (поле было пустым) */ kcalAuto: boolean }
  | { ok: false; field: ProductField; message: string };

export const EMPTY_FORM: ProductFormValues = { name: '', kcal: '', p: '', f: '', c: '' };

/**
 * Число из поля: «12», «12,5», «12.5», «,5». Пусто → null, не число → NaN.
 * Пробелы внутри не мешают («1 200»).
 */
export function parseAmount(s: string): number | null {
  const t = s.replace(/[\s\u00a0]/g, '');
  if (t === '') return null;
  if (!/^\d*[.,]?\d*$/.test(t) || !/\d/.test(t)) return NaN;
  return parseFloat(t.replace(',', '.'));
}

/** Калории по БЖУ: белки и углеводы по 4 ккал, жиры 9 ккал на грамм */
export function kcalByMacros(p: number, f: number, c: number): number {
  return Math.round(p * 4 + f * 9 + c * 4);
}

/** Сколько калорий подставим, если поле «Калории» пустое (0 — посчитать не из чего) */
export function autoKcal(v: ProductFormValues): number {
  const n = (s: string) => {
    const x = parseAmount(s);
    return x != null && Number.isFinite(x) && x >= 0 ? x : 0;
  };
  return kcalByMacros(n(v.p), n(v.f), n(v.c));
}

const BAD_NUMBER = 'Только цифры, например 12,5';

/** Проверить форму. Первая найденная ошибка — с полем, куда поставить курсор. */
export function checkProductForm(v: ProductFormValues): ProductCheck {
  const name = v.name.replace(/\s+/g, ' ').trim();
  if (!name) return { ok: false, field: 'name', message: 'Введите название' };

  const kcalIn = parseAmount(v.kcal);
  if (kcalIn != null && !Number.isFinite(kcalIn)) return { ok: false, field: 'kcal', message: BAD_NUMBER };
  if (kcalIn != null && kcalIn > 900) return { ok: false, field: 'kcal', message: 'Больше 900 ккал на 100 г не бывает' };

  const macros = {} as Record<'p' | 'f' | 'c', number>;
  for (const k of ['p', 'f', 'c'] as const) {
    const x = parseAmount(v[k]);
    if (x != null && !Number.isFinite(x)) return { ok: false, field: k, message: BAD_NUMBER };
    if (x != null && x > 100) return { ok: false, field: k, message: 'Не больше 100 г' };
    macros[k] = x ?? 0;
  }
  const { p, f, c } = macros;
  if (p + f + c > 100.5) return { ok: false, field: 'p', message: 'Б + Ж + У вместе больше 100 г — проверьте' };

  if (kcalIn == null) {
    const kcal = kcalByMacros(p, f, c);
    if (kcal <= 0) return { ok: false, field: 'kcal', message: 'Укажите калории или БЖУ' };
    return { ok: true, data: { name, kcal, p, f, c }, kcalAuto: true };
  }
  return { ok: true, data: { name, kcal: Math.round(kcalIn), p, f, c }, kcalAuto: false };
}

/** Число в поле формы: 12.5 → «12,5» */
export const toField = (n?: number) => (n == null ? '' : String(n).replace('.', ','));

export function formFromFood(x: { name?: string; kcal?: number; p?: number; f?: number; c?: number }): ProductFormValues {
  return { name: x.name ?? '', kcal: toField(x.kcal), p: toField(x.p), f: toField(x.f), c: toField(x.c) };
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
