/*
 * Выбор картинки для строки продукта (чистые функции, без React и без import.meta — их проверяют тесты).
 * Порядок: фото упаковки (Open Food Facts) → фото продукта из встроенной базы → плашка с буквой.
 */

/** Вид картинки: упаковка, вырезка на светлой плашке, фото во всю плашку, буква */
export type ThumbKind = 'pack' | 'cut' | 'photo' | 'letter';

export interface BasePhoto {
  src: string;
  kind: 'cut' | 'photo';
}

export interface ThumbChoice {
  kind: ThumbKind;
  src?: string;
}

/**
 * Файл из словаря id → имя файла (без .webp). Имена начинаются с «c-» (вырезка, показывается целиком)
 * или «p-» (фотография, заполняет плашку).
 */
export function basePhotoFrom(
  map: Readonly<Record<string, string>>,
  id: string | null | undefined,
  base = '/',
): BasePhoto | undefined {
  const file = id ? map[id] : undefined;
  if (!file || !/^[cp]-[a-z0-9-]+$/.test(file)) return undefined;
  return { src: `${base}food/${file}.webp`, kind: file.startsWith('c-') ? 'cut' : 'photo' };
}

/** Что показать, учитывая картинки, которые уже не загрузились */
export function chooseThumb(
  pack: string | null | undefined,
  basePhoto: BasePhoto | undefined,
  failed: readonly string[] = [],
): ThumbChoice {
  if (pack && !failed.includes(pack)) return { kind: 'pack', src: pack };
  if (basePhoto && !failed.includes(basePhoto.src)) return { kind: basePhoto.kind, src: basePhoto.src };
  return { kind: 'letter' };
}

/** Запасной вариант без фото: первая буква или цифра названия */
export function letterFor(name: string): string {
  const ch = name.trim().match(/[\p{L}\p{N}]/u)?.[0];
  return ch ? ch.toUpperCase() : '•';
}
