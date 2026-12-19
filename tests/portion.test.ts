import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountLabel, defaultQuantity, forGrams, gramsOf, quantityLabel, sumEntries } from '../src/lib/nutrition.ts';
import {
  noGrams,
  portionKind,
  portionToStored,
  PORTION_ONLY,
  PORTION_WEIGHED,
  storedToPortion,
  unitCount,
  unitName,
} from '../src/lib/portion.ts';
import { quantityFor } from '../src/lib/quantityQuery.ts';
import type { Entry, Food } from '../src/types.ts';

const shawarma: Food = { id: 's', name: 'Шаурма', ...portionToStored({ kcal: 550, p: 49, f: 16, c: 55 }) };
const shawarma350: Food = { id: 's2', name: 'Шаурма', ...portionToStored({ kcal: 550, p: 49, f: 16, c: 55 }, 350) };

/** Запись дневника так, как её делает addEntry */
function entryOf(food: Food, q: { unit: 'g' | 'piece'; value: number }): Entry {
  return {
    id: 'e',
    date: '2026-12-20',
    foodId: food.id,
    name: food.name,
    kcal: food.kcal,
    p: food.p,
    f: food.f,
    c: food.c,
    grams: Math.round(gramsOf(q, food.piece) * 10) / 10,
    unit: q.unit,
    pieces: q.unit === 'piece' ? q.value : undefined,
    pieceGrams: food.piece,
    pieceName: food.pieceName,
    created_at: 1,
    updated_at: 1,
    deleted_at: null,
    dirty: 1,
  };
}

test('порция без веса: 1 порция = ровно то, что ввели; граммов не видно', () => {
  assert.equal(portionKind(shawarma.pieceName), 'only');
  assert.ok(noGrams(shawarma.pieceName));
  const q = defaultQuantity(shawarma);
  assert.deepEqual(q, { unit: 'piece', value: 1 });
  const e = entryOf(shawarma, q);
  assert.deepEqual(sumEntries([e]), { kcal: 550, p: 49, f: 16, c: 55 });
  assert.equal(amountLabel(e), '1 порция');
  assert.equal(quantityLabel(shawarma, q), '1 порция');
});

test('порция без веса: 2 порции — 1100 ккал, половина — 275', () => {
  const two = entryOf(shawarma, { unit: 'piece', value: 2 });
  assert.equal(sumEntries([two]).kcal, 1100);
  assert.equal(amountLabel(two), '2 порции');
  const half = entryOf(shawarma, { unit: 'piece', value: 0.5 });
  assert.equal(sumEntries([half]).kcal, 275);
  assert.equal(amountLabel(half), '0,5 порции');
  assert.equal(amountLabel(entryOf(shawarma, { unit: 'piece', value: 5 })), '5 порций');
});

test('порция с весом 350 г: 1 порция = 550 ккал, 200 г — пропорционально', () => {
  assert.equal(portionKind(shawarma350.pieceName), 'weighed');
  assert.equal(noGrams(shawarma350.pieceName), false);
  const one = entryOf(shawarma350, defaultQuantity(shawarma350));
  assert.equal(Math.round(sumEntries([one]).kcal * 1000) / 1000, 550);
  assert.equal(amountLabel(one), '1 порция · 350 г');
  const g200 = entryOf(shawarma350, { unit: 'g', value: 200 });
  assert.equal(Math.round(forGrams(g200, g200.grams).kcal), 314); // 550 × 200 / 350
  assert.equal(amountLabel(g200), '200 г');
});

test('обратно на порцию — без хвостов деления', () => {
  assert.deepEqual(storedToPortion(shawarma350), { kcal: 550, p: 49, f: 16, c: 55, weight: 350 });
  assert.deepEqual(storedToPortion(shawarma), { kcal: 550, p: 49, f: 16, c: 55 });
});

test('метки не видны: «порция» на экране и у старых версий приложения', () => {
  assert.equal(unitName(PORTION_ONLY), 'порция');
  assert.equal(unitName(PORTION_WEIGHED), 'порция');
  assert.equal(unitName(undefined), 'шт');
  assert.equal(unitCount(2, 'шт'), '2 шт');
  assert.equal(unitCount(0.5, PORTION_ONLY, true), '½ порции');
  assert.equal(unitCount(21, PORTION_ONLY), '21 порция');
  assert.equal(unitCount(12, PORTION_ONLY), '12 порций');
});

test('обычные продукты считаются как раньше', () => {
  const egg: Food = { id: 'egg', name: 'Яйцо', kcal: 143, p: 12.6, f: 9.5, c: 0.7, piece: 55, pieceName: 'шт' };
  const e = entryOf(egg, { unit: 'piece', value: 2 });
  assert.equal(amountLabel(e), '2 шт · 110 г');
  assert.equal(Math.round(sumEntries([e]).kcal), 157);
  const off: Food = { id: 'o', name: 'Протеин', kcal: 400, p: 80, f: 5, c: 8, piece: 30, pieceName: 'порция' };
  assert.equal(amountLabel(entryOf(off, { unit: 'piece', value: 1 })), '1 порция · 30 г');
});

test('количество из запроса: у порции без веса граммов нет', () => {
  assert.deepEqual(quantityFor(shawarma, { kind: 'portion', value: 2 }), { q: { unit: 'piece', value: 2 }, fallback: false });
  assert.deepEqual(quantityFor(shawarma, { kind: 'g', value: 200 }), { q: { unit: 'piece', value: 1 }, fallback: false });
  assert.deepEqual(quantityFor(shawarma350, { kind: 'g', value: 200 }), { q: { unit: 'g', value: 200 }, fallback: false });
});

test('количество из прошлой записи подгоняется под продукт, если его изменили', async () => {
  const { fitQuantity } = await import('../src/lib/nutrition.ts');
  // был с весом (записали 200 г), вес убрали → 1 порция, а не «200 г»
  assert.deepEqual(fitQuantity(shawarma, { unit: 'g', value: 200 }), { unit: 'piece', value: 1 });
  assert.deepEqual(fitQuantity(shawarma, { unit: 'piece', value: 2 }), { unit: 'piece', value: 2 });
  assert.deepEqual(fitQuantity(shawarma350, { unit: 'g', value: 200 }), { unit: 'g', value: 200 });
  assert.deepEqual(fitQuantity({ piece: undefined }, { unit: 'piece', value: 2 }), { unit: 'g', value: 100 });
});
