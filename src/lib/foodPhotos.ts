import photos from '../data/foodPhotos.json';
import { basePhotoFrom, type BasePhoto } from './foodPhotoMap';

/*
 * Картинки к продуктам встроенной базы (по id) — лежат в public/food.
 * Источники и лицензии — public/food/CREDITS.txt (открывается из Настроек).
 */
const MAP: Record<string, string> = photos;

/** Картинка продукта из встроенной базы или undefined */
export function basePhoto(id: string | null | undefined): BasePhoto | undefined {
  return basePhotoFrom(MAP, id, import.meta.env.BASE_URL);
}

/** Адрес файла со списком источников картинок */
export const PHOTO_CREDITS_URL = `${import.meta.env.BASE_URL}food/CREDITS.txt`;
