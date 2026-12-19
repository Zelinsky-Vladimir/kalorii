/*
 * Продукты «на порцию»: человек вписал калории и БЖУ на одну порцию так, как ест (шаурма целиком),
 * а вес порции — по желанию.
 *
 * Как это хранится (без новых колонок в базе — синхронизация та же, что и раньше):
 * - значения, как у всех продуктов, на 100 г (kcal, p, f, c), «штука» — это порция (piece, pieceName);
 * - вес указан:   piece = вес порции, значения на 100 г = значения на порцию × 100 / вес;
 * - веса нет:     piece = 100, значения на 100 г = ровно значения на порцию (без пересчёта, без округлений);
 * - отличаются они от обычной «порции» из Open Food Facts невидимой меткой в конце pieceName.
 *   Метка не видна на экране, поэтому даже старая версия приложения на другом устройстве покажет «порция».
 *
 * Продукт без веса: граммы не показываются нигде — только «1 порция», «2 порции».
 */
const nf1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const fmt1 = (n: number) => nf1.format(Math.round(n * 10) / 10);

export const PORTION = 'порция';
/** порция с весом, введённая на порцию (U+2060 — невидимый «соединитель слов») */
export const PORTION_WEIGHED = `${PORTION}\u2060`;
/** порция без веса: граммов нет (U+2063 — невидимый разделитель) */
export const PORTION_ONLY = `${PORTION}\u2063`;

/** Вес «порции без веса» внутри: 100 г, чтобы значения на порцию и на 100 г совпадали */
export const PORTION_ONLY_GRAMS = 100;

export type PortionKind = 'weighed' | 'only' | null;

/** Продукт введён на порцию? 'only' — без веса, 'weighed' — с весом, null — обычный (на 100 г) */
export function portionKind(pieceName?: string | null): PortionKind {
  if (pieceName === PORTION_ONLY) return 'only';
  if (pieceName === PORTION_WEIGHED) return 'weighed';
  return null;
}

/** Граммы у этого продукта (или записи) не показываем */
export const noGrams = (pieceName?: string | null) => pieceName === PORTION_ONLY;

/** Название «штуки» для экрана: без невидимых меток, по умолчанию «шт» */
export function unitName(pieceName?: string | null): string {
  return (pieceName ?? 'шт').replace(/[\u2060\u2063]/g, '') || 'шт';
}

/** Слово для количества: «порция» / «порции» / «порций»; другие единицы — как есть («шт», «ломтик») */
export function unitWord(n: number, pieceName?: string | null): string {
  const name = unitName(pieceName);
  return name === PORTION ? portionWord(n) : name;
}

/** «1 порция», «2 порции», «5 порций», «0,5 порции» (half — «½ порции»); «2 шт», «1 ломтик» */
export function unitCount(n: number, pieceName?: string | null, half = false): string {
  return `${half && n === 0.5 ? '½' : fmt1(n)} ${unitWord(n, pieceName)}`;
}

export function portionWord(n: number): string {
  if (!Number.isInteger(n)) return 'порции';
  const d10 = n % 10;
  const d100 = n % 100;
  if (d10 === 1 && d100 !== 11) return 'порция';
  if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) return 'порции';
  return 'порций';
}

export interface Nutrients {
  kcal: number;
  p: number;
  f: number;
  c: number;
}

/** Значения на порцию → то, что хранится у продукта */
export function portionToStored(
  per: Nutrients,
  weight?: number | null,
): Nutrients & { piece: number; pieceName: string } {
  if (weight && weight > 0) {
    const k = 100 / weight;
    return { kcal: per.kcal * k, p: per.p * k, f: per.f * k, c: per.c * k, piece: weight, pieceName: PORTION_WEIGHED };
  }
  return { kcal: per.kcal, p: per.p, f: per.f, c: per.c, piece: PORTION_ONLY_GRAMS, pieceName: PORTION_ONLY };
}

/** Убрать «хвосты» деления: 550.0000000000001 → 550 (до 4 знаков после запятой) */
const clean = (n: number) => Math.round(n * 1e4) / 1e4;

/** Значения на одну порцию у продукта «на порцию» (и вес, если он есть) */
export function storedToPortion(x: Nutrients & { piece?: number; pieceName?: string }): Nutrients & { weight?: number } {
  const kind = portionKind(x.pieceName);
  if (kind === 'weighed' && x.piece) {
    const k = x.piece / 100;
    return { kcal: clean(x.kcal * k), p: clean(x.p * k), f: clean(x.f * k), c: clean(x.c * k), weight: x.piece };
  }
  return { kcal: x.kcal, p: x.p, f: x.f, c: x.c };
}
