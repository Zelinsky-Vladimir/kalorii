/*
 * Штрих-коды: приведение к одному виду и разбор ответа Open Food Facts.
 * Чистые функции без сети и базы — проверяются тестами (tests/barcode.test.ts).
 */

/** Сколько цифр бывает в штрих-кодах на продуктах: EAN-8, UPC-A, EAN-13, GTIN-14 */
const LENGTHS = new Set([8, 12, 13, 14]);

/**
 * Привести штрих-код к одному виду: только цифры; UPC-A (12 цифр) = EAN-13 с нулём впереди,
 * GTIN-14 с нулём впереди = EAN-13. Возвращает null, если это не похоже на штрих-код.
 */
export function normalizeBarcode(raw: string | null | undefined): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (!LENGTHS.has(d.length)) return null;
  if (d.length === 12) d = '0' + d;
  if (d.length === 14 && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Все записи одного и того же кода (для поиска среди сохранённых): EAN-13 с нулём и UPC-A без него */
export function barcodeVariants(code: string): string[] {
  const n = normalizeBarcode(code);
  if (!n) return [];
  return n.length === 13 && n.startsWith('0') ? [n, n.slice(1)] : [n];
}

export const OFF_FIELDS =
  'product_name,product_name_ru,product_name_uk,brands,quantity,product_quantity,serving_quantity,nutriments,image_front_thumb_url,image_front_small_url';

/** Только фото товара (для своих продуктов со штрих-кодом, у которых фото ещё нет) */
export function offImageUrl(code: string): string {
  return `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=image_front_thumb_url,image_front_small_url`;
}

/**
 * Фото упаковки из ответа Open Food Facts: маленькое (100 px), иначе 200 px.
 * Только https-адреса с серверов картинок Open Food Facts.
 */
export function offImageOf(p: unknown): string | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const o = p as Record<string, unknown>;
  for (const k of ['image_front_thumb_url', 'image_front_small_url']) {
    const u = clean(o[k]);
    if (/^https:\/\/images\.openfoodfacts\.(org|net)\//.test(u)) return u;
  }
  return undefined;
}

export function offProductUrl(code: string): string {
  return `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${OFF_FIELDS}`;
}

/** Что удалось узнать о продукте; поля могут отсутствовать */
export interface ProductData {
  name?: string;
  kcal?: number;
  p?: number;
  f?: number;
  c?: number;
  /** вес порции или упаковки, г */
  piece?: number;
  /** «порция» или «уп.» */
  pieceName?: string;
  /** фото упаковки (Open Food Facts) */
  image?: string;
}

export type OffResult =
  | { status: 'found'; product: Required<Pick<ProductData, 'name' | 'kcal' | 'p' | 'f' | 'c'>> & Pick<ProductData, 'piece' | 'pieceName' | 'image'> }
  | { status: 'incomplete'; product: ProductData }
  | { status: 'not_found' };

export const toNum = (x: unknown): number | undefined => {
  const n = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : typeof x === 'number' ? x : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
export const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

/** Первый бренд: «Бренд, Другой» или ['xx:Бренд'] (так отдаёт поиск Open Food Facts) → «Бренд» */
export function firstBrand(brands: unknown): string {
  const first = Array.isArray(brands) ? brands[0] : String(brands ?? '').split(',')[0];
  return clean(String(first ?? '').replace(/^[a-z]{2}:/, ''));
}

/** «Название (Бренд)»; бренд не дублируется, если он уже есть в названии */
export function nameWithBrand(name: string, brand: string): string {
  if (!brand || name.toLowerCase().includes(brand.toLowerCase())) return name;
  return `${name} (${brand})`;
}

/** Название: русское, если есть, иначе основное; бренд в скобках: «Название (Бренд)» */
function productName(p: Record<string, unknown>): string | undefined {
  const name = clean(p.product_name_ru) || clean(p.product_name) || clean(p.product_name_uk);
  if (!name) return undefined;
  return nameWithBrand(name, firstBrand(p.brands));
}

/** Калории и БЖУ на 100 г: кДж переводятся в ккал, а без калорий они считаются по БЖУ */
export function parseNutriments(nutriments: unknown): Pick<ProductData, 'kcal' | 'p' | 'f' | 'c'> {
  const n = (nutriments ?? {}) as Record<string, unknown>;
  const prot = toNum(n.proteins_100g);
  const fat = toNum(n.fat_100g);
  const carb = toNum(n.carbohydrates_100g);
  let kcal = toNum(n['energy-kcal_100g']);
  if (kcal == null) {
    const kj = toNum(n.energy_100g);
    if (kj != null) kcal = kj / 4.184;
  }
  if (kcal == null && prot != null && fat != null && carb != null) kcal = prot * 4 + fat * 9 + carb * 4;
  return {
    kcal: kcal != null ? Math.round(kcal) : undefined,
    p: prot != null ? r1(prot) : undefined,
    f: fat != null ? r1(fat) : undefined,
    c: carb != null ? r1(carb) : undefined,
  };
}

/** Есть всё, чтобы считать: калории и все три БЖУ (белки и жиры могут быть нулём, калории — нет) */
export function hasNutrition(x: Pick<ProductData, 'kcal' | 'p' | 'f' | 'c'>): x is Required<Pick<ProductData, 'kcal' | 'p' | 'f' | 'c'>> {
  return !!x.kcal && x.p != null && x.f != null && x.c != null;
}

/** Вес упаковки, г (если указан и правдоподобен) */
export function packageGrams(p: Record<string, unknown>): number | undefined {
  const qty = toNum(p.product_quantity);
  return qty && qty > 0 && qty <= 10000 ? Math.round(qty) : undefined;
}

/**
 * «Штука» для продукта из Open Food Facts: порция, если она известна и заметно меньше упаковки
 * (банка протеина 1 кг — порция 30 г), иначе вся упаковка (батончик 50 г).
 */
export function pickPiece(p: Record<string, unknown>): Pick<ProductData, 'piece' | 'pieceName'> {
  const pack = packageGrams(p);
  const sq = toNum(p.serving_quantity);
  const serving = sq && sq >= 1 && sq <= 1000 ? Math.round(sq) : undefined;
  if (serving && (!pack || pack >= serving * 1.5)) return { piece: serving, pieceName: 'порция' };
  if (pack) return { piece: pack, pieceName: 'уп.' };
  return {};
}

/** Разобрать ответ https://world.openfoodfacts.org/api/v2/product/{code} */
export function parseOffResponse(json: unknown): OffResult {
  const body = (json ?? {}) as { status?: unknown; product?: Record<string, unknown> };
  if (Number(body.status) !== 1 || !body.product || typeof body.product !== 'object') return { status: 'not_found' };
  const p = body.product;
  const nutr = parseNutriments(p.nutriments);
  const { piece, pieceName } = pickPiece(p);
  const image = offImageOf(p);
  const img = image ? { image } : {};
  const product: ProductData = { name: productName(p), ...nutr, piece, pieceName, ...img };

  if (product.name && hasNutrition(nutr)) {
    return { status: 'found', product: { name: product.name, ...nutr, piece, pieceName, ...img } };
  }
  return { status: 'incomplete', product };
}
