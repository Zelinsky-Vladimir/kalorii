import type { Entry, Food, Per100, Quantity } from '../types';

export interface Totals {
  kcal: number;
  p: number;
  f: number;
  c: number;
}

export const ZERO: Totals = { kcal: 0, p: 0, f: 0, c: 0 };

export function gramsOf(q: Quantity, pieceGrams?: number): number {
  return q.unit === 'piece' ? q.value * (pieceGrams ?? 0) : q.value;
}

export function forGrams(per100: Per100, grams: number): Totals {
  const k = grams / 100;
  return { kcal: per100.kcal * k, p: per100.p * k, f: per100.f * k, c: per100.c * k };
}

export function sumEntries(entries: Entry[]): Totals {
  return entries.reduce<Totals>((acc, e) => {
    const t = forGrams(e, e.grams);
    return { kcal: acc.kcal + t.kcal, p: acc.p + t.p, f: acc.f + t.f, c: acc.c + t.c };
  }, ZERO);
}

/** Калории по БЖУ: белки и углеводы 4 ккал/г, жиры 9 ккал/г */
export function kcalFromMacros(p: number, f: number, c: number): number {
  return p * 4 + f * 9 + c * 4;
}

const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export const fmtKcal = (n: number) => nf0.format(Math.round(n));
export const fmt1 = (n: number) => nf1.format(Math.round(n * 10) / 10);
export const fmtInt = (n: number) => nf0.format(Math.round(n));

/** Разбор числа, введённого человеком: «2,5» и «2.5» */
export function parseNum(s: string): number {
  const n = parseFloat(s.replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

/** «2 шт · 110 г» или «150 г» */
export function amountLabel(e: Pick<Entry, 'unit' | 'pieces' | 'pieceName' | 'grams'>): string {
  const g = `${fmtInt(e.grams)} г`;
  if (e.unit === 'piece' && e.pieces) return `${fmt1(e.pieces)} ${e.pieceName ?? 'шт'} · ${g}`;
  return g;
}

/** Количество по умолчанию для продукта: 1 штука, но большую упаковку (банку, пачку) — 100 г */
export function defaultQuantity(food: Food): Quantity {
  const bigPack = food.pieceName === 'уп.' && (food.piece ?? 0) > 300;
  return food.piece && !bigPack ? { unit: 'piece', value: 1 } : { unit: 'g', value: 100 };
}
