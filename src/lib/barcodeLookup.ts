import type { CustomFood } from '../types';
import { barcodeVariants, normalizeBarcode, offProductUrl, parseOffResponse, type ProductData } from './barcode';
import { saveCustomFood } from './data';
import { db } from './db';
import { rememberOffImage } from './foodImages';

export type LookupResult =
  /** уже есть в «Моих продуктах» */
  | { kind: 'local'; food: CustomFood }
  /** нашли в Open Food Facts и сохранили в «Мои продукты» */
  | { kind: 'saved'; food: CustomFood }
  /** не нашли или данных не хватает: человек допишет сам */
  | { kind: 'missing'; code: string; partial: ProductData; offline: boolean };

/** Свой продукт с этим штрих-кодом (без удалённых); работает без интернета */
export async function findCustomByBarcode(code: string): Promise<CustomFood | undefined> {
  const variants = barcodeVariants(code);
  // в Open Food Facts бывают и внутренние коды нестандартной длины — их ищем как есть
  if (!variants.length && /^\d+$/.test(code)) variants.push(code);
  if (!variants.length) return undefined;
  const rows = await db.customFoods.where('barcode').anyOf(variants).toArray();
  return rows.filter((r) => r.deleted_at == null).sort((a, b) => b.updated_at - a.updated_at)[0];
}

/** Найти продукт по штрих-коду: сначала у себя, потом в Open Food Facts. code уже приведён normalizeBarcode. */
export async function lookupBarcode(code: string): Promise<LookupResult> {
  const local = await findCustomByBarcode(code);
  if (local) return { kind: 'local', food: local };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { kind: 'missing', code, partial: {}, offline: true };
  }

  let json: unknown;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(offProductUrl(code), { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    // «не найдено» приходит с кодом 404, но тоже в JSON
    json = await res.json().catch(() => null);
  } catch {
    return { kind: 'missing', code, partial: {}, offline: true };
  } finally {
    clearTimeout(timer);
  }

  const r = parseOffResponse(json);
  if (r.status === 'found') return { kind: 'saved', food: await saveOffProduct(code, r.product) };
  return { kind: 'missing', code, partial: r.status === 'incomplete' ? r.product : {}, offline: false };
}

export interface OffProductToSave {
  name: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  piece?: number;
  pieceName?: string;
  /** фото упаковки: запоминается на устройстве по штрих-коду */
  image?: string;
}

/**
 * Сохранить продукт из Open Food Facts в «Мои продукты» со штрих-кодом.
 * Если продукт с этим кодом уже есть — возвращается он (без дублей).
 * Используется и сканером, и поиском «В мире».
 */
export async function saveOffProduct(code: string, product: OffProductToSave): Promise<CustomFood> {
  const digits = code.replace(/\D/g, '');
  const barcode = normalizeBarcode(digits) ?? (digits || undefined);
  if (barcode && product.image) await rememberOffImage(barcode, product.image);
  if (barcode) {
    const existing = await findCustomByBarcode(barcode);
    if (existing) return existing;
  }
  const { name, kcal, p, f, c, piece, pieceName } = product;
  return saveCustomFood({ name, kcal, p, f, c, piece, pieceName: piece ? (pieceName ?? 'уп.') : undefined, barcode });
}
