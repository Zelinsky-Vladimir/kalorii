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

export const OFF_FIELDS = 'product_name,product_name_ru,product_name_uk,brands,quantity,product_quantity,nutriments';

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
  /** вес упаковки, г */
  piece?: number;
}

export type OffResult =
  | { status: 'found'; product: Required<Pick<ProductData, 'name' | 'kcal' | 'p' | 'f' | 'c'>> & Pick<ProductData, 'piece'> }
  | { status: 'incomplete'; product: ProductData }
  | { status: 'not_found' };

const toNum = (x: unknown): number | undefined => {
  const n = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : typeof x === 'number' ? x : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

/** Название: русское, если есть, иначе основное; бренд в скобках: «Название (Бренд)» */
function productName(p: Record<string, unknown>): string | undefined {
  const name = clean(p.product_name_ru) || clean(p.product_name) || clean(p.product_name_uk);
  if (!name) return undefined;
  const brand = clean(String(p.brands ?? '').split(',')[0]);
  if (!brand || name.toLowerCase().includes(brand.toLowerCase())) return name;
  return `${name} (${brand})`;
}

/** Разобрать ответ https://world.openfoodfacts.org/api/v2/product/{code} */
export function parseOffResponse(json: unknown): OffResult {
  const body = (json ?? {}) as { status?: unknown; product?: Record<string, unknown> };
  if (Number(body.status) !== 1 || !body.product || typeof body.product !== 'object') return { status: 'not_found' };
  const p = body.product;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;

  const prot = toNum(n.proteins_100g);
  const fat = toNum(n.fat_100g);
  const carb = toNum(n.carbohydrates_100g);
  let kcal = toNum(n['energy-kcal_100g']);
  if (kcal == null) {
    const kj = toNum(n.energy_100g);
    if (kj != null) kcal = kj / 4.184;
  }
  if (kcal == null && prot != null && fat != null && carb != null) kcal = prot * 4 + fat * 9 + carb * 4;

  const qty = toNum(p.product_quantity);
  const product: ProductData = {
    name: productName(p),
    kcal: kcal != null ? Math.round(kcal) : undefined,
    p: prot != null ? r1(prot) : undefined,
    f: fat != null ? r1(fat) : undefined,
    c: carb != null ? r1(carb) : undefined,
    piece: qty && qty > 0 && qty <= 10000 ? Math.round(qty) : undefined,
  };

  if (product.name && product.kcal && prot != null && fat != null && carb != null) {
    return {
      status: 'found',
      product: { name: product.name, kcal: product.kcal, p: r1(prot), f: r1(fat), c: r1(carb), piece: product.piece },
    };
  }
  return { status: 'incomplete', product };
}
