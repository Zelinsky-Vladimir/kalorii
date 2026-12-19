/** Значения на 100 г */
export interface Per100 {
  kcal: number;
  p: number;
  f: number;
  c: number;
}

/** Продукт из встроенной базы (src/data/foods.json) или свой */
export interface Food extends Per100 {
  id: string;
  name: string;
  cat?: string;
  /** вес одной штуки в граммах */
  piece?: number;
  /** как называется «штука»: шт, ломтик, ст. л. … */
  pieceName?: string;
  aliases?: string[];
  custom?: boolean;
  /** штрих-код (только у своих продуктов) */
  barcode?: string;
}

/** Общие поля для всего, что синхронизируется: «последнее изменение побеждает» */
export interface Syncable {
  id: string;
  /** время последнего изменения, мс */
  updated_at: number;
  /** мягкое удаление: время удаления или null */
  deleted_at: number | null;
  /** 1 — изменено на этом устройстве и ещё не отправлено на сервер */
  dirty: 0 | 1;
}

export interface Entry extends Syncable, Per100 {
  /** день в формате YYYY-MM-DD */
  date: string;
  foodId: string | null;
  name: string;
  grams: number;
  unit: 'g' | 'piece';
  pieces?: number;
  pieceGrams?: number;
  pieceName?: string;
  created_at: number;
}

export interface CustomFood extends Syncable, Per100 {
  name: string;
  piece?: number;
  pieceName?: string;
  /** штрих-код: только цифры, EAN-13 / EAN-8 */
  barcode?: string;
  /**
   * Откуда продукт: 'user' — человек ввёл сам (форма «Свой продукт»), 'off' — сохранён автоматически
   * из Open Food Facts (поиск «В мире» или сканер). Только на этом устройстве, на сервер не уходит.
   * У старых продуктов поля нет — см. isOwnFood.
   */
  origin?: 'user' | 'off';
}

/**
 * Избранный продукт. id — id продукта (встроенного из foods.json или своего),
 * name — название на случай, если продукт на этом устройстве ещё не появился.
 */
export interface Favorite extends Syncable {
  name: string;
}

export interface Goals extends Per100 {
  updated_at: number;
  dirty: 0 | 1;
}

export interface Quantity {
  unit: 'g' | 'piece';
  /** граммы (unit = g) или штуки (unit = piece) */
  value: number;
}
