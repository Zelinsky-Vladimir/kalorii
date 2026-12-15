import { useState } from 'react';
import { basePhoto } from '../lib/foodPhotos';
import { chooseThumb, letterFor } from '../lib/foodPhotoMap';
import { useOffImage } from '../lib/foodImages';

export interface ThumbFood {
  id?: string | null;
  name: string;
  /** штрих-код своего продукта: по нему ищется фото из Open Food Facts */
  barcode?: string;
  /** готовый адрес фото (продукт из поиска «В мире», ещё не сохранён) */
  image?: string;
}

/**
 * Картинка слева в строке: фото упаковки (Open Food Facts) → фото продукта из встроенной базы →
 * спокойная плашка с первой буквой. Все в одной и той же скруглённой рамке.
 * Если картинка не загрузилась — следующий вариант, без «битых» значков.
 */
export function FoodThumb({ food }: { food: ThumbFood }) {
  const stored = useOffImage(food.image ? undefined : food.barcode);
  const [failed, setFailed] = useState<string[]>([]);
  const pick = chooseThumb(food.image ?? stored, basePhoto(food.id), failed);

  if (pick.kind === 'letter' || !pick.src) {
    return (
      <span className="thumb thumb-letter" aria-hidden="true">
        {letterFor(food.name)}
      </span>
    );
  }
  const src = pick.src;
  return (
    <span className={`thumb thumb-${pick.kind}`} aria-hidden="true">
      <img
        key={src}
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        {...(pick.kind === 'pack' ? { crossOrigin: 'anonymous' as const, referrerPolicy: 'no-referrer' as const } : {})}
        onError={() => setFailed((f) => (f.includes(src) ? f : [...f, src]))}
      />
    </span>
  );
}
