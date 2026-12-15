import type { CustomFood } from '../types';
import { barcodeVariants, offProductUrl, parseOffResponse, type ProductData } from './barcode';
import { saveCustomFood } from './data';
import { db } from './db';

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
  if (r.status === 'found') {
    const { name, kcal, p, f, c, piece } = r.product;
    const food = await saveCustomFood({
      name,
      kcal,
      p,
      f,
      c,
      piece,
      pieceName: piece ? 'уп.' : undefined,
      barcode: code,
    });
    return { kind: 'saved', food };
  }
  return { kind: 'missing', code, partial: r.status === 'incomplete' ? r.product : {}, offline: false };
}
