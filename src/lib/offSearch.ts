import { clean, firstBrand, offImageOf, hasNutrition, nameWithBrand, packageGrams, parseNutriments, pickPiece, toNum } from './barcode.ts';

/*
 * Поиск по всей базе Open Food Facts (search-a-licious, https://search.openfoodfacts.org/docs):
 * адрес запроса и разбор ответа. Чистые функции — проверяются тестами (tests/offSearch.test.ts).
 */

/** Продукт, найденный в интернете (ещё не сохранён в «Мои продукты») */
export interface OnlineFood {
  /** откуда: пока только Open Food Facts; сюда же можно добавить другие источники */
  source: 'off';
  /** уникальный ключ строки: «off:<код>» */
  key: string;
  /** штрих-код / код продукта в Open Food Facts */
  code: string;
  /** название без бренда */
  title: string;
  brand?: string;
  /** «Название (Бренд)» — так продукт сохранится в «Мои продукты» */
  name: string;
  /** есть калории и все БЖУ на 100 г */
  complete: boolean;
  kcal: number;
  p: number;
  f: number;
  c: number;
  piece?: number;
  pieceName?: string;
  /** размер упаковки для подписи: «1 кг», «500 мл», «5 × 50 г» */
  pack?: string;
  /** фото упаковки */
  image?: string;
}

export const OFF_SEARCH_URL = 'https://search.openfoodfacts.org/search';
export const OFF_SEARCH_FIELDS = [
  'code',
  'product_name',
  'product_name_ru',
  'product_name_en',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_quantity',
  'nutriments',
  'image_front_thumb_url',
  'image_front_small_url',
].join(',');
export const OFF_PAGE_SIZE = 24;

/**
 * Текст запроса для search-a-licious. Он понимает синтаксис Lucene, поэтому служебные знаки
 * убираем, а AND/OR/NOT пишем строчными (иначе это операторы).
 * fuzzy: допускаем опечатку в словах от 4 букв («гречкп~1» найдёт «гречка»).
 */
export function offQueryText(text: string, fuzzy = false): string {
  const words = text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!fuzzy) return words.join(' ');
  return words.map((w) => (w.length >= 4 && !/\d/.test(w) ? `${w}~${w.length >= 7 ? 2 : 1}` : w)).join(' ');
}

export function offSearchUrl(text: string, fuzzy = false): string {
  const params = new URLSearchParams({
    q: offQueryText(text, fuzzy),
    langs: 'ru,en',
    page_size: String(OFF_PAGE_SIZE),
    fields: OFF_SEARCH_FIELDS,
  });
  return `${OFF_SEARCH_URL}?${params}`;
}

const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Подпись упаковки: из product_quantity (г/мл), иначе короткая строка quantity как есть */
function packLabel(p: Record<string, unknown>): string | undefined {
  const grams = packageGrams(p);
  const unit = clean(p.product_quantity_unit).toLowerCase();
  if (grams) {
    const ml = unit === 'ml';
    if (grams >= 1000 && grams % 50 === 0) return `${fmt(grams / 1000)} ${ml ? 'л' : 'кг'}`;
    return `${grams} ${ml ? 'мл' : 'г'}`;
  }
  const q = clean(p.quantity);
  if (/^\d+([.,]\d+)?$/.test(q)) return `${q} г`;
  return q && q.length <= 16 ? q : undefined;
}

/** Разобрать один товар из ответа поиска */
export function parseOffHit(hit: unknown): OnlineFood | null {
  if (!hit || typeof hit !== 'object') return null;
  const p = hit as Record<string, unknown>;
  const code = clean(String(p.code ?? ''));
  const title = clean(p.product_name_ru) || clean(p.product_name) || clean(p.product_name_en);
  if (!code || !title) return null;
  const brand = firstBrand(p.brands) || undefined;
  const nutr = parseNutriments(p.nutriments);
  const complete = hasNutrition(nutr);
  const { piece, pieceName } = pickPiece(p);
  const image = offImageOf(p);
  return {
    source: 'off',
    key: `off:${code}`,
    code,
    title,
    brand,
    name: nameWithBrand(title, brand ?? ''),
    complete,
    kcal: nutr.kcal ?? 0,
    p: nutr.p ?? 0,
    f: nutr.f ?? 0,
    c: nutr.c ?? 0,
    piece,
    pieceName: piece ? pieceName : undefined,
    pack: packLabel(p),
    ...(image ? { image } : {}),
  };
}

/**
 * Разобрать ответ поиска: без пустых и повторов (одинаковые название + бренд + калории),
 * правдоподобные значения; продукты без КБЖУ — в конце.
 */
export function parseOffSearch(json: unknown): OnlineFood[] {
  const hits = (json as { hits?: unknown })?.hits;
  if (!Array.isArray(hits)) return [];
  const seen = new Set<string>();
  const out: OnlineFood[] = [];
  for (const h of hits) {
    const item = parseOffHit(h);
    if (!item) continue;
    // явные ошибки в данных: больше 900 ккал или БЖУ больше 100 г на 100 г
    if (item.complete && (item.kcal > 900 || item.p + item.f + item.c > 105)) item.complete = false;
    const dup = `${item.title.toLowerCase()}|${(item.brand ?? '').toLowerCase()}|${item.kcal}`;
    if (seen.has(dup)) continue;
    seen.add(dup);
    out.push(item);
  }
  // стабильная сортировка: порядок релевантности сохраняется внутри групп
  return [...out.filter((x) => x.complete), ...out.filter((x) => !x.complete)];
}

/** Сколько всего нашлось (для подписи); 0, если ответ непонятный */
export function offSearchCount(json: unknown): number {
  return toNum((json as { count?: unknown })?.count) ?? 0;
}
